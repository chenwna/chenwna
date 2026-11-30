package com.inventory.report;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.inventory.batch.BatchMapper;
import com.inventory.batch.BatchService;
import com.inventory.common.BizException;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.inbound.InboundOrder;
import com.inventory.inbound.InboundOrderMapper;
import com.inventory.outbound.OutboundRequest;
import com.inventory.outbound.OutboundRequestMapper;
import com.inventory.setting.SettingService;
import com.inventory.stock.Stock;
import com.inventory.stock.StockFlow;
import com.inventory.stock.StockFlowMapper;
import com.inventory.stock.StockMapper;
import com.inventory.stocktake.StocktakeOrder;
import com.inventory.stocktake.StocktakeOrderMapper;
import com.inventory.sync.SyncVersionService;
import com.inventory.transfer.TransferOrder;
import com.inventory.transfer.TransferOrderMapper;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

@Service
@RequiredArgsConstructor
public class ReportService {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private final InboundOrderMapper inboundOrderMapper;
    private final OutboundRequestMapper outboundRequestMapper;
    private final TransferOrderMapper transferOrderMapper;
    private final StocktakeOrderMapper stocktakeOrderMapper;
    private final StockFlowMapper stockFlowMapper;
    private final StockMapper stockMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final BatchService batchService;
    private final DepartmentMapper departmentMapper;
    private final SettingService settingService;
    private final SyncVersionService syncVersionService;

    public record ReportQuery(LocalDate start, LocalDate end, String dimension, Long departmentId,
                              Long goodsId, String location, String supplier) {
    }

    public record ReportRow(String period, int count, BigDecimal qty, BigDecimal amount) {
    }

    public record ReportData(String type, String dimension, String start, String end,
                             List<ReportRow> rows, Map<String, BigDecimal> totals) {
    }

    public record ValueRow(String name, BigDecimal qty, BigDecimal amount) {
    }

    public record UsageRow(String departmentName, int count, BigDecimal qty, BigDecimal amount) {
    }

    public record TurnoverRow(Long goodsId, String goodsName, BigDecimal outboundQty, BigDecimal avgStock,
                              BigDecimal turnover) {
    }

    private static class Agg {
        int count;
        BigDecimal qty = BigDecimal.ZERO;
        BigDecimal amount = BigDecimal.ZERO;

        void add(BigDecimal q, BigDecimal a) {
            count++;
            qty = qty.add(q == null ? BigDecimal.ZERO : q);
            amount = amount.add(a == null ? BigDecimal.ZERO : a);
        }
    }

