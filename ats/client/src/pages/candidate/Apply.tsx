import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, FileText, Loader2, UploadCloud } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { REGIONS, PROVINCES } from '@/lib/regions';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingBlock } from '@/components/common/EmptyState';
import { fmtSalary } from '@/lib/format';

interface WorkExperience {
  company: string;
  title: string;
  startDate: string;
  endDate: string;
  description: string;
}

interface LinkInfo {
  link: { token: string; channel: string | null; campaign: string | null; expiresAt: string };
  job: {
    id: string; title: string; location: string; description: string; requirements: string;
    salaryMin: number; salaryMax: number; headcount: number;
  };
  company: { id: string; name: string };
  skills: { id: string; name: string }[];
}

interface FormState {
  name: string;
  gender: string;
  age: string;
  ethnicity: string;
  politicalStatus: string;
  province: string;
  city: string;
  district: string;
  addressDetail: string;
  educationLevel: string;
  educationType: string;
  school: string;
  major: string;
  email: string;
  phone: string;
  expectedSalaryMin: string;
  expectedSalaryMax: string;
  salaryUnit: string;
  selfDescription: string;
  workExperiences: WorkExperience[];
  skillIds: string[];
}

const initialState: FormState = {
  name: '', gender: '', age: '', ethnicity: '汉族', politicalStatus: '',
  province: '', city: '', district: '', addressDetail: '',
  educationLevel: '', educationType: '全日制', school: '', major: '',
  email: '', phone: '', expectedSalaryMin: '', expectedSalaryMax: '', salaryUnit: '元/月',
  selfDescription: '', workExperiences: [], skillIds: [],
};

const STEPS = ['基本信息', '工作经历', '技能与意向', '简历与确认'];
const EDU_LEVELS = ['初中及以下', '高中/中专', '大专', '本科', '硕士', '博士'];
const POLITICAL = ['中共党员', '中共预备党员', '共青团员', '民主党派', '群众'];
const GENDERS = ['男', '女', '保密'];

