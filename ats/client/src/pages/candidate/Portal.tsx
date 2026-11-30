import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';

interface PortalItem {
  id: string;
  applicationNo: string;
  accessToken: string;
  status: string;
  statusLabel: string;
  submittedAt: string;
  statusChangedAt: string;
  jobTitle: string;
  companyName: string;
  portalUrl: string;
}

export default function Portal() {
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<PortalItem[] | null>(null);

  const lookup = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await http.post('/public/portal/lookup', { phone: phone.trim(), email: email.trim() });
      setItems(res.data.items || []);
    } catch (err) {
      setItems(null);
      setError(getApiErrorMessage(err, '查询失败，请稍后重试'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[720px] px-4 py-8">
      <div className="mb-5">
        <h1 className="text-xl font-semibold">查询我的投递</h1>
        <p className="mt-1 text-sm text-[#8d8577]">使用投递时填写的手机号与邮箱进行双要素核验。</p>
      </div>

      <Card className="border-[#e8e1d5] bg-white shadow-none">
        <CardContent className="space-y-3 p-4">
          <div>
            <Label className="mb-1 block text-xs">手机号</Label>
            <Input className="h-11" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="投递时填写的手机号" inputMode="tel" />
          </div>
          <div>
            <Label className="mb-1 block text-xs">邮箱</Label>
            <Input className="h-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="投递时填写的邮箱" inputMode="email" />
          </div>
          {error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div> : null}
          <Button className="h-11 w-full bg-[hsl(218_40%_22%)] hover:bg-[hsl(218_40%_18%)]" disabled={loading} onClick={() => void lookup()}>
            <Search className="mr-1 h-4 w-4" /> {loading ? '查询中...' : '查询投递'}
          </Button>
        </CardContent>
      </Card>

      {items ? (
        items.length ? (
          <div className="mt-4 space-y-2">
            {items.map((item) => (
              <Link key={item.id} to={`/portal/${item.accessToken}`} className="block">
                <Card className="border-[#e8e1d5] bg-white shadow-none transition-colors hover:bg-[#faf7f1]">
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{item.jobTitle}</div>
                      <div className="mt-1 text-xs text-[#8d8577]">{item.companyName} · {item.applicationNo}</div>
                      <div className="mt-1 text-[11px] text-[#8d8577]">最近更新：{fmtDateTime(item.statusChangedAt)}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge value={item.status} label={item.statusLabel} />
                      <ArrowRight className="h-4 w-4 text-[#8d8577]" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <div className="mt-4"><EmptyState title="未找到匹配的投递" description="请确认手机号与邮箱与投递时填写的一致。" /></div>
        )
      ) : null}

      <div className="mt-6 text-center text-xs text-[#8d8577]">
        还没有投递？<Link to="/" className="text-[#a16207]">返回首页查看在招职位</Link>
      </div>
    </div>
  );
}
