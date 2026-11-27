"use client";
import { useActionState } from "react";
import { saveSettings } from "@/app/actions/settings";
import { Button, Card, Input, Label } from "./ui";

type U = { name: string; shopName: string; shopUrl: string; whatsapp: string; defaultCta: string; timezone: string };

export function SettingsForm({ user }: { user: U }) {
  const [state, action, pending] = useActionState(saveSettings, undefined);
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [user.timezone];
  return (
    <Card>
      <p className="mb-4 font-medium">Shop profile & description defaults</p>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <div><Label>Your name</Label><Input name="name" defaultValue={user.name} /></div>
        <div><Label>Shop name</Label><Input name="shopName" defaultValue={user.shopName} /></div>
        <div><Label>Shop URL</Label><Input name="shopUrl" defaultValue={user.shopUrl} placeholder="https://instagram.com/myshop" /></div>
        <div><Label>WhatsApp for orders</Label><Input name="whatsapp" defaultValue={user.whatsapp} placeholder="+92 300 1234567" /></div>
        <div className="sm:col-span-2"><Label>Call to action (added to every description)</Label><Input name="defaultCta" defaultValue={user.defaultCta} /></div>
        <div><Label>Timezone (for scheduling)</Label>
          <Input name="timezone" list="tz" defaultValue={user.timezone} />
          <datalist id="tz">{zones.map((z) => <option key={z} value={z} />)}</datalist>
        </div>
        <div className="flex items-end gap-3">
          <Button disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          {state?.ok && <span className="text-sm text-ok">Saved</span>}
          {state?.error && <span className="text-sm text-bad">{state.error}</span>}
        </div>
      </form>
    </Card>
  );
}
