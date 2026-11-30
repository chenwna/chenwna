package com.inventory.user;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class UserController {

    private final UserService userService;

    public record UserCreateRequest(@NotBlank(message = "用户名不能为空") String username,
                                    String displayName,
                                    @NotBlank(message = "角色不能为空") String role,
                                    Long departmentId,
                                    String password) {
    }

    public record UserUpdateRequest(String displayName, String role, Long departmentId, String status) {
    }

    @GetMapping
    public ApiResponse<PageResult<UserService.UserView>> page(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(userService.page(keyword, role, page, size));
    }

    @PostMapping
    public ApiResponse<Map<String, Object>> create(@Valid @RequestBody UserCreateRequest request) {
        SysUser user = userService.create(request.username(), request.displayName(), request.role(),
                request.departmentId(), request.password());
        return ApiResponse.ok(Map.of("id", user.getId(), "username", user.getUsername()));
    }

    @PatchMapping("/{id}")
    public ApiResponse<Map<String, Object>> update(@PathVariable Long id,
                                                   @RequestBody UserUpdateRequest request) {
        SysUser user = userService.update(id, request.displayName(), request.role(),
                request.departmentId(), request.status());
        return ApiResponse.ok(Map.of("id", user.getId(), "username", user.getUsername()));
    }

    @PostMapping("/{id}/reset-password")
    public ApiResponse<Void> resetPassword(@PathVariable Long id) {
        userService.resetPassword(id);
        return ApiResponse.ok();
    }
}
