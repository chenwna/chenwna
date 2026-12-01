import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  INTERVIEW_MODES,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_RESULTS,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_ROUND_TYPES,
  INTERVIEW_ROUND_TYPE_LABELS,
  INTERVIEW_STATUSES,
  INTERVIEW_STATUS_LABELS,
  type InterviewMode,
  type InterviewResult,
  type InterviewRoundType,
  type InterviewStatus,
} from '@shared/api.interface';
import { cn } from '@/lib/utils';

type AnyRecord = Record<string, any>;

const toLocalInput = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const statusVariant = (status?: string) => {
  if (status === 'cancelled') return 'destructive' as const;
  if (status === 'done') return 'secondary' as const;
  return 'default' as const;
};

const resultVariant = (result?: string) => {
  if (result === 'passed' || result === 'next') return 'default' as const;
  if (result === 'failed') return 'destructive' as const;
  return 'outline' as const;
};

const blankForm = {
  applicationId: '',
  round: '1',
  roundType: 'first' as InterviewRoundType,
  mode: 'offline' as InterviewMode,
  scheduledAt: '',
  durationMin: '60',
  location: '',
  meetingLink: '',
  interviewerNames: '',
  note: '',
};

export default function Interviews() {
  const { can } = useAuth();
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [status, setStatus] = useState('all');
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [editing, setEditing] = useState<AnyRecord | null>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleForm, setRescheduleForm] = useState({ scheduledAt: '', durationMin: '60', location: '', meetingLink: '', mode: 'offline' as InterviewMode });
  const [resultOpen, setResultOpen] = useState(false);
  const [resultTarget, setResultTarget] = useState<AnyRecord | null>(null);
  const [resultForm, setResultForm] = useState<{ result: InterviewResult; resultNote: string }>({ result: 'passed', resultNote: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/interviews', {
        params: status === 'all' ? undefined : { status },
      });
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '面试列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  const byDay = useMemo(() => {
    const map = new Map<string, AnyRecord[]>();
    items.forEach((item) => {
      const date = new Date(item.scheduledAt ?? item.scheduled_at);
      if (Number.isNaN(date.getTime())) return;
      const key = format(date, 'yyyy-MM-dd');
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    });
    return map;
  }, [items]);

  const dayItems = selectedDay ? byDay.get(format(selectedDay, 'yyyy-MM-dd')) ?? [] : [];

  const openCreate = () => {
    setForm(blankForm);
    setCreateOpen(true);
  };

  const openReschedule = (item: AnyRecord) => {
    setEditing(item);
    setRescheduleForm({
      scheduledAt: toLocalInput(item.scheduledAt ?? item.scheduled_at),
      durationMin: String(item.durationMin ?? item.duration_min ?? 60),
      location: item.location ?? '',
      meetingLink: item.meetingLink ?? item.meeting_link ?? '',
      mode: (item.mode ?? 'offline') as InterviewMode,
    });
    setRescheduleOpen(true);
  };

  const submitCreate = async () => {
    if (!form.applicationId || !form.scheduledAt) {
      toast.warning('请填写投递 ID 与面试时间');
      return;
    }
    setSaving(true);
    try {
      await http.post('/admin/interviews', {
        applicationId: form.applicationId,
        round: Number(form.round) || 1,
        roundType: form.roundType,
        mode: form.mode,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        durationMin: Number(form.durationMin) || 60,
        location: form.location || undefined,
        meetingLink: form.meetingLink || undefined,
        interviewerNames: form.interviewerNames
          ? form.interviewerNames.split(/[,，、]/).map((name) => name.trim()).filter(Boolean)
          : [],
        note: form.note || undefined,
      });
      toast.success('面试已创建');
      setCreateOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '面试创建失败'));
    } finally {
      setSaving(false);
    }
  };

  const submitReschedule = async () => {
    if (!editing?.id) return;
    setSaving(true);
    try {
      const payload: AnyRecord = {
        mode: rescheduleForm.mode,
        scheduledAt: rescheduleForm.scheduledAt ? new Date(rescheduleForm.scheduledAt).toISOString() : undefined,
        durationMin: Number(rescheduleForm.durationMin) || 60,
        location: rescheduleForm.location || undefined,
        meetingLink: rescheduleForm.meetingLink || undefined,
      };
      Object.keys(payload).forEach((key) => payload[key] === undefined && delete payload[key]);
      await http.patch(`/admin/interviews/${editing.id}`, payload);
      toast.success('面试已改期');
      setRescheduleOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '改期失败'));
    } finally {
      setSaving(false);
    }
  };

  const cancelInterview = async (item: AnyRecord) => {
    if (!window.confirm('确认取消该场面试？')) return;
    try {
      await http.patch(`/admin/interviews/${item.id}`, { status: 'cancelled' });
      toast.success('面试已取消');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '取消失败'));
    }
  };

  const openResult = (item: AnyRecord) => {
    setResultTarget(item);
    setResultForm({ result: (item.result ?? 'passed') as InterviewResult, resultNote: '' });
    setResultOpen(true);
  };

  const submitResult = async () => {
    if (!resultTarget?.id) return;
    setSaving(true);
    try {
      await http.post(`/admin/interviews/${resultTarget.id}/result`, {
        result: resultForm.result,
        resultNote: resultForm.resultNote || undefined,
      });
      toast.success('面试结果已登记');
      setResultOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '结果登记失败'));
    } finally {
      setSaving(false);
    }
  };

  const renderActions = (item: AnyRecord) => {
    const disabled = !can('interview.manage');
    return (
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => openReschedule(item)}>
          改期
        </Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => openResult(item)}>
          结果
        </Button>
        {item.status !== 'cancelled' && (
          <Button variant="ghost" size="sm" className="text-destructive" disabled={disabled} onClick={() => void cancelInterview(item)}>
            取消
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="面试管理"
        description="安排、改期与登记面试结果，支持列表与日历视图"
        actions={
          <div className="flex gap-2">
            <div className="flex rounded-md border p-0.5">
              <Button variant={view === 'list' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('list')}>
                <List className="size-4" /> 列表
              </Button>
              <Button variant={view === 'calendar' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('calendar')}>
                <CalendarDays className="size-4" /> 日历
              </Button>
            </div>
            <Button onClick={openCreate} disabled={!can('interview.manage')}>
              <Plus className="size-4" /> 新建面试
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={status} onValueChange={setStatus}>
          <TabsList>
            <TabsTrigger value="all">全部</TabsTrigger>
            {INTERVIEW_STATUSES.map((value) => (
              <TabsTrigger key={value} value={value}>{INTERVIEW_STATUS_LABELS[value]}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Button variant="ghost" size="sm" onClick={() => void load()}>
          <RotateCcw className="size-4" /> 刷新
        </Button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : view === 'list' ? (
        <Card>
          <CardContent className="p-0">
            {items.length === 0 ? (
              <div className="p-6">
                <EmptyState title="暂无面试" description="在投递详情页或此处新建面试安排" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>候选人</TableHead>
                    <TableHead>应聘职位</TableHead>
                    <TableHead>轮次</TableHead>
                    <TableHead>面试时间</TableHead>
                    <TableHead>方式 / 地点</TableHead>
                    <TableHead>面试官</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>结果</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-medium">{item.candidateName ?? item.candidate?.name ?? '-'}</div>
                        <div className="font-mono text-xs text-muted-foreground">{item.applicationNo ?? item.application?.applicationNo ?? ''}</div>
                      </TableCell>
                      <TableCell>{item.jobTitle ?? item.job?.title ?? '-'}</TableCell>
                      <TableCell>{INTERVIEW_ROUND_TYPE_LABELS[item.roundType as InterviewRoundType] ?? `第 ${item.round ?? 1} 轮`}</TableCell>
                      <TableCell>{fmtDateTime(item.scheduledAt)}</TableCell>
                      <TableCell>
                        <div>{INTERVIEW_MODE_LABELS[item.mode as InterviewMode] ?? item.mode ?? '-'}</div>
                        <div className="max-w-40 truncate text-xs text-muted-foreground">
                          {item.location || item.meetingLink || '—'}
                        </div>
                      </TableCell>
                      <TableCell>
                        {Array.isArray(item.interviewerNames) ? item.interviewerNames.join('、') : item.interviewerNames || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(item.status)}>
                          {INTERVIEW_STATUS_LABELS[item.status as InterviewStatus] ?? item.status ?? '-'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={resultVariant(item.result)}>
                          {INTERVIEW_RESULT_LABELS[item.result as InterviewResult] ?? item.result ?? '待定'}
                        </Badge>
                      </TableCell>
                      <TableCell>{renderActions(item)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">{format(cursor, 'yyyy 年 M 月')}</CardTitle>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" onClick={() => setCursor(subMonths(cursor, 1))}>
                  <ChevronLeft className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setCursor(new Date()); setSelectedDay(new Date()); }}>
                  今天
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setCursor(addMonths(cursor, 1))}>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                {['一', '二', '三', '四', '五', '六', '日'].map((day) => (
                  <div key={day} className="py-1">{day}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((day) => {
                  const key = format(day, 'yyyy-MM-dd');
                  const dayList = byDay.get(key) ?? [];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDay(day)}
                      className={cn(
                        'min-h-20 rounded-md border p-1.5 text-left text-xs transition-colors hover:bg-muted/60',
                        !isSameMonth(day, cursor) && 'text-muted-foreground/40',
                        selectedDay && isSameDay(day, selectedDay) && 'border-primary bg-primary/5',
                        isSameDay(day, new Date()) && 'ring-1 ring-primary/40',
                      )}
                    >
                      <span className="font-medium">{format(day, 'd')}</span>
                      <div className="mt-1 space-y-0.5">
                        {dayList.slice(0, 2).map((item) => (
                          <div key={item.id} className="truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] text-primary">
                            {format(new Date(item.scheduledAt), 'HH:mm')} {item.candidateName ?? item.candidate?.name ?? ''}
                          </div>
                        ))}
                        {dayList.length > 2 && <div className="text-[10px] text-muted-foreground">+{dayList.length - 2} 场</div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {selectedDay ? `${format(selectedDay, 'M 月 d 日')} 面试` : '选择日期查看面试'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {!selectedDay ? (
                <p className="text-sm text-muted-foreground">点击日历中的日期查看当天面试安排。</p>
              ) : dayItems.length === 0 ? (
                <EmptyState title="当天暂无面试" description="可点击右上角新建面试" />
              ) : (
                dayItems.map((item) => (
                  <div key={item.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{item.candidateName ?? item.candidate?.name ?? '-'}</span>
                      <Badge variant={statusVariant(item.status)}>
                        {INTERVIEW_STATUS_LABELS[item.status as InterviewStatus] ?? item.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {format(new Date(item.scheduledAt), 'HH:mm')} · {INTERVIEW_ROUND_TYPE_LABELS[item.roundType as InterviewRoundType] ?? '面试'}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.jobTitle ?? item.job?.title ?? ''}</p>
                    <div className="mt-2 flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => openReschedule(item)}>改期</Button>
                      <Button variant="ghost" size="sm" onClick={() => openResult(item)}>结果</Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>新建面试</DialogTitle>
            <DialogDescription>填写投递 ID 与面试信息，系统将通知候选人。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>投递 ID</Label>
              <Input value={form.applicationId} onChange={(event) => setForm((prev) => ({ ...prev, applicationId: event.target.value }))} placeholder="从投递详情复制 ID" />
            </div>
            <div className="space-y-1.5">
              <Label>轮次</Label>
              <Input type="number" min={1} value={form.round} onChange={(event) => setForm((prev) => ({ ...prev, round: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>轮次类型</Label>
              <Select value={form.roundType} onValueChange={(value) => setForm((prev) => ({ ...prev, roundType: value as InterviewRoundType }))}>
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
              <Select value={form.mode} onValueChange={(value) => setForm((prev) => ({ ...prev, mode: value as InterviewMode }))}>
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
              <Input type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm((prev) => ({ ...prev, scheduledAt: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>时长（分钟）</Label>
              <Input type="number" min={15} value={form.durationMin} onChange={(event) => setForm((prev) => ({ ...prev, durationMin: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>地点</Label>
              <Input value={form.location} onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>会议链接</Label>
              <Input value={form.meetingLink} onChange={(event) => setForm((prev) => ({ ...prev, meetingLink: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>面试官</Label>
              <Input value={form.interviewerNames} onChange={(event) => setForm((prev) => ({ ...prev, interviewerNames: event.target.value }))} placeholder="多个姓名用逗号分隔" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>备注</Label>
              <Textarea value={form.note} onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button onClick={() => void submitCreate()} disabled={saving}>{saving ? '创建中…' : '创建面试'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>面试改期</DialogTitle>
            <DialogDescription>{editing?.candidateName ?? editing?.candidate?.name ?? '候选人'} 的面试调整。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>面试时间</Label>
              <Input type="datetime-local" value={rescheduleForm.scheduledAt} onChange={(event) => setRescheduleForm((prev) => ({ ...prev, scheduledAt: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>时长（分钟）</Label>
              <Input type="number" min={15} value={rescheduleForm.durationMin} onChange={(event) => setRescheduleForm((prev) => ({ ...prev, durationMin: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>方式</Label>
              <Select value={rescheduleForm.mode} onValueChange={(value) => setRescheduleForm((prev) => ({ ...prev, mode: value as InterviewMode }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {INTERVIEW_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>{INTERVIEW_MODE_LABELS[mode]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>地点</Label>
              <Input value={rescheduleForm.location} onChange={(event) => setRescheduleForm((prev) => ({ ...prev, location: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>会议链接</Label>
              <Input value={rescheduleForm.meetingLink} onChange={(event) => setRescheduleForm((prev) => ({ ...prev, meetingLink: event.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRescheduleOpen(false)}>取消</Button>
            <Button onClick={() => void submitReschedule()} disabled={saving}>{saving ? '保存中…' : '确认改期'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resultOpen} onOpenChange={setResultOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>登记面试结果</DialogTitle>
            <DialogDescription>{resultTarget?.candidateName ?? resultTarget?.candidate?.name ?? '候选人'} 的面试结果。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>结果</Label>
              <Select value={resultForm.result} onValueChange={(value) => setResultForm((prev) => ({ ...prev, result: value as InterviewResult }))}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {INTERVIEW_RESULTS.filter((value) => value !== 'tbd').map((value) => (
                    <SelectItem key={value} value={value}>{INTERVIEW_RESULT_LABELS[value]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>评价备注</Label>
              <Textarea value={resultForm.resultNote} onChange={(event) => setResultForm((prev) => ({ ...prev, resultNote: event.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResultOpen(false)}>取消</Button>
            <Button onClick={() => void submitResult()} disabled={saving}>{saving ? '提交中…' : '提交结果'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
