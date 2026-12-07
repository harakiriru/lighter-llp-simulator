import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { cn } from '../../lib/cn';

echarts.use([
  BarChart,
  LineChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  MarkLineComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

/**
 * Morpho / Chaos Labs Research monochrome-first chart tokens
 */
export const CHART_THEME = {
  bg: 'transparent',
  textPrimary: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textMuted: '#63636E',
  gridLine: 'rgba(255, 255, 255, 0.055)',
  axisLine: 'rgba(255, 255, 255, 0.10)',
  tooltipBg: '#16161A',
  tooltipBorder: 'rgba(255, 255, 255, 0.12)',
  accent: '#3B82F6',
  accentSoft: 'rgba(59, 130, 246, 0.16)',
  positive: '#34D399',
  positiveSoft: 'rgba(52, 211, 153, 0.16)',
  negative: '#F87171',
  negativeSoft: 'rgba(248, 113, 113, 0.14)',
  warning: '#FBBF24',
  neutralLine: '#71717A',
  monoFont: "'JetBrains Mono', ui-monospace, monospace",
  sansFont: "'Inter', -apple-system, sans-serif",
};

export const BASE_TOOLTIP = {
  backgroundColor: CHART_THEME.tooltipBg,
  borderColor: CHART_THEME.tooltipBorder,
  borderWidth: 1,
  padding: [10, 12],
  textStyle: {
    color: CHART_THEME.textPrimary,
    fontSize: 12,
    fontFamily: CHART_THEME.sansFont,
  },
  extraCssText:
    'border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,0.55); backdrop-filter: blur(8px);',
};

interface EChartProps {
  option: EChartsCoreOption;
  height?: number;
  className?: string;
  group?: string;
}

export const EChart: React.FC<EChartProps> = ({ option, height = 300, className, group }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
    });
    instanceRef.current = chart;

    if (group) {
      chart.group = group;
      echarts.connect(group);
    }

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, [group]);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: false });
  }, [option]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={cn('w-full select-none', className)}
    />
  );
};
