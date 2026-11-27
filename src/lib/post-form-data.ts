import { formatInTimeZone } from "date-fns-tz";
import type { User } from "@prisma/client";
import { prisma } from "./db";
import { presignGet } from "./storage";
import { bestSlot, nextOccurrence, DOW } from "./insights";

export async function channelsAndSuggestion(user: User) {
  const [channels, slot] = await Promise.all([
    prisma.youTubeChannel.findMany({ where: { userId: user.id }, select: { id: true, title: true, isDemo: true } }),
    bestSlot(user.id),
  ]);
  let suggestion = null;
  if (slot) {
    const at = nextOccurrence(slot.dow, slot.hour, user.timezone);
    suggestion = { label: `${DOW[slot.dow]} ${String(slot.hour).padStart(2, "0")}:00`, local: formatInTimeZone(at, user.timezone, "yyyy-MM-dd'T'HH:mm"), lift: slot.lift };
  }
  return { channels, suggestion };
}

export const toLocalInput = (d: Date, tz: string) => formatInTimeZone(d, tz, "yyyy-MM-dd'T'HH:mm");
export { presignGet };
