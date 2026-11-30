import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  DatePicker,
  Input,
  InputNumber,
  Message,
  Modal,
  Select,
  Table,
} from '@arco-design/web-react';
import {
  IconDownload,
  IconPlus,
  IconRefresh,
  IconSearch,
} from '@arco-design/web-react/icon';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import StatusTag from '../components/StatusTag';
import UserSelect from '../components/UserSelect';
import { formatDateTime, formatMoney } from '../components/format';
import { useApp } from '../context/AppContext';
import type { Category, Ledger } from '../types';

interface Filters {
  ledgerNo?: string;
  categoryId?: string;
  statuses?: string[];
  dateFrom?: string;
  dateTo?: string;
  amountMin?: number;
  amountMax?: number;
  handlerId?: string;
  keyword?: string;
}

const STATUS_OPTIONS = [
  { label: '草稿', value: 'draft' },
  { label: '待审批', value: 'pending' },
  { label: '已审批', value: 'approved' },
  { label: '已驳回', value: 'rejected' },
  { label: '已作废', value: 'voided' },
];

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function LedgerList() {
  const navigate = useNavigate();
  const { me } = useApp();
  const [categories, setCategories] = useState<Category[]>([]);
  const [draft, setDraft] = useState<Filters>({});
  const [applied, setApplied] = useState<Filters>({});
  const [dateRange, setDateRange] = useState<[string, string] | undefined>();
  const [rows, setRows] = useState<Ledger[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortBy, setSortBy] = useState('occurredDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    api
      .categories()
      .then(setCategories)
      .catch((err) => Message.error((err as Error).message));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.ledgers({
        ...applied,
        status: applied.statuses,
        page,
        pageSize,
        sortBy,
        sortOrder,
      });
      setRows(result.items);
      setTotal(result.total);
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [applied, page, pageSize, sortBy, sortOrder]);

  useEffect(() => {
    void load();
  }, [load]);

  const categoryOptions = useMemo(
    () => categories.map((item) => ({ label: item.name, value: item.id })),
    [categories],
  );

  const handleSearch = () => {
    setPage(1);
    setApplied({
      ...draft,
      dateFrom: dateRange?.[0]
        ? dayjs(dateRange[0]).format('YYYY-MM-DD')
        : undefined,
      dateTo: dateRange?.[1]
        ? dayjs(dateRange[1]).format('YYYY-MM-DD')
        : undefined,
    });
  };

  const handleReset = () => {
    setDraft({});
    setApplied({});
    setDateRange(undefined);
    setPage(1);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await api.exportLedgers(applied);
      downloadBlob(
        blob,
        `台账_${dayjs().format('YYYYMMDD_HHmm')}.xlsx`,
      );
      Message.success('导出成功');
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const handleSubmit = (row: Ledger) => {
    Modal.confirm({
      title: '提交审批',
      content: `确认提交台账 ${row.ledgerNo}？提交后将进入待审批状态，不能直接编辑。`,
      okText: '提交',
      cancelText: '取消',
      onOk: async () => {
        try {
          await api.submitLedger(row.id, row.version);
          Message.success('已提交审批');
          await load();
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  const handleDelete = (row: Ledger) => {
    Modal.confirm({
      title: '删除台账',
      content: `确认删除台账 ${row.ledgerNo}？删除后不在列表中展示。`,
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { status: 'danger' },
      onOk: async () => {
        try {
          await api.deleteLedger(row.id, {
            reason: me?.roles.includes('admin') ? '管理员删除' : '本人删除草稿',
          });
          Message.success('删除成功');
          await load();
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  const handleVoid = (row: Ledger) => {
    Modal.confirm({
      title: '作废台账',
      content: `确认作废台账 ${row.ledgerNo}？作废后不可恢复。`,
      okText: '作废',
      cancelText: '取消',
      okButtonProps: { status: 'danger' },
      onOk: async () => {
        try {
          await api.voidLedger(row.id, row.version, '管理员在列表页作废');
          Message.success('已作废');
          await load();
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  const canEdit = (row: Ledger) =>
    ['draft', 'rejected'].includes(row.status) &&
    (me?.roles.includes('admin') || row.createdBy === me?.openId);

  const canSubmit = (row: Ledger) =>
    ['draft', 'rejected'].includes(row.status) &&
    (me?.roles.includes('admin') || row.createdBy === me?.openId);

  const canDelete = (row: Ledger) =>
    (row.status === 'draft' &&
      (me?.roles.includes('admin') || row.createdBy === me?.openId)) ||
    (Boolean(me?.roles.includes('admin')) &&
      ['approved', 'voided'].includes(row.status));

  const canVoid = (row: Ledger) =>
    row.status === 'approved' && Boolean(me?.roles.includes('admin'));

  const columns = [
    {
      title: '台账编号',
      dataIndex: 'ledgerNo',
      width: 190,
      fixed: 'left' as const,
      render: (value: string, row: Ledger) => (
        <a className="table-link" onClick={() => navigate(`/ledgers/${row.id}`)}>
          {value}
        </a>
      ),
    },
    { title: '类别', dataIndex: 'categoryName', width: 110 },
    { title: '发生日期', dataIndex: 'occurredDate', width: 110 },
    {
      title: '金额（元）',
      dataIndex: 'amount',
      width: 130,
      align: 'right' as const,
      render: (value: string) => (
        <span className="money">{formatMoney(value)}</span>
      ),
    },
    { title: '经办人', dataIndex: 'handlerName', width: 100 },
    { title: '部门', dataIndex: 'departmentName', width: 120 },
    {
      title: '项目',
      dataIndex: 'project',
      width: 180,
      ellipsis: true,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: Ledger['status']) => <StatusTag status={value} />,
    },
    {
      title: '当前审批人',
      dataIndex: 'currentApproverName',
      width: 120,
      render: (value: string | null) => value || '-',
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      width: 170,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      width: 230,
      fixed: 'right' as const,
      render: (_: unknown, row: Ledger) => (
        <div className="row-actions">
          <Button
            type="text"
            size="mini"
            onClick={() => navigate(`/ledgers/${row.id}`)}
          >
            查看
          </Button>
          {canEdit(row) && (
            <Button
              type="text"
              size="mini"
              onClick={() => navigate(`/ledgers/${row.id}/edit`)}
            >
              编辑
            </Button>
          )}
          {canSubmit(row) && (
            <Button type="text" size="mini" onClick={() => handleSubmit(row)}>
              提交
            </Button>
          )}
          {canVoid(row) && (
            <Button
              type="text"
              size="mini"
              status="danger"
              onClick={() => handleVoid(row)}
            >
              作废
            </Button>
          )}
          {canDelete(row) && (
            <Button
              type="text"
              size="mini"
              status="danger"
              onClick={() => handleDelete(row)}
            >
              删除
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="stack">
      <div className="page-heading">
        <div>
          <h1>台账管理</h1>
          <p>统一查询费用、资产、合同、采购、会议活动等台账。</p>
        </div>
        <div className="page-heading-actions">
          <Button icon={<IconDownload />} loading={exporting} onClick={handleExport}>
            导出 Excel
          </Button>
          <Button
            type="primary"
            icon={<IconPlus />}
            onClick={() => navigate('/ledgers/new')}
          >
            新增台账
          </Button>
        </div>
      </div>

      <div className="card filter-card">
        <div className="filter-grid">
          <div className="filter-item">
            <span className="filter-label">台账编号</span>
            <Input
              allowClear
              placeholder="输入编号"
              value={draft.ledgerNo}
              onChange={(value) => setDraft({ ...draft, ledgerNo: value })}
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">台账类别</span>
            <Select
              allowClear
              placeholder="全部类别"
              options={categoryOptions}
              value={draft.categoryId}
              onChange={(value) =>
                setDraft({ ...draft, categoryId: value as string })
              }
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">状态</span>
            <Select
              mode="multiple"
              allowClear
              placeholder="全部状态"
              options={STATUS_OPTIONS}
              value={draft.statuses}
              onChange={(value) =>
                setDraft({ ...draft, statuses: value as string[] })
              }
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">发生日期</span>
            <DatePicker.RangePicker
              value={dateRange}
              onChange={(value) => setDateRange(value as [string, string])}
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">金额区间</span>
            <div className="inline-inputs">
              <InputNumber
                placeholder="最小值"
                min={0}
                value={draft.amountMin}
                onChange={(value) =>
                  setDraft({
                    ...draft,
                    amountMin: typeof value === 'number' ? value : undefined,
                  })
                }
              />
              <span className="range-sep">-</span>
              <InputNumber
                placeholder="最大值"
                min={0}
                value={draft.amountMax}
                onChange={(value) =>
                  setDraft({
                    ...draft,
                    amountMax: typeof value === 'number' ? value : undefined,
                  })
                }
              />
            </div>
          </div>
          <div className="filter-item">
            <span className="filter-label">经办人</span>
            <UserSelect
              value={draft.handlerId}
              onChange={(openId) =>
                setDraft({ ...draft, handlerId: openId })
              }
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">关键词</span>
            <Input
              allowClear
              placeholder="项目 / 对方单位 / 备注"
              value={draft.keyword}
              onChange={(value) => setDraft({ ...draft, keyword: value })}
            />
          </div>
          <div className="filter-item">
            <span className="filter-label">排序</span>
            <div className="inline-inputs">
              <Select
                value={sortBy}
                onChange={(value) => setSortBy(String(value))}
                options={[
                  { label: '发生日期', value: 'occurredDate' },
                  { label: '金额', value: 'amount' },
                  { label: '更新时间', value: 'updatedAt' },
                  { label: '台账编号', value: 'ledgerNo' },
                ]}
              />
              <Select
                value={sortOrder}
                onChange={(value) => setSortOrder(value as 'asc' | 'desc')}
                options={[
                  { label: '降序', value: 'desc' },
                  { label: '升序', value: 'asc' },
                ]}
                style={{ width: 90 }}
              />
            </div>
          </div>
        </div>

        <div className="filter-actions">
          <Button type="primary" icon={<IconSearch />} onClick={handleSearch}>
            查询
          </Button>
          <Button icon={<IconRefresh />} onClick={handleReset}>
            重置
          </Button>
          <span className="filter-total">共 {total} 条</span>
        </div>
      </div>

      <div className="card table-card">
        <Table
          rowKey="id"
          loading={loading}
          columns={columns}
          data={rows}
          scroll={{ x: 1450 }}
          noDataElement={<div className="empty-block">暂无符合条件的台账</div>}
          pagination={{
            current: page,
            pageSize,
            total,
            showTotal: true,
            sizeOptions: [20, 50, 100],
            onChange: (current, size) => {
              setPage(current);
              setPageSize(size);
            },
          }}
        />
      </div>
    </div>
  );
}
