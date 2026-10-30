const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function fmtPrice(n: number) {
  if (n === 0) return "$0.00";
  if (Math.abs(n) < 1) return `$${n.toPrecision(4)}`;
  return usd.format(n);
}
export const fmtUsd0 = (n: number) => usd0.format(n);
export const fmtInt = (n: number) => int.format(n);
export const fmtPct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

export function fmtCompact(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  return usd0.format(n);
}

export const fmtTime = (d: string | Date | null) =>
  d ? new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "never";

export const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");
