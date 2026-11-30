package com.inventory.goods;

import com.inventory.common.ApiResponse;
import com.inventory.common.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/goods")
@RequiredArgsConstructor
public class GoodsController {

    private final GoodsService goodsService;
    private final GoodsImportExportService importExportService;

    public record BatchDeleteRequest(List<Long> ids) {
    }

    public record ExportRequest(String keyword, Long departmentId, String status) {
    }

    @GetMapping
    public ApiResponse<PageResult<GoodsService.GoodsView>> page(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Long departmentId,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return ApiResponse.ok(goodsService.page(keyword, departmentId, status, page, size));
    }

    @GetMapping("/{id}")
    public ApiResponse<GoodsService.GoodsDetail> detail(@PathVariable Long id) {
        return ApiResponse.ok(goodsService.detail(id));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<GoodsService.GoodsView> create(@RequestBody GoodsService.GoodsForm form) {
        Goods goods = goodsService.create(form);
        return ApiResponse.ok(goodsService.viewOf(goods));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<GoodsService.GoodsView> update(@PathVariable Long id,
                                                      @RequestBody GoodsService.GoodsForm form) {
        Goods goods = goodsService.update(id, form);
        return ApiResponse.ok(goodsService.viewOf(goods));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Void> delete(@PathVariable Long id) {
        goodsService.delete(id);
        return ApiResponse.ok();
    }

    @PostMapping("/batch-delete")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Map<String, Object>> batchDelete(@RequestBody BatchDeleteRequest request) {
        return ApiResponse.ok(goodsService.batchDelete(request.ids()));
    }

    @PostMapping("/import")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<GoodsImportExportService.ImportResult> importExcel(
            @RequestPart("file") MultipartFile file) {
        return ApiResponse.ok(importExportService.importExcel(file));
    }

    @PostMapping("/export")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<byte[]> export(@RequestBody(required = false) ExportRequest request) {
        String keyword = request == null ? null : request.keyword();
        Long departmentId = request == null ? null : request.departmentId();
        String status = request == null ? null : request.status();
        byte[] bytes = importExportService.exportExcel(keyword, departmentId, status);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("goods.xlsx").build().toString())
                .body(bytes);
    }
}
