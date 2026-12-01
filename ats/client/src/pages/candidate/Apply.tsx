import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  FileText,
  Plus,
  Trash2,
  UploadCloud,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtSalary } from '@/lib/format';
import { http } from '@/lib/http';
import { getCities, getDistricts, REGIONS } from '@/lib/regions';
import { EDUCATION_LEVELS, GENDERS, POLITICAL_STATUSES } from '../../../../shared/api.interface';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';

const STEPS = ['基本信息', '工作经历', '技能意向', '简历确认'];
const MAX_RESUME_SIZE = 20 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx'];
const ALLOWED_MIME = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const RESULT_STORAGE_KEY = 'ats.apply-result';

interface WorkExperience {
  companyName: string;
  position: string;
  startDate: string;
  endDate: string;
  description: string;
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
  educationLevel: string;
  school: string;
  major: string;
  email: string;
  phone: string;
  expectedPosition: string;
  expectedSalary: string;
  selfIntroduction: string;
  skills: string[];
  workExperiences: WorkExperience[];
}

interface ApplyLinkInfo {
  jobId: string;
  title: string;
  companyName: string;
  location: string;
  salaryText: string;
  status: string;
}

interface DuplicateInfo {
  existingAccessToken: string;
  parentApplicationId: string;
  existingApplicationNo: string;
  message: string;
}

interface ExistingApplication {
  id: string;
  accessToken: string;
  applicationNo: string;
}

interface SkillOption {
  id: string;
  name: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  gender: '',
  age: '',
  ethnicity: '',
  politicalStatus: '',
  province: '',
  city: '',
  district: '',
  educationLevel: '',
  school: '',
  major: '',
  email: '',
  phone: '',
  expectedPosition: '',
  expectedSalary: '',
  selfIntroduction: '',
  skills: [],
  workExperiences: [],
};

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

function toList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = asRecord(payload);
  return Array.isArray(root.items) ? root.items : Array.isArray(root.list) ? root.list : [];
}

function normalizeApplyLink(payload: unknown): ApplyLinkInfo {
  const root = asRecord(payload);
  const job = asRecord(root.job ?? root);
  return {
    jobId: asText(job.id ?? job.job_id ?? root.job_id),
    title: asText(job.title ?? job.job_title) || '职位投递',
    companyName: asText(job.company_name ?? job.companyName ?? asRecord(job.company).name),
    location: asText(job.location ?? job.city),
    salaryText:
      typeof job.salary_range === 'string'
        ? job.salary_range
        : job.salary_min !== undefined && job.salary_min !== null ||
            job.salary_max !== undefined && job.salary_max !== null
          ? fmtSalary(
              job.salary_min as number | string | null | undefined,
              job.salary_max as number | string | null | undefined,
            )
          : '',
    status: asText(job.status),
  };
}

function normalizeSkillOptions(payload: unknown): SkillOption[] {
  return toList(payload)
    .map((item) => {
      if (typeof item === 'string') return { id: item, name: item };
      const rec = asRecord(item);
      const name = asText(rec.name ?? rec.skill_name ?? rec.label);
      const id = asText(rec.id ?? rec.skill_id ?? name);
      return { id: id || name, name };
    })
    .filter((item) => item.name);
}

function parseSalaryRange(input: string): { min?: number; max?: number } {
  const text = input.trim();
  if (!text) return {};
  const unitWan = /万/.test(text);
  const unitK = !unitWan && /[kK千]/.test(text);
  const multiplier = unitWan ? 10000 : unitK ? 1000 : 1;
  const numbers = (text.match(/\d+(?:\.\d+)?/g) ?? [])
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item))
    .map((item) => (multiplier > 1 && item < 1000 ? item * multiplier : item));
  if (numbers.length === 0) return {};
  if (numbers.length === 1) return { min: numbers[0] };
  return { min: Math.min(...numbers), max: Math.max(...numbers) };
}

function validateResume(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return '仅支持 pdf、doc、docx 格式的简历';
  }
  if (file.size > MAX_RESUME_SIZE) {
    return '简历大小不能超过 20MB';
  }
  if (file.type && !ALLOWED_MIME.includes(file.type)) {
    return '简历文件类型不合法';
  }
  return null;
}

