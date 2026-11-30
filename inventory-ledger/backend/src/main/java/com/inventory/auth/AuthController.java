package com.inventory.auth;

import com.inventory.common.ApiResponse;
import com.inventory.log.OperationLogService;
import com.inventory.security.JwtAuthFilter;
import com.inventory.security.JwtService;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.security.WebUtils;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    public static final String CSRF_COOKIE = "XSRF-TOKEN";

    private final AuthService authService;
    private final JwtService jwtService;
    private final OperationLogService logService;

    @Value("${app.cookie.secure:false}")
    private boolean secureCookie;

    public record LoginRequest(@NotBlank(message = "用户名不能为空") String username,
                               @NotBlank(message = "密码不能为空") String password) {
    }

    public record ChangePasswordRequest(@NotBlank(message = "原密码不能为空") String oldPassword,
                                        @NotBlank(message = "新密码不能为空")
                                        @Size(min = 6, max = 32, message = "新密码长度需为 6-32 个字符")
                                        String newPassword) {
    }

    @PostMapping("/login")
    public ApiResponse<Map<String, Object>> login(@Valid @RequestBody LoginRequest request,
                                                  HttpServletResponse response) {
        AuthService.LoginResult result = authService.login(request.username(), request.password(), WebUtils.currentIp());
        addCookie(response, JwtAuthFilter.COOKIE_NAME, result.token(), true, jwtService.ttlSeconds());
        addCookie(response, CSRF_COOKIE, result.csrfToken(), false, jwtService.ttlSeconds());
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("user", result.user());
        data.put("csrfToken", result.csrfToken());
        return ApiResponse.ok(data);
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout(HttpServletResponse response) {
        if (SecurityUtils.principalOrNull() != null) {
            logService.record("LOGOUT", "AUTH", "退出登录");
        }
        addCookie(response, JwtAuthFilter.COOKIE_NAME, "", true, 0);
        addCookie(response, CSRF_COOKIE, "", false, 0);
        return ApiResponse.ok();
    }

    @GetMapping("/me")
    public ApiResponse<Map<String, Object>> me() {
        UserPrincipal principal = SecurityUtils.principal();
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("user", authService.me(principal));
        data.put("csrfToken", principal.csrf());
        return ApiResponse.ok(data);
    }

    @PostMapping("/change-password")
    public ApiResponse<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(SecurityUtils.userId(), request.oldPassword(), request.newPassword());
        return ApiResponse.ok();
    }

    private void addCookie(HttpServletResponse response, String name, String value, boolean httpOnly, long maxAge) {
        ResponseCookie cookie = ResponseCookie.from(name, value)
                .httpOnly(httpOnly)
                .secure(secureCookie)
                .path("/")
                .maxAge(maxAge)
                .sameSite("Lax")
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }
}
