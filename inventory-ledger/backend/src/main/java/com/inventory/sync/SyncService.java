package com.inventory.sync;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.inventory.batch.Batch;
import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.common.UnitUtils;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.goods.GoodsService;
import com.inventory.notification.NotificationMapper;
import com.inventory.outbound.OutboundRequest;
import com.inventory.outbound.OutboundRequestMapper;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.stock.Stock;
import com.inventory.stock.StockMapper;
import com.inventory.user.SysUser;
import com.inventory.user.SysUserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class SyncService {

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final Set<String> GOODS_STATUS = Set.of("IN_STOCK", "DISABLED", "SCRAPPED");

    private final SyncVersionService syncVersionService;
    private final SyncLogService syncLogService;
    private final GoodsMapper goodsMapper;
    private final GoodsService goodsService;
    private final DepartmentMapper departmentMapper;
    private final StockMapper stockMapper;
    private final BatchMapper batchMapper;
    private final OutboundRequestMapper outboundRequestMapper;
    private final NotificationMapper notificationMapper;
    private final SysUserMapper userMapper;

    public record StockLocation(String location, BigDecimal qty) {
    }

    public record StockSummary(Long goodsId, String goodsName, String mainUnit, String minUnit,
                               Integer conversionRate, BigDecimal totalQty, BigDecimal availableQty,
                               String displayQty, String availableDisplay, List<StockLocation> locations) {
    }

    public record BatchSummary(Long id, Long goodsId, String goodsName, String batchNo, String expiryDate,
                               long daysLeft, BigDecimal currentQty, String location, String status,
                               String displayQty) {
    }

    public record PendingTask(Long id, String requestNo, String goodsName, String requesterName,
                              String status, String applyTime, BigDecimal totalQty, String displayQty) {
    }

    public record SnapshotResponse(String version, String serverTime, List<Department> departments,
                                   List<GoodsService.GoodsView> goods, List<StockSummary> stockSummary,
                                   List<BatchSummary> batches, List<PendingTask> pendingTasks,
                                   int unreadCount, String etag) {
    }

    public record SnapshotGoods(Long id, String sku, String barcode, String name, Long departmentId,
                                String spec, String mainUnit, String minUnit, Integer conversionRate,
                                String location, BigDecimal unitPrice, String supplier, LocalDate inboundDate,
                                Integer shelfLifeDays, String status, LocalDateTime updatedAt, Integer version) {
    }

    public record SnapshotDepartment(Long id, String name, String status) {
    }

    public record SnapshotUploadRequest(String baseVersion, String clientId, List<SnapshotGoods> goods,
                                        List<SnapshotDepartment> departments) {
    }

    public Map<String, String> version() {
        return Map.of("version", SyncVersionService.format(syncVersionService.currentVersion()));
    }

    public SnapshotResponse snapshot() {
        UserPrincipal principal = SecurityUtils.principal();
        long version = syncVersionService.currentVersion();
        List<Department> departments = departmentMapper.selectList(new LambdaQueryWrapper<Department>()
                .orderByAsc(Department::getId));
        List<Goods> goodsList = goodsMapper.selectList(new LambdaQueryWrapper<Goods>().orderByAsc(Goods::getId));
        Map<Long, GoodsService.GoodsView> goodsViews = new LinkedHashMap<>();
        Map<Long, String> departmentNames = goodsService.departmentNames();
        List<StockSummary> stockSummaries = new ArrayList<>();
        for (Goods goods : goodsList) {
            GoodsService.GoodsView view = goodsService.viewOf(goods);
            goodsViews.put(goods.getId(), view);
            List<Stock> stocks = stockMapper.listByGoods(goods.getId());
            List<StockLocation> locations = stocks.stream()
                    .map(stock -> new StockLocation(stock.getLocation(), stock.getQty()))
                    .toList();
            BigDecimal total = stocks.stream().map(Stock::getQty).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal available = batchMapper.sumAvailableQty(goods.getId(), LocalDate.now());
            stockSummaries.add(new StockSummary(goods.getId(), goods.getName(), goods.getMainUnit(),
                    goods.getMinUnit(), goods.getConversionRate(), total,
                    available == null ? BigDecimal.ZERO : available,
                    UnitUtils.display(total, goods.getMainUnit(), goods.getMinUnit(), goods.getConversionRate()),
                    UnitUtils.display(available, goods.getMainUnit(), goods.getMinUnit(),
                            goods.getConversionRate()),
                    locations));
        }
        List<Batch> batchList = batchMapper.selectList(new LambdaQueryWrapper<Batch>()
                .orderByAsc(Batch::getExpiryDate).orderByAsc(Batch::getId));
        LocalDate today = LocalDate.now();
        List<BatchSummary> batches = batchList.stream().map(batch -> {
            Goods goods = goodsViews.containsKey(batch.getGoodsId())
                    ? goodsMapper.selectById(batch.getGoodsId()) : null;
            long daysLeft = batch.getExpiryDate() == null ? 0 : ChronoUnit.DAYS.between(today, batch.getExpiryDate());
            return new BatchSummary(batch.getId(), batch.getGoodsId(),
                    goods == null ? null : goods.getName(), batch.getBatchNo(),
                    batch.getExpiryDate() == null ? null : batch.getExpiryDate().format(DATE),
                    daysLeft, batch.getCurrentQty(), batch.getLocation(), batch.getStatus(),
                    goods == null ? null : UnitUtils.display(batch.getCurrentQty(), goods.getMainUnit(),
                            goods.getMinUnit(), goods.getConversionRate()));
        }).toList();

        LambdaQueryWrapper<OutboundRequest> pendingWrapper = new LambdaQueryWrapper<OutboundRequest>()
                .eq(OutboundRequest::getStatus, "PENDING")
                .orderByAsc(OutboundRequest::getCreatedAt)
                .last("LIMIT 100");
        if (!principal.isAdmin()) {
            pendingWrapper.eq(OutboundRequest::getRequesterId, principal.id());
        }
        List<OutboundRequest> pending = outboundRequestMapper.selectList(pendingWrapper);
        List<PendingTask> tasks = pending.stream().map(request -> new PendingTask(request.getId(),
                request.getRequestNo(), request.getGoodsName(), request.getRequesterName(),
                request.getStatus(), request.getApplyTime() == null ? null : request.getApplyTime().format(TIME),
                request.getTotalMainQty(), UnitUtils.display(request.getTotalMainQty(),
                goodsViews.get(request.getGoodsId()) == null ? null : goodsViews.get(request.getGoodsId()).mainUnit(),
                goodsViews.get(request.getGoodsId()) == null ? null : goodsViews.get(request.getGoodsId()).minUnit(),
                request.getConversionRate()))).toList();
        long unread = notificationMapper.unreadCount(principal.id());
        return new SnapshotResponse(SyncVersionService.format(version), LocalDateTime.now().format(TIME),
                departments, new ArrayList<>(goodsViews.values()), stockSummaries, batches, tasks, (int) unread,
                "v" + version + "-" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("HHmmss")));
    }

    @Transactional
    public Map<String, Object> upload(SnapshotUploadRequest request) {
        String clientId = request.clientId();
        String base = request.baseVersion();
        long current = syncVersionService.currentVersion();
        if (base == null || !base.equals(SyncVersionService.format(current))) {
            syncLogService.log(clientId, base, SyncVersionService.format(current), "UPLOAD", "CONFLICT",
                    "baseVersion 不一致");
            throw BizException.conflict("版本冲突，请先拉取最新快照",
                    Map.of("serverVersion", SyncVersionService.format(current),
                            "serverTime", LocalDateTime.now().format(TIME)));
        }
        Long serverGoodsCount = goodsMapper.selectCount(null);
        List<SnapshotGoods> goodsList = request.goods();
        if ((goodsList == null || goodsList.isEmpty()) && serverGoodsCount != null && serverGoodsCount > 0) {
            syncLogService.log(clientId, base, SyncVersionService.format(current), "UPLOAD", "REJECTED",
                    "拒绝空货物快照覆盖已有货物");
            throw BizException.conflict("空货物快照不能覆盖服务端已有货物数据",
                    Map.of("serverVersion", SyncVersionService.format(current), "goodsCount", serverGoodsCount));
        }
        int updated = 0;
        if (goodsList != null) {
            for (SnapshotGoods item : goodsList) {
                if (item.id() == null) {
                    throw BizException.badRequest("货物快照缺少 id");
                }
                Goods existing = goodsMapper.selectById(item.id());
                if (existing == null) {
                    throw BizException.conflict("快照中存在服务端不存在的货物：" + item.id(),
                            Map.of("serverVersion", SyncVersionService.format(current)));
                }
                if (item.updatedAt() == null) {
                    throw BizException.badRequest("货物快照缺少 updatedAt：" + item.id());
                }
                if (existing.getUpdatedAt() != null && item.updatedAt().isBefore(existing.getUpdatedAt())) {
                    syncLogService.log(clientId, base, SyncVersionService.format(current), "UPLOAD", "CONFLICT",
                            "旧数据回退：" + existing.getSku());
                    Map<String, Object> data = new LinkedHashMap<>();
                    data.put("serverVersion", SyncVersionService.format(current));
                    data.put("latest", goodsService.viewOf(existing));
                    throw BizException.conflict("旧数据不能覆盖服务端新数据，请刷新后重试", data);
                }
                if (item.departmentId() != null && departmentMapper.selectById(item.departmentId()) == null) {
                    throw BizException.unprocessable("快照货物关联的部门不存在：" + item.departmentId());
                }
                if (item.name() != null) {
                    existing.setName(item.name());
                }
                if (item.spec() != null) {
                    existing.setSpec(item.spec());
                }
                if (item.mainUnit() != null) {
                    existing.setMainUnit(item.mainUnit());
                }
                if (item.minUnit() != null) {
                    existing.setMinUnit(item.minUnit().isBlank() ? null : item.minUnit());
                }
                if (item.conversionRate() != null) {
                    if (item.conversionRate() < 1 || item.conversionRate() > 999999) {
                        throw BizException.unprocessable("换算率不合法：" + item.id());
                    }
                    existing.setConversionRate(item.conversionRate());
                }
                if (item.location() != null) {
                    existing.setLocation(item.location());
                }
                if (item.unitPrice() != null) {
                    if (item.unitPrice().signum() < 0) {
                        throw BizException.unprocessable("单价不能为负数：" + item.id());
                    }
                    existing.setUnitPrice(item.unitPrice().setScale(2, RoundingMode.HALF_UP));
                }
                if (item.supplier() != null) {
                    existing.setSupplier(item.supplier());
                }
                if (item.status() != null) {
                    String status = item.status().trim().toUpperCase();
                    if (!GOODS_STATUS.contains(status)) {
                        throw BizException.unprocessable("货物状态不合法：" + item.id());
                    }
                    existing.setStatus(status);
                }
                goodsMapper.updateById(existing);
                updated++;
            }
        }
        if (request.departments() != null) {
            for (SnapshotDepartment dept : request.departments()) {
                if (dept.id() == null) {
                    continue;
                }
                Department department = departmentMapper.selectById(dept.id());
                if (department != null) {
                    if (dept.name() != null && !dept.name().isBlank()) {
                        department.setName(dept.name().trim());
                    }
                    if (dept.status() != null && !dept.status().isBlank()) {
                        department.setStatus(dept.status().trim().toUpperCase());
                    }
                    departmentMapper.updateById(department);
                }
            }
        }
        long newVersion = syncVersionService.bump();
        syncLogService.log(clientId, base, SyncVersionService.format(newVersion), "UPLOAD", "SUCCESS",
                "更新货物 " + updated + " 条");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("version", SyncVersionService.format(newVersion));
        result.put("updated", updated);
        return result;
    }

    /**
     * 用于 409 响应中的最新数据摘要。
     */
    public Map<String, Object> latestSummary(Long goodsId) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("serverVersion", SyncVersionService.format(syncVersionService.currentVersion()));
        data.put("serverTime", LocalDateTime.now().format(TIME));
        Goods goods = goodsId == null ? null : goodsMapper.selectById(goodsId);
        if (goods != null) {
            data.put("latest", goodsService.viewOf(goods));
        }
        return data;
    }
}
