import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="text-3xl font-semibold text-slate-300">404</div>
      <div className="text-sm text-muted-foreground">页面不存在或已被移动。</div>
      <Button asChild variant="outline"><Link to="/">返回首页</Link></Button>
    </div>
  );
}
