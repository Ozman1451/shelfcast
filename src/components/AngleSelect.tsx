"use client";
import { ANGLE_LABEL } from "./ProductForm";

export function AngleSelect({ value, action }: { value: string; action: (angle: string) => Promise<void> }) {
  return (
    <select defaultValue={value} onChange={(e) => action(e.target.value)} className="h-8 min-w-0 flex-1 border-0 bg-surface-2 px-2 text-xs outline-none">
      {Object.entries(ANGLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}
