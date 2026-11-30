package com.inventory.outbound;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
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

@RestController
@RequestMapping("/api/outbound-requests")
@RequiredArgsConstructor
public class OutboundController {

    private final OutboundService outboundService;
    private final ApprovalService approvalService;

    public record RejectRequest(@NotBlank(message = "驳回原因不能为空")
                                @Size(max = 200, message = "驳回原因最多 200 字")
                                String reason) {
    }

    @GetMapping
    public ApiResponse<PageResult<OutboundService.OutboundView>> page(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long requesterId,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(outboundService.page(status, keyword, requesterId, page, size));
    }

    @PostMapping
    public ApiResponse<OutboundRequest> create(@RequestBody OutboundService.OutboundForm form) {
        return ApiResponse.ok(outboundService.create(form));
    }

    @GetMapping("/{id}")
    public ApiResponse<OutboundService.OutboundView> get(@PathVariable Long id) {
        return ApiResponse.ok(outboundService.get(id));
    }

    @PatchMapping("/{id}")
    public ApiResponse<OutboundRequest> update(@PathVariable Long id,
                                               @RequestBody OutboundService.OutboundForm form) {
        return ApiResponse.ok(outboundService.update(id, form));
    }

    @PostMapping("/{id}/submit")
    public ApiResponse<OutboundRequest> submit(@PathVariable Long id) {
        return ApiResponse.ok(outboundService.submit(id));
    }

    @PostMapping("/{id}/withdraw")
    public ApiResponse<OutboundRequest> withdraw(@PathVariable Long id) {
        return ApiResponse.ok(outboundService.withdraw(id));
    }

    @PostMapping("/{id}/cancel")
    public ApiResponse<OutboundRequest> cancel(@PathVariable Long id) {
        return ApiResponse.ok(outboundService.cancel(id));
    }

    @GetMapping("/pending")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<PageResult<OutboundService.OutboundView>> pending(
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(outboundService.page("PENDING", null, null, page, size));
    }

    @PostMapping("/{id}/approve")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<OutboundRequest> approve(@PathVariable Long id) {
        return ApiResponse.ok(approvalService.approve(id));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<OutboundRequest> reject(@PathVariable Long id,
                                               @Valid @RequestBody RejectRequest request) {
        return ApiResponse.ok(approvalService.reject(id, request.reason()));
    }
}
