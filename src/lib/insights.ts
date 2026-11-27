import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { prisma } from "./db";

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Best (day-of-week, hour) for this seller from the Engine's HourStat output (views per post). */
export async function bestSlot(sellerId: string) {
  const rows = await prisma.hourStat.findMany({ where: { sellerId, posts: { gt: 0 } } });
  if (!rows.length) return null;
  const best = rows.reduce((a, b) => (b.views / b.posts > a.views / a.posts ? b : a));
  const avg = rows.reduce((s, r) => s + r.views, 0) / rows.reduce((s, r) => s + r.posts, 0);
  return { dow: best.dow, hour: best.hour, avgViews: Math.round(best.views / best.posts), lift: avg ? best.views / best.posts / avg : 1 };
}

/** Next occurrence of (dow, hour) in the user's timezone, as a UTC Date. */
export function nextOccurrence(dow: number, hour: number, tz: string, from = new Date()) {
  const local = toZonedTime(from, tz);
  const target = new Date(local);
  target.setHours(hour, 0, 0, 0);
  let add = (dow - local.getDay() + 7) % 7;
  if (add === 0 && target <= local) add = 7;
  target.setDate(target.getDate() + add);
  return fromZonedTime(target, tz);
}
