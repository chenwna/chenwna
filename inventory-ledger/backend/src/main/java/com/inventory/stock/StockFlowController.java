package com.inventory.stock;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.LocalDateTime;

@RestController
@RequestMapping("/api/stock-flows")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class StockFlowController {

    private final StockFlowMapper stockFlowMapper;

    @GetMapping
    public ApiResponse<PageResult<StockFlow>> page(
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String bizType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "20") long size) {
        LambdaQueryWrapper<StockFlow> wrapper = new LambdaQueryWrapper<>();
        if (goodsId != null) {
            wrapper.eq(StockFlow::getGoodsId, goodsId);
        }
        if (bizType != null && !bizType.isBlank()) {
            wrapper.eq(StockFlow::getBizType, bizType.trim().toUpperCase());
        }
        if (start != null) {
            wrapper.ge(StockFlow::getCreatedAt, start.atStartOfDay());
        }
        if (end != null) {
            wrapper.lt(StockFlow::getCreatedAt, end.plusDays(1).atStartOfDay());
        }
        wrapper.orderByDesc(StockFlow::getCreatedAt);
        Page<StockFlow> result = stockFlowMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(200, Math.max(1, size))), wrapper);
        return ApiResponse.ok(new PageResult<>(result.getRecords(), result.getTotal(),
                result.getCurrent(), result.getSize()));
    }
}
