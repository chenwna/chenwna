package com.inventory.goods;

import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.log.OperationLogService;
import com.inventory.stock.StockMapper;
import lombok.RequiredArgsConstructor;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class GoodsImportExportService {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final DataFormatter FORMATTER = new DataFormatter();

    private final GoodsService goodsService;
    private final GoodsRowImporter rowImporter;
    private final DepartmentMapper departmentMapper;
    private final StockMapper stockMapper;
    private final BatchMapper batchMapper;
    private final OperationLogService logService;

    public record RowError(int row, String message) {
    }

    public record ImportResult(int successCount, int failCount, List<RowError> errors) {
    }

    public ImportResult importExcel(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw BizException.badRequest("请选择要导入的 Excel 文件");
        }
        Map<String, Long> departmentIds = new HashMap<>();
        for (Department department : departmentMapper.selectList(null)) {
            departmentIds.put(department.getName(), department.getId());
        }
        List<RowError> errors = new ArrayList<>();
        int success = 0;
        try (Workbook workbook = WorkbookFactory.create(file.getInputStream())) {
            Sheet sheet = workbook.getSheetAt(0);
            int lastRow = sheet.getLastRowNum();
            if (lastRow > 5000) {
                throw BizException.badRequest("单次最多导入 5000 行");
            }
            for (int i = 1; i <= lastRow; i++) {
                Row row = sheet.getRow(i);
                if (row == null) {
                    continue;
                }
                String sku = text(row, 0);
                if (sku == null || sku.isBlank()) {
                    continue;
                }
                try {
                    GoodsService.GoodsForm form = new GoodsService.GoodsForm(
                            sku,
                            text(row, 1),
                            text(row, 2),
                            departmentId(text(row, 3), departmentIds),
                            text(row, 4),
                            text(row, 5),
                            text(row, 6),
                            integer(row, 7),
                            text(row, 8),
                            decimal(row, 9),
                            text(row, 10),
                            date(row, 11),
                            integer(row, 12),
                            status(text(row, 13)),
                            null, null, Boolean.FALSE);
                    rowImporter.importRow(form);
                    success++;
                } catch (Exception ex) {
                    errors.add(new RowError(i + 1, ex.getMessage() == null ? "导入失败" : ex.getMessage()));
                }
            }
        } catch (BizException ex) {
            throw ex;
        } catch (Exception ex) {
            throw BizException.badRequest("Excel 解析失败，请检查文件格式");
        }
        logService.record("IMPORT", "GOODS", "Excel 导入货物：成功 " + success + " 行，失败 "
                + errors.size() + " 行");
        return new ImportResult(success, errors.size(), errors);
    }

    public byte[] exportExcel(String keyword, Long departmentId, String status) {
        List<Goods> goodsList = goodsService.listForExport(keyword, departmentId, status);
        Map<Long, String> departmentNames = goodsService.departmentNames();
        try (Workbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet sheet = workbook.createSheet("货物台账");
            String[] headers = {"SKU", "条码", "名称", "部门名称", "规格", "主单位", "最小单位", "换算率",
                    "存放位置", "单价", "供应商", "入库日期", "保质期(天)", "状态", "当前库存(主单位)",
                    "可用库存(主单位)"};
            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < headers.length; i++) {
                headerRow.createCell(i).setCellValue(headers[i]);
            }
            CellStyle dateStyle = workbook.createCellStyle();
            dateStyle.setDataFormat(workbook.getCreationHelper().createDataFormat().getFormat("yyyy-mm-dd"));
            int rowIndex = 1;
            for (Goods goods : goodsList) {
                Row row = sheet.createRow(rowIndex++);
                row.createCell(0).setCellValue(goods.getSku());
                row.createCell(1).setCellValue(goods.getBarcode() == null ? "" : goods.getBarcode());
                row.createCell(2).setCellValue(goods.getName());
                row.createCell(3).setCellValue(departmentNames.getOrDefault(goods.getDepartmentId(), ""));
                row.createCell(4).setCellValue(goods.getSpec() == null ? "" : goods.getSpec());
                row.createCell(5).setCellValue(goods.getMainUnit());
                row.createCell(6).setCellValue(goods.getMinUnit() == null ? "" : goods.getMinUnit());
                row.createCell(7).setCellValue(goods.getConversionRate());
                row.createCell(8).setCellValue(goods.getLocation());
                row.createCell(9).setCellValue(goods.getUnitPrice().doubleValue());
                row.createCell(10).setCellValue(goods.getSupplier());
                Cell dateCell = row.createCell(11);
                dateCell.setCellValue(goods.getInboundDate());
                dateCell.setCellStyle(dateStyle);
                row.createCell(12).setCellValue(goods.getShelfLifeDays());
                row.createCell(13).setCellValue(statusLabel(goods.getStatus()));
                BigDecimal stock = stockMapper.sumByGoods(goods.getId());
                BigDecimal available = batchMapper.sumAvailableQty(goods.getId(), LocalDate.now());
                row.createCell(14).setCellValue(stock == null ? 0d : stock.doubleValue());
                row.createCell(15).setCellValue(available == null ? 0d : available.doubleValue());
            }
            for (int i = 0; i < headers.length; i++) {
                sheet.setColumnWidth(i, 16 * 256);
            }
            workbook.write(out);
            logService.record("EXPORT", "GOODS", "导出货物 " + goodsList.size() + " 条");
            return out.toByteArray();
        } catch (Exception ex) {
            throw new BizException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "导出失败");
        }
    }

    private String text(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) {
            return null;
        }
        String value = FORMATTER.formatCellValue(cell);
        return value == null || value.isBlank() ? null : value.trim();
    }

    private BigDecimal decimal(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) {
            return null;
        }
        if (cell.getCellType() == CellType.NUMERIC) {
            return BigDecimal.valueOf(cell.getNumericCellValue());
        }
        String text = text(row, index);
        if (text == null) {
            return null;
        }
        try {
            return new BigDecimal(text.replace(",", ""));
        } catch (NumberFormatException ex) {
            throw BizException.badRequest("单价格式不正确");
        }
    }

    private Integer integer(Row row, int index) {
        BigDecimal value = decimal(row, index);
        if (value == null) {
            return null;
        }
        return value.intValue();
    }

    private LocalDate date(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) {
            return null;
        }
        if (cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return cell.getLocalDateTimeCellValue().toLocalDate();
        }
        String text = text(row, index);
        if (text == null) {
            return null;
        }
        try {
            return LocalDate.parse(text.replace('/', '-'), DATE);
        } catch (Exception ex) {
            throw BizException.badRequest("入库日期格式应为 yyyy-MM-dd");
        }
    }

    private Long departmentId(String name, Map<String, Long> departmentIds) {
        if (name == null) {
            throw BizException.badRequest("部门不能为空");
        }
        Long id = departmentIds.get(name);
        if (id == null) {
            throw BizException.badRequest("部门不存在：" + name);
        }
        return id;
    }

    private String status(String text) {
        if (text == null || text.isBlank()) {
            return "IN_STOCK";
        }
        return switch (text.trim()) {
            case "在库", "IN_STOCK" -> "IN_STOCK";
            case "停用", "DISABLED" -> "DISABLED";
            case "报废", "SCRAPPED" -> "SCRAPPED";
            default -> throw BizException.badRequest("状态必须为 在库/停用/报废");
        };
    }

    private String statusLabel(String status) {
        return switch (status == null ? "" : status) {
            case "IN_STOCK" -> "在库";
            case "DISABLED" -> "停用";
            case "SCRAPPED" -> "报废";
            default -> status;
        };
    }
}
