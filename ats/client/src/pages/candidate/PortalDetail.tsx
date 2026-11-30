import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CalendarClock, FileText, ShieldCheck, Video } from 'lucide-react';
import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from '@shared/api.interface';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

interface Detail {
  application: {
    applicationNo: string; status: string; statusLabel: string; submittedAt: string; statusChangedAt: string; sourceChannel?: string;
  };
  candidate: {
    name: string; gender?: string; age?: number; ethnicity?: string; politicalStatus?: string; address?: string;
    educationLevel?: string; educationType?: string; school?: string; major?: string; expectedSalary?: string;
    email: string; phone: string; selfDescription?: string;
  };
  job: { title: string; location: string; salaryMin: number; salaryMax: number };
  company: { name: string };
  timeline: { id: string; from_status?: string; to_status: string; operator_name?: string; note?: string; created_at: string }[];
  interviews: {
    id: string; round: number; mode: string; modeLabel: string; scheduled_at: string; location?: string;
    meeting_link?: string; status: string; statusLabel: string; resultLabel: string;
  }[];
  offer: {
    id: string; offerNo: string; salary: number; salaryPeriod: string; startDate: string; expiresAt: string;
    offerStatus: string; offerStatusLabel: string; confirmToken: string; respondedAt?: string;
  } | null;
  notifications: { id: string; subject?: string; body?: string; channel: string; status: string; statusLabel: string; created_at: string }[];
  privacyRequests: { id: string; typeLabel: string; statusLabel: string; reason?: string; result_note?: string; created_at: string }[];
  resume: { fileName: string; fileSize: number; scanStatus: string; uploadedAt: string } | null;
  canCreatePrivacyRequest: boolean;
}

const STATUS_TEXT: Record<string, string> = {
  submitted: '你的投递已成功提交，HR 将在 3 个工作日内完成初筛。',
  screening: 'HR 正在评估你的资料，请耐心等待。',
  screening_passed: '恭喜通过初筛，我们会尽快与你沟通面试安排。',
  screening_failed: '本次暂未通过初筛，感谢你的关注。',
  interview_mode_pending: '初筛已通过，正在确认面试方式。',
  interview_scheduling: '面试安排中，请留意通知。',
  first_interview_passed: '初试已通过，后续安排请留意通知。',
  first_interview_failed: '本次面试暂未通过，感谢参与。',
  further_evaluation: '招聘团队正在进一步评估。',
  pending_hire: '你已进入待录用阶段，Offer 正在准备中。',
  offer_sent: 'Offer 已发送，请在有效期内确认。',
  offer_confirmed: '你已接受 Offer，期待你的加入。',
  hired: '欢迎加入！请按 Offer 约定的时间到岗。',
  not_hired: '本次招聘流程已结束，祝你前程似锦。',
  candidate_withdrawn: '你已撤回本次投递。',
  closed: '该投递已关闭。',
};

