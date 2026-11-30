package com.inventory.inbound;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/inbound-orders")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class InboundController {

    private final InboundService inboundService;

    @GetMapping
    public ApiResponse<PageResult<InboundOrder>> page(
            @RequestParam(required = false) Long goodsId,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(inboundService.page(goodsId, page, size));
    }

    @PostMapping
    public ApiResponse<InboundOrder> create(@RequestBody InboundService.InboundRequest request) {
        return ApiResponse.ok(inboundService.create(request));
    }
}
