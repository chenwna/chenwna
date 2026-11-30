package com.inventory.auth;

import com.inventory.common.BizException;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.log.OperationLogService;
import com.inventory.security.JwtService;
import com.inventory.security.UserPrincipal;
import com.inventory.user.SysUser;
import com.inventory.user.SysUserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final SysUserMapper userMapper;
    private final DepartmentMapper departmentMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final OperationLogService logService;
    private final LoginAttemptService loginAttemptService;

    public record UserView(Long id, String username, String displayName, String role, Long departmentId,
                           String departmentName, Boolean mustChangePassword) {
    }

    public record LoginResult(String token, String csrfToken, UserView user) {
    }

    @Transactional
    public LoginResult login(String username, String password, String ip) {
        String normalized = username == null ? "" : username.trim();
        SysUser user = userMapper.findByUsername(normalized);
        if (user == null) {
            loginAttemptService.logFailure(null, normalized, null, "LOGIN_FAIL", "登录失败：用户不存在", ip);
            throw BizException.unauthorized("用户名或密码错误");
        }
        if (!"ACTIVE".equals(user.getStatus())) {
            loginAttemptService.logFailure(user.getId(), user.getUsername(), user.getRole(), "LOGIN_FAIL",
                    "登录失败：账号已停用", ip);
            throw BizException.forbidden("账号已被停用，请联系管理员");
        }
        LocalDateTime now = LocalDateTime.now();
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            long minutes = Math.max(1, Duration.between(now, user.getLockedUntil()).toMinutes() + 1);
            loginAttemptService.logFailure(user.getId(), user.getUsername(), user.getRole(), "LOGIN_LOCKED",
                    "登录被拒绝：账号锁定中", ip);
            throw new BizException(HttpStatus.LOCKED,
                    "登录失败次数过多，账号已锁定，请 " + minutes + " 分钟后重试");
        }
        if (!passwordEncoder.matches(password == null ? "" : password, user.getPasswordHash())) {
            int attempts = loginAttemptService.recordPasswordFailure(user.getId(), ip);
            if (attempts >= 5) {
                throw new BizException(HttpStatus.LOCKED,
                        "登录失败次数过多，账号已锁定 15 分钟");
            }
            throw BizException.unauthorized("用户名或密码错误，还可尝试 " + (5 - attempts) + " 次");
        }
        user.setFailedAttempts(0);
        user.setLockedUntil(null);
        userMapper.updateById(user);

        String csrf = UUID.randomUUID().toString();
        UserPrincipal principal = new UserPrincipal(user.getId(), user.getUsername(), user.getDisplayName(),
                user.getRole(), user.getDepartmentId(), csrf);
        String token = jwtService.generate(principal);
        logService.write(user.getId(), user.getUsername(), user.getRole(), "LOGIN_SUCCESS", "AUTH",
                "登录成功", null, null, ip);
        return new LoginResult(token, csrf, toView(user));
    }

    public UserView me(UserPrincipal principal) {
        SysUser user = userMapper.selectById(principal.id());
        if (user == null || !"ACTIVE".equals(user.getStatus())) {
            throw BizException.unauthorized("登录状态已失效，请重新登录");
        }
        return toView(user);
    }

    @Transactional
    public void changePassword(Long userId, String oldPassword, String newPassword) {
        SysUser user = userMapper.selectById(userId);
        if (user == null) {
            throw BizException.notFound("用户不存在");
        }
        if (!passwordEncoder.matches(oldPassword == null ? "" : oldPassword, user.getPasswordHash())) {
            throw BizException.badRequest("原密码不正确");
        }
        if (newPassword == null || newPassword.length() < 6 || newPassword.length() > 32) {
            throw BizException.badRequest("新密码长度需为 6-32 个字符");
        }
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw BizException.badRequest("新密码不能与原密码相同");
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setMustChangePassword(false);
        userMapper.updateById(user);
        logService.record("CHANGE_PASSWORD", "AUTH", "修改本人密码");
    }

    private UserView toView(SysUser user) {
        String departmentName = null;
        if (user.getDepartmentId() != null) {
            Department department = departmentMapper.selectById(user.getDepartmentId());
            departmentName = department == null ? null : department.getName();
        }
        return new UserView(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole(),
                user.getDepartmentId(), departmentName, user.getMustChangePassword());
    }
}
