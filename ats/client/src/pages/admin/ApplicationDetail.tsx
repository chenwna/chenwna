import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarPlus,
  Download,
  Eye,
  EyeOff,
  FileText,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  Upload,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { LoadingBlock } from '@/components/common/EmptyState';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { downloadBlob, fmtDateTime, fmtMoney } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  ALLOWED_TRANSITIONS,
  APPLICATION_STATUS_LABELS,
  INTERVIEW_MODES,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_ROUND_TYPES,
  INTERVIEW_ROUND_TYPE_LABELS,
  MATCH_WEIGHT_LABELS,
  type ApplicationStatus,
  type InterviewMode,
  type InterviewRoundType,
  type MatchWeightKey,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalizeDetail = (raw: any) => {
  const application: AnyRecord = raw?.application ?? raw?.data?.application ?? raw?.data ?? raw ?? {};
  return {
    application,
    candidate: raw?.candidate ?? application?.candidate ?? {},
    job: raw?.job ?? application?.job ?? {},
    company: raw?.company ?? application?.company ?? {},
    resume: raw?.resume ?? application?.resume ?? null,
    logs: raw?.statusLogs ?? raw?.logs ?? raw?.timeline ?? application?.statusLogs ?? [],
    interviews: raw?.interviews ?? application?.interviews ?? [],
    offers: raw?.offers ?? application?.offers ?? [],
    match: raw?.match ?? raw?.matchScore ?? application?.match ?? null,
  };
};

const statusText = (status?: string) =>
  status ? APPLICATION_STATUS_LABELS[status as ApplicationStatus] ?? status : '-';

const matchScore = (match: any) => {
  if (typeof match === 'number') return match;
  const value = match?.score ?? match?.total ?? match?.totalScore ?? match?.matchScore;
  return typeof value === 'number' ? value : null;
};

const matchDimensions = (match: any): Array<{ key: string; label: string; score: number; weight?: number }> => {
  if (!match) return [];
  const source = match.dimensions ?? match.breakdown ?? match.items ?? match.detail;
  if (Array.isArray(source)) {
    return source.map((item: any) => ({
      key: String(item?.key ?? item?.code ?? item?.name ?? ''),
      label: String(item?.label ?? item?.name ?? item?.key ?? '-'),
      score: Number(item?.score ?? item?.value ?? 0),
      weight: Number(item?.weight ?? 0),
    }));
  }
  if (source && typeof source === 'object') {
    return Object.entries(source).map(([key, value]: [string, any]) => ({
      key,
      label: MATCH_WEIGHT_LABELS[key as MatchWeightKey] ?? key,
      score: Number(typeof value === 'object' ? value?.score ?? value?.value ?? 0 : value),
      weight: Number(typeof value === 'object' ? value?.weight ?? 0 : 0),
    }));
  }
  return [];
};

