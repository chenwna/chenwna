package com.inventory.auth;

import com.inventory.log.OperationLogService;
import com.inventory.user.SysUser;
import com.inventory.user.SysUserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

/**
 * 登录失败计数必须独立事务提交，否则登录抛错会回滚计数，导致永远无法锁定。
 */
@Service
@RequiredArgsConstructor
public class LoginAttemptService {

    private final SysUserMapper userMapper;
    private final OperationLogService logService;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int recordPasswordFailure(Long userId, String ip) {
        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            return 0;
        }
        int attempts = (user.getFailedAttempts() == null ? 0 : user.getFailedAttempts()) + 1;
        user.setFailedAttempts(Math.min(attempts, 5));
        if (attempts >= 5) {
            user.setLockedUntil(LocalDateTime.now().plusMinutes(15));
        }
        userMapper.updateById(user);
        logService.write(userId, user.getUsername(), user.getRole(), "LOGIN_FAIL", "AUTH",
                "登录失败：密码错误（第 " + attempts + " 次）", null, null, ip);
        return attempts;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void logFailure(Long userId, String username, String role, String action, String message, String ip) {
        logService.write(userId, username, role, action, "AUTH", message, null, null, ip);
    }
}
