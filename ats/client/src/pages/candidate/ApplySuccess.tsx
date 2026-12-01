import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowRight, CheckCircle2, Copy, Home, Mail } from 'lucide-react';
import { toast } from 'sonner';

import { copyText } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface ApplyResult {
  applicationId: string;
  applicationNo: string;
  accessToken: string;
  portalUrl: string;
}

function readResult(): ApplyResult | null {
  try {
    const raw = window.sessionStorage.getItem('ats.apply-result');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApplyResult>;
    const accessToken = parsed.accessToken ?? '';
    const rawPortalUrl =
      parsed.portalUrl || (accessToken ? `${window.location.origin}/portal/${accessToken}` : '');
    const portalUrl = rawPortalUrl.startsWith('/')
      ? `${window.location.origin}${rawPortalUrl}`
      : rawPortalUrl;
    return {
      applicationId: parsed.applicationId ?? '',
      applicationNo: parsed.applicationNo ?? '',
      accessToken,
      portalUrl,
    };
  } catch {
    return null;
  }
}

export function CandidateApplySuccess() {
  const result = useMemo(readResult, []);
  const portalPath = result?.accessToken ? `/portal/${result.accessToken}` : '/portal';

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <Card className="border-cream-border p-6 text-center sm:p-8">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-success/10 text-success">
          <CheckCircle2 className="size-9" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">投递成功</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {result?.applicationNo ? (
            <>
              你的投递编号为 <span className="font-medium text-foreground">{result.applicationNo}</span>
              ，请妥善保存。
            </>
          ) : (
            '你的投递已提交，后续进展会通过站内通知同步。'
          )}
        </p>

        {result?.portalUrl ? (
          <div className="mt-6 flex flex-col items-center gap-3">
            <div className="rounded-2xl border border-cream-border bg-white p-4">
              <QRCodeSVG value={result.portalUrl} size={168} level="M" marginSize={2} />
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              扫码进入专属投递门户，查看投递状态、面试安排、Offer 与通知。
            </p>
            <div className="flex w-full max-w-sm items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-secondary px-3 py-2 text-left text-[11px] text-muted-foreground">
                {result.portalUrl}
              </code>
              <Button
                type="button"
                variant="outline"
                className="h-11 shrink-0"
                onClick={async () => {
                  const ok = await copyText(result.portalUrl);
                  if (ok) toast.success('链接已复制');
                  else toast.error('复制失败，请手动选择复制');
                }}
              >
                <Copy className="size-4" />
                复制
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-lg border border-cream-border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
            可通过手机号 + 邮箱在投递门户查询记录。
          </div>
        )}

        <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button asChild className="h-11">
            <Link to={portalPath}>
              查看投递进度
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11">
            <Link to="/">
              <Home className="size-4" />
              返回职位列表
            </Link>
          </Button>
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <Mail className="size-3.5" />
          若长时间未收到通知，请检查邮箱垃圾箱或联系招聘顾问
        </p>
      </Card>
    </div>
  );
}

export default CandidateApplySuccess;
