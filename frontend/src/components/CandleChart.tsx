"use client";

import { useMemo } from "react";
import type { Candle } from "@/lib/api";
import type { LiveTicker } from "@/lib/useLivePrices";
import Chart, { CHART_COLORS } from "./Plot";

const { up: UP, down: DOWN } = CHART_COLORS;

/** Candlestick-only price chart; the newest candle follows the live price every second */
export default function CandleChart({ candles, live, revision }: {
  candles: Candle[];
  live?: LiveTicker;
  revision: string;
}) {
  const shown = useMemo(() => {
    if (!live || candles.length === 0) return candles;
    const last = candles[candles.length - 1];
    return [
      ...candles.slice(0, -1),
      { ...last, close: live.price, high: Math.max(last.high, live.price), low: Math.min(last.low, live.price) },
    ];
  }, [candles, live]);

  const lastClose = shown.length ? shown[shown.length - 1].close : 0;
  const lastUp = shown.length ? shown[shown.length - 1].close >= shown[shown.length - 1].open : true;

  return (
    <Chart
      height={520}
      data={[{
        type: "candlestick",
        name: "Price",
        x: shown.map((d) => d.timestamp),
        open: shown.map((d) => d.open),
        high: shown.map((d) => d.high),
        low: shown.map((d) => d.low),
        close: shown.map((d) => d.close),
        increasing: { line: { color: UP }, fillcolor: UP },
        decreasing: { line: { color: DOWN }, fillcolor: DOWN },
      }]}
      layout={{
        // Keep the user's zoom/pan while the last candle ticks
        uirevision: revision,
        showlegend: false,
        margin: { l: 10, r: 70, t: 10, b: 30 },
        xaxis: { rangeslider: { visible: false } },
        yaxis: { side: "right", tickformat: lastClose >= 1 ? ",.2f" : ".6~f" },
        // Current-price line, like an exchange chart
        shapes: lastClose ? [{
          type: "line", xref: "paper", x0: 0, x1: 1, yref: "y", y0: lastClose, y1: lastClose,
          line: { color: lastUp ? UP : DOWN, dash: "dot", width: 1 },
        }] : [],
      }}
    />
  );
}
