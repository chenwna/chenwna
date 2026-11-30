import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, CheckCircle2, XCircle } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface OfferInfo {
  offerNo: string;
  candidateName: string;
  jobTitle: string;
  companyName: string;
  salary: number;
  salaryPeriod: string;
  startDate: string;
  expiresAt: string;
  offerStatus: string;
  offerStatusLabel: string;
  conditions?: string;
  respondedAt?: string;
}

export default function OfferRespond() {
  const { token = '' } = useParams();
  const [offer, setOffer] = useState<OfferInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'accept' | 'decline' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get<OfferInfo>(`/public/offers/${token}`);
      setOffer(res.data);
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Offer 不存在或链接已失效'));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const respond = async () => {
    if (!pending) return;
    setSubmitting(true);
    try {
      await http.post(`/public/offers/${token}/respond`, { action: pending });
      setPending(null);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, '操作失败'));
      setPending(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (error || !offer) {
    return <EmptyState title="无法打开 Offer" description={error} action={<Button asChild variant="outline"><Link to="/">返回首页</Link></Button>} />;
  }

  const expired = offer.offerStatus === 'expired';
  const terminal = ['candidate_confirmed', 'candidate_declined', 'expired', 'archived', 'cancelled'].includes(offer.offerStatus);

  return (
    <div className="mx-auto max-w-[720px] px-4 py-8">
      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardContent className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-[#8d8577]">录用通知 · {offer.offerNo}</div>
              <h1 className="mt-1 text-xl font-semibold">{offer.companyName}</h1>
              <div className="mt-1 flex items-center gap-1 text-xs text-[#8d8577]"><Building2 className="h-3.5 w-3.5" />{offer.jobTitle}</div>
            </div>
            <StatusBadge value={offer.offerStatus} label={offer.offerStatusLabel} />
          </div>

          <div className="mt-5 rounded-2xl bg-[#faf7f1] p-4">
            <div className="text-sm text-[#4b453c]">你好，{offer.candidateName}：</div>
            <p className="mt-2 text-sm leading-relaxed text-[#4b453c]">
              恭喜你通过 {offer.companyName} 的招聘流程，我们诚挚邀请你加入 {offer.jobTitle} 岗位。
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-white p-3"><div className="text-[11px] text-[#8d8577]">薪资</div><div className="mt-1 text-lg font-semibold">{offer.salary} {offer.salaryPeriod}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[11px] text-[#8d8577]">入职日期</div><div className="mt-1 text-lg font-semibold">{fmtDate(offer.startDate)}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[11px] text-[#8d8577]">有效期至</div><div className="mt-1 text-sm font-medium">{fmtDateTime(offer.expiresAt)}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[11px] text-[#8d8577]">当前状态</div><div className="mt-1 text-sm font-medium">{offer.offerStatusLabel}</div></div>
            </div>
            {offer.conditions ? (
              <div className="mt-3 rounded-xl bg-white p-3 text-xs leading-relaxed text-[#4b453c]">
                <div className="mb-1 text-[11px] text-[#8d8577]">附加条件</div>
                {offer.conditions}
              </div>
            ) : null}
          </div>

          {terminal ? (
            <div className="mt-5 text-center text-sm text-[#6b6154]">
              {expired ? '该 Offer 已过期。' : offer.offerStatus === 'candidate_confirmed' ? '你已接受该 Offer，期待你的加入。' : offer.offerStatus === 'candidate_declined' ? '你已放弃该 Offer。' : '该 Offer 已结束。'}
            </div>
          ) : (
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Button className="h-11 bg-[#a16207] hover:bg-[#8a5206]" onClick={() => setPending('accept')}>
                <CheckCircle2 className="mr-1 h-4 w-4" /> 接受 Offer
              </Button>
              <Button variant="outline" className="h-11 border-[#d9cfbd]" onClick={() => setPending('decline')}>
                <XCircle className="mr-1 h-4 w-4" /> 放弃 Offer
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(pending)} onOpenChange={(open) => { if (!open) setPending(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{pending === 'accept' ? '确认接受 Offer？' : '确认放弃 Offer？'}</DialogTitle>
            <DialogDescription>
              {pending === 'accept' ? '接受后招聘团队会与你联系入职事宜。' : '放弃后本次 Offer 将进入结束状态，不可撤销。'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>取消</Button>
            <Button
              className={pending === 'accept' ? 'bg-[#a16207] hover:bg-[#8a5206]' : ''}
              variant={pending === 'accept' ? 'default' : 'destructive'}
              disabled={submitting}
              onClick={() => void respond()}
            >
              {submitting ? '提交中...' : '确认'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
