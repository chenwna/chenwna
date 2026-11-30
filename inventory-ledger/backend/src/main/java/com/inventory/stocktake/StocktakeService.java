package com.inventory.stocktake;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.batch.Batch;
import com.inventory.batch.BatchMapper;
import com.inventory.batch.BatchService;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.common.UnitUtils;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.log.OperationLogService;
import com.inventory.notification.NotificationService;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.setting.SettingService;
import com.inventory.stock.Stock;
import com.inventory.stock.StockService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class StocktakeService {

    private static final DateTimeFormatter NO_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final StocktakeOrderMapper stocktakeOrderMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final StockService stockService;
    private final SettingService settingService;
    private final NotificationService notificationService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record StocktakeRequest(String scopeType, Long goodsId, String location, String batchNo,
                                   BigDecimal actualQty, String reason) {
    }

    public PageResult<StocktakeOrder> page(Long goodsId, long page, long size) {
        LambdaQueryWrapper<StocktakeOrder> wrapper = new LambdaQueryWrapper<>();
        if (goodsId != null) {
            wrapper.eq(StocktakeOrder::getGoodsId, goodsId);
        }
        wrapper.orderByDesc(StocktakeOrder::getCreatedAt);
        Page<StocktakeOrder> result = stocktakeOrderMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> names = new LinkedHashMap<>();
        result.getRecords().forEach(order -> order.setGoodsName(names.computeIfAbsent(order.getGoodsId(), id -> {
            Goods goods = goodsMapper.selectById(id);
            return goods == null ? null : goods.getName();
        })));
        return new PageResult<>(result.getRecords(), result.getTotal(), result.getCurrent(), result.getSize());
    }

    @Transactional
    public StocktakeOrder create(StocktakeRequest request) {
        if (request.goodsId() == null) {
            throw BizException.badRequest("货物不能为空");
        }
        String scope = request.scopeType() == null ? "" : request.scopeType().trim().toUpperCase();
        if (!List.of("GOODS", "LOCATION", "BATCH").contains(scope)) {
            throw BizException.badRequest("盘点范围必须为 GOODS / LOCATION / BATCH");
        }
        BigDecimal actual = UnitUtils.scale(request.actualQty());
        if (actual.signum() < 0) {
            throw BizException.badRequest("实盘数量必须大于等于 0");
        }
        String reason = request.reason() == null ? "" : request.reason().trim();
        if (reason.isEmpty() || reason.length() > 200) {
            throw BizException.badRequest("差异原因必填，长度 1-200 字符");
        }
        Goods goods = goodsMapper.selectForUpdate(request.goodsId());
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        String location = StringUtils.hasText(request.location()) ? request.location().trim() : null;
        String batchNo = StringUtils.hasText(request.batchNo()) ? request.batchNo().trim() : null;
        BigDecimal book;
        Batch targetBatch = null;

        switch (scope) {
            case "GOODS" -> {
                book = stockService.totalQty(goods.getId());
                location = goods.getLocation();
            }
            case "LOCATION" -> {
                if (location == null) {
                    throw BizException.badRequest("按库位盘点时必须填写库位");
                }
                Stock stock = stockService.lockStock(goods.getId(), location);
                book = stock == null ? BigDecimal.ZERO.setScale(UnitUtils.SCALE) : stock.getQty();
            }
            case "BATCH" -> {
                if (batchNo == null) {
                    throw BizException.badRequest("按批次盘点时必须填写批次号");
                }
                List<Batch> batches = batchMapper.lockByBatchNo(goods.getId(), batchNo);
                if (batches.isEmpty()) {
                    throw BizException.notFound("批次不存在");
                }
                targetBatch = batches.get(0);
                book = targetBatch.getCurrentQty() == null
                        ? BigDecimal.ZERO.setScale(UnitUtils.SCALE) : targetBatch.getCurrentQty();
                location = targetBatch.getLocation();
            }
            default -> throw BizException.badRequest("不支持的盘点范围");
        }

        BigDecimal diff = actual.subtract(book).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
        UserPrincipal principal = SecurityUtils.principal();
        StocktakeOrder order = new StocktakeOrder();
        order.setOrderNo("ST" + LocalDateTime.now().format(NO_FORMAT)
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000)));
        order.setScopeType(scope);
        order.setScopeValue(scope.equals("BATCH") ? batchNo : (scope.equals("LOCATION") ? location : goods.getSku()));
        order.setGoodsId(goods.getId());
        order.setLocation(location);
        order.setBatchNo(batchNo);
        order.setBookQty(book);
        order.setActualQty(actual);
        order.setDiffQty(diff);
        order.setReason(reason);
        order.setOperatorId(principal.id());
        order.setOperatorName(principal.displayName());
        stocktakeOrderMapper.insert(order);

        if (diff.signum() != 0) {
            BigDecimal totalBefore = stockService.totalQty(goods.getId());
            if (targetBatch != null) {
                adjustSingleBatch(targetBatch, diff);
            } else if (diff.signum() < 0) {
                deductBatches(goods, diff.negate(), scope.equals("LOCATION") ? location : null);
            } else {
                increaseBatches(goods, diff, scope.equals("LOCATION") ? location : null, order.getOrderNo());
            }
            BigDecimal totalAfter = stockService.totalQty(goods.getId());
            stockService.recordFlow("STOCKTAKE", order.getId(), goods, totalBefore, totalAfter, diff,
                    batchNo, location, "盘点调整：" + reason + "（差异 " + UnitUtils.trim(diff) + "）");
            notificationService.createForAdmins("STOCKTAKE_DIFF", "盘点差异提醒",
                    "货物《" + goods.getName() + "》盘点差异 " + UnitUtils.trim(diff) + " " + goods.getMainUnit()
                            + "，原因：" + reason, "STOCKTAKE", order.getId());
        }

        syncVersionService.bump();
        logService.record("STOCKTAKE", "STOCKTAKE", "盘点：" + goods.getName() + "，范围 " + scope
                        + "，账面 " + book.toPlainString() + "，实盘 " + actual.toPlainString()
                        + "，差异 " + diff.toPlainString(),
                "库存=" + book.toPlainString(), "库存=" + actual.toPlainString());
        order.setGoodsName(goods.getName());
        return order;
    }

    private void adjustSingleBatch(Batch batch, BigDecimal diff) {
        BigDecimal next = (batch.getCurrentQty() == null ? BigDecimal.ZERO : batch.getCurrentQty())
                .add(diff).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
        if (next.signum() < 0) {
            throw BizException.unprocessable("实盘数量导致批次负库存，请检查");
        }
        batch.setCurrentQty(next);
        if (batchMapper.updateById(batch) == 0) {
            throw BizException.conflict("批次已被其他操作修改，请重试", null);
        }
        stockService.adjustStock(batch.getGoodsId(), batch.getLocation(), diff);
    }

    private void deductBatches(Goods goods, BigDecimal qty, String location) {
        List<Batch> batches = location == null
                ? batchMapper.lockAllPositiveBatches(goods.getId())
                : batchMapper.lockBatchesAtLocation(goods.getId(), location);
        BigDecimal remaining = qty;
        for (Batch batch : batches) {
            if (remaining.signum() <= 0) {
                break;
            }
            BigDecimal current = batch.getCurrentQty() == null ? BigDecimal.ZERO : batch.getCurrentQty();
            if (current.signum() <= 0) {
                continue;
            }
            BigDecimal take = current.min(remaining);
            batch.setCurrentQty(current.subtract(take).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
            if (batchMapper.updateById(batch) == 0) {
                throw BizException.conflict("批次已被其他操作修改，请重试", null);
            }
            stockService.adjustStock(goods.getId(), batch.getLocation(), take.negate());
            remaining = remaining.subtract(take);
        }
        if (remaining.signum() > 0) {
            throw BizException.unprocessable("盘亏数量超过批次库存，无法调整");
        }
    }

    private void increaseBatches(Goods goods, BigDecimal qty, String location, String orderNo) {
        List<Batch> batches = location == null
                ? batchMapper.lockAllPositiveBatches(goods.getId())
                : batchMapper.lockBatchesAtLocation(goods.getId(), location);
        if (!batches.isEmpty()) {
            Batch batch = batches.get(0);
            batch.setCurrentQty((batch.getCurrentQty() == null ? BigDecimal.ZERO : batch.getCurrentQty())
                    .add(qty).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
            if (batchMapper.updateById(batch) == 0) {
                throw BizException.conflict("批次已被其他操作修改，请重试", null);
            }
            stockService.adjustStock(goods.getId(), batch.getLocation(), qty);
            return;
        }
        String targetLocation = location == null ? goods.getLocation() : location;
        LocalDate today = LocalDate.now();
        LocalDate expiry = today.plusDays(goods.getShelfLifeDays() == null ? 365 : goods.getShelfLifeDays());
        Batch created = new Batch();
        created.setGoodsId(goods.getId());
        created.setBatchNo("ADJ-" + orderNo);
        created.setProductionDate(today);
        created.setExpiryDate(expiry);
        created.setInboundQty(qty);
        created.setCurrentQty(qty);
        created.setLocation(targetLocation);
        created.setStatus(BatchService.computeStatus(expiry, today, settingService.expiringDays()));
        created.setVersion(0);
        batchMapper.insert(created);
        stockService.adjustStock(goods.getId(), targetLocation, qty);
    }
}