export default function PortalDetail() {
  const { token = '' } = useParams();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [privacyType, setPrivacyType] = useState('anonymize');
  const [privacyReason, setPrivacyReason] = useState('');
  const [privacyLoading, setPrivacyLoading] = useState(false);
  const [offerLoading, setOfferLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get<Detail>(`/public/portal/${token}`);
      setDetail(res.data);
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, '投递记录不存在或链接已失效'));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const respondOffer = async (action: 'accept' | 'decline') => {
    if (!detail?.offer) return;
    setOfferLoading(true);
    try {
      await http.post(`/public/offers/${detail.offer.confirmToken}/respond`, { action });
      toast.success(action === 'accept' ? '已接受 Offer' : '已放弃 Offer');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '操作失败'));
    } finally {
      setOfferLoading(false);
    }
  };

  const submitPrivacy = async () => {
    if (!privacyReason.trim()) { toast.error('请填写申请理由'); return; }
    setPrivacyLoading(true);
    try {
      await http.post('/public/privacy-requests', {
        accessToken: token,
        type: privacyType,
        reason: privacyReason.trim(),
      });
      toast.success('隐私申请已提交，等待管理员处理');
      setPrivacyReason('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '提交失败'));
    } finally {
      setPrivacyLoading(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (error || !detail) {
    return <EmptyState title="无法查看投递" description={error} action={<Button asChild variant="outline"><Link to="/portal">返回查询</Link></Button>} />;
  }

  return (
    <div className="space-y-4 pb-10">
      <Link to="/portal" className="inline-flex items-center gap-1 text-xs text-[#8d8577]">
        <ArrowLeft className="h-3.5 w-3.5" /> 返回投递列表
      </Link>

      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardContent className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-lg font-semibold">{detail.job.title}</div>
              <div className="mt-1 flex items-center gap-1 text-xs text-[#8d8577]"><Building2 className="h-3.5 w-3.5" />{detail.company.name} · {detail.job.location}</div>
              <div className="mt-1 text-xs text-[#8d8577]">投递编号：{detail.application.applicationNo}</div>
            </div>
            <StatusBadge value={detail.application.status} label={detail.application.statusLabel} />
          </div>
          <div className="mt-3 rounded-xl bg-[#faf7f1] p-3 text-xs leading-relaxed text-[#4b453c]">
            {STATUS_TEXT[detail.application.status] || '状态已更新。'}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">我的资料</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {[
              ['姓名', detail.candidate.name], ['性别 / 年龄', `${detail.candidate.gender || '-'} / ${detail.candidate.age || '-'}`],
              ['居住地', detail.candidate.address || '-'],
              ['学历', `${detail.candidate.educationLevel || '-'} · ${detail.candidate.educationType || '-'}`],
              ['学校 / 专业', `${detail.candidate.school || '-'} / ${detail.candidate.major || '-'}`],
              ['手机号', detail.candidate.phone], ['邮箱', detail.candidate.email],
              ['期望薪资', detail.candidate.expectedSalary || '未填写'],
            ].map(([label, value]) => (
              <div key={label as string} className="flex justify-between gap-3 border-b border-dashed border-[#eee7db] py-1 last:border-0">
                <span className="text-[#8d8577]">{label}</span>
                <span className="text-right text-[#1f2937]">{value || '-'}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">简历</CardTitle></CardHeader>
          <CardContent className="text-xs">
            {detail.resume ? (
              <div className="flex items-start gap-2 rounded-lg bg-[#faf7f1] p-3">
                <FileText className="mt-0.5 h-4 w-4 text-[#a16207]" />
                <div>
                  <div className="font-medium text-[#1f2937]">{detail.resume.fileName}</div>
                  <div className="mt-1 text-[#8d8577]">{(detail.resume.fileSize / 1024).toFixed(0)} KB · 校验 {detail.resume.scanStatus}</div>
                  <div className="text-[#8d8577]">上传于 {fmtDateTime(detail.resume.uploadedAt)}</div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#e2d8c8] p-3 text-[#8d8577]">尚未上传简历</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardHeader className="pb-2"><CardTitle className="text-sm">状态时间线</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {detail.timeline.map((item, index) => (
              <div key={item.id} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div className={`mt-1 h-2.5 w-2.5 rounded-full ${index === detail.timeline.length - 1 ? 'bg-[#a16207]' : 'bg-[#d9cfbd]'}`} />
                  {index < detail.timeline.length - 1 ? <div className="w-px flex-1 bg-[#e8e1d5]" /> : null}
                </div>
                <div className="pb-2">
                  <div className="text-xs font-medium text-[#1f2937]">
                    {APPLICATION_STATUS_LABELS[item.to_status as ApplicationStatus] || item.to_status}
                  </div>
                  <div className="text-[11px] text-[#8d8577]">{fmtDateTime(item.created_at)} · {item.operator_name || '系统'}</div>
                  {item.note ? <div className="mt-0.5 text-[11px] text-[#8d8577]">{item.note}</div> : null}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {detail.interviews.length ? (
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">面试安排</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {detail.interviews.map((interview) => (
              <div key={interview.id} className="rounded-xl border border-[#e8e1d5] p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium">
                    <CalendarClock className="h-4 w-4 text-[#a16207]" />
                    第 {interview.round} 轮 · {interview.modeLabel}
                  </div>
                  <StatusBadge value={interview.status} label={interview.statusLabel} />
                </div>
                <div className="mt-1 text-xs text-[#4b453c]">{fmtDateTime(interview.scheduled_at)}</div>
                {interview.location ? <div className="mt-1 text-[11px] text-[#8d8577]">{interview.location}</div> : null}
                {interview.meeting_link ? (
                  <a className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#a16207]" href={interview.meeting_link} target="_blank" rel="noreferrer">
                    <Video className="h-3.5 w-3.5" /> 进入会议
                  </a>
                ) : null}
                {interview.resultLabel ? <div className="mt-1 text-[11px] text-[#8d8577]">结果：{interview.resultLabel}</div> : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {detail.offer ? (
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardHeader className="pb-2"><CardTitle className="text-sm">Offer</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-mono text-[#8d8577]">{detail.offer.offerNo}</div>
              <StatusBadge value={detail.offer.offerStatus} label={detail.offer.offerStatusLabel} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#faf7f1] p-2"><div className="text-[#8d8577]">薪资</div><div className="mt-0.5 font-semibold">{detail.offer.salary} {detail.offer.salaryPeriod}</div></div>
              <div className="rounded-lg bg-[#faf7f1] p-2"><div className="text-[#8d8577]">入职日期</div><div className="mt-0.5 font-semibold">{fmtDate(detail.offer.startDate)}</div></div>
              <div className="rounded-lg bg-[#faf7f1] p-2"><div className="text-[#8d8577]">有效期至</div><div className="mt-0.5 font-semibold">{fmtDateTime(detail.offer.expiresAt)}</div></div>
              <div className="rounded-lg bg-[#faf7f1] p-2"><div className="text-[#8d8577]">岗位</div><div className="mt-0.5 font-semibold">{detail.job.title}</div></div>
            </div>
            {detail.offer.offerStatus === 'sent' ? (
              <div className="flex gap-2 pt-1">
                <Button className="h-10 flex-1 bg-[#a16207] hover:bg-[#8a5206]" disabled={offerLoading} onClick={() => void respondOffer('accept')}>
                  接受 Offer
                </Button>
                <Button variant="outline" className="h-10 flex-1 border-[#d9cfbd]" disabled={offerLoading} onClick={() => void respondOffer('decline')}>
                  放弃 Offer
                </Button>
              </div>
            ) : (
              <div className="text-[11px] text-[#8d8577]">Offer 当前状态不可操作。</div>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardHeader className="pb-2"><CardTitle className="text-sm">通知记录</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {detail.notifications.length === 0 ? (
            <div className="text-xs text-[#8d8577]">暂无通知记录</div>
          ) : detail.notifications.slice(0, 8).map((n) => (
            <details key={n.id} className="rounded-lg border border-[#e8e1d5] px-3 py-2 text-xs">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                <span className="truncate font-medium text-[#1f2937]">{n.subject || '通知'}</span>
                <span className="flex shrink-0 items-center gap-2 text-[10px] text-[#8d8577]">
                  <StatusBadge value={n.status} label={n.statusLabel} />
                  {fmtDateTime(n.created_at)}
                </span>
              </summary>
              <div className="mt-2 whitespace-pre-wrap border-t border-dashed border-[#eee7db] pt-2 text-[11px] leading-relaxed text-[#6b6154]">{n.body}</div>
            </details>
          ))}
        </CardContent>
      </Card>

      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-1.5 text-sm"><ShieldCheck className="h-4 w-4" /> 隐私申请</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {detail.privacyRequests.length ? (
            <div className="space-y-1.5">
              {detail.privacyRequests.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-[#faf7f1] px-3 py-2 text-xs">
                  <div>
                    <div className="font-medium">{p.typeLabel}申请</div>
                    <div className="text-[11px] text-[#8d8577]">{p.reason || '-'} · {fmtDateTime(p.created_at)}</div>
                    {p.result_note ? <div className="text-[11px] text-[#8d8577]">处理说明：{p.result_note}</div> : null}
                  </div>
                  <StatusBadge value={p.statusLabel} label={p.statusLabel} />
                </div>
              ))}
            </div>
          ) : null}
          {detail.canCreatePrivacyRequest ? (
            <>
              <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
                <Select value={privacyType} onValueChange={setPrivacyType}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anonymize">匿名化处理</SelectItem>
                    <SelectItem value="delete">删除个人资料</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea rows={2} className="min-h-10" placeholder="请说明申请理由" value={privacyReason} onChange={(e) => setPrivacyReason(e.target.value)} />
              </div>
              <Button variant="outline" className="h-9 w-full border-[#d9cfbd]" disabled={privacyLoading} onClick={() => void submitPrivacy()}>
                {privacyLoading ? '提交中...' : '提交隐私申请'}
              </Button>
            </>
          ) : (
            <div className="text-[11px] text-[#8d8577]">已有待处理的隐私申请，请等待管理员处理。</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
