package com.inventory.config;

import com.inventory.sync.SyncVersionInterceptor;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

@Configuration
@RequiredArgsConstructor
public class WebConfig implements WebMvcConfigurer {

    private final SyncVersionInterceptor syncVersionInterceptor;

    @Value("${app.storage.local-dir:./data/uploads}")
    private String localDir;

    @PostConstruct
    public void initStorage() {
        try {
            Files.createDirectories(storageRoot());
        } catch (Exception ignored) {
            // 目录创建失败时，文件上传接口会返回明确错误
        }
    }

    private Path storageRoot() {
        return Paths.get(localDir).toAbsolutePath().normalize();
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String location = storageRoot().toUri().toString();
        if (!location.endsWith("/")) {
            location = location + "/";
        }
        registry.addResourceHandler("/files/**").addResourceLocations(location);
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(syncVersionInterceptor)
                .addPathPatterns(
                        "/api/goods/**",
                        "/api/departments/**",
                        "/api/users/**",
                        "/api/outbound-requests/**",
                        "/api/inbound-orders/**",
                        "/api/transfers/**",
                        "/api/stocktakes/**",
                        "/api/batches/**",
                        "/api/settings/**")
                .excludePathPatterns("/api/goods/export");
    }
}
