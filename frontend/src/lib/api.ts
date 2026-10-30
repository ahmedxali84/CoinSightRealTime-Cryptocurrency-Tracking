export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type Coin = {
  coin_id: string;
  name: string;
  symbol: string;
  image: string;
  current_price: number;
  market_cap: number;
  total_volume: number;
  high_24h: number;
  low_24h: number;
  price_change_1h: number;
  price_change_24h: number;
  price_change_7d: number;
  price_change_30d: number;
  ath: number;
  ath_change_percentage: number;
  market_cap_rank: number;
  volatility_score: number;
  sparkline: number[];
  extracted_at: string;
};

export type MarketStats = {
  total_market_cap: number;
  avg_market_cap: number;
  total_volume: number;
  avg_price: number;
  median_price: number;
  total_coins: number;
  avg_volatility: number;
  total_gainers: number;
  total_losers: number;
  market_dominance: Record<string, number>;
};

type Ranked = Pick<Coin, "coin_id" | "name" | "symbol">;

export type Dashboard = {
  has_data: boolean;
  last_success: string | null;
  stats: MarketStats;
  top_coins: (Ranked & Pick<Coin, "current_price" | "price_change_24h" | "market_cap">)[];
  gainers: (Ranked & Pick<Coin, "price_change_24h" | "current_price">)[];
  losers: (Ranked & Pick<Coin, "price_change_24h" | "current_price">)[];
  most_volatile: (Ranked & Pick<Coin, "volatility_score" | "price_change_24h">)[];
  top_market_cap: (Ranked & Pick<Coin, "market_cap" | "current_price">)[];
  volatility_ranking: (Ranked & Pick<Coin, "volatility_score" | "price_change_24h" | "current_price">)[];
  anomalies: (Ranked & { price_change_24h: number; z_score: number })[];
};

export type Candle = {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  SMA_20: number;
  SMA_50: number;
  EMA_12: number;
  EMA_26: number;
  MACD: number;
  MACD_signal: number;
  MACD_histogram: number;
  RSI: number;
  BB_middle: number;
  BB_upper: number;
  BB_lower: number;
};

export type ChartData = {
  coin_id: string;
  days: number;
  trend: string;
  trend_direction: "strong_up" | "up" | "neutral" | "down" | "strong_down";
  candles: Candle[];
};

export type Backtest = {
  mape: number;
  naive_mape: number;
  direction_correct: boolean;
} | null;

export type Prediction = {
  coin_id: string;
  horizon: number;
  history: { date: string; open: number; high: number; low: number; close: number }[];
  forecast: { date: string; open: number; high: number; low: number; close: number; band_low: number; band_high: number }[];
  last_price: number;
  predicted_price: number;
  predicted_change: number;
  low: number;
  high: number;
  backtest: Backtest;
  news: NewsAdjustment | null;
};

export type NewsAdjustment = {
  command_id: string;
  remaining_pct: number;
  hours_left: number;
  crash_risk: number;
  summary: string;
  path: { date: string; price: number }[];
  predicted_price: number;
  predicted_change: number;
};

export type AgentAnalysis = {
  time: string;
  model: string;
  sentiment: "bearish" | "neutral" | "bullish";
  crash_risk: number;
  expected_market_move_pct: number;
  horizon_hours: number;
  confidence: number;
  affected_coins: { symbol: string; expected_move_pct: number; why: string }[];
  key_events: { headline: string; impact: "high" | "medium" | "low"; direction: "bearish" | "bullish" | "neutral" }[];
  summary: string;
};

export type AgentCommand = {
  id: string;
  issued_at: string;
  trigger: string;
  status: string;
  market_move_pct: number;
  coin_moves: Record<string, number>;
  horizon_hours: number;
  crash_risk: number;
  confidence: number;
  summary: string;
  realized_pct: number;
  progress: number;
};

export type AgentStatus = {
  configured: boolean;
  model: string;
  interval_seconds: number;
  running: boolean;
  last_run: string | null;
  last_error: string | null;
  analysis: AgentAnalysis | null;
  command: AgentCommand | null;
  news: { id: string; source: string; title: string; summary: string; link: string; published: string | null }[];
  log: { time: string; type: string; message: string; command_id?: string }[];
};

export type Signal = "Strong Buy" | "Buy" | "Hold" | "Sell" | "Strong Sell" | "N/A";
export type Risk = "Low" | "Medium" | "High" | "Unknown";

export type Insight = {
  coin_id: string;
  name: string;
  symbol: string;
  image: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  price_change_24h: number;
  price_change_7d: number;
  price_change_30d: number;
  category: "Crypto" | "Stablecoin" | "Unknown";
  score: number | null;
  signal: Signal;
  risk: Risk;
  rsi: number | null;
  daily_volatility: number | null;
  trend: string;
  forecast_24h: {
    predicted_price: number;
    predicted_change: number;
    low: number;
    high: number;
    backtest: Backtest;
  } | null;
  news_move_24h?: number | null;
  reasons: string[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      // keep status text
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  dashboard: () => request<Dashboard>("/api/dashboard"),
  coins: () => request<Coin[]>("/api/coins"),
  insights: () => request<Insight[]>("/api/insights"),
  chart: (coinId: string, days: number) =>
    request<ChartData>(`/api/coins/${encodeURIComponent(coinId)}/chart?days=${days}`),
  prediction: (coinId: string, horizon: number) =>
    request<Prediction>(`/api/predictions/${encodeURIComponent(coinId)}?horizon=${horizon}`),
  sync: () => request<{ ok: boolean; last_success: string }>("/api/sync", { method: "POST" }),
  agent: () => request<AgentStatus>("/api/agent"),
  agentRun: () => request<AgentStatus>("/api/agent/run", { method: "POST" }),
  exportUrl: `${API_URL}/api/export.csv`,
};

// Fired after a manual sync so every page refetches immediately
export const REFRESH_EVENT = "coinsight:refresh";
