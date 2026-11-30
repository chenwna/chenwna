package com.inventory.log;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/logs")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class LogController {

    private final OperationLogMapper operationLogMapper;

    @GetMapping
    public ApiResponse<PageResult<OperationLog>> page(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String module,
            @RequestParam(required = false) String actionType,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "20") long size) {
        LambdaQueryWrapper<OperationLog> wrapper = new LambdaQueryWrapper<>();
        if (StringUtils.hasText(keyword)) {
            String kw = keyword.trim();
            wrapper.and(w -> w.like(OperationLog::getContent, kw)
                    .or().like(OperationLog::getOperatorName, kw));
        }
        if (StringUtils.hasText(module)) {
            wrapper.eq(OperationLog::getModule, module.trim().toUpperCase());
        }
        if (StringUtils.hasText(actionType)) {
            wrapper.eq(OperationLog::getActionType, actionType.trim().toUpperCase());
        }
        if (start != null) {
            wrapper.ge(OperationLog::getCreatedAt, start.atStartOfDay());
        }
        if (end != null) {
            wrapper.lt(OperationLog::getCreatedAt, end.plusDays(1).atStartOfDay());
        }
        wrapper.orderByDesc(OperationLog::getCreatedAt);
        Page<OperationLog> result = operationLogMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(200, Math.max(1, size))), wrapper);
        return ApiResponse.ok(new PageResult<>(result.getRecords(), result.getTotal(),
                result.getCurrent(), result.getSize()));
    }
}
