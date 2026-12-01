import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, Save, ShieldCheck, SlidersHorizontal, Timer } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import {
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_OFFER_VALID_DAYS,
  MATCH_WEIGHT_KEYS,
  MATCH_WEIGHT_LABELS,
  type MatchWeightKey,
  type MatchWeights,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const DEFAULT_MASK = { maskName: true, maskPhone: true, maskEmail: true, maskEducation: false };

const readSetting = (source: any, key: string) => {
  if (Array.isArray(source)) {
    return source.find((item) => item.settingKey === key || item.setting_key === key)?.value;
  }
  return source?.[key];
};

const normalizeMask = (raw: any): Record<string, boolean> => {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MASK };
  const result: Record<string, boolean> = { ...DEFAULT_MASK };
  const mapping: Record<string, string> = {
    name: 'maskName',
    phone: 'maskPhone',
    email: 'maskEmail',
    education: 'maskEducation',
    school: 'maskEducation',
    maskName: 'maskName',
    maskPhone: 'maskPhone',
    maskEmail: 'maskEmail',
    maskEducation: 'maskEducation',
  };
  Object.entries(raw).forEach(([key, value]) => {
    const target = mapping[key];
    if (!target) return;
    if (typeof value === 'boolean') result[target] = value;
    else if (typeof value === 'string') result[target] = !['none', 'plain', 'off', 'false'].includes(value.toLowerCase());
  });
  return result;
};

export default function Settings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [offerValidDays, setOfferValidDays] = useState(String(DEFAULT_OFFER_VALID_DAYS));
  const [weights, setWeights] = useState<MatchWeights>(DEFAULT_MATCH_WEIGHTS);
  const [maskPolicy, setMaskPolicy] = useState<Record<string, boolean>>({ ...DEFAULT_MASK });
  const [channelNote, setChannelNote] = useState('');
  const [channelStatus, setChannelStatus] = useState<AnyRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/settings');
      const source = res.data?.settings ?? res.data ?? {};
      const validDays = readSetting(source, 'offer_valid_days') ?? (Array.isArray(source) ? undefined : source.offerValidDays);
      const matchWeights = readSetting(source, 'match_weights') ?? (Array.isArray(source) ? undefined : source.matchWeights);
      const mask = readSetting(source, 'mask_policy') ?? (Array.isArray(source) ? undefined : source.maskPolicy);
      const note = readSetting(source, 'notification_channel_note') ?? (Array.isArray(source) ? undefined : source.notificationChannelNote);
      if (validDays !== undefined && validDays !== null) setOfferValidDays(String(validDays));
      if (matchWeights && typeof matchWeights === 'object') setWeights({ ...DEFAULT_MATCH_WEIGHTS, ...matchWeights });
      setMaskPolicy(normalizeMask(mask));
      if (note) setChannelNote(String(note));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '系统设置加载失败'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const fetchChannel = async () => {
      try {
        const res = await http.get('/admin/notification-channel-status');
        setChannelStatus(res.data ?? null);
      } catch {
        setChannelStatus(null);
      }
    };
    void fetchChannel();
  }, [load]);

  const totalWeight = useMemo(
    () => MATCH_WEIGHT_KEYS.reduce((sum, key) => sum + (Number(weights[key]) || 0), 0),
    [weights],
  );

  const save = async () => {
    if (totalWeight !== 100) {
      toast.warning('匹配权重之和需等于 100');
      return;
    }
    const days = Number(offerValidDays);
    if (!Number.isFinite(days) || days < 1) {
      toast.warning('Offer 有效期需为正整数');
      return;
    }
    setSaving(true);
    try {
      await http.put('/admin/settings', {
        offerValidDays: days,
        matchWeights: weights,
        maskPolicy,
        notificationChannelNote: channelNote || undefined,
      });
      toast.success('系统设置已保存');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="系统设置" />
        <LoadingBlock />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="系统设置"
        description="配置 Offer 有效期、匹配权重、脱敏策略与通知渠道"
        actions={
          <Button onClick={() => void save()} disabled={saving}>
            <Save className="size-4" /> {saving ? '保存中…' : '保存设置'}
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Timer className="size-4" /> Offer 设置
            </CardTitle>
            <CardDescription>新建 Offer 时默认使用的有效期。</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <Label className="w-28">默认有效期</Label>
              <Input
                type="number"
                min={1}
                className="w-28"
                value={offerValidDays}
                onChange={(event) => setOfferValidDays(event.target.value)}
              />
              <span className="text-sm text-muted-foreground">天</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4" /> 脱敏策略
            </CardTitle>
            <CardDescription>列表与导出默认应用的字段脱敏规则。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { key: 'maskName', label: '姓名脱敏', hint: '保留首字，其余以 * 代替' },
              { key: 'maskPhone', label: '手机号脱敏', hint: '隐藏中间四位' },
              { key: 'maskEmail', label: '邮箱脱敏', hint: '隐藏用户名中间字符' },
              { key: 'maskEducation', label: '院校脱敏', hint: '隐藏院校全称' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-4 rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.hint}</p>
                </div>
                <Switch
                  checked={Boolean(maskPolicy[item.key])}
                  onCheckedChange={(checked) => setMaskPolicy((prev) => ({ ...prev, [item.key]: checked }))}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="size-4" /> 匹配权重
            </CardTitle>
            <CardDescription>候选人匹配分按以下维度加权计算，合计需为 100。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {MATCH_WEIGHT_KEYS.map((key: MatchWeightKey) => (
                <div key={key} className="space-y-1.5">
                  <Label>{MATCH_WEIGHT_LABELS[key]}</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={weights[key]}
                      onChange={(event) => setWeights((prev) => ({ ...prev, [key]: Number(event.target.value) }))}
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">权重合计</span>
              <Badge variant={totalWeight === 100 ? 'default' : 'destructive'}>{totalWeight} / 100</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BellRing className="size-4" /> 通知渠道
            </CardTitle>
            <CardDescription>SMTP 未配置时通知将标记为「渠道未配置」，站内信不受影响。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">当前渠道状态：</span>
              {channelStatus ? (
                Object.entries(channelStatus).map(([key, value]) => (
                  <Badge key={key} variant={String(value) === 'configured' || value === true ? 'default' : 'secondary'}>
                    {key} · {String(value)}
                  </Badge>
                ))
              ) : (
                <Badge variant="secondary">未获取</Badge>
              )}
            </div>
            <Separator />
            <div className="space-y-1.5">
              <Label>渠道说明</Label>
              <Textarea
                rows={3}
                value={channelNote}
                onChange={(event) => setChannelNote(event.target.value)}
                placeholder="例如：当前仅启用站内通知，邮件渠道待运维配置 SMTP 后开启。"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
