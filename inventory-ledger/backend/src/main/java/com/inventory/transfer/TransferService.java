package com.inventory.transfer;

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
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.setting.SettingService;
import com.inventory.stock.Stock;
import com.inventory.stock.StockService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
public class TransferService {

    private static final DateTimeFormatter NO_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final TransferOrderMapper transferOrderMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final StockService stockService;
    private final SettingService settingService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record TransferRequest(Long goodsId, String fromLocation, String toLocation, BigDecimal qty,
                                  String reason) {
    }

    public PageResult<TransferOrder> page(Long goodsId, long page, long size) {
        LambdaQueryWrapper<TransferOrder> wrapper = new LambdaQueryWrapper<>();
        if (goodsId != null) {
            wrapper.eq(TransferOrder::getGoodsId, goodsId);
        }
        wrapper.orderByDesc(TransferOrder::getCreatedAt);
        Page<TransferOrder> result = transferOrderMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> names = new LinkedHashMap<>();
        result.getRecords().forEach(order -> order.setGoodsName(names.computeIfAbsent(order.getGoodsId(), id -> {
            Goods goods = goodsMapper.selectById(id);
            return goods == null ? null : goods.getName();
        })));
        return new PageResult<>(result.getRecords(), result.getTotal(), result.getCurrent(), result.getSize());
    }

    @Transactional
    public TransferOrder create(TransferRequest request) {
        if (request.goodsId() == null) {
            throw BizException.badRequest("货物不能为空");
        }
        Goods goods = goodsMapper.selectForUpdate(request.goodsId());
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        String from = request.fromLocation() == null ? "" : request.fromLocation().trim();
        String to = request.toLocation() == null ? "" : request.toLocation().trim();
        if (from.isEmpty() || to.isEmpty()) {
            throw BizException.badRequest("原库位与目标库位不能为空");
        }
        if (from.equalsIgnoreCase(to)) {
            throw BizException.badRequest("原库位与目标库位不能相同");
        }
        BigDecimal qty = UnitUtils.scale(request.qty());
        if (qty.signum() <= 0) {
            throw BizException.badRequest("调拨数量必须大于 0");
        }
        Stock fromStock = stockService.lockStock(goods.getId(), from);
        if (fromStock == null || fromStock.getQty().compareTo(qty) < 0) {
            throw BizException.unprocessable("原库位 " + from + " 库存不足，无法调拨");
        }
        UserPrincipal principal = SecurityUtils.principal();
        TransferOrder order = new TransferOrder();
        order.setOrderNo("TR" + LocalDateTime.now().format(NO_FORMAT)
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000)));
        order.setGoodsId(goods.getId());
        order.setFromLocation(from);
        order.setToLocation(to);
        order.setQty(qty);
        order.setReason(request.reason());
        order.setOperatorId(principal.id());
        order.setOperatorName(principal.displayName());
        transferOrderMapper.insert(order);

        BigDecimal totalBefore = stockService.totalQty(goods.getId());
        List<Batch> batches = batchMapper.lockBatchesAtLocation(goods.getId(), from);
        BigDecimal batchTotal = batches.stream()
                .map(b -> b.getCurrentQty() == null ? BigDecimal.ZERO : b.getCurrentQty())
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (batchTotal.compareTo(qty) < 0) {
            throw BizException.unprocessable("原库位批次库存不足，无法调拨");
        }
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
            Batch target = batchMapper.findMergeCandidate(goods.getId(), batch.getBatchNo(), to,
                    batch.getExpiryDate());
            if (target != null) {
                target.setCurrentQty((target.getCurrentQty() == null ? BigDecimal.ZERO : target.getCurrentQty())
                        .add(take).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
                target.setInboundQty((target.getInboundQty() == null ? BigDecimal.ZERO : target.getInboundQty())
                        .add(take).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
                if (batchMapper.updateById(target) == 0) {
                    throw BizException.conflict("目标批次已被其他操作修改，请重试", null);
                }
            } else {
                Batch created = new Batch();
                created.setGoodsId(goods.getId());
                created.setBatchNo(batch.getBatchNo());
                created.setProductionDate(batch.getProductionDate());
                created.setExpiryDate(batch.getExpiryDate());
                created.setInboundQty(take);
                created.setCurrentQty(take);
                created.setLocation(to);
                created.setStatus(BatchService.computeStatus(batch.getExpiryDate(), LocalDate.now(),
                        settingService.expiringDays()));
                created.setVersion(0);
                batchMapper.insert(created);
            }
            remaining = remaining.subtract(take);
        }
        if (remaining.signum() > 0) {
            throw BizException.unprocessable("原库位批次库存不足，无法调拨");
        }
        stockService.adjustStock(goods.getId(), from, qty.negate());
        stockService.adjustStock(goods.getId(), to, qty);
        BigDecimal totalAfter = stockService.totalQty(goods.getId());
        stockService.recordFlow("TRANSFER", order.getId(), goods, totalBefore, totalAfter, BigDecimal.ZERO,
                null, to, "调拨 " + from + " → " + to + "，数量 " + UnitUtils.trim(qty) + " " + goods.getMainUnit()
                        + (request.reason() == null ? "" : "；原因：" + request.reason()));

        syncVersionService.bump();
        logService.record("TRANSFER", "TRANSFER", "调拨：" + goods.getName() + " " + from + " → " + to
                        + "，数量 " + qty.toPlainString() + " " + goods.getMainUnit(),
                "库位 " + from + "=" + fromStock.getQty().toPlainString(),
                "库位 " + from + "=" + (fromStock.getQty().subtract(qty)).toPlainString()
                        + "，库位 " + to + "增加 " + qty.toPlainString());
        order.setGoodsName(goods.getName());
        return order;
    }
}
