import { useEffect, useRef } from 'react';
import {
  ColorType,
  createChart,
  HistogramSeries,
  CandlestickSeries,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '@/lib/api';

/** Real candlestick chart (TradingView lightweight-charts) + volume bars. */
export default function CandleChart({ candles }: { candles: Candle[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || !candles.length) return;
    const chart = createChart(ref.current, {
      height: 420,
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
      timeScale: { borderColor: 'rgba(255,255,255,0.12)', timeVisible: true },
    });

    const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
    const cs = chart.addSeries(CandlestickSeries, {
      upColor: '#34d399',
      downColor: '#f87171',
      borderVisible: false,
      wickUpColor: '#34d399',
      wickDownColor: '#f87171',
    });
    cs.setData(sorted.map((c) => ({
      time: c.timestamp as UTCTimestamp,
      open: c.open, high: c.high, low: c.low, close: c.close,
    })));

    const vs = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
    });
    vs.setData(sorted.map((c) => ({
      time: c.timestamp as UTCTimestamp,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(52,211,153,0.45)' : 'rgba(248,113,113,0.45)',
    })));
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (ref.current) chart.applyOptions({ width: ref.current.clientWidth, height: 420 });
    });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [candles]);

  if (!candles.length) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No price candles available for this pool yet.</p>;
  }
  return <div ref={ref} className="w-full min-w-0" />;
}
