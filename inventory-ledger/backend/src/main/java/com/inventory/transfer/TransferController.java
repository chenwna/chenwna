package com.inventory.transfer;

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
@RequestMapping("/api/transfers")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class TransferController {

    private final TransferService transferService;

    @GetMapping
    public ApiResponse<PageResult<TransferOrder>> page(
            @RequestParam(required = false) Long goodsId,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(transferService.page(goodsId, page, size));
    }

    @PostMapping
    public ApiResponse<TransferOrder> create(@RequestBody TransferService.TransferRequest request) {
        return ApiResponse.ok(transferService.create(request));
    }
}