    public Map<String, Object> summary() {
        LocalDate today = LocalDate.now();
        LocalDate monthStart = today.withDayOfMonth(1);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("inStockGoodsCount", (int) stockMapper.countGoodsWithStock());
        BigDecimal value = stockMapper.totalValue();
        data.put("stockTotalValue", value == null ? BigDecimal.ZERO : value.setScale(2, RoundingMode.HALF_UP));
        data.put("expiringBatchCount", (int) batchMapper.countByStatus("EXPIRING"));
        data.put("pendingCount", (int) outboundRequestMapper.countPending());

        Map<Long, Goods> goodsMap = goodsMap();
        List<InboundOrder> monthInbound = inboundOrderMapper.selectList(new LambdaQueryWrapper<InboundOrder>()
                .ge(InboundOrder::getCreatedAt, monthStart.atStartOfDay()));
        BigDecimal inboundQty = BigDecimal.ZERO;
        BigDecimal inboundAmount = BigDecimal.ZERO;
        for (InboundOrder order : monthInbound) {
            inboundQty = inboundQty.add(order.getQty());
            inboundAmount = inboundAmount.add(order.getQty().multiply(order.getUnitPrice()));
        }
        data.put("monthInboundCount", monthInbound.size());
        data.put("monthInboundQty", inboundQty);
        data.put("monthInboundAmount", inboundAmount.setScale(2, RoundingMode.HALF_UP));

        List<OutboundRequest> monthOutbound = outboundRequestMapper.selectList(
                new LambdaQueryWrapper<OutboundRequest>()
                        .eq(OutboundRequest::getStatus, "APPROVED")
                        .ge(OutboundRequest::getApplyTime, monthStart.atStartOfDay()));
        BigDecimal outboundQty = BigDecimal.ZERO;
        BigDecimal outboundAmount = BigDecimal.ZERO;
        for (OutboundRequest request : monthOutbound) {
            Goods goods = goodsMap.get(request.getGoodsId());
            if (goods == null) {
                continue;
            }
            outboundQty = outboundQty.add(request.getTotalMainQty());
            outboundAmount = outboundAmount.add(request.getTotalMainQty().multiply(goods.getUnitPrice()));
        }
        data.put("monthOutboundCount", monthOutbound.size());
        data.put("monthOutboundQty", outboundQty);
        data.put("monthOutboundAmount", outboundAmount.setScale(2, RoundingMode.HALF_UP));

        List<StockFlow> flows = stockFlowMapper.selectList(new LambdaQueryWrapper<StockFlow>()
                .orderByDesc(StockFlow::getCreatedAt).last("LIMIT 10"));
        data.put("recentFlows", flows);
        data.put("expiringBatches", batchService.expiring().stream().limit(5).toList());
        data.put("serverTime", LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        data.put("serverVersion", SyncVersionService.format(syncVersionService.currentVersion()));
        data.put("expiringDays", settingService.expiringDays());
        return data;
    }

    public ReportData inbound(ReportQuery query) {
        ReportQuery q = normalize(query);
        List<InboundOrder> orders = inboundOrderMapper.selectList(new LambdaQueryWrapper<InboundOrder>()
                .ge(InboundOrder::getCreatedAt, q.start().atStartOfDay())
                .lt(InboundOrder::getCreatedAt, q.end().plusDays(1).atStartOfDay())
                .eq(q.goodsId() != null, InboundOrder::getGoodsId, q.goodsId())
                .eq(StringUtils.hasText(q.supplier()), InboundOrder::getSupplier, q.supplier())
                .eq(StringUtils.hasText(q.location()), InboundOrder::getLocation, q.location()));
        Map<Long, Goods> goodsMap = goodsMap();
        Map<String, Agg> groups = new TreeMap<>();
        for (InboundOrder order : orders) {
            Goods goods = goodsMap.get(order.getGoodsId());
            if (q.departmentId() != null && (goods == null || !q.departmentId().equals(goods.getDepartmentId()))) {
                continue;
            }
            Agg agg = groups.computeIfAbsent(period(order.getCreatedAt(), q.dimension()), k -> new Agg());
            agg.add(order.getQty(), order.getQty().multiply(order.getUnitPrice()));
        }
        return toData("INBOUND", q, groups);
    }

    public ReportData outbound(ReportQuery query) {
        ReportQuery q = normalize(query);
        List<OutboundRequest> requests = outboundRequestMapper.selectList(
                new LambdaQueryWrapper<OutboundRequest>()
                        .eq(OutboundRequest::getStatus, "APPROVED")
                        .ge(OutboundRequest::getApplyTime, q.start().atStartOfDay())
                        .lt(OutboundRequest::getApplyTime, q.end().plusDays(1).atStartOfDay())
                        .eq(q.goodsId() != null, OutboundRequest::getGoodsId, q.goodsId())
                        .eq(q.departmentId() != null, OutboundRequest::getDepartmentId, q.departmentId()));
        Map<Long, Goods> goodsMap = goodsMap();
        Map<String, Agg> groups = new TreeMap<>();
        for (OutboundRequest request : requests) {
            Goods goods = goodsMap.get(request.getGoodsId());
            if (goods == null) {
                continue;
            }
            Agg agg = groups.computeIfAbsent(period(request.getApplyTime(), q.dimension()), k -> new Agg());
            agg.add(request.getTotalMainQty(), request.getTotalMainQty().multiply(goods.getUnitPrice()));
        }
        return toData("OUTBOUND", q, groups);
    }

    public ReportData transfer(ReportQuery query) {
        ReportQuery q = normalize(query);
        List<TransferOrder> orders = transferOrderMapper.selectList(new LambdaQueryWrapper<TransferOrder>()
                .ge(TransferOrder::getCreatedAt, q.start().atStartOfDay())
                .lt(TransferOrder::getCreatedAt, q.end().plusDays(1).atStartOfDay())
                .eq(q.goodsId() != null, TransferOrder::getGoodsId, q.goodsId())
                .and(StringUtils.hasText(q.location()), w -> w.eq(TransferOrder::getFromLocation, q.location())
                        .or().eq(TransferOrder::getToLocation, q.location())));
        Map<Long, Goods> goodsMap = goodsMap();
        Map<String, Agg> groups = new TreeMap<>();
        for (TransferOrder order : orders) {
            Goods goods = goodsMap.get(order.getGoodsId());
            if (q.departmentId() != null && (goods == null || !q.departmentId().equals(goods.getDepartmentId()))) {
                continue;
            }
            Agg agg = groups.computeIfAbsent(period(order.getCreatedAt(), q.dimension()), k -> new Agg());
            agg.add(order.getQty(), BigDecimal.ZERO);
        }
        return toData("TRANSFER", q, groups);
    }

    public ReportData stocktake(ReportQuery query) {
        ReportQuery q = normalize(query);
        List<StocktakeOrder> orders = stocktakeOrderMapper.selectList(new LambdaQueryWrapper<StocktakeOrder>()
                .ge(StocktakeOrder::getCreatedAt, q.start().atStartOfDay())
                .lt(StocktakeOrder::getCreatedAt, q.end().plusDays(1).atStartOfDay())
                .eq(q.goodsId() != null, StocktakeOrder::getGoodsId, q.goodsId())
                .eq(StringUtils.hasText(q.location()), StocktakeOrder::getLocation, q.location()));
        Map<Long, Goods> goodsMap = goodsMap();
        Map<String, Agg> groups = new TreeMap<>();
        for (StocktakeOrder order : orders) {
            Goods goods = goodsMap.get(order.getGoodsId());
            if (q.departmentId() != null && (goods == null || !q.departmentId().equals(goods.getDepartmentId()))) {
                continue;
            }
            Agg agg = groups.computeIfAbsent(period(order.getCreatedAt(), q.dimension()), k -> new Agg());
            agg.add(order.getDiffQty(), BigDecimal.ZERO);
        }
        return toData("STOCKTAKE", q, groups);
    }

    public List<ValueRow> stockValue(String groupBy) {
        Map<Long, Goods> goodsMap = goodsMap();
        Map<Long, String> departmentNames = departmentNames();
        List<Stock> stocks = stockMapper.selectList(null);
        Map<String, BigDecimal[]> groups = new LinkedHashMap<>();
        for (Stock stock : stocks) {
            Goods goods = goodsMap.get(stock.getGoodsId());
            if (goods == null) {
                continue;
            }
            String key = "department".equalsIgnoreCase(groupBy)
                    ? departmentNames.getOrDefault(goods.getDepartmentId(), "未分配部门")
                    : goods.getName();
            BigDecimal[] values = groups.computeIfAbsent(key, k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            values[0] = values[0].add(stock.getQty());
            values[1] = values[1].add(stock.getQty().multiply(goods.getUnitPrice()));
        }
        List<ValueRow> rows = new ArrayList<>();
        groups.forEach((name, values) -> rows.add(new ValueRow(name, values[0],
                values[1].setScale(2, RoundingMode.HALF_UP))));
        rows.sort(Comparator.comparing(ValueRow::amount).reversed());
        return rows;
    }

    public List<UsageRow> departmentUsage(ReportQuery query) {
        ReportQuery q = normalize(query);
        Map<Long, String> departmentNames = departmentNames();
        Map<Long, Goods> goodsMap = goodsMap();
        List<OutboundRequest> requests = outboundRequestMapper.selectList(
                new LambdaQueryWrapper<OutboundRequest>()
                        .eq(OutboundRequest::getStatus, "APPROVED")
                        .ge(OutboundRequest::getApplyTime, q.start().atStartOfDay())
                        .lt(OutboundRequest::getApplyTime, q.end().plusDays(1).atStartOfDay()));
        Map<String, Agg> groups = new LinkedHashMap<>();
        for (OutboundRequest request : requests) {
            Goods goods = goodsMap.get(request.getGoodsId());
            if (goods == null) {
                continue;
            }
            String name = departmentNames.getOrDefault(request.getDepartmentId(), "未分配部门");
            Agg agg = groups.computeIfAbsent(name, k -> new Agg());
            agg.add(request.getTotalMainQty(), request.getTotalMainQty().multiply(goods.getUnitPrice()));
        }
        List<UsageRow> rows = new ArrayList<>();
        groups.forEach((name, agg) -> rows.add(new UsageRow(name, agg.count, agg.qty,
                agg.amount.setScale(2, RoundingMode.HALF_UP))));
        rows.sort(Comparator.comparing(UsageRow::qty).reversed());
        return rows;
    }

    public List<TurnoverRow> turnover(ReportQuery query) {
        ReportQuery q = normalize(query);
        Map<Long, Goods> goodsMap = goodsMap();
        List<OutboundRequest> requests = outboundRequestMapper.selectList(
                new LambdaQueryWrapper<OutboundRequest>()
                        .eq(OutboundRequest::getStatus, "APPROVED")
                        .ge(OutboundRequest::getApplyTime, q.start().atStartOfDay())
                        .lt(OutboundRequest::getApplyTime, q.end().plusDays(1).atStartOfDay())
                        .eq(q.goodsId() != null, OutboundRequest::getGoodsId, q.goodsId()));
        Map<Long, BigDecimal> outboundByGoods = new LinkedHashMap<>();
        for (OutboundRequest request : requests) {
            outboundByGoods.merge(request.getGoodsId(), request.getTotalMainQty(), BigDecimal::add);
        }
        List<TurnoverRow> rows = new ArrayList<>();
        outboundByGoods.forEach((goodsId, outboundQty) -> {
            Goods goods = goodsMap.get(goodsId);
            if (goods == null) {
                return;
            }
            BigDecimal closing = stockMapper.sumByGoods(goodsId);
            closing = closing == null ? BigDecimal.ZERO : closing;
            BigDecimal opening = closing.add(outboundQty);
            BigDecimal avg = opening.add(closing).divide(BigDecimal.valueOf(2), 6, RoundingMode.HALF_UP);
            BigDecimal turnover = avg.signum() <= 0 ? BigDecimal.ZERO
                    : outboundQty.divide(avg, 4, RoundingMode.HALF_UP);
            rows.add(new TurnoverRow(goodsId, goods.getName(), outboundQty, closing, turnover));
        });
        rows.sort(Comparator.comparing(TurnoverRow::outboundQty).reversed());
        return rows;
    }

    public byte[] exportReport(String title, List<String> headers, List<List<Object>> rows) {
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet(title);
            Row header = sheet.createRow(0);
            for (int i = 0; i < headers.size(); i++) {
                header.createCell(i).setCellValue(headers.get(i));
            }
            int index = 1;
            for (List<Object> rowData : rows) {
                Row row = sheet.createRow(index++);
                for (int i = 0; i < rowData.size(); i++) {
                    Object value = rowData.get(i);
                    if (value instanceof Number number) {
                        row.createCell(i).setCellValue(number.doubleValue());
                    } else {
                        row.createCell(i).setCellValue(value == null ? "" : value.toString());
                    }
                }
            }
            for (int i = 0; i < headers.size(); i++) {
                sheet.setColumnWidth(i, 18 * 256);
            }
            workbook.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            throw new BizException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "报表导出失败");
        }
    }

