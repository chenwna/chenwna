import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Message, Spin, Table } from '@arco-design/web-react';
import {
  IconCheckCircle,
  IconFile,
  IconPlus,
  IconRight,
  IconThunderbolt,
} from '@arco-design/web-react/icon';
import * as echarts from 'echarts';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import StatusTag from '../components/StatusTag';
import { formatMoney } from '../components/format';
import { useApp } from '../context/AppContext';
import type { CategoryStat, DashboardData, Ledger } from '../types';

function CategoryChart({ data }: { data: CategoryStat[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chart.setOption({
      grid: { left: 12, right: 16, top: 24, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'category',
        data: data.map((item) => item.name),
        axisLine: { lineStyle: { color: '#e5e6eb' } },
        axisLabel: { color: '#646a73', interval: 0 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#f0f1f5' } },
        axisLabel: { color: '#8f959e' },
      },
      series: [
        {
          type: 'bar',
          data: data.map((item) => item.total),
          barMaxWidth: 36,
          itemStyle: {
            borderRadius: [6, 6, 0, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#5b8cff' },
              { offset: 1, color: '#b9cdff' },
            ]),
          },
        },
      ],
    });

    const handleResize = () => chart.resize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
    };
  }, [data]);

  return <div ref={ref} className="chart" />;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { me } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .dashboard()
      .then((result) => {
        if (alive) setData(result);
      })
      .catch((err) => Message.error((err as Error).message))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const statCards = useMemo(
    () => [
      {
        label: '今日新增',
        value: data?.todayNew ?? 0,
        suffix: '笔',
        icon: <IconPlus />,
        tone: 'blue',
      },
      {
        label: '待审批',
        value: data?.pendingCount ?? 0,
        suffix: '笔',
        icon: <IconThunderbolt />,
        tone: 'orange',
      },
      {
        label: '本月金额合计',
        value: `¥${formatMoney(data?.monthAmount ?? 0)}`,
        suffix: '',
        icon: <IconFile />,
        tone: 'green',
      },
      {
        label: '台账总数',
        value: data?.total ?? 0,
        suffix: '笔',
        icon: <IconCheckCircle />,
        tone: 'purple',
      },
    ],
    [data],
  );

  const recentColumns = [
    {
      title: '台账编号',
      dataIndex: 'ledgerNo',
      render: (value: string, row: Ledger) => (
        <a className="table-link" onClick={() => navigate(`/ledgers/${row.id}`)}>
          {value}
        </a>
      ),
    },
    { title: '类别', dataIndex: 'categoryName' },
    {
      title: '发生日期',
      dataIndex: 'occurredDate',
    },
    {
      title: '金额（元）',
      dataIndex: 'amount',
      align: 'right' as const,
      render: (value: string) => formatMoney(value),
    },
    { title: '经办人', dataIndex: 'handlerName' },
    {
      title: '状态',
      dataIndex: 'status',
      render: (value: Ledger['status']) => <StatusTag status={value} />,
    },
  ];

  return (
    <div className="stack">
      <section className="welcome-card">
        <div>
          <div className="welcome-eyebrow">飞书 · 内部台账</div>
          <h1>你好，{me?.name}</h1>
          <p>
            今天有 {data?.pendingCount ?? 0} 笔台账待处理，本月已审批金额
            ¥{formatMoney(data?.monthAmount ?? 0)}。
          </p>
        </div>
        <div className="welcome-actions">
          <Button
            type="primary"
            icon={<IconPlus />}
            onClick={() => navigate('/ledgers/new')}
          >
            新增台账
          </Button>
          <Button onClick={() => navigate('/ledgers')}>
            查看全部
            <IconRight />
          </Button>
        </div>
      </section>

      <Spin loading={loading} style={{ display: 'block' }}>
        <section className="stat-grid">
          {statCards.map((card) => (
            <div key={card.label} className={`stat-card tone-${card.tone}`}>
              <div className="stat-icon">{card.icon}</div>
              <div>
                <div className="stat-label">{card.label}</div>
                <div className="stat-value">
                  {card.value}
                  <span className="stat-suffix">{card.suffix}</span>
                </div>
              </div>
            </div>
          ))}
        </section>

        <section className="dashboard-grid">
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">按类别统计</div>
                <div className="card-subtitle">当前数据范围内的台账数量</div>
              </div>
              <Button size="small" onClick={() => navigate('/ledgers')}>
                查看台账
              </Button>
            </div>
            {data && data.byCategory.length > 0 ? (
              <CategoryChart data={data.byCategory} />
            ) : (
              <div className="empty-block">暂无类别数据</div>
            )}
          </div>

          <div className="card quick-card">
            <div className="card-header">
              <div className="card-title">快捷操作</div>
            </div>
            <div className="quick-actions">
              <button onClick={() => navigate('/ledgers/new')}>
                <span className="quick-icon blue">新</span>
                <span>
                  <strong>录入台账</strong>
                  <small>登记费用、合同、采购等</small>
                </span>
              </button>
              <button onClick={() => navigate('/ledgers')}>
                <span className="quick-icon green">查</span>
                <span>
                  <strong>查询与导出</strong>
                  <small>按条件筛选并导出 Excel</small>
                </span>
              </button>
              {me?.roles.includes('approver') ||
              me?.roles.includes('admin') ? (
                <button onClick={() => navigate('/approvals')}>
                  <span className="quick-icon orange">审</span>
                  <span>
                    <strong>审批中心</strong>
                    <small>处理待审批台账</small>
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <div className="card-title">最近台账</div>
              <div className="card-subtitle">按创建时间倒序</div>
            </div>
          </div>
          <Table
            rowKey="id"
            columns={recentColumns}
            data={data?.recent ?? []}
            pagination={false}
            noDataElement={<div className="empty-block">暂无台账</div>}
          />
        </section>
      </Spin>
    </div>
  );
}
