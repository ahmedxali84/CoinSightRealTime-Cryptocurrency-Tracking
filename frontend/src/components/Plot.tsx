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
  up: "#0ECB81",
  down: "#F6465D",
  accent: "#FCD535",
  text: "#EAECEF",
  muted: "#848E9C",
  grid: "#2B3139",
};

// Plotly.js has no built-in "RdYlGn", so the scales are spelled out
export const SCALE_DOWN_UP: [number, string][] = [[0, CHART_COLORS.down], [0.5, "#F0B90B"], [1, CHART_COLORS.up]];
export const SCALE_ACCENT: [number, string][] = [[0, "#4A3F12"], [1, CHART_COLORS.accent]];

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
        hoverlabel: { bgcolor: "#1E2329", bordercolor: CHART_COLORS.grid, font: { color: CHART_COLORS.text } },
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
