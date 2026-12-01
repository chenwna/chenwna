import { useCallback, useEffect, useState } from 'react';
import { FileClock, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Pagination } from '@/components/common/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any) => {
  const items = Array.isArray(raw) ? raw : raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return {
    items: Array.isArray(items) ? items : [],
    total: Number(raw?.total ?? raw?.totalCount ?? (Array.isArray(items) ? items.length : 0)),
  };
};

const pretty = (value: any) => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2);
};

export default function Audit() {
  const [tab, setTab] = useState('logs');
  const [logs, setLogs] = useState<AnyRecord[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [pageSize] = useState(20);
  const [filters, setFilters] = useState({ keyword: '', module: '', action: '', startDate: '', endDate: '' });
  const [applied, setApplied] = useState(filters);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<AnyRecord | null>(null);
  const [exports, setExports] = useState<AnyRecord[]>([]);
  const [exportsLoading, setExportsLoading] = useState(true);
  const [exportDetail, setExportDetail] = useState<AnyRecord | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/audit-logs', {
        params: {
          page: logPage,
          pageSize,
          keyword: applied.keyword || undefined,
          module: applied.module || undefined,
          action: applied.action || undefined,
          startDate: applied.startDate || undefined,
          endDate: applied.endDate || undefined,
        },
      });
      const normalized = normalizeList(res.data);
      setLogs(normalized.items);
      setLogTotal(normalized.total);
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审计日志加载失败'));
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [logPage, pageSize, applied]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    const loadExports = async () => {
      setExportsLoading(true);
      try {
        const res = await http.get('/admin/exports');
        setExports(normalizeList(res.data).items);
      } catch (error) {
        toast.error(getApiErrorMessage(error, '导出记录加载失败'));
        setExports([]);
      } finally {
        setExportsLoading(false);
      }
    };
    void loadExports();
  }, []);

  return (
    <div className="space-y-5">
      <PageHeader title="审计与导出" description="追踪关键操作、敏感数据访问与 CSV 导出记录" />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="logs">审计日志</TabsTrigger>
          <TabsTrigger value="exports">导出记录</TabsTrigger>
        </TabsList>

        <TabsContent value="logs" className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-48 flex-1 space-y-1.5">
                <Label>关键词</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    value={filters.keyword}
                    onChange={(event) => setFilters((prev) => ({ ...prev, keyword: event.target.value }))}
                    placeholder="操作人 / 对象 ID / 备注"
                  />
                </div>
              </div>
              <div className="w-36 space-y-1.5">
                <Label>模块</Label>
                <Input value={filters.module} onChange={(event) => setFilters((prev) => ({ ...prev, module: event.target.value }))} placeholder="如 投递管理" />
              </div>
              <div className="w-36 space-y-1.5">
                <Label>动作</Label>
                <Input value={filters.action} onChange={(event) => setFilters((prev) => ({ ...prev, action: event.target.value }))} placeholder="如 update" />
              </div>
              <div className="w-36 space-y-1.5">
                <Label>开始日期</Label>
                <Input type="date" value={filters.startDate} onChange={(event) => setFilters((prev) => ({ ...prev, startDate: event.target.value }))} />
              </div>
              <div className="w-36 space-y-1.5">
                <Label>结束日期</Label>
                <Input type="date" value={filters.endDate} onChange={(event) => setFilters((prev) => ({ ...prev, endDate: event.target.value }))} />
              </div>
              <Button variant="secondary" onClick={() => { setLogPage(1); setApplied(filters); }}>查询</Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-6"><LoadingBlock /></div>
              ) : logs.length === 0 ? (
                <div className="p-6"><EmptyState title="暂无审计日志" description="关键操作会自动记录到审计日志" /></div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>时间</TableHead>
                      <TableHead>操作人</TableHead>
                      <TableHead>动作</TableHead>
                      <TableHead>模块</TableHead>
                      <TableHead>对象</TableHead>
                      <TableHead>结果</TableHead>
                      <TableHead>IP</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{fmtDateTime(log.createdAt)}</TableCell>
                        <TableCell>
                          <div className="font-medium">{log.operatorName || '系统'}</div>
                          <div className="text-xs text-muted-foreground">{log.operatorRoles || ''}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline" className="font-mono text-xs">{log.action}</Badge></TableCell>
                        <TableCell>{log.module}</TableCell>
                        <TableCell className="font-mono text-xs">{log.objectType || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={log.result === 'success' ? 'default' : 'destructive'}>
                            {log.result === 'success' ? '成功' : '失败'}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{log.ip || '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setDetail(log)}>详情</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
                <span className="text-xs text-muted-foreground">共 {logTotal} 条</span>
                <Pagination page={logPage} pageSize={pageSize} total={logTotal} onPageChange={setLogPage} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="exports" className="space-y-4">
          <Card>
            <CardContent className="p-0">
              {exportsLoading ? (
                <div className="p-6"><LoadingBlock /></div>
              ) : exports.length === 0 ? (
                <div className="p-6"><EmptyState title="暂无导出记录" description="候选人 CSV 导出会记录操作人与行数" /></div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>导出时间</TableHead>
                      <TableHead>操作人</TableHead>
                      <TableHead>文件名</TableHead>
                      <TableHead>行数</TableHead>
                      <TableHead>字段范围</TableHead>
                      <TableHead>文件哈希</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {exports.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="text-muted-foreground">{fmtDateTime(record.createdAt)}</TableCell>
                        <TableCell>{record.operatorName || '—'}</TableCell>
                        <TableCell className="max-w-56 truncate">{record.fileName || '—'}</TableCell>
                        <TableCell><Badge variant="secondary">{record.rowCount ?? 0}</Badge></TableCell>
                        <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                          {Array.isArray(record.fieldScope) ? record.fieldScope.join(', ') : record.fieldScope || '—'}
                        </TableCell>
                        <TableCell className="max-w-40 truncate font-mono text-[10px] text-muted-foreground">{record.fileHash || '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setExportDetail(record)}>详情</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><ShieldCheck className="size-4" /> 审计日志详情</DialogTitle>
            <DialogDescription>{detail?.module} · {detail?.action} · {fmtDateTime(detail?.createdAt)}</DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="操作人" value={`${detail.operatorName ?? '系统'}${detail.operatorId ? ` (${detail.operatorId})` : ''}`} />
                <Field label="角色" value={detail.operatorRoles} />
                <Field label="对象类型" value={detail.objectType} />
                <Field label="对象 ID" value={detail.objectId} mono />
                <Field label="IP" value={detail.ip} mono />
                <Field label="结果" value={detail.result === 'success' ? '成功' : '失败'} />
              </div>
              {detail.failureReason && <Field label="失败原因" value={detail.failureReason} />}
              {detail.remark && <Field label="备注" value={detail.remark} />}
              <div>
                <p className="mb-1 text-xs text-muted-foreground">变更前</p>
                <pre className="max-h-40 overflow-auto rounded-lg bg-muted/60 p-3 text-[11px] leading-relaxed">{pretty(detail.beforeSummary)}</pre>
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">变更后</p>
                <pre className="max-h-40 overflow-auto rounded-lg bg-muted/60 p-3 text-[11px] leading-relaxed">{pretty(detail.afterSummary)}</pre>
              </div>
              <Field label="User Agent" value={detail.userAgent} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(exportDetail)} onOpenChange={(open) => !open && setExportDetail(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><FileClock className="size-4" /> 导出记录详情</DialogTitle>
            <DialogDescription>{exportDetail?.fileName || '导出记录'}</DialogDescription>
          </DialogHeader>
          {exportDetail && (
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="操作人" value={exportDetail.operatorName} />
                <Field label="导出时间" value={fmtDateTime(exportDetail.createdAt)} />
                <Field label="行数" value={String(exportDetail.rowCount ?? 0)} />
                <Field label="文件哈希" value={exportDetail.fileHash} mono />
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">字段范围</p>
                <pre className="max-h-40 overflow-auto rounded-lg bg-muted/60 p-3 text-[11px]">{pretty(exportDetail.fieldScope)}</pre>
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">筛选条件</p>
                <pre className="max-h-40 overflow-auto rounded-lg bg-muted/60 p-3 text-[11px]">{pretty(exportDetail.filters)}</pre>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={mono ? 'font-mono text-xs break-all' : 'text-sm'}>{value || '—'}</p>
    </div>
  );
}