const experiences = (candidate: AnyRecord): AnyRecord[] => {
  const raw = candidate?.workExperiences ?? candidate?.work_experiences;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export default function ApplicationDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ReturnType<typeof normalizeDetail> | null>(null);
  const [reveal, setReveal] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [replacing, setReplacing] = useState(false);

  const [statusOpen, setStatusOpen] = useState(false);
  const [toStatus, setToStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [interviewOpen, setInterviewOpen] = useState(false);
  const [interviewForm, setInterviewForm] = useState({
    roundType: 'first' as InterviewRoundType,
    mode: 'offline' as InterviewMode,
    scheduledAt: '',
    durationMin: '60',
    location: '',
    meetingLink: '',
    interviewerNames: '',
    note: '',
  });

  const [offerOpen, setOfferOpen] = useState(false);
  const [offerForm, setOfferForm] = useState({
    salary: '',
    salaryPeriod: '元/月',
    startDate: '',
    validDays: '7',
    conditions: '',
    remark: '',
  });

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detailResult, matchResult] = await Promise.allSettled([
        http.get(`/admin/applications/${id}`, { params: reveal ? { reveal: true } : undefined }),
        http.get(`/admin/applications/${id}/match`),
      ]);
      if (detailResult.status === 'rejected') throw detailResult.reason;
      const normalized = normalizeDetail(detailResult.value.data);
      if (matchResult.status === 'fulfilled') {
        normalized.match = matchResult.value.data?.match ?? matchResult.value.data ?? normalized.match;
      }
      setDetail(normalized);
    } catch (error) {
      toast.error(getApiErrorMessage(error, '投递详情加载失败'));
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [id, reveal]);

  useEffect(() => {
    void load();
  }, [load]);

  const app = detail?.application ?? {};
  const candidate = detail?.candidate ?? {};
  const job = detail?.job ?? {};
  const company = detail?.company ?? {};
  const resume = detail?.resume;
  const logs: AnyRecord[] = Array.isArray(detail?.logs) ? detail?.logs : [];
  const interviews: AnyRecord[] = Array.isArray(detail?.interviews) ? detail?.interviews : [];
  const offers: AnyRecord[] = Array.isArray(detail?.offers) ? detail?.offers : [];
  const score = matchScore(detail?.match);
  const dimensions = useMemo(() => matchDimensions(detail?.match), [detail?.match]);
  const workList = experiences(candidate);

  const allowedTargets = useMemo(() => {
    const current = app?.status as ApplicationStatus | undefined;
    if (!current) return [] as ApplicationStatus[];
    return ALLOWED_TRANSITIONS[current] ?? [];
  }, [app?.status]);

  const openStatusDialog = () => {
    setToStatus(allowedTargets[0] ?? '');
    setStatusNote('');
    setStatusOpen(true);
  };

  const submitStatus = async () => {
    if (!toStatus) {
      toast.warning('请选择目标状态');
      return;
    }
    setSubmitting(true);
    try {
      await http.post(`/admin/applications/${id}/status`, { toStatus, note: statusNote || undefined });
      toast.success('状态已更新');
      setStatusOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '状态流转失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const downloadResume = async () => {
    setDownloading(true);
    try {
      const res = await http.get(`/admin/applications/${id}/resume/download`, { responseType: 'blob' });
      downloadBlob(res.data, resume?.fileName ?? 'resume.pdf');
      toast.success('简历下载已开始');
    } catch (error) {
      toast.error(getApiErrorMessage(error, '简历下载失败'));
    } finally {
      setDownloading(false);
    }
  };

  const replaceResume = async (file?: File | null) => {
    if (!file) return;
    setReplacing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await http.post(`/admin/applications/${id}/resume/replace`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('简历已替换');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '简历替换失败'));
    } finally {
      setReplacing(false);
    }
  };

  const submitInterview = async () => {
    if (!interviewForm.scheduledAt) {
      toast.warning('请选择面试时间');
      return;
    }
    setSubmitting(true);
    try {
      await http.post('/admin/interviews', {
        applicationId: id,
        round: interviews.length + 1,
        roundType: interviewForm.roundType,
        mode: interviewForm.mode,
        scheduledAt: new Date(interviewForm.scheduledAt).toISOString(),
        durationMin: Number(interviewForm.durationMin) || 60,
        location: interviewForm.location || undefined,
        meetingLink: interviewForm.meetingLink || undefined,
        interviewerNames: interviewForm.interviewerNames
          ? interviewForm.interviewerNames.split(/[,，、]/).map((name) => name.trim()).filter(Boolean)
          : [],
        note: interviewForm.note || undefined,
      });
      toast.success('面试已安排');
      setInterviewOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '面试安排失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const submitOffer = async () => {
    if (!offerForm.salary || !offerForm.startDate) {
      toast.warning('请填写薪资与入职日期');
      return;
    }
    setSubmitting(true);
    try {
      const res = await http.post('/admin/offers', {
        applicationId: id,
        salary: Number(offerForm.salary),
        salaryPeriod: offerForm.salaryPeriod,
        startDate: offerForm.startDate,
        validDays: Number(offerForm.validDays) || 7,
        conditions: offerForm.conditions || undefined,
        remark: offerForm.remark || undefined,
      });
      const offerId = res.data?.id ?? res.data?.offer?.id;
      toast.success('Offer 草稿已创建');
      setOfferOpen(false);
      if (offerId) navigate(`/admin/offers/${offerId}`);
      else await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Offer 创建失败'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="投递详情" />
        <LoadingBlock />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-6">
        <PageHeader title="投递详情" />
        <EmptyState
          title="未找到该投递"
          description="投递可能已被删除，或当前账号无权限查看"
          action={
            <Button variant="outline" asChild>
              <Link to="/admin/applications">返回投递列表</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`投递详情 · ${app?.applicationNo ?? ''}`}
        description={`${candidate?.name ?? '候选人'} 应聘 ${job?.title ?? '职位'}${company?.name ? ` · ${company.name}` : ''}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" asChild>
              <Link to="/admin/applications">
                <ArrowLeft className="size-4" /> 返回
              </Link>
            </Button>
            {can('application.sensitive.view') && (
              <Button variant="outline" onClick={() => setReveal((prev) => !prev)}>
                {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                {reveal ? '隐藏明文' : '查看明文'}
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound className="size-4" /> 候选人资料
              </CardTitle>
              <Badge variant="secondary">
                {APPLICATION_STATUS_LABELS[app?.status as ApplicationStatus] ?? app?.status ?? '-'}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <InfoItem label="姓名" value={candidate?.name} />
                <InfoItem label="性别" value={candidate?.gender} />
                <InfoItem label="年龄" value={candidate?.age ? `${candidate.age} 岁` : undefined} />
                <InfoItem label="邮箱" value={candidate?.email} icon={<Mail className="size-3.5" />} />
                <InfoItem label="手机号" value={candidate?.phone} icon={<Phone className="size-3.5" />} />
                <InfoItem label="民族" value={candidate?.ethnicity} />
                <InfoItem label="政治面貌" value={candidate?.politicalStatus} />
                <InfoItem
                  label="所在地"
                  value={[candidate?.province, candidate?.city, candidate?.district].filter(Boolean).join(' / ')}
                  icon={<MapPin className="size-3.5" />}
                />
                <InfoItem label="学历" value={candidate?.educationLevel} />
                <InfoItem label="院校" value={candidate?.school} />
                <InfoItem label="专业" value={candidate?.major} />
                <InfoItem
                  label="期望薪资"
                  value={
                    candidate?.expectedSalaryMin || candidate?.expectedSalaryMax
                      ? `${fmtMoney(candidate?.expectedSalaryMin ?? 0)} - ${fmtMoney(candidate?.expectedSalaryMax ?? 0)}`
                      : undefined
                  }
                />
              </div>

              {candidate?.selfDescription && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">自我描述</p>
                  <p className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                    {candidate.selfDescription}
                  </p>
                </div>
              )}

              {workList.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">工作经历</p>
                  <div className="space-y-2">
                    {workList.map((item, index) => (
                      <div key={index} className="rounded-lg border p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{item.company ?? item.companyName ?? '-'}</span>
                          <span className="text-xs text-muted-foreground">
                            {item.startDate ?? ''}{item.endDate ? ` ~ ${item.endDate}` : ''}
                          </span>
                        </div>
                        <div className="text-muted-foreground">{item.position ?? item.title ?? ''}</div>
                        {item.description && <p className="mt-1 text-xs text-muted-foreground">{item.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4" /> 简历附件
              </CardTitle>
              {can('application.edit') && (
                <label className="cursor-pointer text-xs text-primary hover:underline">
                  {replacing ? '上传中…' : '替换简历'}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    className="hidden"
                    disabled={replacing}
                    onChange={(event) => {
                      void replaceResume(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                </label>
              )}
            </CardHeader>
            <CardContent>
              {resume ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <FileText className="size-5" />
                    </span>
                    <div>
                      <p className="text-sm font-medium">{resume.fileName ?? '简历文件'}</p>
                      <p className="text-xs text-muted-foreground">
                        {resume.fileSize ? `${(Number(resume.fileSize) / 1024 / 1024).toFixed(2)} MB` : ''}
                        {resume.uploadedAt ? ` · ${fmtDateTime(resume.uploadedAt)}` : ''}
                      </p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => void downloadResume()} disabled={downloading}>
                    <Download className="size-4" /> {downloading ? '下载中…' : '下载简历'}
                  </Button>
                </div>
              ) : (
                <EmptyState
                  title="暂无简历"
                  description="候选人尚未上传简历，可通过替换功能补充"
                  action={
                    can('application.edit') ? (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm">
                        <Upload className="size-4" /> 上传简历
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="hidden"
                          onChange={(event) => {
                            void replaceResume(event.target.files?.[0]);
                            event.target.value = '';
                          }}
                        />
                      </label>
                    ) : null
                  }
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">状态时间线</CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <EmptyState title="暂无状态记录" description="投递状态流转后会生成时间线" />
              ) : (
                <ol className="relative space-y-5 border-l border-border pl-5">
                  {logs.map((log, index) => (
                    <li key={log?.id ?? index} className="relative">
                      <span className="absolute -left-[26px] top-1 size-2.5 rounded-full border-2 border-background bg-primary" />
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{statusText(log?.toStatus)}</span>
                        {log?.fromStatus && (
                          <span className="text-xs text-muted-foreground">由 {statusText(log.fromStatus)} 变更</span>
                        )}
                        <span className="text-xs text-muted-foreground">{fmtDateTime(log?.createdAt)}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {log?.operatorName ?? '系统'}
                        {log?.note ? ` · ${log.note}` : ''}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4" /> 匹配度分析
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {score === null ? (
                <EmptyState title="暂无匹配分" description="系统计算后会展示岗位匹配情况" />
              ) : (
                <>
                  <div className="flex items-end gap-2">
                    <span className="text-4xl font-semibold text-primary">{Math.round(score)}</span>
                    <span className="pb-1 text-sm text-muted-foreground">/ 100</span>
                  </div>
                  <Progress value={Math.min(100, Math.max(0, score))} />
                  <div className="space-y-3">
                    {dimensions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">暂无维度明细</p>
                    ) : (
                      dimensions.map((dimension) => (
                        <div key={dimension.key} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">
                              {dimension.label}
                              {dimension.weight ? `（权重 ${dimension.weight}%）` : ''}
                            </span>
                            <span className="font-mono">{Math.round(dimension.score)}</span>
                          </div>
                          <Progress value={Math.min(100, Math.max(0, dimension.score))} className="h-1.5" />
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">操作面板</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 text-sm">
                <Row label="投递编号" value={app?.applicationNo} />
                <Row label="应聘职位" value={job?.title} />
                <Row label="所属公司" value={company?.name} />
                <Row label="来源渠道" value={app?.sourceChannel} />
                <Row label="投递时间" value={fmtDateTime(app?.submittedAt ?? app?.createdAt)} />
              </div>
              <Separator />
              <div className="grid gap-2">
                {can('application.edit') && allowedTargets.length > 0 && (
                  <Button onClick={openStatusDialog}>状态流转</Button>
                )}
                {can('interview.manage') && (
                  <Button variant="outline" onClick={() => setInterviewOpen(true)}>
                    <CalendarPlus className="size-4" /> 安排面试
                  </Button>
                )}
                {can('offer.manage') && (
                  <Button variant="outline" onClick={() => setOfferOpen(true)}>
                    发起 Offer
                  </Button>
                )}
              </div>
              {allowedTargets.length === 0 && (
                <p className="text-xs text-muted-foreground">该投递已处于终态，暂无可用状态流转。</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">面试记录</CardTitle>
              <Badge variant="secondary">{interviews.length}</Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              {interviews.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无面试安排</p>
              ) : (
                interviews.map((interview) => (
                  <div key={interview?.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">
                        {INTERVIEW_ROUND_TYPE_LABELS[interview?.roundType as InterviewRoundType] ?? `第 ${interview?.round ?? 1} 轮`}
                      </span>
                      <Badge variant="outline">{interview?.status ?? '-'}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{fmtDateTime(interview?.scheduledAt)}</p>
                    <p className="text-xs text-muted-foreground">
                      {INTERVIEW_MODE_LABELS[interview?.mode as InterviewMode] ?? interview?.mode}
                      {interview?.location ? ` · ${interview.location}` : ''}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Offer</CardTitle>
              <Badge variant="secondary">{offers.length}</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              {offers.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无 Offer</p>
              ) : (
                offers.map((offer) => (
                  <Link
                    key={offer?.id}
                    to={`/admin/offers/${offer?.id}`}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-muted/50"
                  >
                    <span className="font-mono text-xs">{offer?.offerNo ?? offer?.id}</span>
                    <Badge variant="outline">{offer?.offerStatus ?? offer?.approvalStatus ?? '-'}</Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>状态流转</DialogTitle>
            <DialogDescription>当前状态：{statusText(app?.status)}，请选择目标状态并填写备注。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>目标状态</Label>
              <Select value={toStatus} onValueChange={setToStatus}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择目标状态" />
                </SelectTrigger>
                <SelectContent>
                  {allowedTargets.map((target) => (
                    <SelectItem key={target} value={target}>
                      {APPLICATION_STATUS_LABELS[target]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>备注</Label>
              <Textarea value={statusNote} onChange={(event) => setStatusNote(event.target.value)} placeholder="记录本次流转原因（可选）" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setStatusOpen(false)}>取消</Button>
            <Button onClick={() => void submitStatus()} disabled={submitting || !toStatus}>
              {submitting ? '提交中…' : '确认流转'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={interviewOpen} onOpenChange={setInterviewOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>安排面试</DialogTitle>
            <DialogDescription>为 {candidate?.name ?? '候选人'} 安排新一轮面试。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>轮次类型</Label>
              <Select
                value={interviewForm.roundType}
                onValueChange={(value) => setInterviewForm((prev) => ({ ...prev, roundType: value as InterviewRoundType }))}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {INTERVIEW_ROUND_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>{INTERVIEW_ROUND_TYPE_LABELS[type]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>面试方式</Label>
              <Select
                value={interviewForm.mode}
                onValueChange={(value) => setInterviewForm((prev) => ({ ...prev, mode: value as InterviewMode }))}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {INTERVIEW_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>{INTERVIEW_MODE_LABELS[mode]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>面试时间</Label>
              <Input
                type="datetime-local"
                value={interviewForm.scheduledAt}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, scheduledAt: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>时长（分钟）</Label>
              <Input
                type="number"
                min={15}
                value={interviewForm.durationMin}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, durationMin: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>地点</Label>
              <Input
                value={interviewForm.location}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, location: event.target.value }))}
                placeholder="线下地址"
              />
            </div>
            <div className="space-y-1.5">
              <Label>会议链接</Label>
              <Input
                value={interviewForm.meetingLink}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, meetingLink: event.target.value }))}
                placeholder="线上会议链接"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>面试官</Label>
              <Input
                value={interviewForm.interviewerNames}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, interviewerNames: event.target.value }))}
                placeholder="多个姓名用逗号分隔"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>备注</Label>
              <Textarea
                value={interviewForm.note}
                onChange={(event) => setInterviewForm((prev) => ({ ...prev, note: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInterviewOpen(false)}>取消</Button>
            <Button onClick={() => void submitInterview()} disabled={submitting}>
              {submitting ? '提交中…' : '确认安排'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={offerOpen} onOpenChange={setOfferOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>发起 Offer</DialogTitle>
            <DialogDescription>创建 Offer 草稿，审批通过后可发送给候选人。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>薪资</Label>
              <Input
                type="number"
                value={offerForm.salary}
                onChange={(event) => setOfferForm((prev) => ({ ...prev, salary: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>薪资周期</Label>
              <Select
                value={offerForm.salaryPeriod}
                onValueChange={(value) => setOfferForm((prev) => ({ ...prev, salaryPeriod: value }))}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="元/月">元/月</SelectItem>
                  <SelectItem value="元/年">元/年</SelectItem>
                  <SelectItem value="元/日">元/日</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>入职日期</Label>
              <Input
                type="date"
                value={offerForm.startDate}
                onChange={(event) => setOfferForm((prev) => ({ ...prev, startDate: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>有效期（天）</Label>
              <Input
                type="number"
                min={1}
                value={offerForm.validDays}
                onChange={(event) => setOfferForm((prev) => ({ ...prev, validDays: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>录用条件</Label>
              <Textarea
                value={offerForm.conditions}
                onChange={(event) => setOfferForm((prev) => ({ ...prev, conditions: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>备注</Label>
              <Textarea
                value={offerForm.remark}
                onChange={(event) => setOfferForm((prev) => ({ ...prev, remark: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOfferOpen(false)}>取消</Button>
            <Button onClick={() => void submitOffer()} disabled={submitting}>
              {submitting ? '创建中…' : '创建 Offer 草稿'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoItem({ label, value, icon }: { label: string; value?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="flex items-center gap-1 text-xs text-muted-foreground">{icon}{label}</p>
      <p className="text-sm font-medium break-all">{value || '—'}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right">{value || '—'}</span>
    </div>
  );
}
