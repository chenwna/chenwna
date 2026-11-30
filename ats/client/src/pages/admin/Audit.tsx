import { useCallback, useEffect, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface AuditRow {
  id: string;
  created_at: string;
  operator_id: string | null;
  operator_name: string | null;
  operator_roles: string | null;
  action: string;
  module: string;
  object_type: string | null;
  object_id: string | null;
  before_summary: unknown;
  after_summary: unknown;
  ip: string | null;
  user_agent: string | null;
  result: string;
  failure_reason: string | null;
  remark: string | null;
}

interface ExportRow {
  id: string;
  operator_name: string | null;
  field_scope: unknown;
  filters: unknown;
  row_count: number;
  file_name: string | null;
  file_hash: string | null;
  created_at: string;
}

export default function Audit() {
  const [tab, setTab] = useState<'logs' | 'exports'>('logs');
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [exports, setExports] = useState<ExportRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [operator, setOperator] = useState('');
  const [module, setModule] = useState('');
  const [action, setAction] = useState('');
  const [result, setResult] = useState('all');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<AuditRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'logs') {
        const res = await http.get('/admin/audit-logs', {
          params: {
            page, pageSize: 20, operator: operator || undefined, module: module || undefined,
            action: action || undefined, result: result === 'all' ? undefined : result,
          },
        });
        setRows(res.data.items || []);
        setTotal(res.data.total || 0);
      } else {
        const res = await http.get('/admin/exports', { params: { page, pageSize: 20 } });
        setExports(res.data.items || []);
        setTotal(res.data.total || 0);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载审计记录失败'));
    } finally {
      setLoading(false);
    }
  }, [tab, page, operator, module, action, result]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <PageHeader title="审计日志" description="只读、无删除入口；默认保留 2 年。导出记录单独成 Tab。" />

      <div className="flex gap-1 border-b border-border pb-1">
        {[{ value: 'logs', label: '操作日志' }, { value: 'exports', label: '导出记录' }].map((item) => (
          <button
            key={item.value}
            className={`rounded-md px-3 py-1.5 text-xs ${tab === item.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => { setTab(item.value as 'logs' | 'exports'); setPage(1); }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Card className="border-border/80 shadow-none">
        <CardContent className="space-y-3 p-3">
          {tab === 'logs' ? (
            <div className="grid gap-2 sm:grid-cols-5">
              <Input placeholder="操作人" value={operator} onChange={(e) => setOperator(e.target.value)} />
              <Input placeholder="模块，如 applications" value={module} onChange={(e) => setModule(e.target.value)} />
              <Input placeholder="动作，如 status_change" value={action} onChange={(e) => setAction(e.target.value)} />
              <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}>
                <option value="all">全部结果</option><option value="success">成功</option><option value="failure">失败</option>
              </select>
              <Button variant="outline" onClick={() => { setPage(1); void load(); }}>筛选</Button>
            </div>
          ) : null}

          {loading ? <LoadingBlock /> : tab === 'logs' ? (rows.length === 0 ? <EmptyState title="暂无审计日志" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>时间</TableHead>
                      <TableHead>操作人</TableHead>
                      <TableHead>模块 / 动作</TableHead>
                      <TableHead>对象</TableHead>
                      <TableHead>结果</TableHead>
                      <TableHead>IP</TableHead>
                      <TableHead className="text-right">详情</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-xs">{fmtDateTime(row.created_at)}</TableCell>
                        <TableCell className="text-xs">
                          <div>{row.operator_name || '-'}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">{row.operator_id || '-'}</div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{row.module}</div>
                          <div className="text-[11px] text-muted-foreground">{row.action}</div>
                        </TableCell>
                        <TableCell className="max-w-[180px] truncate text-[11px] text-muted-foreground">{row.object_type || '-'}<div className="font-mono">{row.object_id || ''}</div></TableCell>
                        <TableCell><StatusBadge value={row.result} label={row.result === 'success' ? '成功' : '失败'} /></TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">{row.ip || '-'}</TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setDetail(row)}><ScrollText className="h-4 w-4" /></Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
            </>
          )) : exports.length === 0 ? <EmptyState title="暂无导出记录" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>时间</TableHead>
                      <TableHead>导出人</TableHead>
                      <TableHead>字段范围</TableHead>
                      <TableHead>筛选条件</TableHead>
                      <TableHead>条数</TableHead>
                      <TableHead>文件名 / 哈希</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {exports.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-xs">{fmtDateTime(row.created_at)}</TableCell>
                        <TableCell className="text-xs">{row.operator_name || '-'}</TableCell>
                        <TableCell className="max-w-[220px] text-[11px] text-muted-foreground">{JSON.stringify(row.field_scope)}</TableCell>
                        <TableCell className="max-w-[220px] text-[11px] text-muted-foreground">{JSON.stringify(row.filters)}</TableCell>
                        <TableCell className="text-sm tabular-nums">{row.row_count}</TableCell>
                        <TableCell className="text-[11px]">
                          <div>{row.file_name}</div>
                          <div className="font-mono text-muted-foreground">{row.file_hash}</div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(detail)} onOpenChange={(o) => { if (!o) setDetail(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>审计详情</DialogTitle></DialogHeader>
          {detail ? (
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
                <div>操作人：{detail.operator_name}（{detail.operator_id}）</div>
                <div>角色：{detail.operator_roles || '-'}</div>
                <div>模块：{detail.module}</div>
                <div>动作：{detail.action}</div>
                <div>对象：{detail.object_type} / {detail.object_id}</div>
                <div>结果：{detail.result}</div>
                <div>IP：{detail.ip || '-'}</div>
                <div>时间：{fmtDateTime(detail.created_at)}</div>
              </div>
              {detail.failure_reason ? <div className="rounded-lg bg-rose-50 p-2 text-rose-700">失败原因：{detail.failure_reason}</div> : null}
              {detail.remark ? <div className="rounded-lg bg-slate-50 p-2">备注：{detail.remark}</div> : null}
              <div>
                <div className="mb-1 font-medium">变更前</div>
                <pre className="max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{JSON.stringify(detail.before_summary, null, 2)}</pre>
              </div>
              <div>
                <div className="mb-1 font-medium">变更后</div>
                <pre className="max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{JSON.stringify(detail.after_summary, null, 2)}</pre>
              </div>
              <div className="text-[10px] text-muted-foreground">UA：{detail.user_agent || '-'}</div>
            </div>
          ) : null}
          <DialogFooter><Button variant="outline" onClick={() => setDetail(null)}>关闭</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