export default function Apply() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [loadError, setLoadError] = useState<{ code?: string; message?: string } | null>(null);
  const [skills, setSkills] = useState<{ id: string; name: string; category: string }[]>([]);
  const [form, setForm] = useState<FormState>(initialState);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [duplicate, setDuplicate] = useState<{
    message?: string; existingAccessToken?: string; parentApplicationId?: string; existingApplicationNo?: string;
  } | null>(null);

  useEffect(() => {
    http.get<LinkInfo>(`/public/apply-links/${token}`)
      .then((res) => setInfo(res.data))
      .catch((err) => setLoadError(err.response?.data?.error || { message: '链接不存在或已失效' }));
    http.get('/public/skills').then((res) => setSkills(res.data.items || [])).catch(() => setSkills([]));
  }, [token]);

  const cities = useMemo(() => (form.province ? Object.keys(REGIONS[form.province] || {}) : []), [form.province]);
  const districts = useMemo(
    () => (form.province && form.city ? REGIONS[form.province]?.[form.city] || [] : []),
    [form.province, form.city],
  );

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
  };

  const validateStep = (current: number) => {
    if (current === 1) {
      if (!form.name.trim() || [...form.name.trim()].length > 50) return '请填写 1-50 个字符的姓名';
      if (!form.gender) return '请选择性别';
      const age = Number(form.age);
      if (!age || age < 16 || age > 70) return '年龄需在 16-70 之间';
      if (!form.ethnicity.trim()) return '请填写民族';
      if (!form.politicalStatus) return '请选择政治面貌';
      if (!form.province || !form.city || !form.district) return '请选择完整的居住地区';
      if (!form.educationLevel || !form.educationType) return '请选择学历与学历类型';
      if (!form.school.trim() || !form.major.trim()) return '请填写学校与专业';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return '邮箱格式不正确';
      if (!/^\+?\d{7,20}$/.test(form.phone)) return '手机号格式不正确';
      return '';
    }
    if (current === 2) {
      for (const exp of form.workExperiences) {
        if (!exp.company.trim() || !exp.title.trim() || !exp.startDate) return '工作经历需填写公司、职位与开始时间';
      }
      return '';
    }
    if (current === 3) {
      if (form.expectedSalaryMin && form.expectedSalaryMax && Number(form.expectedSalaryMin) > Number(form.expectedSalaryMax)) {
        return '期望薪资下限不能大于上限';
      }
      if (form.selfDescription.length > 1000) return '自我描述不能超过 1000 字';
      return '';
    }
    if (current === 4) {
      if (!file) return '请上传简历';
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (!['pdf', 'doc', 'docx'].includes(ext)) return '简历仅支持 pdf/doc/docx';
      if (file.size > 20 * 1024 * 1024) return '简历不能超过 20MB';
      return '';
    }
    return '';
  };

  const next = () => {
    const message = validateStep(step);
    if (message) { setError(message); return; }
    setStep((s) => Math.min(4, s + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async (isSupplement = false, parentApplicationId?: string) => {
    const message = validateStep(4);
    if (message) { setError(message); return; }
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        linkToken: token,
        ...form,
        age: Number(form.age),
        expectedSalaryMin: form.expectedSalaryMin ? Number(form.expectedSalaryMin) : null,
        expectedSalaryMax: form.expectedSalaryMax ? Number(form.expectedSalaryMax) : null,
        workExperiences: form.workExperiences,
        isSupplement,
        parentApplicationId,
      };
      const res = await http.post('/public/applications', payload);
      let uploadError = '';
      if (file) {
        const data = new FormData();
        data.append('file', file);
        try {
          await http.post(`/public/applications/${res.data.applicationId}/resume`, data, {
            headers: { 'x-access-token': res.data.accessToken },
          });
        } catch (err) {
          uploadError = getApiErrorMessage(err, '简历上传失败，可在进度页联系招聘管理员');
        }
      }
      navigate('/apply/success', {
        state: {
          ...res.data,
          jobTitle: info?.job.title,
          companyName: info?.company.name,
          uploadError,
        },
        replace: true,
      });
    } catch (err) {
      const body = (err as { response?: { data?: { error?: Record<string, unknown> } } }).response?.data?.error;
      if (body?.code === 'DUPLICATE_APPLICATION') {
        setDuplicate({
          message: String(body.message || '该职位已有投递记录'),
          existingAccessToken: body.existingAccessToken as string,
          parentApplicationId: body.parentApplicationId as string,
          existingApplicationNo: body.existingApplicationNo as string,
        });
      } else {
        setError(getApiErrorMessage(err, '提交失败，请稍后重试'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-10">
        <Card className="border-[#e8e1d5]">
          <CardContent className="space-y-3 p-6 text-center">
            <div className="text-base font-semibold">投递链接不可用</div>
            <p className="text-sm text-muted-foreground">{loadError.message || '链接不存在或已失效'}</p>
            <Button asChild variant="outline"><Link to="/">返回首页</Link></Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!info) return <LoadingBlock label="正在加载职位信息..." />;

  return (
    <div className="pb-28">
      <div className="mb-4 rounded-2xl border border-[#e8e1d5] bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-base font-semibold">{info.job.title}</div>
            <div className="mt-1 text-xs text-[#8d8577]">
              {info.company.name} · {info.job.location} · {fmtSalary(info.job.salaryMin, info.job.salaryMax)}
            </div>
          </div>
          <StatusBadge value="open" label="在招" />
        </div>
        {info.link.campaign ? (
          <div className="mt-2 text-[11px] text-[#a16207]">活动：{info.link.campaign}</div>
        ) : null}
      </div>

      <div className="mb-4 flex items-center gap-1">
        {STEPS.map((label, index) => {
          const indexValue = index + 1;
          const done = step > indexValue;
          const active = step === indexValue;
          return (
            <div key={label} className="flex flex-1 items-center gap-1">
              <div className="flex flex-col items-center gap-1">
                <div className={`grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${done ? 'bg-[#a16207] text-white' : active ? 'bg-[hsl(218_40%_22%)] text-white' : 'bg-[#ece5d8] text-[#8d8577]'}`}>
                  {done ? <Check className="h-3.5 w-3.5" /> : indexValue}
                </div>
                <span className={`whitespace-nowrap text-[10px] ${active ? 'font-medium text-[#1f2937]' : 'text-[#8d8577]'}`}>{label}</span>
              </div>
              {index < STEPS.length - 1 ? <div className={`mb-4 h-px flex-1 ${done ? 'bg-[#a16207]' : 'bg-[#e8e1d5]'}`} /> : null}
            </div>
          );
        })}
      </div>

      {error ? <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div> : null}

      {step === 1 ? (
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
            <Field label="姓名" required>
              <Input value={form.name} maxLength={50} onChange={(e) => setField('name', e.target.value)} placeholder="请输入真实姓名" />
            </Field>
            <Field label="性别" required>
              <Select value={form.gender} onValueChange={(v) => setField('gender', v)}>
                <SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger>
                <SelectContent>{GENDERS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="年龄" required>
              <Input type="number" value={form.age} onChange={(e) => setField('age', e.target.value)} placeholder="16-70" />
            </Field>
            <Field label="民族" required>
              <Input value={form.ethnicity} onChange={(e) => setField('ethnicity', e.target.value)} placeholder="如：汉族" />
            </Field>
            <Field label="政治面貌" required>
              <Select value={form.politicalStatus} onValueChange={(v) => setField('politicalStatus', v)}>
                <SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger>
                <SelectContent>{POLITICAL.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="学历" required>
              <Select value={form.educationLevel} onValueChange={(v) => setField('educationLevel', v)}>
                <SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger>
                <SelectContent>{EDU_LEVELS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="学历类型" required>
              <Select value={form.educationType} onValueChange={(v) => setField('educationType', v)}>
                <SelectTrigger><SelectValue placeholder="请选择" /></SelectTrigger>
                <SelectContent>{['全日制', '非全日制'].map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="学校" required>
              <Input value={form.school} onChange={(e) => setField('school', e.target.value)} placeholder="毕业院校" />
            </Field>
            <Field label="专业" required>
              <Input value={form.major} onChange={(e) => setField('major', e.target.value)} placeholder="所学专业" />
            </Field>
            <Field label="手机号" required>
              <Input value={form.phone} onChange={(e) => setField('phone', e.target.value)} placeholder="11 位手机号" inputMode="tel" />
            </Field>
            <Field label="邮箱" required>
              <Input value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="用于接收通知" inputMode="email" />
            </Field>
            <Field label="居住地区" required className="sm:col-span-2">
              <div className="grid grid-cols-3 gap-2">
                <Select value={form.province} onValueChange={(v) => { setField('province', v); setField('city', ''); setField('district', ''); }}>
                  <SelectTrigger><SelectValue placeholder="省份" /></SelectTrigger>
                  <SelectContent>{PROVINCES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={form.city} onValueChange={(v) => { setField('city', v); setField('district', ''); }} disabled={!form.province}>
                  <SelectTrigger><SelectValue placeholder="城市" /></SelectTrigger>
                  <SelectContent>{cities.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={form.district} onValueChange={(v) => setField('district', v)} disabled={!form.city}>
                  <SelectTrigger><SelectValue placeholder="区县" /></SelectTrigger>
                  <SelectContent>{districts.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </Field>
            <Field label="详细地址" className="sm:col-span-2">
              <Input value={form.addressDetail} onChange={(e) => setField('addressDetail', e.target.value)} placeholder="街道 / 门牌号（选填）" />
            </Field>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardContent className="space-y-3 p-4">
            {form.workExperiences.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e2d8c8] bg-[#faf7f1] p-5 text-center text-xs text-[#8d8577]">
                暂未填写工作经历，应届生可跳过。
              </div>
            ) : null}
            {form.workExperiences.map((exp, index) => (
              <div key={index} className="rounded-xl border border-[#e8e1d5] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-medium">工作经历 {index + 1}</div>
                  <button className="text-xs text-rose-600" onClick={() => setField('workExperiences', form.workExperiences.filter((_, i) => i !== index))}>删除</button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="公司" required><Input value={exp.company} onChange={(e) => updateExp(index, 'company', e.target.value)} /></Field>
                  <Field label="职位" required><Input value={exp.title} onChange={(e) => updateExp(index, 'title', e.target.value)} /></Field>
                  <Field label="开始时间" required><Input type="month" value={exp.startDate} onChange={(e) => updateExp(index, 'startDate', e.target.value)} /></Field>
                  <Field label="结束时间"><Input type="month" value={exp.endDate} onChange={(e) => updateExp(index, 'endDate', e.target.value)} /></Field>
                  <Field label="工作内容" className="sm:col-span-2"><Textarea rows={2} value={exp.description} onChange={(e) => updateExp(index, 'description', e.target.value)} /></Field>
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              className="w-full border-dashed"
              onClick={() => setField('workExperiences', [...form.workExperiences, { company: '', title: '', startDate: '', endDate: '', description: '' }])}
            >
              添加工作经历
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card className="border-[#e8e1d5] bg-white shadow-none">
          <CardContent className="space-y-4 p-4">
            <Field label="技能标签" hint="可多选">
              <div className="flex flex-wrap gap-2">
                {skills.map((s) => {
                  const active = form.skillIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setField('skillIds', active ? form.skillIds.filter((id) => id !== s.id) : [...form.skillIds, s.id])}
                      className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${active ? 'border-[#a16207] bg-[#fdf2d8] text-[#8a5206]' : 'border-[#e2d8c8] bg-white text-[#6b6154] hover:bg-[#faf7f1]'}`}
                    >
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="期望薪资下限"><Input type="number" value={form.expectedSalaryMin} onChange={(e) => setField('expectedSalaryMin', e.target.value)} placeholder="如 15000" /></Field>
              <Field label="期望薪资上限"><Input type="number" value={form.expectedSalaryMax} onChange={(e) => setField('expectedSalaryMax', e.target.value)} placeholder="如 25000" /></Field>
              <Field label="薪资单位">
                <Select value={form.salaryUnit} onValueChange={(v) => setField('salaryUnit', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{['元/月', '元/年'].map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <Field label="自我描述" hint={`${form.selfDescription.length}/1000`}>
              <Textarea rows={5} maxLength={1000} value={form.selfDescription} onChange={(e) => setField('selfDescription', e.target.value)} placeholder="介绍你的优势、项目经历与求职动机" />
            </Field>
          </CardContent>
        </Card>
      ) : null}

      {step === 4 ? (
        <div className="space-y-3">
          <Card className="border-[#e8e1d5] bg-white shadow-none">
            <CardContent className="space-y-2 p-4 text-sm">
              <div className="text-sm font-semibold">信息确认</div>
              {[
                ['姓名', form.name], ['性别', form.gender], ['年龄', form.age], ['民族', form.ethnicity],
                ['政治面貌', form.politicalStatus], ['居住地', [form.province, form.city, form.district].join(' ')],
                ['学历', `${form.educationLevel} · ${form.educationType}`], ['学校 / 专业', `${form.school} / ${form.major}`],
                ['手机号', form.phone], ['邮箱', form.email],
                ['期望薪资', form.expectedSalaryMin || form.expectedSalaryMax ? `${form.expectedSalaryMin || '-'} - ${form.expectedSalaryMax || '-'} ${form.salaryUnit}` : '未填写'],
                ['工作经历', `${form.workExperiences.length} 段`], ['技能', `${form.skillIds.length} 项`],
              ].map(([label, value]) => (
                <div key={label as string} className="flex justify-between gap-4 border-b border-dashed border-[#eee7db] py-1.5 last:border-0">
                  <span className="text-[#8d8577]">{label}</span>
                  <span className="text-right text-[#1f2937]">{value || '-'}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-[#e8e1d5] bg-white shadow-none">
            <CardContent className="p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <FileText className="h-4 w-4" /> 上传简历
              </div>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#d9cfbd] bg-[#faf7f1] px-4 py-6 text-center">
                <UploadCloud className="h-6 w-6 text-[#a16207]" />
                <span className="text-xs text-[#6b6154]">{file ? file.name : '点击选择 pdf / doc / docx，≤20MB'}</span>
                <span className="text-[10px] text-[#8d8577]">提交前会校验扩展名、MIME 与大小</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    setError('');
                  }}
                />
              </label>
              <div className="mt-2 text-[11px] leading-relaxed text-[#8d8577]">
                简历仅用于本次招聘评估；你可在“查询我的投递”中随时提交隐私删除或匿名化申请。
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#e8e1d5] bg-[#faf7f1]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[720px] items-center gap-2 px-4 py-3">
          {step > 1 ? (
            <Button variant="outline" className="h-11 flex-1 border-[#d9cfbd] bg-white" onClick={() => setStep((s) => Math.max(1, s - 1))}>
              <ArrowLeft className="mr-1 h-4 w-4" /> 上一步
            </Button>
          ) : (
            <Button variant="outline" className="h-11 flex-1 border-[#d9cfbd] bg-white" onClick={() => navigate('/')}>返回首页</Button>
          )}
          {step < 4 ? (
            <Button className="h-11 flex-1 bg-[hsl(218_40%_22%)] hover:bg-[hsl(218_40%_18%)]" onClick={next}>
              下一步 <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button className="h-11 flex-1 bg-[#a16207] hover:bg-[#8a5206]" disabled={submitting} onClick={() => void submit(false)}>
              {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              {submitting ? '提交中...' : '确认提交'}
            </Button>
          )}
        </div>
      </div>

      <Dialog open={Boolean(duplicate)} onOpenChange={(open) => { if (!open) setDuplicate(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>该职位已有投递记录</DialogTitle>
            <DialogDescription>
              {duplicate?.message || '你可以查看原投递记录，或创建一份补充投递。'}
              {duplicate?.existingApplicationNo ? `（原投递编号：${duplicate.existingApplicationNo}）` : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                if (duplicate?.existingAccessToken) {
                  navigate(`/portal/${duplicate.existingAccessToken}`);
                }
                setDuplicate(null);
              }}
            >
              查看原记录
            </Button>
            <Button
              className="w-full bg-[hsl(218_40%_22%)] hover:bg-[hsl(218_40%_18%)]"
              onClick={() => {
                const parentId = duplicate?.parentApplicationId;
                setDuplicate(null);
                void submit(true, parentId);
              }}
            >
              创建补充投递
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setDuplicate(null)}>取消</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  function updateExp(index: number, key: keyof WorkExperience, value: string) {
    const nextList = form.workExperiences.map((exp, i) => (i === index ? { ...exp, [key]: value } : exp));
    setField('workExperiences', nextList);
  }
}

function Field({
  label,
  required,
  hint,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between">
        <Label className="text-xs text-[#4b453c]">
          {label} {required ? <span className="text-rose-500">*</span> : null}
        </Label>
        {hint ? <span className="text-[10px] text-[#8d8577]">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}
