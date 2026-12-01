import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Mail, Phone, Search, ShieldCheck } from 'lucide-react';

import { getApiErrorMessage } from '@/lib/api-error';
import { http } from '@/lib/http';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';

interface PortalMatch {
  accessToken: string;
  applicationNo: string;
  jobTitle: string;
  companyName: string;
  status: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

function normalizeMatch(item: unknown): PortalMatch | null {
  const rec = asRecord(item);
  const application = asRecord(rec.application ?? rec);
  const job = asRecord(application.job ?? rec.job ?? {});
  const accessToken = asText(
    rec.access_token ?? rec.accessToken ?? rec.token ?? application.access_token ?? application.accessToken,
  );
  if (!accessToken) return null;
  return {
    accessToken,
    applicationNo: asText(rec.application_no ?? rec.applicationNo ?? application.application_no),
    jobTitle: asText(job.title ?? rec.job_title ?? application.job_title) || '投递记录',
    companyName: asText(job.company_name ?? rec.company_name ?? asRecord(job.company).name),
    status: asText(rec.status ?? application.status),
  };
}

function toMatches(payload: unknown): PortalMatch[] {
  const root = asRecord(payload);
  const candidateLists = [root.items, root.applications, root.matches, root.records, root.results, payload];
  for (const list of candidateLists) {
    if (Array.isArray(list)) {
      return list.map(normalizeMatch).filter((item): item is PortalMatch => Boolean(item));
    }
  }
  const single = normalizeMatch(root.application ?? root.record ?? root);
  return single ? [single] : [];
}

export function CandidatePortal() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<PortalMatch[] | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setError('请输入投递时填写的 11 位手机号');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('请输入投递时填写的邮箱');
      return;
    }

    setLoading(true);
    try {
      const res = await http.post('/public/portal/lookup', {
        phone: phone.trim(),
        email: email.trim(),
      });
      const list = toMatches(res.data);
      if (list.length === 1) {
        navigate(`/portal/${list[0].accessToken}`);
        return;
      }
      setMatches(list);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 404) {
        setMatches([]);
      } else {
        setError(getApiErrorMessage(err, '查询失败，请稍后重试'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-6 space-y-2 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Search className="size-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">投递进度查询</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          输入投递时填写的手机号与邮箱，进入专属门户查看进度、面试与 Offer。
        </p>
      </div>

      <Card className="border-cream-border p-5 sm:p-6">
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor="portal-phone" className="flex items-center gap-1.5 text-sm">
              <Phone className="size-4 text-muted-foreground" />
              手机号
            </Label>
            <Input
              id="portal-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="请输入 11 位手机号"
              className="h-12 border-cream-border text-base"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="portal-email" className="flex items-center gap-1.5 text-sm">
              <Mail className="size-4 text-muted-foreground" />
              邮箱
            </Label>
            <Input
              id="portal-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="请输入投递时填写的邮箱"
              className="h-12 border-cream-border text-base"
            />
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}

          <Button type="submit" disabled={loading} className="h-12 w-full">
            {loading ? '查询中…' : '查询投递记录'}
            <ArrowRight className="size-4" />
          </Button>
        </form>

        <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          同一 IP 每分钟最多查询 10 次；查询结果仅展示脱敏信息。如忘记联系方式，请与招聘顾问联系。
        </p>
      </Card>

      {matches !== null ? (
        <div className="mt-6 space-y-3">
          {matches.length === 0 ? (
            <EmptyState
              title="未找到投递记录"
              description="请确认手机号与邮箱是否与投递时一致，或直接通过投递成功页的二维码进入。"
              action={
                <Button asChild variant="outline">
                  <Link to="/">返回职位列表</Link>
                </Button>
              }
            />
          ) : (
            matches.map((item) => (
              <Link
                key={item.accessToken}
                to={`/portal/${item.accessToken}`}
                className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-cream-border bg-card p-4 transition-shadow hover:shadow-md"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{item.jobTitle}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {[item.companyName, item.applicationNo].filter(Boolean).join(' · ') || '投递记录'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.status ? <StatusBadge status={item.status} /> : null}
                  <ArrowRight className="size-4 text-muted-foreground" />
                </div>
              </Link>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

export default CandidatePortal;
