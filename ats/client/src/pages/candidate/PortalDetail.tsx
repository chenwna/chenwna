import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  Download,
  FileText,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import { toast } from 'sonner';

import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney, relativeHours } from '@/lib/format';
import { http } from '@/lib/http';
import {
  APPLICATION_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  PRIVACY_REQUEST_TYPE_LABELS,
  type ApplicationStatus,
  type PrivacyRequestType,
} from '../../../../shared/api.interface';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';

interface TimelineItem {
  key: string;
  title: string;
  description: string;
  time: string;
  status: string;
}

interface InterviewItem {
  id: string;
  round: string;
  time: string;
  mode: string;
  location: string;
  status: string;
  result: string;
}

interface OfferItem {
  id: string;
  offerNo: string;
  salary: string;
  startDate: string;
  expireAt: string;
  status: string;
  confirmToken: string;
}

interface NotificationItem {
  id: string;
  title: string;
  content: string;
  time: string;
  status: string;
}

interface PrivacyItem {
  id: string;
  type: string;
  status: string;
  reason: string;
  time: string;
}

interface ResumeInfo {
  name: string;
  url?: string;
  uploadedAt: string;
}

interface PortalData {
  applicationNo: string;
  status: string;
  jobTitle: string;
  companyName: string;
  location: string;
  appliedAt: string;
  timeline: TimelineItem[];
  interviews: InterviewItem[];
  offers: OfferItem[];
  notifications: NotificationItem[];
  privacyRequests: PrivacyItem[];
  resume: ResumeInfo | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function normalizeTimeline(items: unknown[]): TimelineItem[] {
  return items.map((item, index) => {
    const rec = asRecord(item);
    const toStatus = asText(rec.to_status ?? rec.toStatus);
    return {
      key: asText(rec.id) || `timeline-${index}`,
      title:
        asText(rec.title ?? rec.label ?? rec.status_text ?? rec.statusText ?? rec.status) ||
        APPLICATION_STATUS_LABELS[toStatus as ApplicationStatus] ||
        toStatus,
      description: asText(rec.description ?? rec.note ?? rec.remark ?? rec.detail),
      time: asText(rec.time ?? rec.created_at ?? rec.createdAt ?? rec.at ?? rec.occurred_at),
      status: asText(rec.status ?? toStatus),
    };
  });
}

function normalizeInterviews(items: unknown[]): InterviewItem[] {
  return items.map((item, index) => {
    const rec = asRecord(item);
    return {
      id: asText(rec.id) || `interview-${index}`,
      round: asText(rec.round_type ?? rec.round ?? rec.round_name ?? rec.type),
      time: asText(rec.scheduled_at ?? rec.interview_time ?? rec.time ?? rec.starts_at),
      mode: asText(rec.mode ?? rec.interview_mode),
      location: asText(rec.location ?? rec.address ?? rec.meeting_url ?? rec.meetingUrl),
      status: asText(rec.status),
      result: asText(rec.result),
    };
  });
}

function normalizeOffers(items: unknown[]): OfferItem[] {
  return items.map((item, index) => {
    const rec = asRecord(item);
    const min = rec.salary_min ?? rec.salaryMin;
    const max = rec.salary_max ?? rec.salaryMax;
    const salaryValue = rec.salary;
    let salary = asText(rec.salary_text ?? rec.salaryText);
    if (!salary) {
      salary =
        typeof salaryValue === 'number'
          ? fmtMoney(salaryValue)
          : asText(salaryValue) ||
            (typeof min === 'number' || typeof max === 'number'
              ? `${asText(min)}-${asText(max)} 元/月`
              : '');
    }
    return {
      id: asText(rec.id) || `offer-${index}`,
      offerNo: asText(rec.offer_no ?? rec.offerNo),
      salary,
      startDate: asText(rec.start_date ?? rec.startDate ?? rec.onboard_date),
      expireAt: asText(rec.expire_at ?? rec.expireAt ?? rec.expires_at ?? rec.valid_until),
      status: asText(rec.status ?? rec.flow_status ?? rec.offer_status),
      confirmToken: asText(rec.confirm_token ?? rec.confirmToken ?? rec.token),
    };
  });
}

function normalizeNotifications(items: unknown[]): NotificationItem[] {
  return items.map((item, index) => {
    const rec = asRecord(item);
    return {
      id: asText(rec.id) || `notification-${index}`,
      title: asText(rec.title ?? rec.subject ?? rec.template_name ?? rec.template_code),
      content: asText(rec.content ?? rec.body ?? rec.message),
      time: asText(rec.created_at ?? rec.createdAt ?? rec.sent_at ?? rec.time),
      status: asText(rec.status),
    };
  });
}

function normalizePrivacy(items: unknown[]): PrivacyItem[] {
  return items.map((item, index) => {
    const rec = asRecord(item);
    return {
      id: asText(rec.id) || `privacy-${index}`,
      type: asText(rec.type),
      status: asText(rec.status),
      reason: asText(rec.reason ?? rec.note),
      time: asText(rec.created_at ?? rec.createdAt ?? rec.time),
    };
  });
}

function normalizeResume(value: unknown): ResumeInfo | null {
  const rec = asRecord(value);
  const name = asText(rec.file_name ?? rec.fileName ?? rec.name);
  const uploadedAt = asText(rec.created_at ?? rec.createdAt ?? rec.uploaded_at ?? rec.uploadedAt);
  const url = asText(rec.url ?? rec.download_url ?? rec.downloadUrl ?? rec.file_path ?? rec.filePath);
  if (!name && !url && !uploadedAt) return null;
  return {
    name: name || '简历文件',
    url: url || undefined,
    uploadedAt,
  };
}

function normalizePortal(payload: unknown): PortalData {
  const root = asRecord(payload);
  const application = asRecord(root.application ?? root);
  const job = asRecord(application.job ?? root.job ?? {});
  const offers = normalizeOffers([
    ...asList(root.offers),
    ...(root.offer ? [root.offer] : []),
    ...(application.offer ? [application.offer] : []),
  ]);

  return {
    applicationNo: asText(application.application_no ?? application.applicationNo ?? root.application_no),
    status: asText(application.status ?? root.status),
    jobTitle: asText(job.title ?? application.job_title ?? root.job_title) || '投递记录',
    companyName: asText(job.company_name ?? application.company_name ?? asRecord(job.company).name),
    location: asText(job.location ?? job.city ?? application.location),
    appliedAt: asText(
      application.created_at ?? application.createdAt ?? application.applied_at ?? application.submitted_at,
    ),
    timeline: normalizeTimeline(
      asList(
        root.timeline ??
          root.timelines ??
          root.status_logs ??
          root.statusLogs ??
          root.statusHistory ??
          root.status_history,
      ),
    ),
    interviews: normalizeInterviews(asList(root.interviews ?? application.interviews)),
    offers,
    notifications: normalizeNotifications(
      asList(root.notifications ?? root.notification ?? application.notifications),
    ),
    privacyRequests: normalizePrivacy(
      asList(root.privacyRequests ?? root.privacy_requests ?? root.privacy ?? application.privacyRequests),
    ),
    resume: normalizeResume(root.resume ?? application.resume),
  };
}

function Section({
  title,
  icon,
  children,
  action,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-cream-border p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {icon}
          </span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function CandidatePortalDetail() {
  const { token = '' } = useParams();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [privacyType, setPrivacyType] = useState<PrivacyRequestType>('delete');
  const [privacyReason, setPrivacyReason] = useState('');
  const [privacySubmitting, setPrivacySubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await http.get(`/public/portal/${encodeURIComponent(token)}`);
      setData(normalizePortal(res.data));
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 404 || status === 410) {
        setNotFound(true);
      } else {
        setError(getApiErrorMessage(err, '无法加载投递详情'));
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitPrivacy = async () => {
    setPrivacySubmitting(true);
    try {
      await http.post('/public/privacy-requests', {
        accessToken: token,
        type: privacyType,
        reason: privacyReason.trim(),
      });
      toast.success('隐私申请已提交，我们会尽快处理');
      setPrivacyOpen(false);
      setPrivacyReason('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '提交失败，请稍后重试'));
    } finally {
      setPrivacySubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <LoadingBlock rows={8} label="正在加载投递详情…" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <EmptyState
          title="链接已失效"
          description="该投递门户链接不存在或已过期，请通过手机号与邮箱重新查询。"
          action={
            <Button asChild>
              <Link to="/portal">重新查询</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <EmptyState
          title="加载失败"
          description={error ?? '请稍后重试'}
          action={<Button onClick={() => void load()}>重试</Button>}
        />
      </div>
    );
  }

  const activeOffer = data.offers[0];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8 sm:px-6 sm:py-10">
      <Link to="/portal" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        投递查询
      </Link>

      <Card className="border-cream-border bg-gradient-to-br from-ink to-[hsl(215_50%_24%)] p-6 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs text-white/60">{data.companyName || '招聘企业'}</p>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{data.jobTitle}</h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-white/65">
              {data.applicationNo ? <span>投递编号 {data.applicationNo}</span> : null}
              {data.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {data.location}
                </span>
              ) : null}
              {data.appliedAt ? <span>投递于 {fmtDate(data.appliedAt)}</span> : null}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={data.status} className="border-white/20 bg-white/10 text-white" />
            <Button
              variant="ghost"
              size="sm"
              className="h-11 text-white/70 hover:bg-white/10 hover:text-white"
              onClick={() => void load()}
            >
              <Loader2 className="size-3.5" />
              刷新
            </Button>
          </div>
        </div>
      </Card>

      {activeOffer && activeOffer.status === 'sent' && activeOffer.confirmToken ? (
        <Card className="border-amber-200 bg-amber-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                <Sparkles className="size-4" />
                你收到了一份 Offer
              </p>
              <p className="mt-1 text-xs text-amber-800/80">
                {activeOffer.salary ? `${activeOffer.salary} · ` : ''}
                有效期至 {fmtDate(activeOffer.expireAt)}
              </p>
            </div>
            <Button asChild className="h-11">
              <Link to={`/offers/respond/${activeOffer.confirmToken}`}>查看并回应</Link>
            </Button>
          </div>
        </Card>
      ) : null}

      <Section title="投递时间线" icon={<CalendarClock className="size-4" />}>
        {data.timeline.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无时间线记录。</p>
        ) : (
          <ol className="space-y-4">
            {data.timeline.map((item, index) => (
              <li key={item.key} className="relative flex gap-3 pl-1">
                <div className="flex flex-col items-center">
                  <span className="mt-1 size-2.5 rounded-full bg-primary" />
                  {index < data.timeline.length - 1 ? <span className="mt-1 w-px flex-1 bg-border" /> : null}
                </div>
                <div className="-mt-0.5 min-w-0 flex-1 pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{item.title || item.status}</p>
                    {item.time ? (
                      <span className="text-[11px] text-muted-foreground">{fmtDateTime(item.time)}</span>
                    ) : null}
                  </div>
                  {item.description ? (
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="面试安排" icon={<Video className="size-4" />}>
        {data.interviews.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无面试安排，请留意通知。</p>
        ) : (
          <div className="space-y-3">
            {data.interviews.map((item) => (
              <div key={item.id} className="rounded-lg border border-cream-border bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {item.round || '面试'}
                    {item.mode ? <span className="ml-2 text-xs text-muted-foreground">{item.mode}</span> : null}
                  </p>
                  <StatusBadge status={item.status} type="interview" />
                </div>
                <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
                  <span>时间：{fmtDateTime(item.time)}</span>
                  {item.location ? <span>地点 / 链接：{item.location}</span> : null}
                  {item.result ? <span>结果：{item.result}</span> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Offer" icon={<FileText className="size-4" />}>
        {data.offers.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无 Offer。</p>
        ) : (
          <div className="space-y-3">
            {data.offers.map((offer) => (
              <div key={offer.id} className="rounded-lg border border-cream-border bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">Offer {offer.offerNo || ''}</p>
                  <StatusBadge status={offer.status} type="offer" />
                </div>
                <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <span>薪资：{offer.salary || '—'}</span>
                  <span>入职日期：{fmtDate(offer.startDate)}</span>
                  <span>有效期至：{fmtDate(offer.expireAt)}</span>
                </div>
                {offer.status === 'sent' && offer.confirmToken ? (
                  <Button asChild size="sm" className="mt-3 h-11">
                    <Link to={`/offers/respond/${offer.confirmToken}`}>回应 Offer</Link>
                  </Button>
                ) : null}
                {offer.status === 'sent' && !offer.confirmToken ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    请通过 Offer 通知邮件中的专属链接进行接受或放弃操作。
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title="简历"
        icon={<FileText className="size-4" />}
        action={
          data.resume?.url ? (
            <Button asChild variant="outline" size="sm" className="h-11">
              <a href={data.resume.url} target="_blank" rel="noreferrer">
                <Download className="size-4" />
                下载
              </a>
            </Button>
          ) : null
        }
      >
        {data.resume ? (
          <div className="text-xs text-muted-foreground">
            <p className="text-sm font-medium text-foreground">{data.resume.name}</p>
            <p className="mt-1">上传于 {fmtDateTime(data.resume.uploadedAt)}</p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">暂未上传简历，可联系招聘顾问补充。</p>
        )}
      </Section>

      <Section title="通知记录" icon={<Bell className="size-4" />}>
        {data.notifications.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无通知。</p>
        ) : (
          <div className="space-y-3">
            {data.notifications.slice(0, 8).map((item) => (
              <div key={item.id} className="rounded-lg bg-secondary/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{item.title || '系统通知'}</p>
                  <span className="text-[11px] text-muted-foreground">
                    {item.time ? relativeHours(item.time) : ''}
                  </span>
                </div>
                {item.content ? (
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{item.content}</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title="隐私申请"
        icon={<ShieldCheck className="size-4" />}
        action={
          <Button variant="outline" size="sm" className="h-11" onClick={() => setPrivacyOpen(true)}>
            发起申请
          </Button>
        }
      >
        {data.privacyRequests.length === 0 ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            如需删除或匿名化个人信息，可在此发起隐私申请，我们会按流程审核并处理。
          </p>
        ) : (
          <div className="space-y-2">
            {data.privacyRequests.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium">
                    {PRIVACY_REQUEST_TYPE_LABELS[item.type as PrivacyRequestType] ?? (item.type || '隐私申请')}
                  </p>
                  {item.reason ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.reason}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">{fmtDate(item.time)}</span>
                  <StatusBadge status={item.status} type="privacy" />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Dialog open={privacyOpen} onOpenChange={setPrivacyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>发起隐私申请</DialogTitle>
            <DialogDescription>提交后将由隐私管理员审核，处理结果会在此展示。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>申请类型</Label>
              <Select value={privacyType} onValueChange={(value) => setPrivacyType(value as PrivacyRequestType)}>
                <SelectTrigger className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIVACY_REQUEST_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {PRIVACY_REQUEST_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>申请原因</Label>
              <Textarea
                value={privacyReason}
                onChange={(event) => setPrivacyReason(event.target.value)}
                placeholder="请简要说明申请原因"
                rows={4}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-11" onClick={() => setPrivacyOpen(false)}>
              取消
            </Button>
            <Button className="h-11" onClick={() => void submitPrivacy()} disabled={privacySubmitting}>
              {privacySubmitting ? '提交中…' : '提交申请'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default CandidatePortalDetail;
