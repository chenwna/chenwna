package com.inventory.sync;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.inventory.common.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * 所有业务写接口必须携带与服务端一致的 X-Base-Version；不一致返回 409 与当前服务端版本。
 */
@Component
@RequiredArgsConstructor
public class SyncVersionInterceptor implements HandlerInterceptor {

    private static final Set<String> MUTATIONS = Set.of("POST", "PUT", "PATCH", "DELETE");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final SyncVersionService syncVersionService;
    private final ObjectMapper objectMapper;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!MUTATIONS.contains(request.getMethod())) {
            return true;
        }
        String header = request.getHeader("X-Base-Version");
        Long baseVersion = SyncVersionService.parse(header);
        long current = syncVersionService.currentVersion();
        response.setHeader("X-Server-Version", SyncVersionService.format(current));
        if (baseVersion == null) {
            write(response, 400, "缺少或非法的 X-Base-Version 请求头", null);
            return false;
        }
        if (baseVersion != current) {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("serverVersion", SyncVersionService.format(current));
            data.put("serverTime", LocalDateTime.now().format(TIME));
            data.put("baseVersion", header);
            data.put("goodsCount", 0);
            write(response, 409, "数据版本冲突，请刷新后重试", data);
            return false;
        }
        return true;
    }

    @Override
    public void postHandle(HttpServletRequest request, HttpServletResponse response, Object handler,
                           org.springframework.web.servlet.ModelAndView modelAndView) {
        if (MUTATIONS.contains(request.getMethod()) && !response.isCommitted()) {
            response.setHeader("X-Server-Version", SyncVersionService.format(syncVersionService.currentVersion()));
        }
    }

    private void write(HttpServletResponse response, int status, String message, Object data) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader("X-Server-Version", SyncVersionService.format(syncVersionService.currentVersion()));
        objectMapper.writeValue(response.getWriter(), ApiResponse.error(status, message, data));
    }
}
