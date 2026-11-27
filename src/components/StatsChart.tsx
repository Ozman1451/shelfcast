"use client";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function StatsChart({ data, height = 220, dataKey = "views" }: { data: { t: string; views: number; likes?: number }[]; height?: number; dataKey?: string }) {
  if (data.length < 2) return <p className="py-10 text-center text-sm text-muted">Stats appear after the first refresh (hourly).</p>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ff5a5f" stopOpacity={0.45} /><stop offset="100%" stopColor="#ff5a5f" stopOpacity={0} /></linearGradient>
        </defs>
        <CartesianGrid stroke="#262632" vertical={false} />
        <XAxis dataKey="t" tick={{ fill: "#8b8b9c", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tick={{ fill: "#8b8b9c", fontSize: 11 }} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => new Intl.NumberFormat("en", { notation: "compact" }).format(v)} />
        <Tooltip contentStyle={{ background: "#13131b", border: "1px solid #262632", borderRadius: 8, fontSize: 12 }} />
        <Area animationDuration={700} type="monotone" dataKey={dataKey} stroke="#ff5a5f" strokeWidth={2} fill="url(#g)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}
