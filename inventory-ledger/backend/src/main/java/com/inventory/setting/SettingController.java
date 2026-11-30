package com.inventory.setting;

import com.inventory.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class SettingController {

    private final SettingService settingService;

    @GetMapping
    public ApiResponse<Map<String, String>> get() {
        return ApiResponse.ok(settingService.all());
    }

    @PatchMapping
    public ApiResponse<Map<String, String>> update(@RequestBody Map<String, String> values) {
        return ApiResponse.ok(settingService.update(values));
    }
}
