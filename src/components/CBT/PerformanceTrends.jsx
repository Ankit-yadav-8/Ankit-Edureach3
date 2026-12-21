import React, { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Target, TrendingUp } from "lucide-react";

function TrendTooltip({ active, payload, unit }) {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: 8,
        padding: "8px 11px",
        boxShadow: "0 10px 25px rgba(15, 23, 42, 0.12)",
        fontSize: 12,
        color: "#0f172a",
        maxWidth: 230,
      }}
    >
      <div style={{ fontWeight: 800, marginBottom: 2 }}>{pt.fullTitle}</div>
      {pt.dateLabel && (
        <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4 }}>{pt.dateLabel}</div>
      )}
      {unit === "score" ? (
        <div style={{ fontWeight: 700, color: "#1d4ed8" }}>
          Score: {pt.score} / {pt.maxMarks} ({pt.scorePct}%)
        </div>
      ) : (
        <div style={{ fontWeight: 700, color: "#15803d" }}>
          Accuracy: {pt.accuracy}%
        </div>
      )}
    </div>
  );
}

export default function PerformanceTrends({ attempts = [] }) {
  const series = useMemo(() => {
    const submitted = (attempts || [])
      .filter((a) => a.status === "submitted")
      .slice()
      .sort((a, b) => {
        const ta = new Date(a.submitted_at || a.started_at || 0).getTime();
        const tb = new Date(b.submitted_at || b.started_at || 0).getTime();
        return ta - tb;
      });

    return submitted.map((a, idx) => {
      const score = Number(a.score || 0);
      const maxMarks = Number(a.max_marks || 0);
      const scorePct = maxMarks > 0 ? Math.round((score / maxMarks) * 1000) / 10 : 0;
      const accuracy = Math.max(0, Math.min(100, Number(a.accuracy_pct || 0)));
      const rawDate = a.submitted_at || a.started_at;
      const dateLabel = rawDate
        ? new Date(rawDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
        : "";
      const attTag = Number(a.attempt_number || 1) > 1 ? ` #${a.attempt_number}` : "";
      const shortName = String(a.test_title || `Test ${idx + 1}`).slice(0, 12);

      return {
        idx: idx + 1,
        label: `T${idx + 1}${attTag}`,
        fullTitle: `${a.test_title || `Test ${idx + 1}`} (Attempt #${a.attempt_number || 1})`,
        shortLabel: `${shortName}${attTag}`,
        score,
        maxMarks,
        scorePct,
        accuracy,
        dateLabel,
      };
    });
  }, [attempts]);

  if (series.length === 0) return null;

  const latest = series[series.length - 1];
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const scoreDelta = prev ? Math.round((latest.score - prev.score) * 100) / 100 : null;
  const accDelta = prev ? Math.round((latest.accuracy - prev.accuracy) * 10) / 10 : null;
  const bestScore = series.reduce((best, p) => (p.score > best ? p.score : best), series[0].score);
  const avgAccuracy =
    Math.round((series.reduce((sum, p) => sum + p.accuracy, 0) / series.length) * 10) / 10;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="cbt-tables-2col">
        {/* Score Trend Graph */}
        <div className="cbt-square-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 800, fontSize: 15, color: "#0f172a" }}>
              <TrendingUp size={17} color="#2563eb" />
              <span>Score Trend</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#eff6ff", color: "#1d4ed8" }}>
                Best: {bestScore}
              </span>
              {scoreDelta !== null && (
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: scoreDelta >= 0 ? "#dcfce7" : "#fee2e2",
                    color: scoreDelta >= 0 ? "#15803d" : "#b91c1c",
                  }}
                >
                  {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta} vs prev
                </span>
              )}
            </div>
          </div>

          <div style={{ width: "100%", height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 12, left: -14, bottom: 2 }}>
                <defs>
                  <linearGradient id="cbtScoreGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b", fontWeight: 600 }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals
                />
                <Tooltip content={<TrendTooltip unit="score" />} />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#cbtScoreGrad)"
                  dot={{ r: 4, fill: "#2563eb", stroke: "#ffffff", strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: "#1d4ed8", stroke: "#ffffff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Accuracy Trend Graph */}
        <div className="cbt-square-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 800, fontSize: 15, color: "#0f172a" }}>
              <Target size={17} color="#16a34a" />
              <span>Accuracy Trend (%)</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#f0fdf4", color: "#15803d" }}>
                Avg: {avgAccuracy}%
              </span>
              {accDelta !== null && (
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: accDelta >= 0 ? "#dcfce7" : "#fee2e2",
                    color: accDelta >= 0 ? "#15803d" : "#b91c1c",
                  }}
                >
                  {accDelta >= 0 ? `+${accDelta}%` : `${accDelta}%`} vs prev
                </span>
              )}
            </div>
          </div>

          <div style={{ width: "100%", height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 12, left: -14, bottom: 2 }}>
                <defs>
                  <linearGradient id="cbtAccGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16a34a" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#16a34a" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b", fontWeight: 600 }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<TrendTooltip unit="accuracy" />} />
                <Area
                  type="monotone"
                  dataKey="accuracy"
                  stroke="#16a34a"
                  strokeWidth={2.5}
                  fill="url(#cbtAccGrad)"
                  dot={{ r: 4, fill: "#16a34a", stroke: "#ffffff", strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: "#15803d", stroke: "#ffffff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