    public List<List<Object>> rowsOf(ReportData data) {
        List<List<Object>> rows = new ArrayList<>();
        for (ReportRow row : data.rows()) {
            rows.add(List.of(row.period(), row.count(), row.qty(), row.amount()));
        }
        return rows;
    }

    private ReportData toData(String type, ReportQuery q, Map<String, Agg> groups) {
        List<ReportRow> rows = new ArrayList<>();
        BigDecimal totalQty = BigDecimal.ZERO;
        BigDecimal totalAmount = BigDecimal.ZERO;
        int totalCount = 0;
        for (Map.Entry<String, Agg> entry : groups.entrySet()) {
            Agg agg = entry.getValue();
            rows.add(new ReportRow(entry.getKey(), agg.count, agg.qty, agg.amount));
            totalQty = totalQty.add(agg.qty);
            totalAmount = totalAmount.add(agg.amount);
            totalCount += agg.count;
        }
        Map<String, BigDecimal> totals = new LinkedHashMap<>();
        totals.put("count", BigDecimal.valueOf(totalCount));
        totals.put("qty", totalQty);
        totals.put("amount", totalAmount.setScale(2, RoundingMode.HALF_UP));
        return new ReportData(type, q.dimension(), q.start().toString(), q.end().toString(), rows, totals);
    }

