"use client";
// Chart values are display copies only (Recharts needs numbers); never used for computation.
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export const CHART_COLORS = ["#3f3ab8", "#1d6b3f", "#23518c", "#8a5a00", "#a4282b", "#6b4fa3", "#0f766e", "#5f6672", "#b4558a", "#7a6a2e", "#8a919d"];

export function TrafficChart({ label, points }: { label: string; points: { date: string; value: number | null }[] }) {
  const hasData = points.some((p) => p.value !== null);
  if (!hasData) return <p className="py-16 text-center text-sm text-muted">No daily {label.toLowerCase()} in this range. Import a daily report to see the trend.</p>;
  return (
    <div>
      <div className="h-64" role="img" aria-label={`Line chart of daily ${label.toLowerCase()}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points.map((p) => ({ date: p.date.slice(5), value: p.value }))}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e4e6ea" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#5f6672" }} minTickGap={20} />
            <YAxis tick={{ fontSize: 11, fill: "#5f6672" }} width={56} />
            <Tooltip formatter={(v) => [v as number, label]} />
            {/* Gaps stay gaps: missing days are never drawn as zero. */}
            <Line type="monotone" dataKey="value" stroke={CHART_COLORS[0]} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted">Show as table</summary>
        <table className="mt-2 w-full text-xs">
          <tbody>
            {points.map((p) => (
              <tr key={p.date}>
                <td>{p.date}</td>
                <td className="tabular text-right">{p.value ?? "no data"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function SourcesDonut({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <div className="h-56" role="img" aria-label="Donut chart of traffic sources">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={rows} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={1} isAnimationActive={false}>
            {rows.map((r, i) => (
              <Cell key={r.label} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md bg-accent px-4 py-2 text-sm text-white print:hidden">
      Print or save as PDF
    </button>
  );
}
