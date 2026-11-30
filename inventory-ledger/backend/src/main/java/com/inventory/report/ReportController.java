package com.inventory.report;

import com.inventory.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reports")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class ReportController {

    private static final MediaType XLSX = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final ReportService reportService;

    @GetMapping("/summary")
    public ApiResponse<Map<String, Object>> summary() {
        return ApiResponse.ok(reportService.summary());
    }

    @GetMapping("/inbound")
    public ResponseEntity<Object> inbound(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "day") String dimension,
            @RequestParam(required = false) Long departmentId,
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) String supplier,
            @RequestParam(required = false) String format) {
        ReportService.ReportData data = reportService.inbound(query(start, end, dimension, departmentId,
                goodsId, location, supplier));
        return reportResponse(data, format);
    }

    @GetMapping("/outbound")
    public ResponseEntity<Object> outbound(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "day") String dimension,
            @RequestParam(required = false) Long departmentId,
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) String supplier,
            @RequestParam(required = false) String format) {
        ReportService.ReportData data = reportService.outbound(query(start, end, dimension, departmentId,
                goodsId, location, supplier));
        return reportResponse(data, format);
    }

    @GetMapping("/transfer")
    public ResponseEntity<Object> transfer(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "day") String dimension,
            @RequestParam(required = false) Long departmentId,
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) String supplier,
            @RequestParam(required = false) String format) {
        ReportService.ReportData data = reportService.transfer(query(start, end, dimension, departmentId,
                goodsId, location, supplier));
        return reportResponse(data, format);
    }

    @GetMapping("/stocktake")
    public ResponseEntity<Object> stocktake(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "day") String dimension,
            @RequestParam(required = false) Long departmentId,
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) String supplier,
            @RequestParam(required = false) String format) {
        ReportService.ReportData data = reportService.stocktake(query(start, end, dimension, departmentId,
                goodsId, location, supplier));
        return reportResponse(data, format);
    }

    @GetMapping("/stock-value")
    public ResponseEntity<Object> stockValue(@RequestParam(defaultValue = "department") String groupBy,
                                             @RequestParam(required = false) String format) {
        List<ReportService.ValueRow> rows = reportService.stockValue(groupBy);
        if ("xlsx".equalsIgnoreCase(format)) {
            List<List<Object>> data = new ArrayList<>();
            rows.forEach(row -> data.add(List.of(row.name(), row.qty(), row.amount())));
            return xlsx("stock-value", List.of("维度", "库存数量(主单位)", "库存金额"), data);
        }
        return ResponseEntity.ok(ApiResponse.ok(rows));
    }

    @GetMapping("/department-usage")
    public ResponseEntity<Object> departmentUsage(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "month") String dimension,
            @RequestParam(required = false) String format) {
        List<ReportService.UsageRow> rows = reportService.departmentUsage(
                query(start, end, dimension, null, null, null, null));
        if ("xlsx".equalsIgnoreCase(format)) {
            List<List<Object>> data = new ArrayList<>();
            rows.forEach(row -> data.add(List.of(row.departmentName(), row.count(), row.qty(), row.amount())));
            return xlsx("department-usage", List.of("部门", "单据数", "领用数量", "领用金额"), data);
        }
        return ResponseEntity.ok(ApiResponse.ok(rows));
    }

    @GetMapping("/turnover")
    public ResponseEntity<Object> turnover(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
            @RequestParam(defaultValue = "month") String dimension,
            @RequestParam(required = false) Long goodsId,
            @RequestParam(required = false) String format) {
        List<ReportService.TurnoverRow> rows = reportService.turnover(
                query(start, end, dimension, null, goodsId, null, null));
        if ("xlsx".equalsIgnoreCase(format)) {
            List<List<Object>> data = new ArrayList<>();
            rows.forEach(row -> data.add(List.of(row.goodsName(), row.outboundQty(), row.avgStock(),
                    row.turnover())));
            return xlsx("turnover", List.of("货物", "期间出库量", "期末库存", "周转率"), data);
        }
        return ResponseEntity.ok(ApiResponse.ok(rows));
    }

    private ReportService.ReportQuery query(LocalDate start, LocalDate end, String dimension,
                                            Long departmentId, Long goodsId, String location, String supplier) {
        return new ReportService.ReportQuery(start, end, dimension, departmentId, goodsId, location, supplier);
    }

    private ResponseEntity<Object> reportResponse(ReportService.ReportData data, String format) {
        if ("xlsx".equalsIgnoreCase(format)) {
            return xlsx(data.type().toLowerCase(),
                    List.of("时间", "单据数", "数量", "金额"),
                    reportService.rowsOf(data));
        }
        return ResponseEntity.ok(ApiResponse.ok(data));
    }

    private ResponseEntity<Object> xlsx(String name, List<String> headers, List<List<Object>> rows) {
        byte[] bytes = reportService.exportReport(name, headers, rows);
        return ResponseEntity.ok()
                .contentType(XLSX)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(name + ".xlsx").build().toString())
                .body(bytes);
    }
}
