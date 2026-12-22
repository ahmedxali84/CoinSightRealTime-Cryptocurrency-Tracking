"use client";

import dynamic from "next/dynamic";
import type { PlotParams } from "react-plotly.js";

// Plotly touches `window`, so it is loaded only in the browser
const Plot = dynamic<PlotParams>(
  async () => {
    const Plotly = await import("plotly.js-dist-min");
    const createPlotlyComponent = (await import("react-plotly.js/factory")).default;
    return createPlotlyComponent(Plotly.default ?? Plotly);
  },
  { ssr: false, loading: () => <div className="chart-loading">Loading chart…</div> },
);

export const CHART_COLORS = {
  up: "#C6F432",
  down: "#FF5A64",
  accent: "#C6F432",
  accent2: "#FFFFFF",
  text: "#FFFFFF",
  muted: "#9A9AA3",
  grid: "rgba(255, 255, 255, 0.08)",
};

// Plotly.js has no built-in "RdYlGn", so the scales are spelled out
export const SCALE_DOWN_UP: [number, string][] = [[0, CHART_COLORS.down], [0.5, "#3A3A40"], [1, CHART_COLORS.up]];
export const SCALE_ACCENT: [number, string][] = [[0, "#1A1F0A"], [0.6, CHART_COLORS.accent], [1, CHART_COLORS.accent2]];

const AXIS = { gridcolor: CHART_COLORS.grid, zerolinecolor: CHART_COLORS.grid, linecolor: CHART_COLORS.grid };

export default function Chart({ data, layout = {}, height = 340 }: {
  data: PlotParams["data"];
  layout?: Partial<PlotParams["layout"]>;
  height?: number;
}) {
  return (
    <Plot
      data={data}
      layout={{
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: { color: CHART_COLORS.text, family: "inherit", size: 12 },
        margin: { l: 55, r: 15, t: 30, b: 70 },
        hoverlabel: { bgcolor: "#18181B", bordercolor: CHART_COLORS.grid, font: { color: CHART_COLORS.text } },
        height,
        ...layout,
        xaxis: { ...AXIS, ...layout.xaxis },
        yaxis: { ...AXIS, ...layout.yaxis },
      }}
      config={{ responsive: true, displaylogo: false }}
      style={{ width: "100%" }}
      useResizeHandler
    />
  );
}
