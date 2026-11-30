package com.inventory.goods;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.batch.Batch;
import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.common.UnitUtils;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.log.OperationLogService;
import com.inventory.stock.Stock;
import com.inventory.stock.StockFlow;
import com.inventory.stock.StockFlowMapper;
import com.inventory.stock.StockMapper;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class GoodsService {

    private static final Set<String> STATUSES = Set.of("IN_STOCK", "DISABLED", "SCRAPPED");
    private static final String SKU_PATTERN = "^[A-Za-z0-9_-]{2,32}$";

    private final GoodsMapper goodsMapper;
    private final GoodsImageMapper imageMapper;
    private final DepartmentMapper departmentMapper;
    private final StockMapper stockMapper;
    private final StockFlowMapper flowMapper;
    private final BatchMapper batchMapper;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record GoodsForm(String sku, String barcode, String name, Long departmentId, String spec,
                            String mainUnit, String minUnit, Integer conversionRate, String location,
                            BigDecimal unitPrice, String supplier, LocalDate inboundDate, Integer shelfLifeDays,
                            String status, List<String> images, Integer version, Boolean confirmUnitChange) {
    }

    public record GoodsView(Long id, String sku, String barcode, String name, Long departmentId,
                            String departmentName, String spec, String mainUnit, String minUnit,
                            Integer conversionRate, String location, BigDecimal unitPrice, String supplier,
                            LocalDate inboundDate, Integer shelfLifeDays, String status, Integer version,
                            LocalDateTime createdAt, LocalDateTime updatedAt, BigDecimal stockQty,
                            BigDecimal availableQty, String displayQty, String availableDisplay,
                            String coverImage, int batchCount) {
    }

    public record GoodsDetail(GoodsView goods, List<GoodsImage> images, List<Stock> stockRows,
                              List<Batch> batches, List<StockFlow> flows, Map<String, Object> totals) {
    }

    public PageResult<GoodsView> page(String keyword, Long departmentId, String status, long page, long size) {
        LambdaQueryWrapper<Goods> wrapper = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            wrapper.and(w -> w.like(Goods::getSku, kw).or().like(Goods::getName, kw)
                    .or().like(Goods::getBarcode, kw));
        }
        if (departmentId != null) {
            wrapper.eq(Goods::getDepartmentId, departmentId);
        }
        if (StringUtils.hasText(status)) {
            wrapper.eq(Goods::getStatus, status.trim().toUpperCase());
        }
        wrapper.orderByDesc(Goods::getUpdatedAt);
        Page<Goods> result = goodsMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> departmentNames = departmentNames();
        List<GoodsView> views = result.getRecords().stream()
                .map(goods -> toView(goods, departmentNames))
                .toList();
        return new PageResult<>(views, result.getTotal(), result.getCurrent(), result.getSize());
    }

    public GoodsDetail detail(Long id) {
        Goods goods = goodsMapper.selectById(id);
        if (goods == null) {
            throw BizException.notFound("货物不存在");
        }
        List<GoodsImage> images = imageMapper.selectList(new LambdaQueryWrapper<GoodsImage>()
                .eq(GoodsImage::getGoodsId, id).orderByAsc(GoodsImage::getSort));
        List<Stock> stockRows = stockMapper.listByGoods(id);
        List<Batch> batches = batchMapper.listByGoods(id);
        List<StockFlow> flows = flowMapper.selectList(new LambdaQueryWrapper<StockFlow>()
                .eq(StockFlow::getGoodsId, id).orderByDesc(StockFlow::getCreatedAt).last("LIMIT 50"));
        BigDecimal stockQty = stockMapper.sumByGoods(id);
        BigDecimal available = batchMapper.sumAvailableQty(id, LocalDate.now());
        Map<String, Object> totals = new LinkedHashMap<>();
        totals.put("stockQty", stockQty == null ? BigDecimal.ZERO : stockQty);
        totals.put("availableQty", available == null ? BigDecimal.ZERO : available);
        totals.put("stockValue", stockQty == null ? BigDecimal.ZERO
                : stockQty.multiply(goods.getUnitPrice()).setScale(2, RoundingMode.HALF_UP));
        totals.put("displayQty", UnitUtils.display(stockQty, goods.getMainUnit(), goods.getMinUnit(),
                goods.getConversionRate()));
        return new GoodsDetail(toView(goods, departmentNames()), images, stockRows, batches, flows, totals);
    }

    @Transactional
    public Goods create(GoodsForm form) {
        Goods goods = new Goods();
        apply(goods, form, null);
        Long skuDup = goodsMapper.selectCount(new LambdaQueryWrapper<Goods>().eq(Goods::getSku, goods.getSku()));
        if (skuDup != null && skuDup > 0) {
            throw BizException.conflict("SKU 已存在：" + goods.getSku(), null);
        }
        if (goods.getBarcode() != null) {
            Long barcodeDup = goodsMapper.selectCount(new LambdaQueryWrapper<Goods>()
                    .eq(Goods::getBarcode, goods.getBarcode()));
            if (barcodeDup != null && barcodeDup > 0) {
                throw BizException.conflict("条码已存在：" + goods.getBarcode(), null);
            }
        }
        goods.setVersion(0);
        goodsMapper.insert(goods);
        saveImages(goods.getId(), form.images());
        syncVersionService.bump();
        logService.record("CREATE", "GOODS", "新增货物：" + goods.getSku() + " / " + goods.getName(),
                null, summary(goods));
        return goods;
    }

    @Transactional
    public Goods update(Long id, GoodsForm form) {
        Goods goods = goodsMapper.selectById(id);
        if (goods == null) {
            throw BizException.notFound("货物不存在");
        }
        if (form.version() != null && !form.version().equals(goods.getVersion())) {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("serverVersion", SyncVersionService.format(syncVersionService.currentVersion()));
            data.put("latest", toView(goods, departmentNames()));
            throw BizException.conflict("该货物已被其他设备修改，请刷新后重试", data);
        }
        String before = summary(goods);
        boolean unitChanged = form.mainUnit() != null
                && !form.mainUnit().trim().equalsIgnoreCase(goods.getMainUnit());
        BigDecimal stockQty = stockMapper.sumByGoods(id);
        if (unitChanged && stockQty != null && stockQty.signum() > 0
                && !Boolean.TRUE.equals(form.confirmUnitChange())) {
            throw BizException.unprocessable("该货物已有库存，修改主单位需确认换算关系（confirmUnitChange=true）");
        }
        apply(goods, form, goods.getId());
        int updated = goodsMapper.updateById(goods);
        if (updated == 0) {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("serverVersion", SyncVersionService.format(syncVersionService.currentVersion()));
            throw BizException.conflict("数据已被其他设备修改，请刷新后重试", data);
        }
        if (form.images() != null) {
            imageMapper.delete(new LambdaQueryWrapper<GoodsImage>().eq(GoodsImage::getGoodsId, id));
            saveImages(id, form.images());
        }
        syncVersionService.bump();
        logService.record("UPDATE", "GOODS", "修改货物：" + goods.getSku() + " / " + goods.getName(),
                before, summary(goods));
        return goods;
    }

    @Transactional
    public void delete(Long id) {
        Goods goods = goodsMapper.selectById(id);
        if (goods == null) {
            throw BizException.notFound("货物不存在");
        }
        checkDeletable(goods);
        goodsMapper.deleteById(id);
        imageMapper.delete(new LambdaQueryWrapper<GoodsImage>().eq(GoodsImage::getGoodsId, id));
        syncVersionService.bump();
        logService.record("DELETE", "GOODS", "删除货物：" + goods.getSku() + " / " + goods.getName(),
                summary(goods), null);
    }

    @Transactional
    public Map<String, Object> batchDelete(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw BizException.badRequest("请选择要删除的货物");
        }
        List<String> succeeded = new ArrayList<>();
        List<Map<String, Object>> failed = new ArrayList<>();
        for (Long id : ids) {
            Goods goods = goodsMapper.selectById(id);
            if (goods == null) {
                failed.add(Map.of("id", String.valueOf(id), "reason", "货物不存在"));
                continue;
            }
            try {
                checkDeletable(goods);
            } catch (BizException ex) {
                failed.add(Map.of("id", String.valueOf(id), "name", goods.getName(), "reason", ex.getMessage()));
                continue;
            }
            goodsMapper.deleteById(id);
            imageMapper.delete(new LambdaQueryWrapper<GoodsImage>().eq(GoodsImage::getGoodsId, id));
            succeeded.add(goods.getSku());
            logService.record("DELETE", "GOODS", "批量删除货物：" + goods.getSku() + " / " + goods.getName(),
                    summary(goods), null);
        }
        if (!succeeded.isEmpty()) {
            syncVersionService.bump();
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("deleted", succeeded.size());
        result.put("deletedSkus", succeeded);
        result.put("failed", failed);
        return result;
    }

    public GoodsView viewOf(Goods goods) {
        return toView(goods, departmentNames());
    }

    public List<Goods> listForExport(String keyword, Long departmentId, String status) {
        LambdaQueryWrapper<Goods> wrapper = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            wrapper.and(w -> w.like(Goods::getSku, kw).or().like(Goods::getName, kw)
                    .or().like(Goods::getBarcode, kw));
        }
        if (departmentId != null) {
            wrapper.eq(Goods::getDepartmentId, departmentId);
        }
        if (StringUtils.hasText(status)) {
            wrapper.eq(Goods::getStatus, status.trim().toUpperCase());
        }
        wrapper.orderByAsc(Goods::getId).last("LIMIT 5000");
        return goodsMapper.selectList(wrapper);
    }

    public Goods require(Long id) {
        Goods goods = goodsMapper.selectById(id);
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        return goods;
    }

    public Map<Long, String> departmentNames() {
        Map<Long, String> map = new LinkedHashMap<>();
        departmentMapper.selectList(null).forEach(d -> map.put(d.getId(), d.getName()));
        return map;
    }

    public String summary(Goods goods) {
        if (goods == null) {
            return null;
        }
        return "sku=" + goods.getSku() + ", name=" + goods.getName() + ", unit=" + goods.getMainUnit()
                + ", rate=" + goods.getConversionRate() + ", price=" + goods.getUnitPrice()
                + ", status=" + goods.getStatus() + ", version=" + goods.getVersion();
    }

    private void checkDeletable(Goods goods) {
        BigDecimal stockQty = stockMapper.sumByGoods(goods.getId());
        if (stockQty != null && stockQty.signum() > 0) {
            throw BizException.unprocessable("货物《" + goods.getName() + "》存在库存，禁止删除，请先停用");
        }
        Long flowCount = flowMapper.selectCount(new LambdaQueryWrapper<StockFlow>()
                .eq(StockFlow::getGoodsId, goods.getId()));
        if (flowCount != null && flowCount > 0) {
            throw BizException.unprocessable("货物《" + goods.getName() + "》存在历史流水，禁止删除，请先停用");
        }
        if (!"DISABLED".equals(goods.getStatus())) {
            throw BizException.unprocessable("货物《" + goods.getName() + "》状态为 "
                    + statusLabel(goods.getStatus()) + "，仅停用状态允许删除");
        }
    }

    private void apply(Goods goods, GoodsForm form, Long id) {
        if (form == null) {
            throw BizException.badRequest("请求参数不能为空");
        }
        String sku = form.sku() == null ? "" : form.sku().trim();
        if (!sku.matches(SKU_PATTERN)) {
            throw BizException.badRequest("SKU 需为 2-32 位字母、数字、下划线或连字符");
        }
        String barcode = StringUtils.hasText(form.barcode()) ? form.barcode().trim() : null;
        if (barcode != null && (barcode.length() < 6 || barcode.length() > 64)) {
            throw BizException.badRequest("条码长度需为 6-64 个字符");
        }
        String name = form.name() == null ? "" : form.name().trim();
        if (name.isEmpty() || name.length() > 100) {
            throw BizException.badRequest("货物名称长度需为 1-100 个字符");
        }
        if (form.departmentId() == null) {
            throw BizException.badRequest("部门不能为空");
        }
        Department department = departmentMapper.selectById(form.departmentId());
        if (department == null) {
            throw BizException.unprocessable("部门不存在");
        }
        if (!"ACTIVE".equals(department.getStatus())) {
            throw BizException.unprocessable("部门已停用，无法关联货物");
        }
        String mainUnit = form.mainUnit() == null ? "" : form.mainUnit().trim();
        if (mainUnit.isEmpty() || mainUnit.length() > 20) {
            throw BizException.badRequest("主单位不能为空且长度不超过 20 个字符");
        }
        String minUnit = StringUtils.hasText(form.minUnit()) ? form.minUnit().trim() : null;
        if (minUnit != null && minUnit.length() > 20) {
            throw BizException.badRequest("最小单位长度不超过 20 个字符");
        }
        int rate = form.conversionRate() == null ? 1 : form.conversionRate();
        if (minUnit == null) {
            rate = 1;
        }
        UnitUtils.checkRate(rate);
        String location = form.location() == null ? "" : form.location().trim();
        if (location.isEmpty() || location.length() > 100) {
            throw BizException.badRequest("存放位置不能为空且长度不超过 100 个字符");
        }
        if (form.unitPrice() == null || form.unitPrice().signum() < 0) {
            throw BizException.badRequest("单价必须大于等于 0");
        }
        if (form.unitPrice().scale() > 2) {
            throw BizException.badRequest("单价最多保留 2 位小数");
        }
        String supplier = form.supplier() == null ? "" : form.supplier().trim();
        if (supplier.isEmpty() || supplier.length() > 100) {
            throw BizException.badRequest("供应商不能为空且长度不超过 100 个字符");
        }
        if (form.inboundDate() == null) {
            throw BizException.badRequest("入库日期不能为空");
        }
        if (form.shelfLifeDays() == null || form.shelfLifeDays() < 1 || form.shelfLifeDays() > 36500) {
            throw BizException.badRequest("保质期需为 1-36500 天");
        }
        String status = StringUtils.hasText(form.status()) ? form.status().trim().toUpperCase() : "IN_STOCK";
        if (!STATUSES.contains(status)) {
            throw BizException.badRequest("货物状态必须为 IN_STOCK / DISABLED / SCRAPPED");
        }
        if (form.images() != null && form.images().size() > 9) {
            throw BizException.badRequest("最多上传 9 张图片");
        }
        goods.setSku(sku);
        goods.setBarcode(barcode);
        goods.setName(name);
        goods.setDepartmentId(form.departmentId());
        goods.setSpec(form.spec() == null ? null : form.spec().trim());
        goods.setMainUnit(mainUnit);
        goods.setMinUnit(minUnit);
        goods.setConversionRate(rate);
        goods.setLocation(location);
        goods.setUnitPrice(form.unitPrice().setScale(2, RoundingMode.HALF_UP));
        goods.setSupplier(supplier);
        goods.setInboundDate(form.inboundDate());
        goods.setShelfLifeDays(form.shelfLifeDays());
        goods.setStatus(status);
    }

    private void saveImages(Long goodsId, List<String> urls) {
        if (urls == null) {
            return;
        }
        int sort = 0;
        for (String url : urls) {
            if (!StringUtils.hasText(url)) {
                continue;
            }
            String trimmed = url.trim();
            if (!(trimmed.startsWith("/files/") || trimmed.startsWith("https://") || trimmed.startsWith("http://"))) {
                throw BizException.badRequest("图片地址格式不合法");
            }
            if (trimmed.length() > 500) {
                throw BizException.badRequest("图片地址过长");
            }
            GoodsImage image = new GoodsImage();
            image.setGoodsId(goodsId);
            image.setUrl(trimmed);
            image.setSort(sort++);
            imageMapper.insert(image);
        }
    }

    private GoodsView toView(Goods goods, Map<Long, String> departmentNames) {
        BigDecimal stockQty = stockMapper.sumByGoods(goods.getId());
        BigDecimal available = batchMapper.sumAvailableQty(goods.getId(), LocalDate.now());
        List<GoodsImage> images = imageMapper.selectList(new LambdaQueryWrapper<GoodsImage>()
                .eq(GoodsImage::getGoodsId, goods.getId()).orderByAsc(GoodsImage::getSort).last("LIMIT 1"));
        return new GoodsView(goods.getId(), goods.getSku(), goods.getBarcode(), goods.getName(),
                goods.getDepartmentId(), departmentNames.get(goods.getDepartmentId()), goods.getSpec(),
                goods.getMainUnit(), goods.getMinUnit(), goods.getConversionRate(), goods.getLocation(),
                goods.getUnitPrice(), goods.getSupplier(), goods.getInboundDate(), goods.getShelfLifeDays(),
                goods.getStatus(), goods.getVersion(), goods.getCreatedAt(), goods.getUpdatedAt(),
                stockQty == null ? BigDecimal.ZERO : stockQty,
                available == null ? BigDecimal.ZERO : available,
                UnitUtils.display(stockQty, goods.getMainUnit(), goods.getMinUnit(), goods.getConversionRate()),
                UnitUtils.display(available, goods.getMainUnit(), goods.getMinUnit(), goods.getConversionRate()),
                images.isEmpty() ? null : images.get(0).getUrl(),
                (int) batchMapper.countPositiveBatches(goods.getId()));
    }

    private String statusLabel(String status) {
        return switch (status == null ? "" : status) {
            case "IN_STOCK" -> "在库";
            case "DISABLED" -> "停用";
            case "SCRAPPED" -> "报废";
            default -> status;
        };
    }
}
