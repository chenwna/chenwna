package com.inventory.user;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.log.OperationLogService;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UserService {

    public static final String DEFAULT_PASSWORD = "123456";
    private static final Set<String> ROLES = Set.of("ADMIN", "STAFF");
    private static final Set<String> STATUSES = Set.of("ACTIVE", "DISABLED");

    private final SysUserMapper userMapper;
    private final DepartmentMapper departmentMapper;
    private final PasswordEncoder passwordEncoder;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record UserView(Long id, String username, String displayName, String role, Long departmentId,
                           String departmentName, String status, Boolean mustChangePassword,
                           java.time.LocalDateTime createdAt) {
    }

    public PageResult<UserView> page(String keyword, String role, long page, long size) {
        LambdaQueryWrapper<SysUser> wrapper = new LambdaQueryWrapper<>();
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(SysUser::getUsername, keyword.trim())
                    .or().like(SysUser::getDisplayName, keyword.trim()));
        }
        if (role != null && !role.isBlank()) {
            wrapper.eq(SysUser::getRole, role);
        }
        wrapper.orderByAsc(SysUser::getId);
        Page<SysUser> result = userMapper.selectPage(new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> departmentNames = departmentMapper.selectList(null).stream()
                .collect(Collectors.toMap(Department::getId, Department::getName, (a, b) -> a));
        List<UserView> views = result.getRecords().stream()
                .map(user -> toView(user, departmentNames))
                .toList();
        return new PageResult<>(views, result.getTotal(), result.getCurrent(), result.getSize());
    }

    public UserView toView(SysUser user) {
        String departmentName = null;
        if (user.getDepartmentId() != null) {
            Department department = departmentMapper.selectById(user.getDepartmentId());
            departmentName = department == null ? null : department.getName();
        }
        return new UserView(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole(),
                user.getDepartmentId(), departmentName, user.getStatus(), user.getMustChangePassword(),
                user.getCreatedAt());
    }

    private UserView toView(SysUser user, Map<Long, String> departmentNames) {
        String departmentName = user.getDepartmentId() == null ? null : departmentNames.get(user.getDepartmentId());
        return new UserView(user.getId(), user.getUsername(), user.getDisplayName(), user.getRole(),
                user.getDepartmentId(), departmentName, user.getStatus(), user.getMustChangePassword(),
                user.getCreatedAt());
    }

    @Transactional
    public SysUser create(String username, String displayName, String role, Long departmentId, String password) {
        String normalized = username == null ? "" : username.trim();
        if (!normalized.matches("[A-Za-z0-9_]{3,30}")) {
            throw BizException.badRequest("用户名需为 3-30 位字母、数字或下划线");
        }
        if (userMapper.findByUsername(normalized) != null) {
            throw BizException.conflict("用户名已存在", null);
        }
        String normalizedRole = normalizeRole(role);
        requireDepartment(departmentId);
        SysUser user = new SysUser();
        user.setUsername(normalized);
        user.setDisplayName(displayName == null || displayName.isBlank() ? normalized : displayName.trim());
        user.setRole(normalizedRole);
        user.setDepartmentId(departmentId);
        user.setStatus("ACTIVE");
        user.setFailedAttempts(0);
        user.setMustChangePassword(true);
        user.setPasswordHash(passwordEncoder.encode(password == null || password.isBlank() ? DEFAULT_PASSWORD : password));
        user.setVersion(0);
        userMapper.insert(user);
        syncVersionService.bump();
        logService.record("CREATE", "USER", "新增用户：" + normalized + "（" + normalizedRole + "）");
        return user;
    }

    @Transactional
    public SysUser update(Long id, String displayName, String role, Long departmentId, String status) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw BizException.notFound("用户不存在");
        }
        String before = "displayName=" + user.getDisplayName() + ", role=" + user.getRole()
                + ", departmentId=" + user.getDepartmentId() + ", status=" + user.getStatus();
        if (displayName != null && !displayName.isBlank()) {
            user.setDisplayName(displayName.trim());
        }
        if (role != null) {
            user.setRole(normalizeRole(role));
        }
        if (departmentId != null) {
            requireDepartment(departmentId);
            user.setDepartmentId(departmentId);
        }
        if (status != null) {
            String normalized = status.trim().toUpperCase();
            if (!STATUSES.contains(normalized)) {
                throw BizException.badRequest("用户状态必须为 ACTIVE 或 DISABLED");
            }
            user.setStatus(normalized);
        }
        userMapper.updateById(user);
        syncVersionService.bump();
        logService.record("UPDATE", "USER", "修改用户：" + user.getUsername(), before,
                "displayName=" + user.getDisplayName() + ", role=" + user.getRole()
                        + ", departmentId=" + user.getDepartmentId() + ", status=" + user.getStatus());
        return user;
    }

    @Transactional
    public void resetPassword(Long id) {
        SysUser user = userMapper.selectById(id);
        if (user == null) {
            throw BizException.notFound("用户不存在");
        }
        user.setPasswordHash(passwordEncoder.encode(DEFAULT_PASSWORD));
        user.setMustChangePassword(true);
        user.setFailedAttempts(0);
        user.setLockedUntil(null);
        userMapper.updateById(user);
        logService.record("RESET_PASSWORD", "USER", "重置用户密码：" + user.getUsername());
    }

    private String normalizeRole(String role) {
        String value = role == null ? "" : role.trim().toUpperCase();
        if (!ROLES.contains(value)) {
            throw BizException.badRequest("角色必须为 ADMIN 或 STAFF");
        }
        return value;
    }

    private void requireDepartment(Long departmentId) {
        if (departmentId == null) {
            return;
        }
        Department department = departmentMapper.selectById(departmentId);
        if (department == null) {
            throw BizException.unprocessable("部门不存在");
        }
    }
}
