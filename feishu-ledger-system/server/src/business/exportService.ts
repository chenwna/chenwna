import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { ledgerRepo } from '../data/ledgerRepo';
import { canViewField } from '../permission/fieldPolicy';
import { AppError, ErrorCode } from '../shared/errors';
import type { LedgerFilter } from '../data/ledgerQuery';
import type { CurrentUser } from '../permission/roles';

const COLUMNS = [
  { key: 'ledger_no', fieldKey: 'ledger_no', header: '台账编号', width: 24 },
  { key: 'category_name', fieldKey: 'category', header: '台账类别', width: 14 },
  { key: 'occurred_date', fieldKey: 'occurred_date', header: '发生日期', width: 14 },
  { key: 'amount', fieldKey: 'amount', header: '金额（元）', width: 16 },
  { key: 'handler_name', fieldKey: 'handler', header: '经办人', width: 12 },
  { key: 'department_name', fieldKey: 'department', header: '部门', width: 18 },
  { key: 'project', fieldKey: 'project', header: '项目', width: 24 },
  { key: 'counterparty', fieldKey: 'counterparty', header: '对方单位', width: 28 },
  { key: 'status_label', fieldKey: 'status', header: '状态', width: 12 },
  { key: 'remark', fieldKey: 'remark', header: '备注', width: 30 },
];

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  pending: '待审批',
  approved: '已审批',
  rejected: '已驳回',
  voided: '已作废',
};

const MAX_ROWS = 20_000;

export async function exportLedgers(
  user: CurrentUser,
  filter: LedgerFilter,
  res: Response,
): Promise<void> {
  const rows = await ledgerRepo.listForExport(user, filter, MAX_ROWS + 1);
  if (rows.length > MAX_ROWS) {
    throw new AppError(
      ErrorCode.EXPORT_TOO_LARGE,
      `导出数据超过 ${MAX_ROWS} 条，请缩小筛选范围`,
    );
  }

  const visible = COLUMNS.filter((column) =>
    canViewField(user, column.fieldKey),
  );
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('台账明细');

  sheet.columns = visible.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width,
  }));

  sheet.addRows(
    rows.map((row) => ({
      ...row,
      amount: Number(row.amount ?? 0),
      status_label: STATUS_LABEL[row.status] ?? row.status,
    })),
  );

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE8F0FE' },
  };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  if (visible.some((column) => column.key === 'amount')) {
    sheet.getColumn('amount').numFmt = '#,##0.00';
  }

  const stamp = new Date()
    .toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    .slice(0, 16)
    .replace(/[-: ]/g, '');
  const fileName = `台账_${stamp}.xlsx`;

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  );

  await workbook.xlsx.write(res);
  res.end();
}
