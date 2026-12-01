import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  CircleSlash,
  MapPin,
  PartyPopper,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';

import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtMoney } from '@/lib/format';
import { http } from '@/lib/http';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';

interface OfferDetail {
  offerNo: string;
  candidateName: string;
  jobTitle: string;
  companyName: string;
  salary: string;
  startDate: string;
  expireAt: string;
  location: string;
  status: string;
  note: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

function normalizeOffer(payload: unknown): OfferDetail {
  const root = asRecord(payload);
  const offer = asRecord(root.offer ?? root);
  const application = asRecord(offer.application ?? root.application ?? {});
  const job = asRecord(offer.job ?? application.job ?? root.job ?? {});
  const candidate = asRecord(offer.candidate ?? application.candidate ?? root.candidate ?? {});
  const min = offer.salary_min ?? offer.salaryMin;
  const max = offer.salary_max ?? offer.salaryMax;
  const salaryValue = offer.salary;
  const salary =
    asText(offer.salary_text ?? offer.salaryText) ||
    (typeof salaryValue === 'number'
      ? fmtMoney(salaryValue)
      : asText(salaryValue)) ||
    (typeof min === 'number' || typeof max === 'number' ? `${asText(min)}-${asText(max)} 元/月` : '—');
  const status = offer.expired || root.expired
    ? 'expired'
    : asText(offer.status ?? offer.flow_status ?? offer.offer_status);

  return {
    offerNo: asText(offer.offer_no ?? offer.offerNo),
    candidateName: asText(candidate.name ?? offer.candidate_name ?? application.candidate_name),
    jobTitle: asText(job.title ?? offer.job_title ?? application.job_title) || '录用职位',
    companyName: asText(job.company_name ?? offer.company_name ?? asRecord(job.company).name),
    salary,
    startDate: asText(offer.start_date ?? offer.startDate ?? offer.onboard_date),
    expireAt: asText(offer.expire_at ?? offer.expireAt ?? offer.expires_at ?? offer.valid_until),
    location: asText(offer.work_location ?? offer.location ?? job.location ?? job.city),
    status,
    note: asText(offer.note ?? offer.remark ?? offer.message),
  };
}

export function CandidateOfferRespond() {
  const { token = '' } = useParams();
  const [offer, setOffer] = useState<OfferDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [action, setAction] = useState<'accept' | 'decline' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);
    void http
      .get(`/public/offers/${encodeURIComponent(token)}`)
      .then((res) => {
        if (!cancelled) setOffer(normalizeOffer(res.data));
      })
      .catch((err) => {
        if (cancelled) return;
        const status = (err as { response?: { status?: number } }).response?.status;
        if (status === 404 || status === 410) setNotFound(true);
        else setError(getApiErrorMessage(err, '无法加载 Offer'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const respond = async () => {
    if (!action) return;
    setSubmitting(true);
    try {
      await http.post(`/public/offers/${encodeURIComponent(token)}/respond`, { action });
      setOffer((prev) =>
        prev
          ? { ...prev, status: action === 'accept' ? 'candidate_confirmed' : 'candidate_declined' }
          : prev,
      );
      setAction(null);
      toast.success(action === 'accept' ? '已接受 Offer' : '已放弃 Offer');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '操作失败，请稍后重试'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6">
        <LoadingBlock rows={6} label="正在加载 Offer…" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <EmptyState
          title="Offer 链接已失效"
          description="该 Offer 回应链接不存在或已过期，请联系招聘顾问获取最新链接。"
          action={
            <Button asChild>
              <Link to="/portal">返回投递门户</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (error || !offer) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <EmptyState title="加载失败" description={error ?? '请稍后重试'} />
      </div>
    );
  }

  const isSent = offer.status === 'sent';
  const isAccepted = offer.status === 'candidate_confirmed';
  const isDeclined = offer.status === 'candidate_declined';
  const isExpired = offer.status === 'expired';

  if (isAccepted || isDeclined) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <Card className="border-cream-border p-8 text-center">
          <div
            className={
              isAccepted
                ? 'mx-auto flex size-16 items-center justify-center rounded-full bg-success/10 text-success'
                : 'mx-auto flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground'
            }
          >
            {isAccepted ? <PartyPopper className="size-8" /> : <CircleSlash className="size-8" />}
          </div>
          <h1 className="mt-5 text-xl font-semibold">
            {isAccepted ? '已接受 Offer' : '已放弃 Offer'}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {isAccepted
              ? '感谢确认，招聘顾问会与你联系后续入职事宜。'
              : '已记录你的选择，如有疑问请联系招聘顾问。'}
          </p>
          <Button asChild variant="outline" className="mt-6 h-11">
            <Link to="/portal">
              <ArrowLeft className="size-4" />
              返回投递门户
            </Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 sm:px-6 sm:py-10">
      <Link to="/portal" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        投递门户
      </Link>

      <Card className="mt-2 overflow-hidden border-cream-border">
        <div className="bg-ink px-6 py-6 text-white">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-white/60">{offer.companyName || '录用通知'}</p>
            <StatusBadge status={offer.status} type="offer" className="border-white/20 bg-white/10 text-white" />
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">{offer.jobTitle}</h1>
          <p className="mt-1 text-sm text-white/70">
            {offer.candidateName ? `${offer.candidateName}，` : ''}恭喜你获得录用意向。
          </p>
        </div>

        <div className="space-y-4 p-6">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <Wallet className="mt-0.5 size-4 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">薪资</p>
                <p className="font-medium">{offer.salary}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 size-4 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">入职日期</p>
                <p className="font-medium">{fmtDate(offer.startDate)}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">工作地点</p>
                <p className="font-medium">{offer.location || '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <BadgeCheck className="mt-0.5 size-4 text-primary" />
              <div>
                <p className="text-xs text-muted-foreground">回应截止</p>
                <p className="font-medium">{fmtDate(offer.expireAt)}</p>
              </div>
            </div>
          </div>

          {offer.offerNo ? (
            <p className="text-xs text-muted-foreground">Offer 编号：{offer.offerNo}</p>
          ) : null}

          {offer.note ? (
            <div className="rounded-lg bg-secondary/50 p-3 text-xs leading-relaxed text-muted-foreground">
              {offer.note}
            </div>
          ) : null}

          {isExpired ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              该 Offer 已过期，如有疑问请联系招聘顾问。
            </div>
          ) : isSent ? (
            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <Button className="h-12 flex-1" onClick={() => setAction('accept')}>
                接受 Offer
              </Button>
              <Button variant="outline" className="h-12 flex-1" onClick={() => setAction('decline')}>
                放弃 Offer
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">当前 Offer 状态：{offer.status || '未知'}</p>
          )}
        </div>
      </Card>

      <Dialog open={Boolean(action)} onOpenChange={(open) => !open && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{action === 'accept' ? '确认接受 Offer？' : '确认放弃 Offer？'}</DialogTitle>
            <DialogDescription>
              {action === 'accept'
                ? '确认后我们会启动入职流程，请确保入职日期无误。'
                : '放弃后该 Offer 将失效，此操作不可撤销。'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setAction(null)} disabled={submitting}>
              取消
            </Button>
            <Button
              variant={action === 'decline' ? 'destructive' : 'default'}
              className="h-11"
              onClick={() => void respond()}
              disabled={submitting}
            >
              {submitting ? '提交中…' : action === 'accept' ? '确认接受' : '确认放弃'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default CandidateOfferRespond;
