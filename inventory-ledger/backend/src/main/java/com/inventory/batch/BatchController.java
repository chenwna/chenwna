package com.inventory.batch;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/batches")
@RequiredArgsConstructor
public class BatchController {

    private final BatchService batchService;

    public record BatchPatchRequest(@NotBlank(message = "操作类型不能为空") String action, String reason) {
    }

    @GetMapping
    public ApiResponse<PageResult<BatchService.BatchView>> page(
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "false") boolean expiringOnly,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(batchService.page(goodsId, status, keyword, expiringOnly, page, size));
    }

    @GetMapping("/expiring")
    public ApiResponse<List<BatchService.BatchView>> expiring() {
        return ApiResponse.ok(batchService.expiring());
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Void> patch(@PathVariable Long id, @Valid @RequestBody BatchPatchRequest request) {
        batchService.patch(id, request.action(), request.reason());
        return ApiResponse.ok();
    }
}
