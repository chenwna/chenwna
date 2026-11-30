import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Message,
  Modal,
  Spin,
} from '@arco-design/web-react';
import {
  IconAttachment,
  IconCheck,
  IconClose,
  IconDelete,
  IconEdit,
  IconLeft,
  IconSend,
} from '@arco-design/web-react/icon';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import AttachmentLink from '../components/AttachmentLink';
import CommentModal from '../components/CommentModal';
import StatusTag, { statusLabel } from '../components/StatusTag';
import {
  formatDateTime,
  formatFileSize,
  formatMoney,
} from '../components/format';
import { useApp } from '../context/AppContext';
import type { Ledger } from '../types';

const ACTION_LABEL: Record<string, string> = {
  submit: '提交审批',
  approve: '批准',
  reject: '驳回',
  void: '作废',
};

const CHANGE_LABEL: Record<string, string> = {
  create: '创建',
  update: '编辑',
  submit: '提交',
  approve: '批准',
  reject: '驳回',
  void: '作废',
  delete: '删除',
};

const FIELD_LABEL: Record<string, string> = {
  ledgerNo: '台账编号',
  categoryId: '类别',
  occurredDate: '发生日期',
  amount: '金额',
  handlerId: '经办人',
  project: '项目',
  counterparty: '对方单位',
  remark: '备注',
  status: '状态',
  comment: '意见',
  approver: '审批人',
  deleted: '删除',
  reason: '原因',
};

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 80);
  return String(value);
}

