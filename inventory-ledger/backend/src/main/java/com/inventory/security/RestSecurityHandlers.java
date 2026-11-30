package com.inventory.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.inventory.common.ApiResponse;
import com.inventory.log.OperationLogService;
import com.inventory.security.UserPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Component
@RequiredArgsConstructor
public class RestSecurityHandlers implements AuthenticationEntryPoint, AccessDeniedHandler {

    private final ObjectMapper objectMapper;
    private final OperationLogService logService;

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response,
                         AuthenticationException authException) throws IOException {
        write(response, 401, "未登录或登录已过期");
    }

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response,
                       AccessDeniedException accessDeniedException) throws IOException {
        try {
            UserPrincipal principal = SecurityUtils.principalOrNull();
            logService.write(principal == null ? null : principal.id(),
                    principal == null ? "anonymous" : principal.displayName(),
                    principal == null ? null : principal.role(),
                    "PERMISSION_DENIED", "AUTH",
                    "拒绝访问 " + request.getMethod() + " " + request.getRequestURI(),
                    null, null, WebUtils.currentIp());
        } catch (Exception ignored) {
            // 审计写入失败不影响响应
        }
        write(response, 403, "无权限访问该资源");
    }

    private void write(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getWriter(), ApiResponse.error(status, message, null));
    }
}
