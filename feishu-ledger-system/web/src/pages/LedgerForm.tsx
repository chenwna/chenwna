import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Message,
  Select,
  Spin,
} from '@arco-design/web-react';
import { IconAttachment, IconDelete, IconUpload } from '@arco-design/web-react/icon';
import dayjs from 'dayjs';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import AttachmentLink from '../components/AttachmentLink';
import HandlerField from '../components/HandlerField';
import { formatFileSize } from '../components/format';
import { useApp } from '../context/AppContext';
import type { Attachment, Category, Department, Ledger } from '../types';

export default function LedgerForm() {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { me } = useApp();
  const [form] = Form.useForm();
  const fileRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [detail, setDetail] = useState<Ledger | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [rejectComment, setRejectComment] = useState('');
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    void api.categories().then(setCategories);
    void api.departments().then(setDepartments);
  }, []);

  useEffect(() => {
    if (!editing || !id) return;
    let alive = true;
    setLoading(true);
    api
      .ledger(id)
      .then((ledger) => {
        if (!alive) return;
        if (!['draft', 'rejected'].includes(ledger.status)) {
          Message.warning('当前状态不可编辑');
          navigate(`/ledgers/${id}`, { replace: true });
          return;
        }
        if (
          !me?.roles.includes('admin') &&
          ledger.createdBy !== me?.openId
        ) {
          Message.error('无权编辑该台账');
          navigate(`/ledgers/${id}`, { replace: true });
          return;
        }
        setDetail(ledger);
        setAttachments(ledger.attachments ?? []);
        const lastReject = [...(ledger.approvals ?? [])]
          .reverse()
          .find((item) => item.action === 'reject');
        setRejectComment(lastReject?.comment ?? '');
        form.setFieldsValue({
          ledgerNo: ledger.ledgerNo,
          categoryId: ledger.categoryId,
          occurredDate: ledger.occurredDate,
          amount: Number(ledger.amount),
          handlerId: ledger.handlerId,
          departmentId: ledger.departmentId ?? undefined,
          project: ledger.project ?? '',
          counterparty: ledger.counterparty ?? '',
          remark: ledger.remark ?? '',
        });
      })
      .catch((err) => {
        Message.error((err as Error).message);
        navigate('/ledgers', { replace: true });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [editing, id, me?.openId, me?.roles, form, navigate]);

  const handleUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) {
          Message.error(`${file.name} 超过 20MB，已跳过`);
          continue;
        }
        const result = await api.uploadFile(file);
        setAttachments((prev) => [
          ...prev,
          {
            id: result.id,
            fileName: result.fileName,
            fileSize: file.size,
            url: result.url,
          },
        ]);
      }
      Message.success('附件上传成功');
    } catch (err) {
      Message.error((err as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (andSubmit: boolean) => {
    try {
      const values = await form.validate();
      setSaving(true);

      const departmentName = departments.find(
        (item) => item.id === values.departmentId,
      )?.name;

      const payload = {
        ledgerNo: values.ledgerNo || undefined,
        categoryId: values.categoryId,
        occurredDate: dayjs(values.occurredDate).format('YYYY-MM-DD'),
        amount: Number(values.amount),
        handlerId: values.handlerId,
        departmentId: values.departmentId || null,
        departmentName: departmentName ?? null,
        project: values.project || null,
        counterparty: values.counterparty || null,
        remark: values.remark || null,
        attachmentIds: attachments
          .filter((item) => !item.ledgerId)
          .map((item) => item.id),
      };

      const saved = editing
        ? await api.updateLedger(id!, {
            ...payload,
            version: detail!.version,
          })
        : await api.createLedger(payload);

      if (andSubmit) {
        await api.submitLedger(saved.id, saved.version);
        Message.success('台账已保存并提交审批');
      } else {
        Message.success('台账已保存');
      }
      navigate(`/ledgers/${saved.id}`);
    } catch (err) {
      if (err instanceof Error) {
        Message.error(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="fullscreen-center">
        <Spin size={28} tip="加载台账..." />
      </div>
    );
  }

  return (
    <div className="stack narrow">
      <div className="page-heading">
        <div>
          <h1>{editing ? '编辑台账' : '新增台账'}</h1>
          <p>
            {editing
              ? '仅草稿或已驳回台账可编辑；编号不可修改。'
              : '保存草稿后可稍后提交，提交后进入审批流程。'}
          </p>
        </div>
      </div>

      {rejectComment && (
        <Alert
          type="error"
          title="最近一次驳回意见"
          content={rejectComment}
          closable
        />
      )}

      <div className="card form-card">
        <Form form={form} layout="vertical" requiredSymbol>
          <div className="form-grid-2">
            <Form.Item field="ledgerNo" label="台账编号">
              <Input
                placeholder="留空自动生成，例如 EXP-20261130-0001"
                disabled={editing}
                maxLength={40}
              />
            </Form.Item>

            <Form.Item
              field="categoryId"
              label="台账类别"
              rules={[{ required: true, message: '请选择台账类别' }]}
            >
              <Select
                placeholder="请选择类别"
                options={categories.map((item) => ({
                  label: `${item.name}（${item.prefix}）`,
                  value: item.id,
                }))}
              />
            </Form.Item>

            <Form.Item
              field="occurredDate"
              label="发生日期"
              rules={[{ required: true, message: '请选择发生日期' }]}
            >
              <DatePicker
                style={{ width: '100%' }}
                format="YYYY-MM-DD"
                disabledDate={(current) =>
                  Boolean(current) && dayjs(current).isAfter(dayjs(), 'day')
                }
              />
            </Form.Item>

            <Form.Item
              field="amount"
              label="金额（元）"
              rules={[{ required: true, message: '请输入金额' }]}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={0}
                precision={2}
                placeholder="0.00"
              />
            </Form.Item>

            <Form.Item
              field="handlerId"
              label="经办人"
              rules={[{ required: true, message: '请选择经办人' }]}
            >
              <HandlerField
                onUserSelected={(user) => {
                  if (user?.departmentId) {
                    form.setFieldValue('departmentId', user.departmentId);
                  }
                }}
              />
            </Form.Item>

            <Form.Item field="departmentId" label="部门">
              <Select
                allowClear
                placeholder="请选择部门"
                options={departments.map((item) => ({
                  label: item.name,
                  value: item.id,
                }))}
              />
            </Form.Item>

            <Form.Item field="project" label="项目">
              <Input placeholder="例如：华东区域数字化项目" maxLength={200} />
            </Form.Item>

            <Form.Item field="counterparty" label="对方单位">
              <Input placeholder="例如：上海某某科技有限公司" maxLength={200} />
            </Form.Item>
          </div>

          <Form.Item field="remark" label="备注">
            <Input.TextArea
              placeholder="补充说明，最多 500 字"
              maxLength={500}
              showWordLimit
              autoSize={{ minRows: 3, maxRows: 6 }}
            />
          </Form.Item>
        </Form>

        <div className="attachment-section">
          <div className="section-heading">
            <div>
              <div className="card-title">附件</div>
              <div className="card-subtitle">
                支持 PDF、图片、Excel、Word，单个文件不超过 20MB
              </div>
            </div>
            <Button
              icon={<IconUpload />}
              loading={uploading}
              onClick={() => fileRef.current?.click()}
            >
              上传附件
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls,.docx,.doc"
              onChange={(event) => void handleUpload(event.target.files)}
            />
          </div>

          {attachments.length === 0 ? (
            <div className="attachment-empty">暂无附件</div>
          ) : (
            <div className="attachment-list">
              {attachments.map((item) => (
                <div className="attachment-item" key={item.id}>
                  <span className="attachment-icon">
                    <IconAttachment />
                  </span>
                  <div className="attachment-meta">
                    <AttachmentLink attachment={item} />
                    <span>{formatFileSize(item.fileSize)}</span>
                  </div>
                  {!item.ledgerId && (
                    <Button
                      type="text"
                      size="mini"
                      status="danger"
                      icon={<IconDelete />}
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((file) => file.id !== item.id),
                        )
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="form-footer">
          <Button onClick={() => navigate(-1)}>取消</Button>
          <Button loading={saving} onClick={() => void save(false)}>
            保存草稿
          </Button>
          <Button
            type="primary"
            loading={saving}
            onClick={() => void save(true)}
          >
            保存并提交
          </Button>
        </div>
      </div>
    </div>
  );
}
