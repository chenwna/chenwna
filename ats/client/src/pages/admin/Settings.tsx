import { useEffect, useState } from 'react';
import { Mail, Server, Settings2 } from 'lucide-react';
import { MATCH_WEIGHT_KEYS, MATCH_WEIGHT_LABELS } from '@shared/api.interface';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { PageHeader } from '@/components/common/PageHeader';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

interface SettingsData {
  offerValidDays: number;
  matchWeights: Record<string, number>;
  maskPolicy: string;
  notificationChannelNote: string;
  channels: { emailConfigured: boolean; smtpHost: string | null; smtpPort: string | null; from: string | null };
  authMode: string;
  storageDriver: string;
}

export default function Settings() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ offerValidDays: '7', maskPolicy: 'default', notificationChannelNote: '' });
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    http.get('/admin/settings')
      .then((res) => {
        setData(res.data);
        setForm({
          offerValidDays: String(res.data.offerValidDays || 7),
          maskPolicy: res.data.maskPolicy || 'default',
          notificationChannelNote: res.data.notificationChannelNote || '',
        });
        setWeights(res.data.matchWeights || {});
      })
      .catch((err) => toast.error(getApiErrorMessage(err, '加载设置失败')))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      await http.put('/admin/settings', {
        offerValidDays: Number(form.offerValidDays) || 7,
        matchWeights: weights,
        maskPolicy: form.maskPolicy,
        notificationChannelNote: form.notificationChannelNote,
      });
      toast.success('设置已保存，匹配分已重算');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) return <LoadingBlock />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="系统设置"
        description="Offer 有效期、匹配权重、脱敏策略与通知渠道说明。"
        actions={<Button size="sm" disabled={busy} onClick={() => void save()}>{busy ? '保存中...' : '保存设置'}</Button>}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><Settings2 className="h-4 w-4" />招聘设置</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label className="mb-1 block text-xs">Offer 默认有效期（天）</Label>
              <Input type="number" min={1} max={90} value={form.offerValidDays} onChange={(e) => setForm({ ...form, offerValidDays: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1 block text-xs">脱敏策略</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.maskPolicy} onChange={(e) => setForm({ ...form, maskPolicy: e.target.value })}>
                <option value="default">默认：姓名/手机/邮箱/地址脱敏</option>
                <option value="strict">严格：仅显示候选人编号</option>
              </select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">通知渠道说明</Label>
              <Textarea rows={3} value={form.notificationChannelNote} onChange={(e) => setForm({ ...form, notificationChannelNote: e.target.value })} />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">匹配权重</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {MATCH_WEIGHT_KEYS.map((key) => (
              <div key={key}>
                <Label className="mb-1 flex justify-between text-xs"><span>{MATCH_WEIGHT_LABELS[key]}</span><span className="text-muted-foreground">{weights[key] ?? 0}</span></Label>
                <Input type="number" min={0} max={100} value={weights[key] ?? 0} onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })} />
              </div>
            ))}
            <div className="text-[11px] text-muted-foreground">分项得分 = 匹配比例 × 权重；保存后重算全部投递。</div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><Mail className="h-4 w-4" />通知渠道</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">SMTP 状态</span><span>{data.channels.emailConfigured ? '已配置' : '未配置'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">SMTP Host</span><span>{data.channels.smtpHost || '-'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">发件人</span><span>{data.channels.from || '-'}</span></div>
            <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">
              未配置 SMTP 时，通知仍会落库为「渠道未配置」，候选人门户可见，招聘管理员可复制正文或稍后重发。
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><Server className="h-4 w-4" />运行环境</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">认证模式</span><span>{data.authMode === 'platform' ? '妙搭平台登录' : '本地演示（x-dev-user-id）'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">文件存储</span><span>{data.storageDriver === 'platform' ? '妙搭文件存储' : '本地 uploads/'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">数据库</span><span>外部 MySQL</span></div>
            <div className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] text-muted-foreground">
              切换到妙搭模式需要设置 AUTH_MODE=platform、STORAGE_DRIVER=platform，并接入平台登录态与文件服务。
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
