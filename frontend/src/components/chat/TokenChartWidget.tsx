import { useEffect, useMemo, useRef } from 'react';
import {
  ColorType,
  createChart,
  CandlestickSeries,
  type UTCTimestamp,
} from 'lightweight-charts';

import { fmtUsd } from '@/lib/api';
import type { ChatAction } from '@/lib/chat';

export interface TokenChartCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
}

export interface TokenChartWidgetData {
  symbol?: string | null;
  priceUsd?: number | null;
  candles?: TokenChartCandle[] | null;
}

const HEIGHT = 150;

function normalize(candles: TokenChartWidgetData['candles'] | undefined) {
  if (!Array.isArray(candles)) return [];
  const byTime = new Map<number, { time: UTCTimestamp; open: number; high: number; low: number; close: number }>();
  for (const candle of candles) {
    if (!candle) continue;
    const tRaw = Number(candle.t);
    const open = Number(candle.o);
    const high = Number(candle.h);
    const low = Number(candle.l);
    const close = Number(candle.c);
    if (![tRaw, open, high, low, close].every(Number.isFinite)) continue;
    // Seconds since epoch stay as-is; millisecond timestamps get converted.
    const time = (tRaw > 1e11 ? Math.floor(tRaw / 1000) : Math.floor(tRaw)) as UTCTimestamp;
    byTime.set(time, { time, open, high, low, close });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export default function TokenChartWidget({ data }: { data: TokenChartWidgetData; onAction?: (a: ChatAction) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const d = data ?? ({} as TokenChartWidgetData);
  const symbol = d.symbol?.trim() ? d.symbol : 'Token';
  const price = d.priceUsd === null || d.priceUsd === undefined ? null : Number(d.priceUsd);
  const series = useMemo(() => normalize(d.candles), [d.candles]);

  useEffect(() => {
    if (!ref.current || series.length < 2) return;
    const chart = createChart(ref.current, {
      height: HEIGHT,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#a1a1aa',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255,255,255,0.05)' },
        horzLines: { color: 'rgba(255,255,255,0.05)' },
      },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.12)' },
      timeScale: { visible: false, borderColor: 'rgba(255,255,255,0.12)' },
    });

    const cs = chart.addSeries(CandlestickSeries, {
      upColor: '#34d399',
      downColor: '#f87171',
      borderVisible: false,
      wickUpColor: '#34d399',
      wickDownColor: '#f87171',
    });
    cs.setData(series);
    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (ref.current) chart.applyOptions({ width: ref.current.clientWidth, height: HEIGHT });
    });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [series]);

  return (
    <div className="rounded-xl border border-border/60 bg-muted/40 p-3 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold">{symbol}/USD</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{fmtUsd(price)}</span>
      </div>
      {series.length < 2 ? (
        <p className="mt-2 text-xs text-muted-foreground">Not enough candle data yet.</p>
      ) : (
        <div ref={ref} className="mt-2 h-[150px] w-full min-w-0" />
      )}
    </div>
  );
}
