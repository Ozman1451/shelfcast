export function BarList({ items, unit = "" }: { items: { label: string; value: number; sub?: string }[]; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.label} className="text-sm">
          <div className="mb-1 flex justify-between gap-2"><span className="truncate">{i.label}</span><span className="shrink-0 font-mono text-xs text-muted">{i.value.toLocaleString()}{unit}{i.sub ? ` · ${i.sub}` : ""}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full grad-bg" style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
