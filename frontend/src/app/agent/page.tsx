"use client";

import { useState } from "react";
import { api, REFRESH_EVENT, type AgentStatus } from "@/lib/api";
import { fmtPct, fmtTime, tone } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";

const LOG_LABELS: Record<string, { label: string; cls: string }> = {
  issued: { label: "Command issued", cls: "badge-hold" },
  realized: { label: "Move happened", cls: "badge-sell" },
  expired: { label: "Horizon ended", cls: "badge-na" },
  withdrawn: { label: "Withdrawn", cls: "badge-na" },
  superseded: { label: "Superseded", cls: "badge-na" },
  no_action: { label: "No action", cls: "badge-buy" },
};

function riskColor(risk: number) {
  if (risk >= 60) return "var(--down)";
  if (risk >= 30) return "var(--accent)";
  return "var(--up)";
}

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export default function AgentPage() {
  const q = usePolling(api.agent, 15_000);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const s: AgentStatus | null = q.data;

  async function runNow() {
    setRunning(true);
    setRunError(null);
    try {
      await api.agentRun();
      await q.reload();
      // Forecasts and scores on other pages depend on the new command
      window.dispatchEvent(new Event(REFRESH_EVENT));
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  const a = s?.analysis;
  const cmd = s?.command;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>AI News Agent</h1>
          <p>
            Reads the latest crypto headlines, asks an LLM (via Groq) whether they will move the market and by how much,
            and sends that as a command to the prediction model. When the predicted move actually happens, the model
            recalibrates on the real data and the agent issues its next command.
          </p>
        </div>
        <div className="toolbar">
          {s && <span className="muted">Model: {s.model} · runs every {Math.round(s.interval_seconds / 60)} min · last run {ago(s.last_run)}</span>}
          <button className="btn btn-primary" onClick={runNow} disabled={running || !s?.configured}>
            {running ? "Analysing news…" : "Run agent now"}
          </button>
        </div>
      </div>

      {q.error && <div className="callout callout-error">Backend not reachable ({q.error}).</div>}

      {s && !s.configured && (
        <div className="callout callout-warn">
          <b>Groq API key missing.</b> Open <code>backend/.env</code> and put your key after <code>GROQ_API_KEY=</code>
          {" "}(get one at console.groq.com/keys). No restart needed — then press <b>Run agent now</b>.
        </div>
      )}
      {(runError || s?.last_error) && s?.configured && (
        <div className="callout callout-error section">Last run failed: {runError ?? s?.last_error}</div>
      )}

      {s && (
        <div className="grid grid-2 section">
          <div className="panel">
            <h3>Latest analysis</h3>
            {!a ? (
              <p className="muted">No analysis yet{s.configured ? " — press Run agent now." : "."}</p>
            ) : (
              <>
                <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
                  <div className="ring" style={{ "--p": a.crash_risk, "--c": riskColor(a.crash_risk), width: 84, height: 84 } as React.CSSProperties}>
                    <b className="num">{a.crash_risk}%</b>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, auto)", gap: "8px 24px" }}>
                    <span className="muted">Crash risk</span>
                    <span>{a.crash_risk >= 60 ? "High" : a.crash_risk >= 30 ? "Elevated" : "Low"}</span>
                    <span className="muted">Sentiment</span>
                    <span className={a.sentiment === "bearish" ? "down" : a.sentiment === "bullish" ? "up" : ""} style={{ textTransform: "capitalize" }}>{a.sentiment}</span>
                    <span className="muted">Expected market move</span>
                    <span className={`num ${tone(a.expected_market_move_pct)}`}>{fmtPct(a.expected_market_move_pct)} within {a.horizon_hours}h</span>
                    <span className="muted">Confidence</span>
                    <span className="num">{Math.round(a.confidence * 100)}%</span>
                  </div>
                </div>
                <p style={{ marginTop: 16, lineHeight: 1.6 }}>{a.summary}</p>
                <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>Analysed {ago(a.time)} by {a.model}</p>
              </>
            )}
          </div>

          <div className="panel">
            <h3>Active command to the prediction model</h3>
            {!cmd ? (
              <p className="muted">
                None — forecasts use the statistical model only.
                {a ? " The latest news was not strong enough to change them." : ""}
              </p>
            ) : (
              <CommandCard cmd={cmd} />
            )}
          </div>
        </div>
      )}

      {a && a.key_events.length > 0 && (
        <div className="section">
          <div className="section-title">Market-moving headlines</div>
          <div className="panel">
            {a.key_events.map((e) => (
              <div key={e.headline} className="toolbar" style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", flexWrap: "nowrap" }}>
                <span className={`badge ${e.direction === "bearish" ? "badge-sell" : e.direction === "bullish" ? "badge-buy" : "badge-na"}`} style={{ minWidth: 64, justifyContent: "center" }}>
                  {e.impact}
                </span>
                <span>{e.headline}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {s && (
        <div className="grid grid-2 section">
          <div>
            <div className="section-title">Command log</div>
            <div className="panel">
              {s.log.length === 0 ? (
                <p className="muted">Nothing yet.</p>
              ) : (
                s.log.map((l, i) => {
                  const meta = LOG_LABELS[l.type] ?? { label: l.type, cls: "badge-na" };
                  return (
                    <div key={i} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                      <div className="toolbar">
                        <span className={`badge ${meta.cls}`}>{meta.label}</span>
                        <span className="muted" style={{ fontSize: 12 }}>{fmtTime(l.time)} · {ago(l.time)}</span>
                      </div>
                      <p style={{ marginTop: 6, lineHeight: 1.5 }}>{l.message}</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <div className="section-title">Latest headlines</div>
            <div className="panel" style={{ maxHeight: 640, overflowY: "auto" }}>
              {s.news.length === 0 ? (
                <p className="muted">Headlines appear after the first run.</p>
              ) : (
                s.news.map((n) => (
                  <a key={n.id} href={n.link} target="_blank" rel="noopener noreferrer" style={{ display: "block", padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                    <div className="muted" style={{ fontSize: 12 }}>{n.source} · {ago(n.published)}</div>
                    <div style={{ marginTop: 4, lineHeight: 1.4 }}>{n.title}</div>
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CommandCard({ cmd }: { cmd: AgentStatus["command"] & object }) {
  const progress = Math.max(0, Math.min(1, cmd.progress));
  const hoursLeft = Math.max(0, cmd.horizon_hours - (Date.now() - new Date(cmd.issued_at).getTime()) / 3_600_000);
  return (
    <>
      <div className="stat-value num">
        <span className={tone(cmd.market_move_pct)}>{fmtPct(cmd.market_move_pct)}</span>
        <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}> total market within {cmd.horizon_hours}h</span>
      </div>
      <div style={{ marginTop: 16 }}>
        <div className="toolbar" style={{ justifyContent: "space-between" }}>
          <span className="muted">Happened so far</span>
          <span className="num">
            <span className={tone(cmd.realized_pct)}>{fmtPct(cmd.realized_pct)}</span> ({Math.round(progress * 100)}% of the move)
          </span>
        </div>
        <div className="score-bar" style={{ width: "100%", height: 8, marginTop: 8 }}>
          <span style={{ width: `${progress * 100}%`, background: cmd.market_move_pct < 0 ? "var(--down)" : "var(--up)" }} />
        </div>
        <p className="muted" style={{ marginTop: 6, fontSize: 12 }}>
          At 80% the move counts as happened: the model recalibrates on real data and the agent issues its next command.
          {" "}{hoursLeft.toFixed(0)}h left.
        </p>
      </div>
      {Object.keys(cmd.coin_moves).length > 0 && (
        <div className="chips" style={{ marginTop: 14 }}>
          {Object.entries(cmd.coin_moves).map(([sym, mv]) => (
            <span key={sym} className="chip" style={{ cursor: "default" }}>
              {sym}<b className={tone(mv)}>{fmtPct(mv)}</b>
            </span>
          ))}
        </div>
      )}
      <p style={{ marginTop: 14, lineHeight: 1.6 }}>{cmd.summary}</p>
      <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
        Issued {ago(cmd.issued_at)} ({cmd.trigger.replace("_", " ")}) · crash risk {cmd.crash_risk}% · confidence {Math.round(cmd.confidence * 100)}%
      </p>
    </>
  );
}
