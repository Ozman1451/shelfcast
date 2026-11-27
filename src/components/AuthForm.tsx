"use client";
import { useActionState } from "react";
import Link from "next/link";
import { login, register, type FormState } from "@/app/actions/auth";
import { Button, Card, Input, Label } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "login" ? login : register, undefined);
  return (
    <Card className="p-6">
      <h1 className="text-xl font-semibold">{mode === "login" ? "Welcome back" : "Create your seller account"}</h1>
      <p className="mt-1 text-sm text-muted">
        {mode === "login" ? "Log in to manage your scheduled videos." : "Free while you build your shop's channel."}
      </p>
      <form action={action} className="mt-6 space-y-4">
        {mode === "register" && (
          <>
            <div><Label htmlFor="name">Your name</Label><Input id="name" name="name" required autoComplete="name" /></div>
            <div><Label htmlFor="shopName">Shop name</Label><Input id="shopName" name="shopName" placeholder="e.g. Noor Handbags" /></div>
          </>
        )}
        <div><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" /></div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} />
        </div>
        {state?.error && <p className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
        <Button className="w-full" disabled={pending}>{pending ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">
        {mode === "login" ? <>New here? <Link className="text-text underline" href="/register">Create an account</Link></> : <>Already have an account? <Link className="text-text underline" href="/login">Log in</Link></>}
      </p>
    </Card>
  );
}
