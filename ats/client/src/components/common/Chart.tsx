import ReactECharts from 'echarts-for-react';

export function Chart({ option, height = 260 }: { option: Record<string, unknown>; height?: number }) {
  return <ReactECharts option={option} style={{ height }} notMerge lazyUpdate />;
}

export const axisCommon = {
  axisLine: { lineStyle: { color: '#e2e8f0' } },
  axisLabel: { color: '#64748b', fontSize: 11 },
  splitLine: { lineStyle: { color: '#f1f5f9' } },
};