export default function LedgerDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { me } = useApp();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<'approve' | 'reject' | 'void' | null>(
    null,
  );
  const [actionLoading, setActionLoading] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      setLedger(await api.ledger(id));
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="fullscreen-center">
        <Spin size={28} tip="加载台账详情..." />
      </div>
    );
  }

  if (!ledger) {
    return (
      <div className="card empty-block">
        台账不存在或无权查看。
        <Button type="primary" onClick={() => navigate('/ledgers')}>
          返回列表
        </Button>
      </div>
    );
  }

  const isOwner = ledger.createdBy === me?.openId;
  const canEdit =
    ['draft', 'rejected'].includes(ledger.status) &&
    (Boolean(me?.roles.includes('admin')) || isOwner);
  const canSubmit = canEdit;
  const canDelete =
    (ledger.status === 'draft' &&
      (Boolean(me?.roles.includes('admin')) || isOwner)) ||
    (Boolean(me?.roles.includes('admin')) &&
      ['approved', 'voided'].includes(ledger.status));
  const canApprove =
    ledger.status === 'pending' &&
    (Boolean(me?.roles.includes('admin')) ||
      ledger.currentApproverId === me?.openId);
  const canVoid =
    ledger.status === 'approved' && Boolean(me?.roles.includes('admin'));

  const handleSubmit = () => {
    Modal.confirm({
      title: '提交审批',
      content: `确认提交台账 ${ledger.ledgerNo}？提交后将进入待审批状态。`,
      okText: '提交',
      cancelText: '取消',
      onOk: async () => {
        try {
          await api.submitLedger(ledger.id, ledger.version);
          Message.success('已提交审批');
          await load();
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  const handleDelete = () => {
    Modal.confirm({
      title: '删除台账',
      content: `确认删除台账 ${ledger.ledgerNo}？删除后不在列表中展示。`,
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { status: 'danger' },
      onOk: async () => {
        try {
          await api.deleteLedger(ledger.id, {
            reason: me?.roles.includes('admin') ? '管理员删除' : '本人删除草稿',
          });
          Message.success('删除成功');
          navigate('/ledgers');
        } catch (err) {
          Message.error((err as Error).message);
          throw err;
        }
      },
    });
  };

  const handleAction = async (comment: string) => {
    if (!action) return;
    setActionLoading(true);
    try {
      if (action === 'approve') {
        await api.approveLedger(ledger.id, ledger.version, comment || undefined);
        Message.success('审批已通过');
      } else if (action === 'reject') {
        await api.rejectLedger(ledger.id, ledger.version, comment);
        Message.success('已驳回');
      } else {
        await api.voidLedger(ledger.id, ledger.version, comment);
        Message.success('已作废');
      }
      setAction(null);
      await load();
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setActionLoading(false);
    }
  };

  const modalTitle =
    action === 'approve'
      ? '批准台账'
      : action === 'reject'
        ? '驳回台账'
        : '作废台账';

  return (
    <div className="stack">
      <div className="detail-header card">
        <div className="detail-header-left">
          <Button
            shape="circle"
            icon={<IconLeft />}
            onClick={() => navigate('/ledgers')}
          />
          <div>
            <div className="detail-title-row">
              <h1>{ledger.ledgerNo}</h1>
              <StatusTag status={ledger.status} />
            </div>
            <div className="detail-subtitle">
              {ledger.categoryName} · {ledger.handlerName} ·{' '}
              {ledger.departmentName ?? '未填写部门'}
            </div>
          </div>
        </div>

        <div className="detail-actions">
          {canEdit && (
            <Button
              icon={<IconEdit />}
              onClick={() => navigate(`/ledgers/${ledger.id}/edit`)}
            >
              编辑
            </Button>
          )}
          {canSubmit && (
            <Button type="primary" icon={<IconSend />} onClick={handleSubmit}>
              提交审批
            </Button>
          )}
          {canApprove && (
            <>
              <Button
                type="primary"
                icon={<IconCheck />}
                onClick={() => setAction('approve')}
              >
                批准
              </Button>
              <Button
                status="danger"
                icon={<IconClose />}
                onClick={() => setAction('reject')}
              >
                驳回
              </Button>
            </>
          )}
          {canVoid && (
            <Button status="danger" onClick={() => setAction('void')}>
              作废
            </Button>
          )}
          {canDelete && (
            <Button
              status="danger"
              icon={<IconDelete />}
              onClick={handleDelete}
            >
              删除
            </Button>
          )}
        </div>
      </div>

      <div className="detail-layout">
        <div className="stack">
          <div className="card">
            <div className="card-header">
              <div className="card-title">基本信息</div>
              <div className="amount-hero">¥{formatMoney(ledger.amount)}</div>
            </div>
            <div className="detail-grid">
              <div className="detail-item">
                <span>台账编号</span>
                <strong>{ledger.ledgerNo}</strong>
              </div>
              <div className="detail-item">
                <span>台账类别</span>
                <strong>{ledger.categoryName}</strong>
              </div>
              <div className="detail-item">
                <span>发生日期</span>
                <strong>{ledger.occurredDate}</strong>
              </div>
              <div className="detail-item">
                <span>金额</span>
                <strong>¥{formatMoney(ledger.amount)}</strong>
              </div>
              <div className="detail-item">
                <span>经办人</span>
                <strong>{ledger.handlerName}</strong>
              </div>
              <div className="detail-item">
                <span>部门</span>
                <strong>{ledger.departmentName ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>项目</span>
                <strong>{ledger.project ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>对方单位</span>
                <strong>{ledger.counterparty ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>当前状态</span>
                <strong>{statusLabel(ledger.status)}</strong>
              </div>
              <div className="detail-item">
                <span>当前审批人</span>
                <strong>{ledger.currentApproverName ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>创建人</span>
                <strong>{ledger.createdBy ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>创建时间</span>
                <strong>{formatDateTime(ledger.createdAt)}</strong>
              </div>
              <div className="detail-item">
                <span>最后修改人</span>
                <strong>{ledger.updatedBy ?? '-'}</strong>
              </div>
              <div className="detail-item">
                <span>最后修改时间</span>
                <strong>{formatDateTime(ledger.updatedAt)}</strong>
              </div>
            </div>
            <div className="detail-remark">
              <span>备注</span>
              <p>{ledger.remark || '无'}</p>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">附件</div>
            </div>
            {ledger.attachments?.length ? (
              <div className="attachment-list">
                {ledger.attachments.map((item) => (
                  <div className="attachment-item" key={item.id}>
                    <span className="attachment-icon">
                      <IconAttachment />
                    </span>
                    <div className="attachment-meta">
                      <AttachmentLink attachment={item} />
                      <span>{formatFileSize(item.fileSize)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="attachment-empty">暂无附件</div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">变更历史</div>
              <div className="card-subtitle">
                最近 20 条，共 {ledger.changeTotal ?? ledger.changes?.length ?? 0} 条
              </div>
            </div>
            <div className="timeline">
              {(ledger.changes ?? []).map((item) => {
                const after = (item.afterData ?? {}) as Record<string, unknown>;
                return (
                  <div className="timeline-item" key={item.id}>
                    <div className="timeline-dot" />
                    <div className="timeline-body">
                      <div className="timeline-head">
                        <strong>
                          {CHANGE_LABEL[item.action] ?? item.action}
                        </strong>
                        <span>{formatDateTime(item.createdAt)}</span>
                      </div>
                      <div className="timeline-meta">
                        操作人：{item.operatorName}
                      </div>
                      <div className="change-chips">
                        {Object.entries(after)
                          .slice(0, 8)
                          .map(([key, value]) => (
                            <span className="change-chip" key={key}>
                              {FIELD_LABEL[key] ?? key}：{displayValue(value)}
                            </span>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })}
              {(ledger.changes ?? []).length === 0 && (
                <div className="empty-block">暂无变更记录</div>
              )}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-header">
              <div className="card-title">审批记录</div>
            </div>
            <div className="timeline">
              {(ledger.approvals ?? []).map((item) => (
                <div
                  className={`timeline-item action-${item.action}`}
                  key={item.id}
                >
                  <div className="timeline-dot" />
                  <div className="timeline-body">
                    <div className="timeline-head">
                      <strong>{ACTION_LABEL[item.action] ?? item.action}</strong>
                      <span>{formatDateTime(item.createdAt)}</span>
                    </div>
                    <div className="timeline-meta">
                      {item.operatorName}
                      {item.fromStatus && item.toStatus
                        ? ` · ${statusLabel(item.fromStatus)} → ${statusLabel(
                            item.toStatus,
                          )}`
                        : ''}
                    </div>
                    {item.comment && (
                      <div className="timeline-comment">{item.comment}</div>
                    )}
                  </div>
                </div>
              ))}
              {(ledger.approvals ?? []).length === 0 && (
                <div className="empty-block">暂无审批记录</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <CommentModal
        visible={action !== null}
        title={modalTitle}
        required={action === 'reject' || action === 'void'}
        placeholder={
          action === 'approve'
            ? '可填写审批意见（选填）'
            : '请填写原因，将记录在审批流水中'
        }
        confirmLoading={actionLoading}
        okText={action === 'approve' ? '批准' : action === 'reject' ? '驳回' : '作废'}
        onCancel={() => setAction(null)}
        onSubmit={(comment) => void handleAction(comment)}
      />
    </div>
  );
}
