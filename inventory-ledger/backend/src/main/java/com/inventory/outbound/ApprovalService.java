package com.inventory.outbound;

import com.inventory.batch.Batch;
import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.common.UnitUtils;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.log.OperationLogService;
import com.inventory.notification.NotificationService;
import com.inventory.stock.StockService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;

@Service
@RequiredArgsConstructor
public class ApprovalService {

    private final OutboundRequestMapper requestMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final StockService stockService;
    private final OutboundFailureRecorder failureRecorder;
    private final NotificationService notificationService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    @Transactional
    public OutboundRequest approve(Long id) {
        OutboundRequest request = requestMapper.selectForUpdate(id);
        if (request == null) {
            throw BizException.notFound("出库申请不存在");
        }
        if (!"PENDING".equals(request.getStatus())) {
            throw BizException.unprocessable("仅待审核申请可以审核");
        }
        Goods goods = goodsMapper.selectForUpdate(request.getGoodsId());
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        if (!"IN_STOCK".equals(goods.getStatus())) {
            throw BizException.unprocessable("货物当前状态不可出库，审核被阻止");
        }
        List<Batch> batches = batchMapper.lockAvailableBatches(goods.getId(), LocalDate.now());
        BigDecimal available = batches.stream()
                .map(batch -> batch.getCurrentQty() == null ? BigDecimal.ZERO : batch.getCurrentQty())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
        BigDecimal requested = request.getTotalMainQty();
        if (available.compareTo(requested) < 0) {
            BigDecimal shortage = requested.subtract(available);
            String message = "库存不足，" + UnitUtils.shortage(shortage, goods.getMainUnit(),
                    goods.getMinUnit(), goods.getConversionRate());
            failureRecorder.recordInsufficient(request, goods, shortage, message);
            throw BizException.unprocessable(message);
        }

        BigDecimal running = stockService.totalQty(goods.getId());
        BigDecimal remaining = requested;
        StringBuilder batchDetail = new StringBuilder();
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
            int updated = batchMapper.updateById(batch);
            if (updated == 0) {
                throw BizException.conflict("批次已被其他操作修改，请重试", null);
            }
            stockService.adjustStock(goods.getId(), batch.getLocation(), take.negate());
            BigDecimal before = running;
            running = running.subtract(take).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
            stockService.recordFlow("OUTBOUND", request.getId(), goods, before, running, take.negate(),
                    batch.getBatchNo(), batch.getLocation(),
                    "出库审核通过，申请单 " + request.getRequestNo());
            if (batchDetail.length() > 0) {
                batchDetail.append("；");
            }
            batchDetail.append(batch.getBatchNo()).append(" -").append(UnitUtils.trim(take))
                    .append(" @").append(batch.getLocation());
            remaining = remaining.subtract(take);
        }
        if (remaining.signum() > 0) {
            throw BizException.unprocessable("可用批次库存不足，审核失败");
        }

        request.setStatus("APPROVED");
        int updated = requestMapper.updateById(request);
        if (updated == 0) {
            throw BizException.conflict("申请单已被其他操作修改，请重试", null);
        }
        syncVersionService.bump();
        notificationService.create(request.getRequesterId(), "OUTBOUND_APPROVED", "出库审核通过",
                "您的出库申请 " + request.getRequestNo() + " 已批准，出库数量 "
                        + UnitUtils.display(requested, goods.getMainUnit(), goods.getMinUnit(),
                        goods.getConversionRate()) + "。", "OUTBOUND", request.getId());
        logService.record("APPROVE", "OUTBOUND",
                "审核通过：" + request.getRequestNo() + "，货物 " + goods.getName() + "，批次扣减 " + batchDetail,
                "库存=" + stockService.totalQty(goods.getId()).add(requested).toPlainString(),
                "库存=" + stockService.totalQty(goods.getId()).toPlainString());
        return request;
    }

    @Transactional
    public OutboundRequest reject(Long id, String reason) {
        if (reason == null || reason.trim().isEmpty() || reason.trim().length() > 200) {
            throw BizException.badRequest("驳回原因必填，长度 1-200 字符");
        }
        OutboundRequest request = requestMapper.selectForUpdate(id);
        if (request == null) {
            throw BizException.notFound("出库申请不存在");
        }
        if (!"PENDING".equals(request.getStatus())) {
            throw BizException.unprocessable("仅待审核申请可以驳回");
        }
        request.setStatus("REJECTED");
        request.setRejectReason(reason.trim());
        int updated = requestMapper.updateById(request);
        if (updated == 0) {
            throw BizException.conflict("申请单已被其他操作修改，请重试", null);
        }
        syncVersionService.bump();
        notificationService.create(request.getRequesterId(), "OUTBOUND_REJECTED", "出库审核驳回",
                "您的出库申请 " + request.getRequestNo() + " 被驳回：" + reason.trim(),
                "OUTBOUND", request.getId());
        logService.record("REJECT", "OUTBOUND", "审核驳回：" + request.getRequestNo() + "，原因：" + reason.trim());
        return request;
    }
}
