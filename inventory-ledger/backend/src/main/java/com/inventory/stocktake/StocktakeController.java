package com.inventory.stocktake;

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
@RequestMapping("/api/stocktakes")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class StocktakeController {

    private final StocktakeService stocktakeService;

    @GetMapping
    public ApiResponse<PageResult<StocktakeOrder>> page(
            @RequestParam(required = false) Long goodsId,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(stocktakeService.page(goodsId, page, size));
    }

    @PostMapping
    public ApiResponse<StocktakeOrder> create(@RequestBody StocktakeService.StocktakeRequest request) {
        return ApiResponse.ok(stocktakeService.create(request));
    }
}
