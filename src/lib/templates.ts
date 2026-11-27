import type { Product, User } from "@prisma/client";

/** Seller-friendly YouTube description built from product + shop defaults. */
export function buildDescription(p: Pick<Product, "name" | "description" | "price" | "shopLink" | "tags"> | null, u: Pick<User, "shopName" | "shopUrl" | "whatsapp" | "defaultCta">) {
  const lines: string[] = [];
  if (p) {
    lines.push(`✨ ${p.name}${p.price ? ` (${p.price})` : ""}`, "");
    if (p.description) lines.push(p.description, "");
  }
  if (u.defaultCta) lines.push(u.defaultCta);
  const link = p?.shopLink || u.shopUrl;
  if (link) lines.push(`🛒 Shop: ${link}`);
  if (u.whatsapp) lines.push(`💬 WhatsApp orders: ${u.whatsapp}`);
  if (u.shopName) lines.push("", `${u.shopName}`);
  const hashtags = (p?.tags ?? []).slice(0, 3).map((t) => "#" + t.replace(/\s+/g, ""));
  if (hashtags.length) lines.push("", hashtags.join(" "));
  return lines.join("\n").trim();
}

export function buildTitle(p: Pick<Product, "name" | "price"> | null, videoTitle: string) {
  if (!p) return videoTitle.slice(0, 100);
  return `${p.name}${p.price ? ` | ${p.price}` : ""} | Product Showcase`.slice(0, 100);
}
