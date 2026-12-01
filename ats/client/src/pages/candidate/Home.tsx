import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Search,
  Sparkles,
} from 'lucide-react';

import { cn } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtSalary } from '@/lib/format';
import { http, qs } from '@/lib/http';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';

const HERO_PROMPT =
  '现代明亮的招聘办公场景，求职者与招聘顾问交流，暖色米白与深蓝色调，简洁专业，16:9 构图';
const HERO_IMAGE = `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(
  HERO_PROMPT,
)}&image_size=landscape_16_9`;

interface PublicJob {
  id: string;
  title: string;
  companyName: string;
  companyId: string;
  location: string;
  salaryText: string;
  education: string;
  experience: string;
  description: string;
  skills: string[];
  applyToken: string;
}

interface PublicCompany {
  id: string;
  name: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
}

function toList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = asRecord(payload);
  if (Array.isArray(root.items)) return root.items;
  if (Array.isArray(root.list)) return root.list;
  if (Array.isArray(root.data)) return root.data;
  return [];
}

function normalizeSkills(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item;
        const rec = asRecord(item);
        return asText(rec.name ?? rec.skill_name ?? rec.label);
      })
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,，、/]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeJob(item: unknown): PublicJob {
  const rec = asRecord(item);
  const company = asRecord(rec.company);
  const min = rec.salary_min ?? rec.salaryMin;
  const max = rec.salary_max ?? rec.salaryMax;
  const salaryRaw = rec.salary_range ?? rec.salaryRange ?? rec.salary_text ?? rec.salaryText;
  return {
    id: asText(rec.id ?? rec.job_id ?? rec.jobId),
    title: asText(rec.title ?? rec.job_title ?? rec.name) || '未命名职位',
    companyName: asText(rec.company_name ?? rec.companyName ?? company.name),
    companyId: asText(rec.company_id ?? rec.companyId ?? company.id),
    location: asText(rec.location ?? rec.city ?? rec.work_location ?? rec.workLocation),
    salaryText:
      typeof salaryRaw === 'string' && salaryRaw
        ? salaryRaw
        : min !== undefined && min !== null || max !== undefined && max !== null
          ? fmtSalary(
              min as number | string | null | undefined,
              max as number | string | null | undefined,
            )
          : '',
    education: asText(rec.education_level ?? rec.educationLevel ?? rec.education),
    experience: asText(rec.experience ?? rec.experience_years ?? rec.experienceYears),
    description: asText(rec.description ?? rec.summary ?? rec.requirement),
    skills: normalizeSkills(rec.skill_names ?? rec.skillNames ?? rec.skills),
    applyToken: asText(rec.apply_token ?? rec.applyToken),
  };
}

function normalizeCompany(item: unknown): PublicCompany | null {
  const rec = asRecord(item);
  const id = asText(rec.id ?? rec.company_id ?? rec.companyId);
  const name = asText(rec.name ?? rec.company_name ?? rec.companyName);
  if (!id || !name) return null;
  return { id, name };
}

const PROCESS_STEPS = [
  { title: '在线投递', desc: '填写基本信息并上传简历，1 分钟完成投递。' },
  { title: '简历初筛', desc: '招聘顾问评估岗位匹配度，结果会通过站内通知同步。' },
  { title: '面试沟通', desc: '通过初筛后安排线上或线下面试，时间可协调。' },
  { title: 'Offer 发放', desc: '面试通过后发放 Offer，可在门户中直接确认。' },
];

