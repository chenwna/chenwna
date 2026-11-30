package com.inventory.department;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.inventory.common.BizException;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.log.OperationLogService;
import com.inventory.security.SecurityUtils;
import com.inventory.sync.SyncVersionService;
import com.inventory.user.SysUser;
import com.inventory.user.SysUserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class DepartmentService {

    private static final Set<String> STATUSES = Set.of("ACTIVE", "DISABLED");

    private final DepartmentMapper departmentMapper;
    private final GoodsMapper goodsMapper;
    private final SysUserMapper sysUserMapper;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public List<Department> list(boolean includeDisabled) {
        LambdaQueryWrapper<Department> wrapper = new LambdaQueryWrapper<>();
        if (!includeDisabled) {
            wrapper.eq(Department::getStatus, "ACTIVE");
        }
        wrapper.orderByAsc(Department::getId);
        return departmentMapper.selectList(wrapper);
    }

    @Transactional
    public Department create(String name, String status) {
        String normalized = normalizeName(name);
        Long duplicated = departmentMapper.selectCount(new LambdaQueryWrapper<Department>()
                .eq(Department::getName, normalized));
        if (duplicated != null && duplicated > 0) {
            throw BizException.conflict("部门名称已存在", null);
        }
        Department department = new Department();
        department.setName(normalized);
        department.setStatus(normalizeStatus(status));
        department.setVersion(0);
        departmentMapper.insert(department);
        syncVersionService.bump();
        logService.record("CREATE", "DEPARTMENT", "新增部门：" + normalized);
        return department;
    }

    @Transactional
    public Department update(Long id, String name, String status) {
        Department department = departmentMapper.selectById(id);
        if (department == null) {
            throw BizException.notFound("部门不存在");
        }
        String before = "name=" + department.getName() + ", status=" + department.getStatus();
        if (name != null) {
            String normalized = normalizeName(name);
            Long duplicated = departmentMapper.selectCount(new LambdaQueryWrapper<Department>()
                    .eq(Department::getName, normalized)
                    .ne(Department::getId, id));
            if (duplicated != null && duplicated > 0) {
                throw BizException.conflict("部门名称已存在", null);
            }
            department.setName(normalized);
        }
        if (status != null) {
            department.setStatus(normalizeStatus(status));
        }
        departmentMapper.updateById(department);
        syncVersionService.bump();
        logService.record("UPDATE", "DEPARTMENT", "修改部门：" + department.getName(), before,
                "name=" + department.getName() + ", status=" + department.getStatus());
        return department;
    }

    @Transactional
    public void delete(Long id) {
        Department department = departmentMapper.selectById(id);
        if (department == null) {
            throw BizException.notFound("部门不存在");
        }
        if (!SecurityUtils.isAdmin()) {
            throw BizException.forbidden("仅管理员可删除部门");
        }
        Long goodsCount = goodsMapper.selectCount(new LambdaQueryWrapper<Goods>()
                .eq(Goods::getDepartmentId, id));
        Long userCount = sysUserMapper.selectCount(new LambdaQueryWrapper<SysUser>()
                .eq(SysUser::getDepartmentId, id));
        if ((goodsCount != null && goodsCount > 0) || (userCount != null && userCount > 0)) {
            throw BizException.unprocessable("该部门已被货物或用户引用，无法删除，请先改为停用");
        }
        departmentMapper.deleteById(id);
        syncVersionService.bump();
        logService.record("DELETE", "DEPARTMENT", "删除部门：" + department.getName(),
                "name=" + department.getName(), null);
    }

    public String nameOf(Long id) {
        if (id == null) {
            return null;
        }
        Department department = departmentMapper.selectById(id);
        return department == null ? null : department.getName();
    }

    public Department require(Long id) {
        Department department = departmentMapper.selectById(id);
        if (department == null) {
            throw BizException.unprocessable("部门不存在");
        }
        return department;
    }

    private String normalizeName(String name) {
        if (name == null || name.trim().length() < 2 || name.trim().length() > 50) {
            throw BizException.badRequest("部门名称长度需为 2-50 个字符");
        }
        return name.trim();
    }

    private String normalizeStatus(String status) {
        String value = status == null ? "ACTIVE" : status.trim().toUpperCase();
        if (!STATUSES.contains(value)) {
            throw BizException.badRequest("部门状态必须为 ACTIVE 或 DISABLED");
        }
        return value;
    }
}
