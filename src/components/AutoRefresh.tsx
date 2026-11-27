"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-render server data periodically (live status while the worker publishes). */
export function AutoRefresh({ ms = 3000, when = true }: { ms?: number; when?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!when) return;
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [ms, when, router]);
  return null;
}
