import { Link, useLocation } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { CheckCircle2, Copy, Download, ExternalLink } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { copyText } from '@/lib/format';
import { toast } from 'sonner';

export default function ApplySuccess() {
  const location = useLocation();
  const state = location.state as {
    applicationNo?: string;
    portalUrl?: string;
    uploadError?: string;
    jobTitle?: string;
    companyName?: string;
  } | null;
  const qrRef = useRef<HTMLDivElement>(null);

  if (!state?.portalUrl) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-10">
        <Card><CardContent className="space-y-3 p-6 text-center">
          <div className="text-base font-semibold">没有找到投递结果</div>
          <p className="text-sm text-muted-foreground">请通过投递链接重新提交，或前往“查询我的投递”。</p>
          <div className="flex justify-center gap-2">
            <Button asChild variant="outline"><Link to="/">返回首页</Link></Button>
            <Button asChild><Link to="/portal">查询我的投递</Link></Button>
          </div>
        </CardContent></Card>
      </div>
    );
  }

  const downloadQr = () => {
    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `${state.applicationNo || 'application'}-qr.png`;
    link.click();
  };

  return (
    <div className="mx-auto max-w-[720px] px-4 py-8">
      <div className="rounded-2xl border border-[#e8e1d5] bg-white p-6 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h1 className="mt-3 text-xl font-semibold">投递成功</h1>
        <p className="mt-1 text-sm text-[#6b6154]">
          {state.companyName} · {state.jobTitle}
        </p>
        <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#faf7f1] px-3 py-2 text-sm">
          <span className="text-[#8d8577]">投递编号</span>
          <span className="font-mono font-semibold tracking-wide">{state.applicationNo}</span>
        </div>

        {state.uploadError ? (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{state.uploadError}</div>
        ) : null}

        <div className="mt-5 flex flex-col items-center gap-2">
          <div ref={qrRef} className="rounded-xl border border-[#e8e1d5] bg-white p-3">
            <QRCodeCanvas value={state.portalUrl} size={148} level="M" includeMargin />
          </div>
          <div className="text-[11px] text-[#8d8577]">扫码或保存链接，随时查看进度</div>
        </div>

        <div className="mt-4 break-all rounded-lg bg-[#faf7f1] px-3 py-2 text-xs text-[#4b453c]">{state.portalUrl}</div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              void copyText(state.portalUrl as string);
              toast.success('进度链接已复制');
            }}
          >
            <Copy className="mr-1 h-4 w-4" /> 复制度链接
          </Button>
          <Button variant="outline" className="h-11" onClick={downloadQr}>
            <Download className="mr-1 h-4 w-4" /> 保存二维码
          </Button>
          <Button asChild className="h-11 bg-[hsl(218_40%_22%)] hover:bg-[hsl(218_40%_18%)]">
            <Link to={state.portalUrl.replace(/^https?:\/\/[^/]+/, '') || '/'}>
              查看进度 <ExternalLink className="ml-1 h-4 w-4" />
            </Link>
          </Button>
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-[#8d8577]">
          后续初筛、面试与 Offer 通知会同步展示在进度页；如未配置邮件通道，通知仅保留站内记录。
        </p>
      </div>
    </div>
  );
}