    private ReportQuery normalize(ReportQuery query) {
        LocalDate end = query.end() == null ? LocalDate.now() : query.end();
        LocalDate start = query.start() == null ? end.minusDays(29) : query.start();
        if (end.isBefore(start)) {
            throw BizException.badRequest("结束日期不能早于开始日期");
        }
        if (ChronoUnit.DAYS.between(start, end) > 365L * 5) {
            throw BizException.badRequest("报表时间范围最长不超过 5 年");
        }
        String dimension = query.dimension() == null ? "day" : query.dimension().trim().toLowerCase();
        if (!List.of("day", "month", "year").contains(dimension)) {
            throw BizException.badRequest("时间维度必须为 day / month / year");
        }
        return new ReportQuery(start, end, dimension, query.departmentId(), query.goodsId(),
                query.location(), query.supplier());
    }

    private String period(LocalDateTime time, String dimension) {
        LocalDateTime value = time == null ? LocalDateTime.now() : time;
        return switch (dimension) {
            case "month" -> value.format(DateTimeFormatter.ofPattern("yyyy-MM"));
            case "year" -> value.format(DateTimeFormatter.ofPattern("yyyy"));
            default -> value.format(DAY);
        };
    }

    private Map<Long, Goods> goodsMap() {
        Map<Long, Goods> map = new LinkedHashMap<>();
        goodsMapper.selectList(null).forEach(g -> map.put(g.getId(), g));
        return map;
    }

    private Map<Long, String> departmentNames() {
        Map<Long, String> map = new LinkedHashMap<>();
        for (Department department : departmentMapper.selectList(null)) {
            map.put(department.getId(), department.getName());
        }
        return map;
    }
}
