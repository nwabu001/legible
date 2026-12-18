import { ConvexError } from "convex/values";

/** A random id kept in this browser, used only for fair-use rate limits. */
export function clientId(): string {
  const KEY = "legible.client";
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return "no-storage";
  }
}

/** The deployment's HTTP actions host (…convex.site), where badges and the API live. */
export function convexSiteUrl(): string {
  const explicit = import.meta.env.VITE_CONVEX_SITE_URL as string | undefined;
  if (explicit) return explicit.replace(/\/$/, "");
  const cloud = (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? "";
  return cloud.replace(/\.convex\.cloud\/?$/, ".convex.site");
}

export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError) {
    const d = e.data as { message?: string } | string;
    return typeof d === "string" ? d : d?.message ?? "Something went wrong.";
  }
  return "Something went wrong. Please try again.";
}

export const GITHUB_URL = (import.meta.env.VITE_GITHUB_URL as string | undefined) ?? "https://github.com";
