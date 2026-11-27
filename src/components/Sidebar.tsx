"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Package, Film, CalendarClock, BarChart3, Cpu, Settings, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./ui";
import { logout } from "@/app/actions/auth";

const NAV = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/products", label: "Products", icon: Package },
  { href: "/app/videos", label: "Videos", icon: Film },
  { href: "/app/posts", label: "Schedule", icon: CalendarClock },
  { href: "/app/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/app/engine", label: "Engine", icon: Cpu },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function Sidebar({ user, demo }: { user: { name: string; shopName: string | null }; demo: boolean }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 flex h-auto flex-row items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2 md:h-screen md:w-60 md:flex-col md:items-stretch md:overflow-visible md:border-b-0 md:border-r md:p-4">
      <Link href="/app" className="mr-3 shrink-0 md:mb-6 md:mr-0 md:px-2"><Logo /></Link>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/app" ? path === "/app" : path.startsWith(href);
        return (
          <Link key={href} href={href} className={cn("flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-text", active && "bg-surface-2 text-text")}>
            <Icon className={cn("size-4", active && "text-accent")} />
            <span className="hidden sm:inline">{label}</span>
          </Link>
        );
      })}
      <div className="ml-auto hidden md:mt-auto md:ml-0 md:block">
        {demo && <p className="mb-3 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">Demo mode: YouTube uploads are simulated.</p>}
        <div className="rounded-lg border border-border p-3">
          <p className="truncate text-sm font-medium">{user.shopName || user.name}</p>
          <p className="truncate text-xs text-muted">{user.name}</p>
          <form action={logout}><button className="mt-2 flex items-center gap-2 text-xs text-muted hover:text-text"><LogOut className="size-3" /> Log out</button></form>
        </div>
      </div>
    </aside>
  );
}
