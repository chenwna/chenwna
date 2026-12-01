import type { CSSProperties } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';

import { cn } from '@/lib/utils';
import { LoadingBlock } from './EmptyState';

export interface ChartProps {
  option: EChartsOption | Record<string, unknown>;
  height?: number | string;
  loading?: boolean;
  className?: string;
  style?: CSSProperties;
  onEvents?: Record<string, (...args: unknown[]) => void>;
}

export function Chart({ option, height = 320, loading = false, className, style, onEvents }: ChartProps) {
  if (loading) {
    return <LoadingBlock rows={5} className={cn('h-full', className)} />;
  }
  return (
    <div className={cn('w-full', className)} style={style}>
      <ReactECharts
        option={option as EChartsOption}
        style={{ height, width: '100%' }}
        notMerge
        lazyUpdate
        onEvents={onEvents as never}
      />
    </div>
  );
}

export default Chart;
