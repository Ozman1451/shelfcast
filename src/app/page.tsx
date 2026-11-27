import Link from "next/link";
import { CalendarClock, Cloud, Cpu, Images, ShieldCheck, Youtube, BarChart3, Sparkles } from "lucide-react";
import { auth } from "@/auth";
import { LinkButton, Logo } from "@/components/ui";

const STEPS = [
  { icon: Images, title: "Add your product", body: "Photos from every angle, price, description and your shop link." },
  { icon: Cloud, title: "Upload the video", body: "Made it in CapCut, Canva or an AI tool? Drop it in. It's stored on Cloudflare R2." },
  { icon: CalendarClock, title: "Pick a time", body: "Title, tags and description are pre-filled from the product. Choose when it goes live." },
  { icon: Youtube, title: "It goes live", body: "ShelfCast uploads it to your channel at that minute and gives you the YouTube link." },
];

const FEATURES = [
  { icon: ShieldCheck, title: "Official Google sign-in", body: "OAuth 2.0 with upload-only scope. Tokens are encrypted with AES-256-GCM." },
  { icon: CalendarClock, title: "Reliable scheduler", body: "Atomic job claiming, automatic retries with backoff and a full activity log per video." },
  { icon: BarChart3, title: "Views, likes, comments", body: "Stats refresh hourly for every published video, all on one dashboard." },
  { icon: Cpu, title: "MapReduce insights", body: "A distributed engine crunches millions of events to find your best tags and best time to post." },
];

export default async function Landing() {
  const session = await auth();
  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full opacity-25 blur-3xl grad-bg" />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Logo className="text-lg" />
        <nav className="flex items-center gap-2">
          {session ? <LinkButton href="/app">Open dashboard</LinkButton> : <>
            <Link href="/login" className="px-3 text-sm text-muted hover:text-text">Log in</Link>
            <LinkButton href="/register">Start free</LinkButton>
          </>}
        </nav>
      </header>

      <section className="relative mx-auto max-w-4xl px-4 pb-20 pt-16 text-center md:pt-24">
        <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3 py-1 text-xs text-muted"><Sparkles className="size-3 text-accent" /> Built for small online sellers</p>
        <h1 className="text-4xl font-semibold leading-tight tracking-tight md:text-6xl">
          Your product videos,<br /><span className="grad-text">on YouTube while you sleep.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted">
          Upload a week of product videos in one sitting, pick the times, and ShelfCast publishes each one to your channel automatically, with the title, description, tags and shop link already filled in.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href={session ? "/app" : "/register"} className="h-12 px-6 text-base">{session ? "Go to dashboard" : "Create your seller account"}</LinkButton>
          <LinkButton href="/login" variant="secondary" className="h-12 px-6 text-base">Log in</LinkButton>
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-4 pb-20">
        <div className="grid gap-4 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.title} className="rounded-2xl border border-border bg-surface p-5">
              <div className="mb-4 flex items-center justify-between"><s.icon className="size-5 text-accent" /><span className="font-mono text-xs text-muted">0{i + 1}</span></div>
              <p className="font-medium">{s.title}</p>
              <p className="mt-1 text-sm text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-4 pb-24">
        <h2 className="mb-6 text-center text-2xl font-semibold">Everything between “video ready” and “video live”</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-border p-5">
              <f.icon className="mb-3 size-5 text-accent-2" />
              <p className="font-medium">{f.title}</p>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-xs text-muted">ShelfCast · YouTube Data API v3 · Cloudflare R2 · Next.js · PostgreSQL</footer>
    </div>
  );
}
