package com.inventory.department;

import com.inventory.common.ApiResponse;
import com.inventory.security.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/departments")
@RequiredArgsConstructor
public class DepartmentController {

    private final DepartmentService departmentService;

    public record DepartmentRequest(@NotBlank(message = "部门名称不能为空")
                                    @Size(min = 2, max = 50, message = "部门名称长度需为 2-50 个字符")
                                    String name,
                                    String status) {
    }

    @GetMapping
    public ApiResponse<List<Department>> list(@RequestParam(value = "all", defaultValue = "false") boolean all) {
        boolean includeDisabled = all && SecurityUtils.isAdmin();
        return ApiResponse.ok(departmentService.list(includeDisabled));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Department> create(@Valid @RequestBody DepartmentRequest request) {
        return ApiResponse.ok(departmentService.create(request.name(), request.status()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Department> update(@PathVariable Long id,
                                          @RequestBody DepartmentRequest request) {
        return ApiResponse.ok(departmentService.update(id, request.name(), request.status()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        departmentService.delete(id);
        return ApiResponse.ok();
    }
}
