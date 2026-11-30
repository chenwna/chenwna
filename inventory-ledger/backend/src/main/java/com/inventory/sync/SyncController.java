package com.inventory.sync;

import com.inventory.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/sync")
@RequiredArgsConstructor
public class SyncController {

    private final SyncService syncService;

    @GetMapping("/version")
    public ApiResponse<Map<String, String>> version() {
        return ApiResponse.ok(syncService.version());
    }

    @GetMapping("/snapshot")
    public ApiResponse<SyncService.SnapshotResponse> snapshot(
            @RequestParam(required = false) String baseVersion) {
        return ApiResponse.ok(syncService.snapshot());
    }

    @PostMapping("/snapshot")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Map<String, Object>> upload(@RequestBody SyncService.SnapshotUploadRequest request) {
        return ApiResponse.ok(syncService.upload(request));
    }
}
