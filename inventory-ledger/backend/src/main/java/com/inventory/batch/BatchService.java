package com.inventory.batch;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.common.UnitUtils;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.log.OperationLogService;
import com.inventory.notification.NotificationService;
import com.inventory.setting.SettingService;
import com.inventory.stock.StockService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class BatchService {

    private final BatchMapper batchMapper;
    private final GoodsMapper goodsMapper;
    private final StockService stockService;
    private final SettingService settingService;
    private final NotificationService notificationService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record BatchView(Long id, Long goodsId, String goodsName, String batchNo, LocalDate productionDate,
                            LocalDate expiryDate, BigDecimal inboundQty, BigDecimal currentQty,
                            String location, String status, int daysLeft, String displayQty,
                            String mainUnit, String minUnit, Integer conversionRate) {
    }

    public static String computeStatus(LocalDate expiry, LocalDate today, int threshold) {
        if (expiry == null) {
            return "NORMAL";
        }
        if (!expiry.isAfter(today)) {
            return "EXPIRED";
        }
        if (!expiry.isAfter(today.plusDays(threshold))) {
            return "EXPIRING";
        }
        return "NORMAL";
    }

    public PageResult<BatchView> page(Long goodsId, String status, String keyword, boolean expiringOnly,
                                      long page, long size) {
        LambdaQueryWrapper<Batch> wrapper = new LambdaQueryWrapper<>();
        if (goodsId != null) {
            wrapper.eq(Batch::getGoodsId, goodsId);
        }
        if (StringUtils.hasText(status)) {
            wrapper.eq(Batch::getStatus, status.trim().toUpperCase());
        }
        if (StringUtils.hasText(keyword)) {
            wrapper.like(Batch::getBatchNo, keyword.trim());
        }
        if (expiringOnly) {
            wrapper.in(Batch::getStatus, List.of("EXPIRING", "EXPIRED"));
        }
        wrapper.orderByAsc(Batch::getExpiryDate).orderByAsc(Batch::getId);
        Page<Batch> result = batchMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(200, Math.max(1, size))), wrapper);
        Map<Long, Goods> goodsMap = new LinkedHashMap<>();
        List<BatchView> views = result.getRecords().stream().map(batch -> {
            Goods goods = goodsMap.computeIfAbsent(batch.getGoodsId(), goodsMapper::selectById);
            return toView(batch, goods);
        }).toList();
        return new PageResult<>(views, result.getTotal(), result.getCurrent(), result.getSize());
    }

    public List<BatchView> expiring() {
        int threshold = settingService.expiringDays();
        LocalDate today = LocalDate.now();
        List<Batch> batches = batchMapper.selectList(new LambdaQueryWrapper<Batch>()
                .gt(Batch::getCurrentQty, BigDecimal.ZERO)
                .le(Batch::getExpiryDate, today.plusDays(threshold))
                .notIn(Batch::getStatus, List.of("SCRAPPED", "VOID"))
                .orderByAsc(Batch::getExpiryDate));
        return batches.stream().map(batch -> toView(batch, goodsMapper.selectById(batch.getGoodsId()))).toList();
    }

    @Transactional
    public void patch(Long id, String action, String reason) {
        Batch batch = batchMapper.selectForUpdate(id);
        if (batch == null) {
            throw BizException.notFound("批次不存在");
        }
        String normalized = action == null ? "" : action.trim().toUpperCase();
        Goods goods = goodsMapper.selectForUpdate(batch.getGoodsId());
        if (goods == null) {
            throw BizException.notFound("货物不存在");
        }
        BigDecimal qty = batch.getCurrentQty() == null ? BigDecimal.ZERO : batch.getCurrentQty();
        if ("SCRAP".equals(normalized)) {
            if (qty.signum() <= 0) {
                throw BizException.unprocessable("该批次没有可报废库存");
            }
            if (!"EXPIRED".equals(batch.getStatus()) && !"EXPIRING".equals(batch.getStatus())) {
                throw BizException.unprocessable("仅临期或过期批次允许报废");
            }
            BigDecimal before = stockService.totalQty(goods.getId());
            stockService.adjustStock(goods.getId(), batch.getLocation(), qty.negate());
            batch.setCurrentQty(BigDecimal.ZERO.setScale(UnitUtils.SCALE));
            batch.setStatus("SCRAPPED");
            batchMapper.updateById(batch);
            BigDecimal after = stockService.totalQty(goods.getId());
            stockService.recordFlow("SCRAP", id, goods, before, after, qty.negate(), batch.getBatchNo(),
                    batch.getLocation(), reason == null ? "过期批次报废" : reason);
            syncVersionService.bump();
            logService.record("SCRAP", "BATCH", "报废批次：" + batch.getBatchNo() + "，数量 " + qty.toPlainString(),
                    "status=" + "EXPIRING/EXPIRED", "status=SCRAPPED");
            return;
        }
        if ("VOID".equals(normalized)) {
            if (qty.signum() > 0) {
                throw BizException.unprocessable("批次仍有库存，不能作废；请先报废或盘点调整");
            }
            batch.setStatus("VOID");
            batchMapper.updateById(batch);
            syncVersionService.bump();
            logService.record("VOID", "BATCH", "作废批次：" + batch.getBatchNo(), null, "status=VOID");
            return;
        }
        if ("TRANSFER".equals(normalized)) {
            throw BizException.badRequest("批次转库请使用调拨接口");
        }
        throw BizException.badRequest("不支持的批次操作：" + action);
    }

    public BatchView toView(Batch batch, Goods goods) {
        LocalDate today = LocalDate.now();
        long daysLeft = batch.getExpiryDate() == null ? 0 : ChronoUnit.DAYS.between(today, batch.getExpiryDate());
        return new BatchView(batch.getId(), batch.getGoodsId(), goods == null ? null : goods.getName(),
                batch.getBatchNo(), batch.getProductionDate(), batch.getExpiryDate(), batch.getInboundQty(),
                batch.getCurrentQty(), batch.getLocation(), batch.getStatus(), (int) daysLeft,
                goods == null ? null : UnitUtils.display(batch.getCurrentQty(), goods.getMainUnit(),
                        goods.getMinUnit(), goods.getConversionRate()),
                goods == null ? null : goods.getMainUnit(), goods == null ? null : goods.getMinUnit(),
                goods == null ? null : goods.getConversionRate());
    }

    public Batch require(Long id) {
        Batch batch = batchMapper.selectById(id);
        if (batch == null) {
            throw BizException.notFound("批次不存在");
        }
        return batch;
    }
}