export function CandidateHome() {
  const [keyword, setKeyword] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [companies, setCompanies] = useState<PublicCompany[]>([]);
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void http
      .get('/public/companies')
      .then((res) => {
        if (cancelled) return;
        const list = toList(res.data).map(normalizeCompany).filter((c): c is PublicCompany => Boolean(c));
        setCompanies(list);
      })
      .catch(() => {
        if (!cancelled) setCompanies([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void http
        .get(`/public/jobs${qs({ keyword: keyword.trim(), companyId })}`)
        .then((res) => {
          if (cancelled) return;
          setJobs(toList(res.data).map(normalizeJob));
        })
        .catch((err) => {
          if (!cancelled) setError(getApiErrorMessage(err, '职位加载失败，请稍后重试'));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, keyword ? 300 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [keyword, companyId, reloadKey]);

  const totalSkills = useMemo(
    () => new Set(jobs.flatMap((job) => job.skills)).size,
    [jobs],
  );

  return (
    <div className="pb-6">
      <section className="relative overflow-hidden bg-ink">
        <img
          src={HERO_IMAGE}
          alt="招聘场景"
          className="absolute inset-0 size-full object-cover opacity-45"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/30" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-24 pt-14 sm:px-6 sm:pb-28 sm:pt-20">
          <Badge className="mb-4 border-white/20 bg-white/10 text-white hover-elevate" variant="outline">
            <Sparkles className="mr-1 size-3.5" />
            正在招聘 · {jobs.length} 个机会
          </Badge>
          <h1 className="max-w-2xl text-3xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">
            找到与你匹配的
            <br className="hidden sm:block" />
            下一份工作
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">
            从投递到 Offer，每一步都清晰可见。投递后可随时通过专属门户查看进度、面试安排与 Offer。
          </p>
        </div>
      </section>

      <div className="mx-auto -mt-12 w-full max-w-6xl px-4 sm:-mt-14 sm:px-6">
        <Card className="border-cream-border p-3 shadow-lg sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索职位、技能或关键词"
                className="h-12 border-cream-border pl-9 text-base"
                aria-label="搜索职位"
              />
            </div>
            <div className="relative sm:w-56">
              <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <select
                value={companyId}
                onChange={(event) => setCompanyId(event.target.value)}
                className="h-12 w-full appearance-none rounded-md border border-cream-border bg-transparent pl-9 pr-8 text-sm outline-none focus:border-primary"
                aria-label="筛选公司"
              >
                <option value="">全部公司</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCompanyId('')}
              className={cn(
                'min-h-11 rounded-full border px-4 text-xs font-medium transition-colors',
                !companyId
                  ? 'border-ink bg-ink text-white'
                  : 'border-cream-border bg-white text-muted-foreground hover:border-ink/40',
              )}
            >
              全部
            </button>
            {companies.map((company) => (
              <button
                key={company.id}
                type="button"
                onClick={() => setCompanyId(company.id)}
                className={cn(
                  'min-h-11 rounded-full border px-4 text-xs font-medium transition-colors',
                  companyId === company.id
                    ? 'border-ink bg-ink text-white'
                    : 'border-cream-border bg-white text-muted-foreground hover:border-ink/40',
                )}
              >
                {company.name}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:px-6">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">在招职位</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {loading ? '正在加载…' : `共 ${jobs.length} 个职位 · ${totalSkills} 项技能`}
            </p>
          </div>
          <Link
            to="/portal"
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            查询投递进度
            <ArrowRight className="size-4" />
          </Link>
        </div>

        {loading ? (
          <LoadingBlock rows={5} label="正在加载职位…" />
        ) : error ? (
          <EmptyState
            title="职位加载失败"
            description={error}
            action={
              <Button variant="outline" onClick={() => setReloadKey((value) => value + 1)}>
                重新加载
              </Button>
            }
          />
        ) : jobs.length === 0 ? (
          <EmptyState
            title="没有找到匹配的职位"
            description="换个关键词或清除公司筛选后再试试。"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setKeyword('');
                  setCompanyId('');
                }}
              >
                清除筛选
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {jobs.map((job) => (
              <Card
                key={job.id}
                className="flex flex-col border-cream-border p-5 transition-shadow hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-foreground">{job.title}</h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <Building2 className="size-3.5 shrink-0" />
                      <span className="truncate">{job.companyName || '招聘企业'}</span>
                    </p>
                  </div>
                  {job.salaryText ? (
                    <span className="shrink-0 text-sm font-semibold text-gold">{job.salaryText}</span>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {job.location ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" />
                      {job.location}
                    </span>
                  ) : null}
                  {job.education ? <span>{job.education}</span> : null}
                  {job.experience ? <span>{job.experience}</span> : null}
                </div>

                {job.description ? (
                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {job.description.replace(/<[^>]+>/g, '')}
                  </p>
                ) : null}

                {job.skills.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {job.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-auto pt-4">
                  {job.applyToken ? (
                    <Button asChild className="h-11 w-full">
                      <Link to={`/apply/${job.applyToken}`}>
                        查看并投递
                        <ArrowRight className="size-4" />
                      </Link>
                    </Button>
                  ) : (
                    <Button disabled className="h-11 w-full" variant="secondary">
                      暂不可投递
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card className="border-cream-border p-6">
            <h2 className="text-lg font-semibold tracking-tight">招聘流程</h2>
            <p className="mt-1 text-xs text-muted-foreground">全程透明，关键节点都会通知你。</p>
            <ol className="mt-5 space-y-4">
              {PROCESS_STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-medium">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          <Card className="flex flex-col border-cream-border bg-ink p-6 text-white">
            <ClipboardList className="size-8 text-gold" />
            <h2 className="mt-4 text-lg font-semibold">投递进度门户</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-white/70">
              使用投递时填写的手机号与邮箱即可查询投递状态、面试安排、Offer 与通知记录。
            </p>
            <Button asChild className="mt-5 h-11 bg-white text-ink hover:bg-white/90">
              <Link to="/portal">
                进入门户
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/50">
              <CheckCircle2 className="size-3.5" />
              也支持从投递成功页扫码进入
            </p>
          </Card>
        </div>
      </section>
    </div>
  );
}

export default CandidateHome;
