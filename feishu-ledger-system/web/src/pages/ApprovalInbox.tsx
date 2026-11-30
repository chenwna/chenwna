import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Message,
  Table,
  Tabs,
} from '@arco-design/web-react';
import {
  IconCheck,
  IconClose,
  IconEye,
} from '@arco-design/web-react/icon';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import CommentModal from '../components/CommentModal';
import StatusTag from '../components/StatusTag';
import { formatDateTime, formatMoney } from '../components/format';
import type { Ledger, PageResult } from '../types';

type TabKey = 'pending' | 'processed';

export default function ApprovalInbox() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>('pending');
  const [data, setData] = useState<PageResult<Ledger>>({
    items: [],
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [actionRow, setActionRow] = useState<Ledger | null>(null);
  const [actionType, setActionType] = useState<'approve' | 'reject' | null>(
    null,
  );
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result =
        tab === 'pending'
          ? await api.pendingApprovals({ page, pageSize })
          : await api.processedApprovals({ page, pageSize });
      setData(result);
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [tab, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (comment: string) => {
    if (!actionRow || !actionType) return;
    setActionLoading(true);
    try {
      if (actionType === 'approve') {
        await api.approveLedger(
          actionRow.id,
          actionRow.version,
          comment || undefined,
        );
        Message.success('审批已通过');
      } else {
        await api.rejectLedger(actionRow.id, actionRow.version, comment);
        Message.success('已驳回');
      }
      setActionRow(null);
      setActionType(null);
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setActionLoading(false);
    }
  };

  const columns = [
    {
      title: '台账编号',
      dataIndex: 'ledgerNo',
      width: 190,
      render: (value: string, row: Ledger) => (
        <a className="table-link" onClick={() => navigate(`/ledgers/${row.id}`)}>
          {value}
        </a>
      ),
    },
    { title: '类别', dataIndex: 'categoryName', width: 110 },
    { title: '经办人', dataIndex: 'handlerName', width: 100 },
    { title: '部门', dataIndex: 'departmentName', width: 120 },
    {
      title: '金额（元）',
      dataIndex: 'amount',
      width: 130,
      align: 'right' as const,
      render: (value: string) => formatMoney(value),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: Ledger['status']) => <StatusTag status={value} />,
    },
    {
      title: tab === 'pending' ? '提交时间' : '处理时间',
      width: 170,
      render: (_: unknown, row: Ledger) =>
        formatDateTime(
          tab === 'pending' ? row.submittedAt : row.processedAt,
        ),
    },
    ...(tab === 'processed'
      ? [
          {
            title: '审批结果',
            width: 100,
            render: (_: unknown, row: Ledger) =>
              row.myAction === 'approve' ? '通过' : '驳回',
          },
          {
            title: '审批意见',
            dataIndex: 'myComment',
            ellipsis: true,
          },
        ]
      : []),
    {
      title: '操作',
      width: 220,
      fixed: 'right' as const,
      render: (_: unknown, row: Ledger) => (
        <div className="row-actions">
          <Button
            type="text"
            size="mini"
            icon={<IconEye />}
            onClick={() => navigate(`/ledgers/${row.id}`)}
          >
            查看
          </Button>
          {tab === 'pending' && (
            <>
              <Button
                type="text"
                size="mini"
                icon={<IconCheck />}
                onClick={() => {
                  setActionRow(row);
                  setActionType('approve');
                }}
              >
                批准
              </Button>
              <Button
                type="text"
                size="mini"
                status="danger"
                icon={<IconClose />}
                onClick={() => {
                  setActionRow(row);
                  setActionType('reject');
                }}
              >
                驳回
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="stack">
      <div className="page-heading">
        <div>
          <h1>审批中心</h1>
          <p>处理分配给自己的待审批台账，批准或驳回后经办人会收到飞书消息。</p>
        </div>
      </div>

      <div className="card table-card">
        <Tabs
          activeTab={tab}
          onChange={(key) => {
            setTab(key as TabKey);
            setPage(1);
          }}
        >
          <Tabs.TabPane key="pending" title="待我审批" />
          <Tabs.TabPane key="processed" title="我已处理" />
        </Tabs>

        <Table
          rowKey="id"
          loading={loading}
          columns={columns}
          data={data.items}
          scroll={{ x: 1200 }}
          noDataElement={
            <div className="empty-block">
              {tab === 'pending' ? '暂无待审批台账' : '暂无已处理记录'}
            </div>
          }
          pagination={{
            current: page,
            pageSize,
            total: data.total,
            showTotal: true,
            sizeOptions: [20, 50, 100],
            onChange: (current, size) => {
              setPage(current);
              setPageSize(size);
            },
          }}
        />
      </div>

      <CommentModal
        visible={actionRow !== null}
        title={actionType === 'approve' ? '批准台账' : '驳回台账'}
        required={actionType === 'reject'}
        placeholder={
          actionType === 'approve'
            ? '可填写审批意见（选填）'
            : '请填写驳回原因'
        }
        confirmLoading={actionLoading}
        okText={actionType === 'approve' ? '批准' : '驳回'}
        onCancel={() => {
          setActionRow(null);
          setActionType(null);
        }}
        onSubmit={(comment) => void handleAction(comment)}
      />
    </div>
  );
}
