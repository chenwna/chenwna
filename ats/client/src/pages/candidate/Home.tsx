import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, MapPin, Search, Sparkles } from 'lucide-react';
import { http } from '@/lib/http';
import { fmtSalary } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';

interface PublicJob {
  id: string;
  title: string;
  description?: string;
  requirements?: string;
  location: string;
  salary_min: number;
  salary_max: number;
  headcount: number;
  company_id: string;
  company_name: string;
  apply_token: string | null;
  skill_names: string | null;
}

const HERO_PROMPT = 'Recruiting themed abstract editorial illustration, warm cream paper background, deep navy and amber geometric shapes, subtle grain texture, calm professional atmosphere, no text, no letters, high quality vector-like composition';

export default function Home() {
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState('');
  const [companyId, setCompanyId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PublicJob | null>(null);

  useEffect(() => {
    http.get('/public/companies').then((res) => setCompanies(res.data.items || [])).catch(() => undefined);
  }, []);

  useEffect(() => {
    setLoading(true);
    http
      .get('/public/jobs', { params: { keyword: search || undefined, companyId: companyId === 'all' ? undefined : companyId } })
      .then((res) => setJobs(res.data.items || []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, [search, companyId]);

  const heroUrl = useMemo(
    () => `https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=${encodeURIComponent(HERO_PROMPT)}&image_size=landscape_16_9`,
    [],
  );

  return (
    <div>
      <section className="mx-auto max-w-[720px] px-4 pt-6">
        <div className="overflow-hidden rounded-3xl border border-[#e8e1d5] bg-white shadow-sm">
          <div className="relative h-52 w-full overflow-hidden bg-[#f1eadf] sm:h-64">
            <img src={heroUrl} alt="招聘主题插画" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1b2a44]/55 via-transparent to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] text-[#f6d9a8]">
                <Sparkles className="h-3.5 w-3.5" />
                星海科技 · 正在招聘
              </div>
              <h1 className="text-xl font-semibold leading-snug sm:text-2xl">找到与你匹配的下一份工作</h1>
              <p className="mt-1 text-xs text-white/85">在线投递，随时查看进度，Offer 一站式确认</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-5 max-w-[720px] px-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-11 bg-white pl-9"
              placeholder="搜索职位、公司或城市"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setSearch(keyword.trim()); }}
            />
          </div>
          <Select value={companyId} onValueChange={setCompanyId}>
            <SelectTrigger className="h-11 w-full bg-white sm:w-44">
              <SelectValue placeholder="全部公司" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部公司</SelectItem>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button className="h-11 bg-[hsl(218_40%_22%)] px-5 hover:bg-[hsl(218_40%_18%)]" onClick={() => setSearch(keyword.trim())}>
            搜索
          </Button>
        </div>
      </section>

      <section className="mx-auto mt-5 max-w-[720px] px-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold">在招职位</h2>
          <span className="text-xs text-[#8d8577]">{jobs.length} 个职位</span>
        </div>
        {loading ? (
          <LoadingBlock />
        ) : jobs.length === 0 ? (
          <EmptyState title="暂无在招职位" description="试试调整搜索条件，或稍后再来看看。" />
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <Card key={job.id} className="border-[#e8e1d5] bg-white shadow-none">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button className="text-left" onClick={() => setSelected(job)}>
                        <div className="truncate text-sm font-semibold text-[#1f2937]">{job.title}</div>
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8d8577]">
                        <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" />{job.company_name}</span>
                        <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{job.location}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(job.skill_names || '').split('、').filter(Boolean).slice(0, 5).map((s) => (
                          <Badge key={s} variant="outline" className="border-[#e2d8c8] bg-[#faf7f1] text-[11px] font-normal text-[#6b6154]">{s}</Badge>
                        ))}
                        <Badge variant="outline" className="border-[#e2d8c8] bg-[#faf7f1] text-[11px] font-normal text-[#6b6154]">招 {job.headcount} 人</Badge>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold text-[#a16207]">{fmtSalary(job.salary_min, job.salary_max)}</div>
                      {job.apply_token ? (
                        <Button asChild size="sm" className="mt-2 h-9 bg-[hsl(218_40%_22%)] px-3 text-xs hover:bg-[hsl(218_40%_18%)]">
                          <Link to={`/apply/${job.apply_token}`}>立即投递</Link>
                        </Button>
                      ) : (
                        <Button size="sm" disabled className="mt-2 h-9 px-3 text-xs">暂未开放</Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto mt-8 max-w-[720px] px-4">
        <div className="rounded-2xl border border-[#e8e1d5] bg-white p-5">
          <h3 className="text-sm font-semibold">投递流程说明</h3>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {['在线填写简历', 'HR 初筛', '安排面试', 'Offer 确认'].map((step, index) => (
              <div key={step} className="rounded-xl bg-[#faf7f1] p-3">
                <div className="text-[11px] font-semibold text-[#a16207]">0{index + 1}</div>
                <div className="mt-1 text-xs text-[#4b453c]">{step}</div>
              </div>
            ))}
          </div>
          <Link to="/portal" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#a16207]">
            查询我的投递 <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{selected?.title}</DialogTitle>
            <DialogDescription>
              {selected?.company_name} · {selected?.location} · {fmtSalary(selected?.salary_min, selected?.salary_max)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">职位描述</div>
              <p className="whitespace-pre-wrap leading-relaxed">{selected?.description || '暂无描述'}</p>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">岗位要求</div>
              <p className="whitespace-pre-wrap leading-relaxed">{selected?.requirements || '暂无要求'}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(selected?.skill_names || '').split('、').filter(Boolean).map((s) => (
                <Badge key={s} variant="outline" className="font-normal">{s}</Badge>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-end">
            {selected?.apply_token ? (
              <Button asChild>
                <Link to={`/apply/${selected.apply_token}`}>立即投递</Link>
              </Button>
            ) : (
              <Button disabled>暂未开放投递</Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
