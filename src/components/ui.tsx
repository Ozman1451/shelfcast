import { cn } from "@/lib/utils";
import type { PostStatus } from "@prisma/client";
import Link from "next/link";

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const btn: Record<BtnVariant, string> = {
  primary: "grad-bg text-black font-semibold hover:brightness-110",
  secondary: "bg-surface-2 border border-border hover:border-muted",
  ghost: "hover:bg-surface-2",
  danger: "bg-bad/10 text-bad border border-bad/30 hover:bg-bad/20",
};
const btnBase = "inline-flex items-center justify-center gap-2 rounded-lg px-4 h-10 text-sm transition disabled:opacity-50 disabled:pointer-events-none";

export function Button({ variant = "primary", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return <button className={cn(btnBase, btn[variant], className)} {...p} />;
}

export function LinkButton({ variant = "primary", className, ...p }: React.ComponentProps<typeof Link> & { variant?: BtnVariant }) {
  return <Link className={cn(btnBase, btn[variant], className)} {...p} />;
}

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-border bg-surface p-5", className)} {...p} />;
}

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("block text-xs font-medium uppercase tracking-wide text-muted mb-1.5", className)} {...p} />;
}

const field = "w-full rounded-lg border border-border bg-bg px-3 text-sm outline-none focus:border-accent/70 placeholder:text-muted/60";
export function Input({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, "h-10", className)} {...p} />;
}
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, "py-2 min-h-24", className)} {...p} />;
}
export function Select({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, "h-10", className)} {...p} />;
}

export const STATUS_STYLE: Record<PostStatus, { label: string; cls: string; dot: string }> = {
  DRAFT: { label: "Draft", cls: "text-muted bg-surface-2 border-border", dot: "bg-muted" },
  SCHEDULED: { label: "Scheduled", cls: "text-info bg-info/10 border-info/30", dot: "bg-info" },
  PENDING: { label: "Pending", cls: "text-warn bg-warn/10 border-warn/30", dot: "bg-warn animate-pulse" },
  UPLOADING: { label: "Uploading", cls: "text-warn bg-warn/10 border-warn/30", dot: "bg-warn animate-pulse" },
  PUBLISHED: { label: "Published", cls: "text-ok bg-ok/10 border-ok/30", dot: "bg-ok" },
  FAILED: { label: "Failed", cls: "text-bad bg-bad/10 border-bad/30", dot: "bg-bad" },
};

export function StatusBadge({ status }: { status: PostStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", s.cls)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

export function Empty({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-10 text-center">
      <p className="font-medium">{title}</p>
      {sub && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{sub}</p>}
      {children && <div className="mt-4 flex justify-center gap-2">{children}</div>}
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="relative grid size-7 place-items-center rounded-lg grad-bg glow">
        <svg viewBox="0 0 24 24" className="size-3.5 fill-black"><path d="M8 5v14l11-7z" /></svg>
      </span>
      ShelfCast
    </span>
  );
}
