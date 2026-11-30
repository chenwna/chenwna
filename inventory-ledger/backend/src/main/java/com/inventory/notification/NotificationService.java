package com.inventory.notification;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.user.SysUser;
import com.inventory.user.SysUserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationMapper notificationMapper;
    private final SysUserMapper userMapper;
    private final SseService sseService;

    public Notification create(Long recipientId, String type, String title, String content,
                               String bizType, Long bizId) {
        Notification notification = new Notification();
        notification.setRecipientId(recipientId);
        notification.setType(type);
        notification.setTitle(title);
        notification.setContent(content);
        notification.setBizType(bizType);
        notification.setBizId(bizId);
        notificationMapper.insert(notification);
        pushAfterCommit(recipientId, notification);
        return notification;
    }

    public void createForAdmins(String type, String title, String content, String bizType, Long bizId) {
        List<SysUser> admins = userMapper.selectList(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getRole, "ADMIN").eq(SysUser::getStatus, "ACTIVE"));
        for (SysUser admin : admins) {
            create(admin.getId(), type, title, content, bizType, bizId);
        }
    }

    public PageResult<Notification> page(Long userId, boolean unreadOnly, long page, long size) {
        LambdaQueryWrapper<Notification> wrapper = new LambdaQueryWrapper<Notification>()
                .eq(Notification::getRecipientId, userId);
        if (unreadOnly) {
            wrapper.isNull(Notification::getReadAt);
        }
        wrapper.orderByDesc(Notification::getCreatedAt);
        Page<Notification> result = notificationMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        return new PageResult<>(result.getRecords(), result.getTotal(), result.getCurrent(), result.getSize());
    }

    public Notification get(Long userId, Long id) {
        Notification notification = notificationMapper.selectById(id);
        if (notification == null || !notification.getRecipientId().equals(userId)) {
            throw BizException.notFound("通知不存在");
        }
        return notification;
    }

    @Transactional
    public void markRead(Long userId, Long id) {
        Notification notification = get(userId, id);
        if (notification.getReadAt() == null) {
            notification.setReadAt(LocalDateTime.now());
            notificationMapper.updateById(notification);
        }
    }

    @Transactional
    public void readAll(Long userId) {
        Notification update = new Notification();
        update.setReadAt(LocalDateTime.now());
        notificationMapper.update(update, new LambdaQueryWrapper<Notification>()
                .eq(Notification::getRecipientId, userId).isNull(Notification::getReadAt));
    }

    public Map<String, Object> summary(Long userId) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("unread", notificationMapper.unreadCount(userId));
        return data;
    }

    private void pushAfterCommit(Long userId, Notification notification) {
        Runnable push = () -> sseService.push(userId, notification);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    push.run();
                }
            });
        } else {
            push.run();
        }
    }
}
