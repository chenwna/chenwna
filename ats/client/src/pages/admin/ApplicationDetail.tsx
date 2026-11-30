import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CalendarPlus, Download, Eye, FileText, ShieldAlert, Sparkles, Upload,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { downloadBlob, fmtDateTime } from '@/lib/format';
import {
  APPLICATION_STATUS_LABELS, ApplicationStatus, INTERVIEW_MODE_LABELS, INTERVIEW_RESULT_LABELS,
  INTERVIEW_STATUS_LABELS, InterviewMode, InterviewResult, InterviewStatus,
} from '@shared/api.interface';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface Detail {
  application: Record<string, any>;
  candidate: Record<string, any>;
  job: { id: string; title: string; location?: string };
  company: { id: string; name: string };
  resume: Record<string, any> | null;
  statusLogs: Record<string, any>[];
  interviews: Record<string, any>[];
  offers: Record<string, any>[];
  notifications: Record<string, any>[];
  privacyRequests: Record<string, any>[];
  match: { total: number; breakdown: Record<string, { ratio: number; weight: number; score: number }>; weights: Record<string, number> } | null;
  masked: boolean;
}

const WEIGHT_LABELS: Record<string, string> = {
  skills: '技能匹配', experience: '工作经历', education: '学历', salary: '薪资期望', location: '工作地点',
};

