import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, List, Plus, Video } from 'lucide-react';
import { http, qs } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface InterviewRow {
  id: string;
  application_id: string;
  application_no: string;
  round: number;
  round_type: string;
  mode: string;
  mode_label: string;
  scheduled_at: string;
  duration_min: number;
  location: string | null;
  meeting_link: string | null;
  interviewer_names: unknown;
  result: string;
  result_label: string;
  status: string;
  status_label: string;
  candidate_name: string;
  job_title: string;
  company_name: string;
}

interface AppOption {
  id: string;
  candidate_name: string;
  job_title: string;
  status_label: string;
}

const emptyForm = {
  applicationId: '', round: '1', roundType: 'first', mode: 'offline', scheduledAt: '',
  durationMin: '60', location: '', meetingPlatform: '', meetingLink: '', interviewerNames: '', note: '',
};

export default function Interviews() {
  const [rows, setRows] = useState<InterviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [status, setStatus] = useState('all');
  const [mode, setMode] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [apps, setApps] = useState<AppOption[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InterviewRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [busy, setBusy] = useState(false);
  const [resultTarget, setResultTarget] = useState<InterviewRow | null>(null);
  const [resultValue, setResultValue] = useState('passed');
  const [resultNote, setResultNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/interviews?${qs({
        page, pageSize: 20,
        status: status === 'all' ? undefined : status,
        mode: mode === 'all' ? undefined : mode,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      })}`);
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载面试失败'));
    } finally {
      setLoading(false);
    }
  }, [page, status, mode, startDate, endDate]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    http.get('/admin/applications', {
      params: {
        status: 'screening_passed,interview_mode_pending,interview_scheduling,first_interview_passed,pending_hire',
        pageSize: 100,
      },
    }).then((res) => setApps(res.data.items || [])).catch(() => undefined);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, scheduledAt: new Date(Date.now() + 86400000).toISOString().slice(0, 16) });
    setOpen(true);
  };

  const openEdit = (row: InterviewRow) => {
    setEditing(row);
    setForm({
      applicationId: row.application_id,
      round: String(row.round),
      roundType: row.round_type,
      mode: row.mode,
      scheduledAt: new Date(row.scheduled_at).toISOString().slice(0, 16),
      durationMin: String(row.duration_min),
      location: row.location || '',
      meetingPlatform: '',
      meetingLink: row.meeting_link || '',
      interviewerNames: Array.isArray(row.interviewer_names) ? row.interviewer_names.join('，') : '',
      note: '',
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.scheduledAt) { toast.error('请选择面试时间'); return; }
    if (!editing && !form.applicationId) { toast.error('请选择投递'); return; }
    setBusy(true);
    try {
      const payload = {
        applicationId: form.applicationId || undefined,
        round: Number(form.round) || 1,
        roundType: form.roundType,
        mode: form.mode,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMin: Number(form.durationMin) || 60,
        location: form.location || undefined,
        meetingPlatform: form.meetingPlatform || undefined,
        meetingLink: form.meetingLink || undefined,
        interviewerNames: form.interviewerNames ? form.interviewerNames.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : [],
        note: form.note || undefined,
      };
      if (editing) await http.patch(`/admin/interviews/${editing.id}`, payload);
      else await http.post('/admin/interviews', payload);
      toast.success(editing ? '面试已更新并通知候选人' : '面试已安排并通知候选人');
      setOpen(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (row: InterviewRow) => {
    if (!window.confirm(`确认取消 ${row.candidate_name} 的面试？`)) return;
    try {
      await http.delete(`/admin/interviews/${row.id}`);
      toast.success('面试已取消并通知候选人');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '取消失败'));
    }
  };

  const saveResult = async () => {
    if (!resultTarget) return;
    setBusy(true);
    try {
      await http.post(`/admin/interviews/${resultTarget.id}/result`, { result: resultValue, resultNote });
      toast.success('面试结果已记录');
      setResultTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存结果失败'));
    } finally {
      setBusy(false);
    }
  };

  const grouped = rows.reduce<Record<string, InterviewRow[]>>((acc, row) => {
    const key = new Date(row.scheduled_at).toISOString().slice(0, 10);
    acc[key] = acc[key] || [];
    acc[key].push(row);
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <PageHeader
        title="面试管理"
        description="按时间、方式与结果筛选；改期与取消会自动生成通知。"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setView(view === 'list' ? 'calendar' : 'list')}>
              {view === 'list' ? <CalendarDays className="mr-1 h-4 w-4" /> : <List className="mr-1 h-4 w-4" />}
              {view === 'list' ? '日历视图' : '列表视图'}
            </Button>
            <Button size="sm" onClick={openCreate}><Plus className="mr-1 h-4 w-4" />安排面试</Button>
          </>
        }
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          <div className="grid gap-2 sm:grid-cols-4">
            <Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1); }} />
            <Input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1); }} />
            <Select value={mode} onValueChange={(v) => { setMode(v); setPage(1); }}>
              <SelectTrigger><SelectValue placeholder="全部方式" /></SelectTrigger>
              <SelectContent><SelectItem value="all">全部方式</SelectItem><SelectItem value="online">线上</SelectItem><SelectItem value="offline">线下</SelectItem></SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
              <SelectTrigger><SelectValue placeholder="全部状态" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="scheduled">已安排</SelectItem>
                <SelectItem value="done">已完成</SelectItem>
                <SelectItem value="cancelled">已取消</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无面试" description="从投递详情或右上角安排面试。" /> : view === 'list' ? (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>候选人</TableHead>
                      <TableHead>职位</TableHead>
                      <TableHead>时间</TableHead>
                      <TableHead>方式</TableHead>
                      <TableHead>面试官</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>结果</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="text-sm font-medium">{row.candidate_name}</div>
                          <div className="text-[11px] text-muted-foreground">{row.application_no}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">{row.job_title}</div>
                          <div className="text-[11px] text-muted-foreground">{row.company_name}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{fmtDateTime(row.scheduled_at)}</div>
                          <div className="text-muted-foreground">{row.duration_min} 分钟</div>
                        </TableCell>
                        <TableCell className="text-xs">{row.mode_label}</TableCell>
                        <TableCell className="max-w-[160px] truncate text-xs">{Array.isArray(row.interviewer_names) ? row.interviewer_names.join('、') : '-'}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status_label} /></TableCell>
                        <TableCell className="text-xs">{row.result_label}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {row.status === 'scheduled' ? (
                              <>
                                <Button size="sm" variant="outline" onClick={() => setResultTarget(row)}>结果</Button>
                                <Button size="sm" variant="outline" onClick={() => openEdit(row)}>改期</Button>
                                <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void cancel(row)}>取消</Button>
                              </>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => (
                <div key={date} className="rounded-xl border border-border">
                  <div className="rounded-t-xl bg-slate-50 px-3 py-2 text-xs font-medium">{date}</div>
                  <div className="space-y-2 p-2">
                    {items.map((item) => (
                      <div key={item.id} className="rounded-lg border border-border p-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{new Date(item.scheduled_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
                          <StatusBadge value={item.status} label={item.status_label} />
                        </div>
                        <div className="mt-1">{item.candidate_name} · {item.job_title}</div>
                        <div className="mt-0.5 text-muted-foreground">{item.mode_label}{item.location ? ` · ${item.location}` : ''}</div>
                        {item.meeting_link ? <a className="mt-1 inline-flex items-center gap-1 text-[11px] text-primary" href={item.meeting_link} target="_blank" rel="noreferrer"><Video className="h-3 w-3" />会议链接</a> : null}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing ? '修改面试安排' : '安排面试'}</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {!editing ? (
              <div className="sm:col-span-2">
                <Label className="mb-1 block text-xs">投递</Label>
                <Select value={form.applicationId} onValueChange={(v) => setForm({ ...form, applicationId: v })}>
                  <SelectTrigger><SelectValue placeholder="选择投递" /></SelectTrigger>
                  <SelectContent>
                    {apps.map((a) => <SelectItem key={a.id} value={a.id}>{a.candidate_name} · {a.job_title}（{a.status_label}）</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div><Label className="mb-1 block text-xs">轮次</Label><Input type="number" min={1} value={form.round} onChange={(e) => setForm({ ...form, round: e.target.value })} /></div>
            <div>
              <Label className="mb-1 block text-xs">轮次类型</Label>
              <Select value={form.roundType} onValueChange={(v) => setForm({ ...form, roundType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{[['first', '初试'], ['second', '复试'], ['third', '终试'], ['other', '其他']].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">方式</Label>
              <Select value={form.mode} onValueChange={(v) => setForm({ ...form, mode: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="offline">线下</SelectItem><SelectItem value="online">线上</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label className="mb-1 block text-xs">时间</Label><Input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">时长（分钟）</Label><Input type="number" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">面试官（逗号分隔）</Label><Input value={form.interviewerNames} onChange={(e) => setForm({ ...form, interviewerNames: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">地点</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">会议平台</Label><Input value={form.meetingPlatform} onChange={(e) => setForm({ ...form, meetingPlatform: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">会议链接</Label><Input value={form.meetingLink} onChange={(e) => setForm({ ...form, meetingLink: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">备注</Label><Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void save()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(resultTarget)} onOpenChange={(o) => { if (!o) setResultTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>记录面试结果</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Select value={resultValue} onValueChange={setResultValue}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="passed">通过</SelectItem>
                <SelectItem value="failed">未通过</SelectItem>
                <SelectItem value="next">进入下一轮</SelectItem>
                <SelectItem value="tbd">待定</SelectItem>
              </SelectContent>
            </Select>
            <Textarea rows={3} placeholder="面试反馈（可选）" value={resultNote} onChange={(e) => setResultNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResultTarget(null)}>取消</Button>
            <Button disabled={busy} onClick={() => void saveResult()}>{busy ? '保存中...' : '保存结果'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
