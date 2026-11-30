package com.inventory.inbound;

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
public class InboundService {

    private static final DateTimeFormatter NO_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final InboundOrderMapper inboundOrderMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final BatchService batchService;
    private final StockService stockService;
    private final SettingService settingService;
    private final NotificationService notificationService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record InboundRequest(Long goodsId, String supplier, BigDecimal qty, String location,
                                 LocalDate productionDate, LocalDate expiryDate, String batchNo,
                                 BigDecimal unitPrice, String reason) {
    }

    public PageResult<InboundOrder> page(Long goodsId, long page, long size) {
        LambdaQueryWrapper<InboundOrder> wrapper = new LambdaQueryWrapper<>();
        if (goodsId != null) {
            wrapper.eq(InboundOrder::getGoodsId, goodsId);
        }
        wrapper.orderByDesc(InboundOrder::getCreatedAt);
        Page<InboundOrder> result = inboundOrderMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> names = new LinkedHashMap<>();
        result.getRecords().forEach(order -> {
            String name = names.computeIfAbsent(order.getGoodsId(), id -> {
                Goods goods = goodsMapper.selectById(id);
                return goods == null ? null : goods.getName();
            });
            order.setGoodsName(name);
        });
        return new PageResult<>(result.getRecords(), result.getTotal(), result.getCurrent(), result.getSize());
    }

    @Transactional
    public InboundOrder create(InboundRequest request) {
        if (request.goodsId() == null) {
            throw BizException.badRequest("货物不能为空");
        }
        Goods goods = goodsMapper.selectForUpdate(request.goodsId());
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        BigDecimal qty = UnitUtils.scale(request.qty());
        if (qty.signum() <= 0) {
            throw BizException.badRequest("入库数量必须大于 0");
        }
        if (request.productionDate() == null || request.expiryDate() == null) {
            throw BizException.badRequest("生产日期与到期日期不能为空");
        }
        if (!request.expiryDate().isAfter(request.productionDate())) {
            throw BizException.badRequest("到期日期必须晚于生产日期");
        }
        String batchNo = StringUtils.hasText(request.batchNo()) ? request.batchNo().trim() : null;
        if (batchNo == null || batchNo.length() > 64) {
            throw BizException.badRequest("批次号不能为空且长度不超过 64 个字符");
        }
        String location = StringUtils.hasText(request.location()) ? request.location().trim() : goods.getLocation();
        if (location.length() > 100) {
            throw BizException.badRequest("存放位置长度不超过 100 个字符");
        }
        BigDecimal unitPrice = request.unitPrice() == null ? goods.getUnitPrice() : request.unitPrice();
        if (unitPrice.signum() < 0 || unitPrice.scale() > 2) {
            throw BizException.badRequest("单价必须大于等于 0 且最多 2 位小数");
        }
        String supplier = StringUtils.hasText(request.supplier()) ? request.supplier().trim() : goods.getSupplier();
        UserPrincipal principal = SecurityUtils.principal();

        InboundOrder order = new InboundOrder();
        order.setOrderNo("IN" + LocalDateTime.now().format(NO_FORMAT)
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000)));
        order.setGoodsId(goods.getId());
        order.setSupplier(supplier);
        order.setQty(qty);
        order.setMainUnit(goods.getMainUnit());
        order.setLocation(location);
        order.setProductionDate(request.productionDate());
        order.setExpiryDate(request.expiryDate());
        order.setBatchNo(batchNo);
        order.setUnitPrice(unitPrice.setScale(2, RoundingMode.HALF_UP));
        order.setReason(request.reason());
        order.setOperatorId(principal.id());
        order.setOperatorName(principal.displayName());
        inboundOrderMapper.insert(order);

        int threshold = settingService.expiringDays();
        String status = BatchService.computeStatus(request.expiryDate(), LocalDate.now(), threshold);
        Batch batch = new Batch();
        batch.setGoodsId(goods.getId());
        batch.setBatchNo(batchNo);
        batch.setProductionDate(request.productionDate());
        batch.setExpiryDate(request.expiryDate());
        batch.setInboundQty(qty);
        batch.setCurrentQty(qty);
        batch.setLocation(location);
        batch.setStatus(status);
        batch.setVersion(0);
        batchMapper.insert(batch);

        BigDecimal before = stockService.totalQty(goods.getId());
        stockService.adjustStock(goods.getId(), location, qty);
        BigDecimal after = before.add(qty).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
        stockService.recordFlow("INBOUND", order.getId(), goods, before, after, qty, batchNo, location,
                request.reason() == null || request.reason().isBlank() ? "采购入库" : request.reason());

        if ("EXPIRING".equals(status)) {
            notificationService.createForAdmins("BATCH_EXPIRING", "批次临期提醒",
                    "货物《" + goods.getName() + "》批次 " + batchNo + " 将于 " + request.expiryDate()
                            + " 到期，请及时处理。", "BATCH", batch.getId());
        } else if ("EXPIRED".equals(status)) {
            notificationService.createForAdmins("BATCH_EXPIRED", "批次已过期",
                    "货物《" + goods.getName() + "》批次 " + batchNo + " 已过期，禁止出库。",
                    "BATCH", batch.getId());
        }

        syncVersionService.bump();
        logService.record("INBOUND", "INBOUND", "入库：" + goods.getName() + "，数量 " + qty.toPlainString()
                        + " " + goods.getMainUnit() + "，批次 " + batchNo,
                "库存=" + before.toPlainString(), "库存=" + after.toPlainString());
        order.setGoodsName(goods.getName());
        return order;
    }
}