export default function ApplicationDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [reveal, setReveal] = useState(false);
  const [statusTarget, setStatusTarget] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [interviewOpen, setInterviewOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [interviewForm, setInterviewForm] = useState({
    round: '1', roundType: 'first', mode: 'offline', scheduledAt: '', durationMin: '60',
    location: '', meetingPlatform: '', meetingLink: '', interviewerNames: '', note: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get<Detail>(`/admin/applications/${id}${reveal ? '?reveal=true' : ''}`);
      setDetail(res.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载投递详情失败'));
    } finally {
      setLoading(false);
    }
  }, [id, reveal]);

  useEffect(() => { void load(); }, [load]);

  const changeStatus = async () => {
    if (!statusTarget) return;
    setBusy(true);
    try {
      await http.post(`/admin/applications/${id}/status`, { toStatus: statusTarget, note: statusNote || undefined });
      toast.success('状态已更新');
      setStatusTarget(null);
      setStatusNote('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '状态更新失败'));
    } finally {
      setBusy(false);
    }
  };

  const downloadResume = async () => {
    try {
      const res = await http.get(`/admin/applications/${id}/resume/download`, { responseType: 'blob' });
      downloadBlob(res.data, detail?.resume?.file_name || 'resume.pdf');
      toast.success('下载已开始，已记录审计');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '下载失败'));
    }
  };

  const replaceResume = async (file: File | null) => {
    if (!file) return;
    const data = new FormData();
    data.append('file', file);
    try {
      await http.post(`/admin/applications/${id}/resume/replace`, data);
      toast.success('简历已替换');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '替换失败'));
    }
  };

  const createInterview = async () => {
    if (!interviewForm.scheduledAt) { toast.error('请选择面试时间'); return; }
    setBusy(true);
    try {
      await http.post('/admin/interviews', {
        applicationId: id,
        round: Number(interviewForm.round) || 1,
        roundType: interviewForm.roundType,
        mode: interviewForm.mode,
        scheduledAt: new Date(interviewForm.scheduledAt).toISOString(),
        durationMin: Number(interviewForm.durationMin) || 60,
        location: interviewForm.location || undefined,
        meetingPlatform: interviewForm.meetingPlatform || undefined,
        meetingLink: interviewForm.meetingLink || undefined,
        interviewerNames: interviewForm.interviewerNames ? interviewForm.interviewerNames.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : [],
        note: interviewForm.note || undefined,
      });
      toast.success('面试已安排并通知候选人');
      setInterviewOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '安排面试失败'));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    setBusy(true);
    try {
      await http.patch(`/admin/applications/${id}`, {
        name: editForm.name,
        phone: editForm.phone,
        email: editForm.email,
        educationLevel: editForm.education_level,
        educationType: editForm.education_type,
        school: editForm.school,
        major: editForm.major,
        selfDescription: editForm.self_description,
      });
      toast.success('资料已更新');
      setEditOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (!detail) return <LoadingBlock label="投递不存在或无权查看" />;

  const app = detail.application;
  const candidate = detail.candidate;
  const canSensitive = can('application.sensitive.view');

  return (
    <div className="space-y-4">
      <Link to="/admin/applications" className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> 返回投递列表
      </Link>

      <PageHeader
        title={`${candidate.name} · ${app.job_title}`}
        description={`${app.company_name} · ${app.application_no} · 投递于 ${fmtDateTime(app.submitted_at)}`}
        actions={
          <>
            <StatusBadge value={app.status} label={app.status_label} />
            {canSensitive ? (
              <Button size="sm" variant="outline" onClick={() => setReveal((v) => !v)}>
                <Eye className="mr-1 h-4 w-4" />{reveal ? '恢复脱敏' : '查看明文'}
              </Button>
            ) : null}
            {can('application.edit') ? <Button size="sm" variant="outline" onClick={() => {
              setEditForm({
                name: candidate.name, phone: candidate.phone, email: candidate.email,
                education_level: candidate.education_level || '', education_type: candidate.education_type || '',
                school: candidate.school || '', major: candidate.major || '', self_description: candidate.self_description || '',
              });
              setEditOpen(true);
            }}>编辑资料</Button> : null}
          </>
        }
      />

      {detail.masked ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <ShieldAlert className="h-4 w-4" /> 当前展示脱敏数据。敏感字段明文需单独权限，查看行为会写入审计。
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">候选人资料</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
              {[
                ['姓名', candidate.name], ['性别 / 年龄', `${candidate.gender || '-'} / ${candidate.age || '-'}`],
                ['民族', candidate.ethnicity || '-'], ['政治面貌', candidate.political_status || '-'],
                ['手机号', candidate.phone], ['邮箱', candidate.email],
                ['居住地', [candidate.province, candidate.city, candidate.district].filter(Boolean).join(' ')], ['详细地址', candidate.address_detail || '-'],
                ['学历', `${candidate.education_level || '-'} · ${candidate.education_type || '-'}`], ['学校', candidate.school || '-'],
                ['专业', candidate.major || '-'], ['期望薪资', candidate.expected_salary_min || candidate.expected_salary_max ? `${candidate.expected_salary_min || '-'} - ${candidate.expected_salary_max || '-'} ${candidate.salary_unit || ''}` : '未填写'],
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between gap-3 border-b border-dashed border-border py-1.5 last:border-0">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-right text-foreground">{value || '-'}</span>
                </div>
              ))}
              <div className="sm:col-span-2">
                <div className="mb-1 text-muted-foreground">自我描述</div>
                <div className="whitespace-pre-wrap leading-relaxed text-foreground">{candidate.self_description || '未填写'}</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">工作经历</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {Array.isArray(candidate.work_experiences) && candidate.work_experiences.length ? candidate.work_experiences.map((exp: Record<string, string>, index: number) => (
                <div key={index} className="rounded-lg border border-border p-3 text-xs">
                  <div className="font-medium">{exp.company} · {exp.title}</div>
                  <div className="mt-1 text-muted-foreground">{exp.startDate || '-'} ~ {exp.endDate || '至今'}</div>
                  {exp.description ? <div className="mt-1 text-muted-foreground">{exp.description}</div> : null}
                </div>
              )) : <div className="text-xs text-muted-foreground">无工作经历</div>}
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">匹配度</CardTitle></CardHeader>
            <CardContent>
              {detail.match ? (
                <div className="space-y-2">
                  <div className="flex items-end gap-2">
                    <span className="text-2xl font-semibold tabular-nums">{detail.match.total}</span>
                    <span className="mb-1 text-xs text-muted-foreground">/ 100</span>
                  </div>
                  {Object.entries(detail.match.breakdown).map(([key, item]) => (
                    <div key={key}>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-muted-foreground">{WEIGHT_LABELS[key] || key}（权重 {item.weight}）</span>
                        <span className="tabular-nums">{item.score}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, item.ratio * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : <div className="text-xs text-muted-foreground">暂无匹配度</div>}
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">状态时间线</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {detail.statusLogs.map((log, index) => (
                <div key={log.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className={`mt-1 h-2.5 w-2.5 rounded-full ${index === detail.statusLogs.length - 1 ? 'bg-primary' : 'bg-slate-300'}`} />
                    {index < detail.statusLogs.length - 1 ? <div className="w-px flex-1 bg-border" /> : null}
                  </div>
                  <div className="pb-2">
                    <div className="text-xs font-medium">
                      {APPLICATION_STATUS_LABELS[log.to_status as ApplicationStatus] || log.to_status}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{fmtDateTime(log.created_at)} · {log.operator_name || '系统'}</div>
                    {log.note ? <div className="text-[11px] text-muted-foreground">{log.note}</div> : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">操作面板</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {can('application.screen') && app.allowed_next?.length ? (
                <div className="flex flex-wrap gap-2">
                  {app.allowed_next.map((next: string) => (
                    <Button key={next} size="sm" variant="outline" onClick={() => { setStatusTarget(next); setStatusNote(''); }}>
                      {APPLICATION_STATUS_LABELS[next as ApplicationStatus] || next}
                    </Button>
                  ))}
                </div>
              ) : <div className="text-xs text-muted-foreground">当前状态无可执行流转</div>}
              <div className="grid gap-2 pt-1">
                {can('interview.manage') ? (
                  <Button variant="outline" className="justify-start" onClick={() => setInterviewOpen(true)}>
                    <CalendarPlus className="mr-2 h-4 w-4" />安排面试
                  </Button>
                ) : null}
                {can('offer.manage') && app.status === 'pending_hire' ? (
                  <Button variant="outline" className="justify-start" onClick={() => navigate(`/admin/offers?create=1&applicationId=${id}`)}>
                    <Sparkles className="mr-2 h-4 w-4" />发起 Offer
                  </Button>
                ) : null}
                {detail.offers[0] ? (
                  <Button variant="outline" className="justify-start" onClick={() => navigate(`/admin/offers/${detail.offers[0].id}`)}>
                    <FileText className="mr-2 h-4 w-4" />查看 Offer
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">简历</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {detail.resume ? (
                <div className="rounded-lg bg-slate-50 p-3 text-xs">
                  <div className="font-medium">{detail.resume.file_name}</div>
                  <div className="mt-1 text-muted-foreground">{(Number(detail.resume.file_size) / 1024).toFixed(0)} KB · {detail.resume.scan_status}</div>
                  <div className="text-muted-foreground">上传于 {fmtDateTime(detail.resume.uploaded_at)}</div>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void downloadResume()}><Download className="mr-1 h-3.5 w-3.5" />下载</Button>
                  </div>
                </div>
              ) : <div className="text-xs text-muted-foreground">未上传简历</div>}
              {can('application.edit') ? (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                  <Upload className="h-3.5 w-3.5" /> 替换简历（pdf/doc/docx，≤20MB）
                  <input type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={(e) => void replaceResume(e.target.files?.[0] || null)} />
                </label>
              ) : null}
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">面试记录</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {detail.interviews.length ? detail.interviews.map((interview) => (
                <div key={interview.id} className="rounded-lg border border-border p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span>第 {interview.round} 轮 · {INTERVIEW_MODE_LABELS[interview.mode as InterviewMode]}</span>
                    <StatusBadge value={interview.status} label={INTERVIEW_STATUS_LABELS[interview.status as InterviewStatus]} />
                  </div>
                  <div className="mt-1 text-muted-foreground">{fmtDateTime(interview.scheduled_at)}</div>
                  <div className="text-muted-foreground">结果：{INTERVIEW_RESULT_LABELS[interview.result as InterviewResult]}</div>
                </div>
              )) : <div className="text-xs text-muted-foreground">暂无面试</div>}
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">通知记录</CardTitle></CardHeader>
            <CardContent className="space-y-1.5">
              {detail.notifications.slice(0, 6).map((n) => (
                <div key={n.id} className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{n.subject || n.template_code}</span>
                    <StatusBadge value={n.status} label={n.status} />
                  </div>
                  <div className="mt-0.5 text-muted-foreground">{fmtDateTime(n.created_at)}</div>
                </div>
              ))}
              {!detail.notifications.length ? <div className="text-xs text-muted-foreground">暂无通知</div> : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(statusTarget)} onOpenChange={(open) => { if (!open) setStatusTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>确认流转状态</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="text-muted-foreground">
              将「{APPLICATION_STATUS_LABELS[app.status as ApplicationStatus] || app.status}」流转为
              「{statusTarget ? APPLICATION_STATUS_LABELS[statusTarget as ApplicationStatus] : ''}」
            </div>
            <Textarea rows={3} placeholder="备注（可选）" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusTarget(null)}>取消</Button>
            <Button disabled={busy} onClick={() => void changeStatus()}>{busy ? '处理中...' : '确认'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={interviewOpen} onOpenChange={setInterviewOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>安排面试</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="轮次"><Input type="number" min={1} value={interviewForm.round} onChange={(e) => setInterviewForm({ ...interviewForm, round: e.target.value })} /></Field>
            <Field label="轮次类型">
              <Select value={interviewForm.roundType} onValueChange={(v) => setInterviewForm({ ...interviewForm, roundType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{[['first', '初试'], ['second', '复试'], ['third', '终试'], ['other', '其他']].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="方式">
              <Select value={interviewForm.mode} onValueChange={(v) => setInterviewForm({ ...interviewForm, mode: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="offline">线下</SelectItem><SelectItem value="online">线上</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="时间"><Input type="datetime-local" value={interviewForm.scheduledAt} onChange={(e) => setInterviewForm({ ...interviewForm, scheduledAt: e.target.value })} /></Field>
            <Field label="时长（分钟）"><Input type="number" value={interviewForm.durationMin} onChange={(e) => setInterviewForm({ ...interviewForm, durationMin: e.target.value })} /></Field>
            <Field label="面试官（逗号分隔）"><Input value={interviewForm.interviewerNames} onChange={(e) => setInterviewForm({ ...interviewForm, interviewerNames: e.target.value })} /></Field>
            <Field label="地点" className="sm:col-span-2"><Input value={interviewForm.location} onChange={(e) => setInterviewForm({ ...interviewForm, location: e.target.value })} /></Field>
            <Field label="会议平台"><Input value={interviewForm.meetingPlatform} onChange={(e) => setInterviewForm({ ...interviewForm, meetingPlatform: e.target.value })} /></Field>
            <Field label="会议链接"><Input value={interviewForm.meetingLink} onChange={(e) => setInterviewForm({ ...interviewForm, meetingLink: e.target.value })} /></Field>
            <Field label="备注" className="sm:col-span-2"><Textarea rows={2} value={interviewForm.note} onChange={(e) => setInterviewForm({ ...interviewForm, note: e.target.value })} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInterviewOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void createInterview()}>{busy ? '提交中...' : '确认安排'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>编辑候选人资料</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="姓名"><Input value={editForm.name || ''} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></Field>
            <Field label="手机号"><Input value={editForm.phone || ''} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></Field>
            <Field label="邮箱"><Input value={editForm.email || ''} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></Field>
            <Field label="学历"><Input value={editForm.education_level || ''} onChange={(e) => setEditForm({ ...editForm, education_level: e.target.value })} /></Field>
            <Field label="学历类型"><Input value={editForm.education_type || ''} onChange={(e) => setEditForm({ ...editForm, education_type: e.target.value })} /></Field>
            <Field label="学校"><Input value={editForm.school || ''} onChange={(e) => setEditForm({ ...editForm, school: e.target.value })} /></Field>
            <Field label="专业"><Input value={editForm.major || ''} onChange={(e) => setEditForm({ ...editForm, major: e.target.value })} /></Field>
            <Field label="自我描述" className="sm:col-span-2"><Textarea rows={4} value={editForm.self_description || ''} onChange={(e) => setEditForm({ ...editForm, self_description: e.target.value })} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void saveEdit()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs">{label}</Label>
      {children}
    </div>
  );
}
