package com.inventory.outbound;

import com.inventory.common.UnitUtils;
import com.inventory.goods.Goods;
import com.inventory.log.OperationLogService;
import com.inventory.notification.NotificationService;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.security.WebUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

/**
 * 审核失败记录必须在独立事务中提交，避免随主事务回滚。
 */
@Service
@RequiredArgsConstructor
public class OutboundFailureRecorder {

    private final OperationLogService logService;
    private final NotificationService notificationService;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordInsufficient(OutboundRequest request, Goods goods, BigDecimal shortage, String message) {
        UserPrincipal principal = SecurityUtils.principalOrNull();
        logService.write(principal == null ? null : principal.id(),
                principal == null ? "system" : principal.displayName(),
                principal == null ? null : principal.role(),
                "APPROVE_FAIL", "OUTBOUND",
                "审核失败：" + request.getRequestNo() + "；" + message,
                "申请数量=" + request.getTotalMainQty().toPlainString(),
                "可用库存不足，缺口=" + shortage.toPlainString(),
                WebUtils.currentIp());
        notificationService.create(request.getRequesterId(), "STOCK_INSUFFICIENT", "库存不足提醒",
                "您的出库申请 " + request.getRequestNo() + " 审核未通过：" + message, "OUTBOUND", request.getId());
        notificationService.createForAdmins("STOCK_INSUFFICIENT", "库存不足提醒",
                "出库申请 " + request.getRequestNo() + " 库存不足：" + message, "OUTBOUND", request.getId());
    }
}