function formatSize(size: number): string {
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function Field({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm font-medium">
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {!error && hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function StepIndicator({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2">
      {STEPS.map((label, index) => {
        const active = index === step;
        const done = index < step;
        return (
          <div key={label} className="flex flex-1 items-center gap-2">
            <div className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                  done && 'bg-primary text-primary-foreground',
                  active && 'bg-primary text-primary-foreground ring-4 ring-primary/15',
                  !done && !active && 'bg-muted text-muted-foreground',
                )}
              >
                {done ? <CheckCircle2 className="size-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'hidden text-[11px] sm:block',
                  active ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {label}
              </span>
            </div>
            {index < STEPS.length - 1 ? (
              <div className={cn('h-0.5 flex-1 rounded-full', done ? 'bg-primary' : 'bg-muted')} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function CandidateApply() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [linkLoading, setLinkLoading] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkInfo, setLinkInfo] = useState<ApplyLinkInfo | null>(null);

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [skillOptions, setSkillOptions] = useState<SkillOption[]>([]);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [duplicate, setDuplicate] = useState<DuplicateInfo | null>(null);
  const [existingApp, setExistingApp] = useState<ExistingApplication | null>(null);

  const cities = useMemo(() => getCities(form.province), [form.province]);
  const districts = useMemo(() => getDistricts(form.province, form.city), [form.province, form.city]);

  useEffect(() => {
    let cancelled = false;
    setLinkLoading(true);
    setLinkError(null);
    void http
      .get(`/public/apply-links/${encodeURIComponent(token)}`)
      .then((res) => {
        if (!cancelled) setLinkInfo(normalizeApplyLink(res.data));
      })
      .catch((err) => {
        if (!cancelled) setLinkError(getApiErrorMessage(err, '投递链接无效或已失效'));
      })
      .finally(() => {
        if (!cancelled) setLinkLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    void http
      .get('/public/skills')
      .then((res) => setSkillOptions(normalizeSkillOptions(res.data)))
      .catch(() => setSkillOptions([]));
  }, []);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key as string]) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  };

  const updateExperience = (index: number, patch: Partial<WorkExperience>) => {
    setForm((prev) => ({
      ...prev,
      workExperiences: prev.workExperiences.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  };

  const validateStep = (target: number): boolean => {
    const next: Record<string, string> = {};
    if (target === 0) {
      if (!form.name.trim()) next.name = '请填写姓名';
      if (!form.gender) next.gender = '请选择性别';
      const age = Number(form.age);
      if (!form.age || !Number.isFinite(age) || age < 16 || age > 70) next.age = '年龄需在 16-70 岁之间';
      if (!form.ethnicity.trim()) next.ethnicity = '请填写民族';
      if (!form.politicalStatus) next.politicalStatus = '请选择政治面貌';
      if (!form.province) next.province = '请选择省份';
      if (!form.city) next.city = '请选择城市';
      if (!form.district) next.district = '请选择区县';
      if (!form.educationLevel) next.educationLevel = '请选择学历';
      if (!form.school.trim()) next.school = '请填写毕业院校';
      if (!form.major.trim()) next.major = '请填写专业';
      if (!form.email.trim()) next.email = '请填写邮箱';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = '邮箱格式不正确';
      if (!form.phone.trim()) next.phone = '请填写手机号';
      else if (!/^1[3-9]\d{9}$/.test(form.phone.trim())) next.phone = '请输入 11 位有效手机号';
    }
    if (target === 1) {
      form.workExperiences.forEach((item, index) => {
        const hasAny = item.companyName || item.position || item.startDate || item.endDate;
        if (!hasAny) return;
        if (!item.companyName.trim()) next[`work-${index}-company`] = '请填写公司名称';
        if (!item.position.trim()) next[`work-${index}-position`] = '请填写职位';
        if (!item.startDate) next[`work-${index}-start`] = '请选择开始时间';
      });
    }
    if (target === 2) {
      if (!form.expectedPosition.trim()) next.expectedPosition = '请填写求职意向';
      if (form.skills.length === 0) next.skills = '请至少选择 1 项技能';
      if (!form.expectedSalary.trim()) next.expectedSalary = '请填写期望薪资';
      if (!form.selfIntroduction.trim()) next.selfIntroduction = '请填写自我介绍';
      else if (form.selfIntroduction.length > 1000) next.selfIntroduction = '自述不能超过 1000 字';
    }
    if (target === 3 && resumeFile) {
      const message = validateResume(resumeFile);
      if (message) next.resume = message;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    setStep((prev) => Math.min(prev + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goPrev = () => {
    setStep((prev) => Math.max(prev - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveResult = (result: {
    applicationId?: string;
    applicationNo?: string;
    accessToken?: string;
    portalUrl?: string;
  }) => {
    const accessToken = result.accessToken ?? '';
    const rawPortalUrl =
      result.portalUrl || (accessToken ? `${window.location.origin}/portal/${accessToken}` : '');
    const portalUrl = rawPortalUrl.startsWith('/')
      ? `${window.location.origin}${rawPortalUrl}`
      : rawPortalUrl;
    window.sessionStorage.setItem(
      RESULT_STORAGE_KEY,
      JSON.stringify({
        applicationId: result.applicationId ?? '',
        applicationNo: result.applicationNo ?? '',
        accessToken,
        portalUrl,
      }),
    );
    navigate('/apply/success');
  };

  const uploadResume = async (applicationId: string, accessToken: string) => {
    if (!resumeFile) return;
    const body = new FormData();
    body.append('file', resumeFile);
    await http.post(`/public/applications/${applicationId}/resume`, body, {
      headers: { 'x-access-token': accessToken },
    });
  };

  const submit = async () => {
    if (existingApp) {
      if (!resumeFile) {
        setResumeError('请选择需要补充的简历文件');
        return;
      }
      const message = validateResume(resumeFile);
      if (message) {
        setResumeError(message);
        return;
      }
      setSubmitting(true);
      try {
        await uploadResume(existingApp.id, existingApp.accessToken);
        toast.success('简历补充成功');
        saveResult({
          accessToken: existingApp.accessToken,
          applicationNo: existingApp.applicationNo || undefined,
        });
      } catch (err) {
        toast.error(getApiErrorMessage(err, '简历上传失败，请稍后重试'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!validateStep(3)) return;
    if (resumeFile) {
      const message = validateResume(resumeFile);
      if (message) {
        setResumeError(message);
        return;
      }
    }

    setSubmitting(true);
    try {
      const salary = parseSalaryRange(form.expectedSalary);
      const payload = {
        link_token: token,
        job_id: linkInfo?.jobId || undefined,
        name: form.name.trim(),
        gender: form.gender,
        age: Number(form.age),
        ethnicity: form.ethnicity.trim(),
        political_status: form.politicalStatus,
        province: form.province,
        city: form.city,
        district: form.district,
        education_level: form.educationLevel,
        school: form.school.trim(),
        major: form.major.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        expected_position: form.expectedPosition.trim(),
        expected_salary_min: salary.min,
        expected_salary_max: salary.max,
        salary_unit: '元/月',
        self_description: form.selfIntroduction.trim(),
        skill_ids: form.skills,
        work_experiences: form.workExperiences
          .filter((item) => item.companyName || item.position)
          .map((item) => ({
            company_name: item.companyName.trim(),
            position: item.position.trim(),
            start_date: item.startDate,
            end_date: item.endDate,
            description: item.description.trim(),
          })),
      };

      const res = await http.post('/public/applications', payload);
      const data = asRecord(res.data);
      const result = asRecord(data.application ?? data);
      const applicationId = asText(result.id ?? result.applicationId ?? result.application_id);
      const accessToken = asText(result.accessToken ?? result.access_token ?? data.accessToken);
      const applicationNo = asText(result.applicationNo ?? result.application_no ?? data.applicationNo);
      const portalUrl = asText(result.portalUrl ?? result.portal_url ?? data.portalUrl);

      if (resumeFile && applicationId && accessToken) {
        try {
          await uploadResume(applicationId, accessToken);
        } catch (err) {
          toast.warning(getApiErrorMessage(err, '简历上传失败，可在投递门户中补充'));
        }
      }

      saveResult({ applicationId, applicationNo, accessToken, portalUrl });
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: unknown } }).response;
      const status = response?.status;
      const body = asRecord(response?.data);
      const detail = asRecord(body.error ?? body);
      const code = asText(detail.code ?? body.code);

      if ((status === 409 || status === 400) && code === 'DUPLICATE_APPLICATION') {
        setDuplicate({
          existingAccessToken: asText(
            detail.existingAccessToken ?? detail.existing_access_token ?? body.existingAccessToken,
          ),
          parentApplicationId: asText(
            detail.parentApplicationId ?? detail.parent_application_id ?? body.parentApplicationId,
          ),
          existingApplicationNo: asText(
            detail.existingApplicationNo ?? detail.existing_application_no ?? body.existingApplicationNo,
          ),
          message: asText(detail.message ?? body.message) || '你已投递过该职位，无需重复提交。',
        });
        return;
      }
      toast.error(getApiErrorMessage(err, '投递失败，请稍后重试'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupplement = () => {
    if (!duplicate?.existingAccessToken || !duplicate?.parentApplicationId) {
      toast.error('缺少原投递凭证，请通过投递门户查询');
      return;
    }
    setExistingApp({
      id: duplicate.parentApplicationId,
      accessToken: duplicate.existingAccessToken,
      applicationNo: duplicate.existingApplicationNo,
    });
    setDuplicate(null);
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (linkLoading) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <LoadingBlock rows={6} label="正在校验投递链接…" />
      </div>
    );
  }

  if (linkError) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <EmptyState
          title="无法打开投递页"
          description={linkError}
          action={
            <Button asChild>
              <Link to="/">返回职位列表</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 space-y-2">
        <Link to="/" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          返回职位列表
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">投递简历</h1>
        {linkInfo ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{linkInfo.companyName || '招聘企业'}</Badge>
            <span className="font-medium text-foreground">{linkInfo.title}</span>
            {linkInfo.location ? <span>· {linkInfo.location}</span> : null}
            {linkInfo.salaryText ? <span className="text-gold">· {linkInfo.salaryText}</span> : null}
          </div>
        ) : null}
      </div>

      <Card className="border-cream-border p-4 sm:p-6">
        <StepIndicator step={step} />

        <div className="mt-8 space-y-5">
          {step === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="姓名" required error={errors.name}>
                <Input
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="请输入真实姓名"
                  className="h-11"
                />
              </Field>
              <Field label="性别" required error={errors.gender}>
                <Select value={form.gender} onValueChange={(v) => update('gender', v)}>
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue placeholder="请选择性别" />
                  </SelectTrigger>
                  <SelectContent>
                    {GENDERS.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="年龄" required error={errors.age}>
                <Input
                  type="number"
                  min={16}
                  max={70}
                  value={form.age}
                  onChange={(e) => update('age', e.target.value)}
                  placeholder="16-70"
                  className="h-11"
                />
              </Field>
              <Field label="民族" required error={errors.ethnicity}>
                <Input
                  value={form.ethnicity}
                  onChange={(e) => update('ethnicity', e.target.value)}
                  placeholder="如：汉族"
                  className="h-11"
                />
              </Field>
              <Field label="政治面貌" required error={errors.politicalStatus}>
                <Select value={form.politicalStatus} onValueChange={(v) => update('politicalStatus', v)}>
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue placeholder="请选择政治面貌" />
                  </SelectTrigger>
                  <SelectContent>
                    {POLITICAL_STATUSES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="学历" required error={errors.educationLevel}>
                <Select value={form.educationLevel} onValueChange={(v) => update('educationLevel', v)}>
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue placeholder="请选择最高学历" />
                  </SelectTrigger>
                  <SelectContent>
                    {EDUCATION_LEVELS.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <div className="sm:col-span-2">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="省份" required error={errors.province}>
                    <Select
                      value={form.province}
                      onValueChange={(v) => {
                        update('province', v);
                        update('city', '');
                        update('district', '');
                      }}
                    >
                      <SelectTrigger className="h-11 w-full">
                        <SelectValue placeholder="省份" />
                      </SelectTrigger>
                      <SelectContent>
                        {REGIONS.map((item) => (
                          <SelectItem key={item.name} value={item.name}>
                            {item.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="城市" required error={errors.city}>
                    <Select
                      value={form.city}
                      disabled={!form.province}
                      onValueChange={(v) => {
                        update('city', v);
                        update('district', '');
                      }}
                    >
                      <SelectTrigger className="h-11 w-full">
                        <SelectValue placeholder="城市" />
                      </SelectTrigger>
                      <SelectContent>
                        {cities.map((item) => (
                          <SelectItem key={item.name} value={item.name}>
                            {item.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="区县" required error={errors.district}>
                    <Select
                      value={form.district}
                      disabled={!form.city}
                      onValueChange={(v) => update('district', v)}
                    >
                      <SelectTrigger className="h-11 w-full">
                        <SelectValue placeholder="区县" />
                      </SelectTrigger>
                      <SelectContent>
                        {districts.map((item) => (
                          <SelectItem key={item} value={item}>
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </div>

              <Field label="毕业院校" required error={errors.school}>
                <Input
                  value={form.school}
                  onChange={(e) => update('school', e.target.value)}
                  placeholder="请输入学校名称"
                  className="h-11"
                />
              </Field>
              <Field label="专业" required error={errors.major}>
                <Input
                  value={form.major}
                  onChange={(e) => update('major', e.target.value)}
                  placeholder="请输入所学专业"
                  className="h-11"
                />
              </Field>
              <Field label="邮箱" required error={errors.email}>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => update('email', e.target.value)}
                  placeholder="用于接收投递通知"
                  className="h-11"
                />
              </Field>
              <Field label="手机号" required error={errors.phone}>
                <Input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => update('phone', e.target.value)}
                  placeholder="用于门户查询与联系"
                  className="h-11"
                />
              </Field>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">工作经历</p>
                  <p className="text-xs text-muted-foreground">如无可直接进入下一步。</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() =>
                    update('workExperiences', [
                      ...form.workExperiences,
                      { companyName: '', position: '', startDate: '', endDate: '', description: '' },
                    ])
                  }
                >
                  <Plus className="size-4" />
                  添加经历
                </Button>
              </div>

              {form.workExperiences.length === 0 ? (
                <div className="rounded-lg border border-dashed border-cream-border px-4 py-8 text-center text-sm text-muted-foreground">
                  暂无工作经历，可点击右上角添加。
                </div>
              ) : (
                <div className="space-y-4">
                  {form.workExperiences.map((item, index) => (
                    <Card key={index} className="border-cream-border p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">经历 {index + 1}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            update(
                              'workExperiences',
                              form.workExperiences.filter((_, i) => i !== index),
                            )
                          }
                        >
                          <Trash2 className="size-4" />
                          删除
                        </Button>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="公司名称" error={errors[`work-${index}-company`]}>
                          <Input
                            value={item.companyName}
                            onChange={(e) => updateExperience(index, { companyName: e.target.value })}
                            className="h-11"
                          />
                        </Field>
                        <Field label="职位" error={errors[`work-${index}-position`]}>
                          <Input
                            value={item.position}
                            onChange={(e) => updateExperience(index, { position: e.target.value })}
                            className="h-11"
                          />
                        </Field>
                        <Field label="开始时间" error={errors[`work-${index}-start`]}>
                          <Input
                            type="month"
                            value={item.startDate}
                            onChange={(e) => updateExperience(index, { startDate: e.target.value })}
                            className="h-11"
                          />
                        </Field>
                        <Field label="结束时间" hint="至今可留空">
                          <Input
                            type="month"
                            value={item.endDate}
                            onChange={(e) => updateExperience(index, { endDate: e.target.value })}
                            className="h-11"
                          />
                        </Field>
                        <div className="sm:col-span-2">
                          <Field label="工作内容">
                            <Textarea
                              value={item.description}
                              onChange={(e) => updateExperience(index, { description: e.target.value })}
                              placeholder="简要描述职责与成果"
                              rows={3}
                            />
                          </Field>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="求职意向" required error={errors.expectedPosition}>
                  <Input
                    value={form.expectedPosition}
                    onChange={(e) => update('expectedPosition', e.target.value)}
                    placeholder="如：前端工程师"
                    className="h-11"
                  />
                </Field>
                <Field label="期望薪资" required error={errors.expectedSalary}>
                  <Input
                    value={form.expectedSalary}
                    onChange={(e) => update('expectedSalary', e.target.value)}
                    placeholder="如：15-20K"
                    className="h-11"
                  />
                </Field>
              </div>

              <Field label="技能标签" required error={errors.skills} hint="可多选">
                <div className="flex flex-wrap gap-2">
                  {skillOptions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">暂无可选技能，可直接填写求职意向。</p>
                  ) : (
                    skillOptions.map((skill) => {
                      const active = form.skills.includes(skill.id);
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          onClick={() =>
                            update(
                              'skills',
                              active
                                ? form.skills.filter((item) => item !== skill.id)
                                : [...form.skills, skill.id],
                            )
                          }
                          className={cn(
                            'min-h-11 rounded-full border px-4 text-sm transition-colors',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-cream-border bg-white text-muted-foreground hover:border-primary/50',
                          )}
                        >
                          {skill.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </Field>

              <Field
                label="自我介绍"
                error={errors.selfIntroduction}
                hint={`${form.selfIntroduction.length}/1000 字`}
              >
                <Textarea
                  value={form.selfIntroduction}
                  onChange={(e) => update('selfIntroduction', e.target.value.slice(0, 1000))}
                  placeholder="介绍你的优势、项目经历与职业规划"
                  rows={6}
                />
              </Field>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-5">
              {existingApp ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  你正在为已有投递补充简历，上传后将覆盖原简历（如服务端允许）。
                </div>
              ) : null}

              <div>
                <p className="text-sm font-medium">简历文件</p>
                <p className="mt-1 text-xs text-muted-foreground">支持 pdf、doc、docx，单个文件不超过 20MB。</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    if (!file) {
                      setResumeFile(null);
                      setResumeError(null);
                      return;
                    }
                    const message = validateResume(file);
                    setResumeFile(file);
                    setResumeError(message);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-cream-border bg-white px-4 py-6 text-center transition-colors hover:border-primary/50"
                >
                  <UploadCloud className="size-8 text-primary" />
                  <span className="text-sm font-medium">
                    {resumeFile ? '重新选择简历' : '点击选择简历文件'}
                  </span>
                  <span className="text-xs text-muted-foreground">pdf / doc / docx · ≤ 20MB</span>
                </button>
                {resumeFile ? (
                  <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <FileText className="size-4 shrink-0" />
                    <span className="truncate">{resumeFile.name}</span>
                    <span className="shrink-0">{formatSize(resumeFile.size)}</span>
                  </div>
                ) : null}
                {resumeError || errors.resume ? (
                  <p className="mt-2 text-xs text-destructive">{resumeError ?? errors.resume}</p>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">也可以先提交，稍后通过投递门户补充简历。</p>
                )}
              </div>

              {!existingApp ? (
                <Card className="border-cream-border bg-secondary/40 p-4">
                  <p className="mb-3 flex items-center gap-2 text-sm font-medium">
                    <UserRound className="size-4 text-primary" />
                    信息确认
                  </p>
                  <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    {[
                      ['姓名', form.name],
                      ['手机号', form.phone],
                      ['邮箱', form.email],
                      ['地区', `${form.province}${form.city}${form.district}`],
                      ['学历', `${form.educationLevel} · ${form.school}`],
                      ['专业', form.major],
                      ['求职意向', form.expectedPosition],
                      ['期望薪资', form.expectedSalary],
                      [
                        '技能',
                        skillOptions
                          .filter((skill) => form.skills.includes(skill.id))
                          .map((skill) => skill.name)
                          .join('、'),
                      ],
                      ['工作经历', `${form.workExperiences.length} 段`],
                    ].map(([label, value]) => (
                      <div key={label} className="flex gap-2">
                        <dt className="shrink-0 text-muted-foreground">{label}</dt>
                        <dd className="truncate text-foreground">{value || '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              ) : null}

              <p className="text-xs leading-relaxed text-muted-foreground">
                提交即表示你同意我们基于招聘目的处理上述信息。投递成功后可通过手机号 + 邮箱在门户中查询进度、发起隐私申请。
              </p>
            </div>
          ) : null}
        </div>

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-cream-border pt-5">
          {step > 0 ? (
            <Button variant="outline" onClick={goPrev} className="h-11">
              <ArrowLeft className="size-4" />
              上一步
            </Button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 ? (
            <Button onClick={goNext} className="h-11 px-6">
              下一步
              <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button onClick={() => void submit()} disabled={submitting} className="h-11 px-6">
              {submitting ? '提交中…' : existingApp ? '上传并完成' : '提交投递'}
            </Button>
          )}
        </div>
      </Card>

      <p className="mt-4 flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <BriefcaseBusiness className="size-3.5" />
        投递信息仅用于招聘评估
      </p>

      <Dialog open={Boolean(duplicate)} onOpenChange={(open) => !open && setDuplicate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>你已投递过该职位</DialogTitle>
            <DialogDescription>{duplicate?.message}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-11" onClick={() => setDuplicate(null)}>
              关闭
            </Button>
            <Button
              variant="secondary"
              className="h-11"
              onClick={handleSupplement}
              disabled={!duplicate?.existingAccessToken || !duplicate?.parentApplicationId}
            >
              补充投递
            </Button>
            <Button
              className="h-11"
              disabled={!duplicate?.existingAccessToken}
              onClick={() => {
                const target = duplicate?.existingAccessToken;
                setDuplicate(null);
                navigate(target ? `/portal/${target}` : '/portal');
              }}
            >
              查看原记录
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default CandidateApply;
