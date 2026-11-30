package com.inventory.job;

import com.inventory.batch.Batch;
import com.inventory.batch.BatchMapper;
import com.inventory.batch.BatchService;
import com.inventory.notification.NotificationMapper;
import com.inventory.notification.NotificationService;
import com.inventory.setting.SettingService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

@Slf4j
@Component
@RequiredArgsConstructor
public class ExpiryJob {

    private final BatchMapper batchMapper;
    private final NotificationMapper notificationMapper;
    private final NotificationService notificationService;
    private final SettingService settingService;
    private final SyncVersionService syncVersionService;

    @Scheduled(cron = "0 0 1 * * ?")
    @Transactional
    public void refreshExpiry() {
        int threshold = settingService.expiringDays();
        LocalDate today = LocalDate.now();
        List<Batch> batches = batchMapper.listExpiringOrExpired(today.plusDays(threshold));
        boolean changed = false;
        for (Batch batch : batches) {
            String status = BatchService.computeStatus(batch.getExpiryDate(), today, threshold);
            if (!status.equals(batch.getStatus())) {
                batch.setStatus(status);
                batchMapper.updateById(batch);
                changed = true;
            }
            if ("EXPIRING".equals(status)) {
                long count = notificationMapper.selectCount(new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<com.inventory.notification.Notification>()
                        .eq(com.inventory.notification.Notification::getType, "BATCH_EXPIRING")
                        .eq(com.inventory.notification.Notification::getBizId, batch.getId())
                        .ge(com.inventory.notification.Notification::getCreatedAt, today.atStartOfDay()));
                if (count == 0) {
                    notificationService.createForAdmins("BATCH_EXPIRING", "批次临期提醒",
                            "批次 " + batch.getBatchNo() + " 将于 " + batch.getExpiryDate()
                                    + " 到期，剩余库存 " + batch.getCurrentQty().toPlainString() + "，请及时处理。",
                            "BATCH", batch.getId());
                }
            } else if ("EXPIRED".equals(status)) {
                long count = notificationMapper.selectCount(new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<com.inventory.notification.Notification>()
                        .eq(com.inventory.notification.Notification::getType, "BATCH_EXPIRED")
                        .eq(com.inventory.notification.Notification::getBizId, batch.getId())
                        .ge(com.inventory.notification.Notification::getCreatedAt, today.atStartOfDay()));
                if (count == 0) {
                    notificationService.createForAdmins("BATCH_EXPIRED", "批次已过期",
                            "批次 " + batch.getBatchNo() + " 已于 " + batch.getExpiryDate()
                                    + " 过期，禁止出库，请及时报废或盘点处理。", "BATCH", batch.getId());
                }
            }
        }
        if (changed) {
            syncVersionService.bump();
        }
        log.info("Expiry job finished, checked {} batches", batches.size());
    }
}
