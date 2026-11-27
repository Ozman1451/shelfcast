const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Avg views per post by publish day × hour (from the Engine's HourStat output). */
export function Heatmap({ cells }: { cells: { dow: number; hour: number; avg: number; posts: number }[] }) {
  const max = Math.max(1, ...cells.map((c) => c.avg));
  const grid = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c]));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px] gap-[3px]" style={{ gridTemplateColumns: "36px repeat(24, 1fr)" }}>
        <div />
        {[...Array(24).keys()].map((h) => <div key={h} className="text-center font-mono text-[10px] text-muted">{h % 3 === 0 ? h : ""}</div>)}
        {DOW.map((d, di) => (
          <div key={d} className="contents">
            <div className="text-xs leading-6 text-muted">{d}</div>
            {[...Array(24).keys()].map((h) => {
              const c = grid.get(`${di}-${h}`);
              const a = c ? c.avg / max : 0;
              return <div key={h} title={c ? `${d} ${h}:00 · ${c.avg.toLocaleString()} avg views · ${c.posts} posts` : `${d} ${h}:00 · no posts`} className="h-6 rounded-[3px]" style={{ background: c ? `rgba(255, 90, 95, ${0.08 + a * 0.92})` : "var(--surface-2)" }} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
