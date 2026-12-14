import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const PALETTE = ["#4B332B", "#DE9E48", "#70513E", "#C18A55", "#1F6B4B", "#30211D"];

const tooltipStyle = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: "10px",
  boxShadow: "var(--shadow-md)",
  fontSize: "13px",
  color: "var(--ink)",
};

export function PipelineDonutChart({ data, totalLabel = "Requests" }) {
  const total = data.reduce((acc, item) => acc + item.value, 0);
  if (!total) return <p className="muted pad">No request data available yet.</p>;

  return (
    <div className="chart-donut-wrap">
      <div className="chart-donut-box">
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={56}
              outerRadius={82}
              paddingAngle={3}
              strokeWidth={0}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{total}</strong>
          <span>{totalLabel}</span>
        </div>
      </div>
      <ul className="donut-legend">
        {data.map((d) => (
          <li key={d.name}>
            <span className="legend-dot" style={{ background: d.color }} />
            <span className="legend-name">{d.name}</span>
            <b>{d.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarMetricsChart({ data, empty = "No data to display.", color = "#C18A55", unit = "" }) {
  if (!data.length || data.every((d) => d.value === 0)) {
    return <p className="muted pad">{empty}</p>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 10, right: 12, left: -18, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="short"
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            axisLine={{ stroke: "var(--line)" }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: "var(--surface-2)" }}
            formatter={(val) => [`${val}${unit ? ` ${unit}` : ""}`, "Count"]}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.name || ""}
          />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={38}>
            {data.map((entry, idx) => (
              <Cell key={entry.name} fill={entry.color || color || PALETTE[idx % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HorizontalBarChart({ data, empty = "No items scheduled." }) {
  if (!data.length || data.every((d) => d.value === 0)) {
    return <p className="muted pad">{empty}</p>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height={Math.max(180, data.length * 42)}>
        <BarChart data={data} layout="vertical" margin={{ top: 6, right: 18, left: 8, bottom: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={118}
            tick={{ fill: "var(--ink-2)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-2)" }} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={20}>
            {data.map((entry, idx) => (
              <Cell key={entry.name} fill={entry.color || PALETTE[idx % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
