import { useCallback, useEffect, useState } from 'react';
import { Bell, Mail, Send, Settings2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  NOTIFICATION_STATUS_LABELS,
  TEMPLATE_VARIABLES,
  type NotificationStatus,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const CHANNEL_OPTIONS = [
  { value: 'email', label: '邮件' },
  { value: 'sms', label: '短信' },
  { value: 'inapp', label: '站内信' },
];

const statusVariant = (status?: string) => {
  if (status === 'failed') return 'destructive' as const;
  if (status === 'sent') return 'default' as const;
  if (status === 'channel_unconfigured') return 'destructive' as const;
  return 'secondary' as const;
};

const normalizeChannels = (raw: any): string[] => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // ignore
    }
  }
  return ['email'];
};

export default function Notifications() {
  const { can } = useAuth();
  const [tab, setTab] = useState('templates');
  const [templates, setTemplates] = useState<AnyRecord[]>([]);
  const [records, setRecords] = useState<AnyRecord[]>([]);
  const [channelStatus, setChannelStatus] = useState<AnyRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [recordStatus, setRecordStatus] = useState('all');
  const [recordKeyword, setRecordKeyword] = useState('');
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [form, setForm] = useState({ subject: '', body: '', channels: ['email'] as string[], enabled: true });
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState('');

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/notification-templates');
      setTemplates(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '通知模板加载失败'));
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/notifications', {
        params: recordStatus === 'all' ? undefined : { status: recordStatus },
      });
      setRecords(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '通知记录加载失败'));
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [recordStatus]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    const fetchChannel = async () => {
      try {
        const res = await http.get('/admin/notification-channel-status');
        setChannelStatus(res.data ?? null);
      } catch {
        setChannelStatus(null);
      }
    };
    void fetchChannel();
  }, []);

  const openEdit = (template: AnyRecord) => {
    setEditing(template);
    setForm({
      subject: template.subject ?? '',
      body: template.body ?? '',
      channels: normalizeChannels(template.channels),
      enabled: template.enabled === undefined ? true : Boolean(template.enabled),
    });
  };

  const toggleChannel = (channel: string) => {
    setForm((prev) => ({
      ...prev,
      channels: prev.channels.includes(channel) ? prev.channels.filter((item) => item !== channel) : [...prev.channels, channel],
    }));
  };

  const saveTemplate = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await http.put(`/admin/notification-templates/${editing.code}`, {
        subject: form.subject || undefined,
        body: form.body,
        channels: form.channels,
        enabled: form.enabled,
      });
      toast.success('模板已保存');
      setEditing(null);
      await loadTemplates();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '模板保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const resend = async (record: AnyRecord) => {
    setResending(String(record.id));
    try {
      await http.post(`/admin/notifications/${record.id}/resend`);
      toast.success('已重新发送');
      await loadRecords();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '重发失败'));
    } finally {
      setResending('');
    }
  };

  const filteredRecords = records.filter((record) => {
    if (!recordKeyword) return true;
    const text = [record.recipientName, record.recipientEmail, record.subject, record.templateCode].filter(Boolean).join(' ').toLowerCase();
    return text.includes(recordKeyword.toLowerCase());
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="通知中心"
        description="维护通知模板、查看发送记录与渠道状态"
        actions={
          <Button variant="outline" onClick={() => { void loadTemplates(); void loadRecords(); }}>
            <Settings2 className="size-4" /> 刷新
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 p-4">
          <div className="flex items-center gap-2 text-sm">
            <Mail className="size-4 text-muted-foreground" />
            <span className="text-muted-foreground">渠道状态：</span>
            {channelStatus ? (
              <div className="flex flex-wrap gap-2">
                {Object.entries(channelStatus).map(([key, value]) => (
                  <Badge key={key} variant={String(value) === 'configured' || value === true ? 'default' : 'secondary'}>
                    {key}: {String(value)}
                  </Badge>
                ))}
              </div>
            ) : (
              <Badge variant="secondary">未获取</Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="templates">通知模板</TabsTrigger>
          <TabsTrigger value="records">发送记录</TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="space-y-4">
          {loading ? (
            <LoadingBlock />
          ) : templates.length === 0 ? (
            <EmptyState title="暂无模板" description="系统预置模板会在初始化时生成" />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {templates.map((template) => (
                <Card key={template.id ?? template.code}>
                  <CardHeader className="flex flex-row items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm">{template.name}</CardTitle>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">{template.code}</p>
                    </div>
                    <Badge variant={template.enabled ? 'default' : 'secondary'}>{template.enabled ? '启用' : '停用'}</Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="min-h-10 text-xs text-muted-foreground">{template.scene || '—'}</p>
                    <div className="flex flex-wrap gap-1">
                      {normalizeChannels(template.channels).map((channel: string) => (
                        <Badge key={channel} variant="outline" className="font-normal">{channel}</Badge>
                      ))}
                    </div>
                    <Button variant="outline" size="sm" disabled={!can('notification.manage')} onClick={() => openEdit(template)}>
                      编辑模板
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="records" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input className="max-w-xs" value={recordKeyword} onChange={(event) => setRecordKeyword(event.target.value)} placeholder="搜索收件人 / 标题" />
            <Select value={recordStatus} onValueChange={setRecordStatus}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {Object.entries(NOTIFICATION_STATUS_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Badge variant="secondary">共 {filteredRecords.length} 条</Badge>
          </div>

          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-6"><LoadingBlock /></div>
              ) : filteredRecords.length === 0 ? (
                <div className="p-6">
                  <EmptyState title="暂无发送记录" description="状态变更与 Offer 操作会触发通知" />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>收件人</TableHead>
                      <TableHead>模板</TableHead>
                      <TableHead>渠道</TableHead>
                      <TableHead>标题</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>发送时间</TableHead>
                      <TableHead>重试</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRecords.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>
                          <div className="font-medium">{record.recipientName || '—'}</div>
                          <div className="text-xs text-muted-foreground">{record.recipientEmail || ''}</div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{record.templateCode}</TableCell>
                        <TableCell><Badge variant="outline" className="font-normal">{record.channel ?? 'email'}</Badge></TableCell>
                        <TableCell className="max-w-64 truncate">{record.subject || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(record.status)}>
                            {NOTIFICATION_STATUS_LABELS[record.status as NotificationStatus] ?? record.status ?? '-'}
                          </Badge>
                          {record.failureReason && <p className="mt-1 max-w-48 truncate text-[10px] text-destructive">{record.failureReason}</p>}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{fmtDateTime(record.sentAt ?? record.createdAt)}</TableCell>
                        <TableCell>{record.retryCount ?? 0}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!can('notification.manage') || resending === String(record.id)}
                            onClick={() => void resend(record)}
                          >
                            <Send className="size-4" /> 重发
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>编辑通知模板 · {editing?.name}</DialogTitle>
            <DialogDescription>使用变量占位符时需保持双花括号格式，例如 {'{{candidateName}}'}。</DialogDescription>
          </DialogHeader>
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <Label>邮件标题</Label>
              <Input value={form.subject} onChange={(event) => setForm((prev) => ({ ...prev, subject: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>模板正文 *</Label>
              <Textarea rows={8} value={form.body} onChange={(event) => setForm((prev) => ({ ...prev, body: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>可用变量</Label>
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto rounded-md border p-2">
                {TEMPLATE_VARIABLES.map((variable) => (
                  <Badge key={variable} variant="outline" className="font-mono text-[10px] font-normal">{`{{${variable}}}`}</Badge>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>发送渠道</Label>
              <div className="flex flex-wrap gap-4">
                {CHANNEL_OPTIONS.map((channel) => (
                  <label key={channel.value} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={form.channels.includes(channel.value)} onCheckedChange={() => toggleChannel(channel.value)} />
                    {channel.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">启用模板</p>
                <p className="text-xs text-muted-foreground">停用后对应场景不再生成通知</p>
              </div>
              <Switch checked={form.enabled} onCheckedChange={(checked) => setForm((prev) => ({ ...prev, enabled: checked }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>取消</Button>
            <Button onClick={() => void saveTemplate()} disabled={saving}><Bell className="size-4" /> {saving ? '保存中…' : '保存模板'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
