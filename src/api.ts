import { MOCK_GUESTBOOK, MOCK_HOME } from "./data/mock.ts";
import type { GuestbookEntry, GuestbookPayload, HomePayload } from "./types.ts";

const env = (import.meta as { env?: { VITE_API_URL?: string; PROD?: boolean } }).env;
const configured = env?.VITE_API_URL?.trim();
const RAW_BASE = configured || (env?.PROD ? window.location.origin : "");
const API_BASE = RAW_BASE.trim().replace(/\/+$/, "");

export function hasConfiguredApi(): boolean {
  return API_BASE.length > 0;
}

export async function fetchHome(): Promise<{ data: HomePayload; isMock: boolean }> {
  if (!API_BASE) return { data: structuredClone(MOCK_HOME), isMock: true };
  try {
    const res = await fetch(`${API_BASE}/api/home?view=1`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as HomePayload;
    return { data, isMock: false };
  } catch {
    return { data: structuredClone(MOCK_HOME), isMock: true };
  }
}

export async function fetchGuestbook(): Promise<{ data: GuestbookPayload; isMock: boolean }> {
  if (!API_BASE) return { data: structuredClone(MOCK_GUESTBOOK), isMock: true };
  try {
    const res = await fetch(`${API_BASE}/api/guestbook`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as GuestbookPayload;
    return { data, isMock: false };
  } catch {
    return { data: structuredClone(MOCK_GUESTBOOK), isMock: true };
  }
}

export async function postGuestbookEntry(input: {
  authorName: string;
  authorColor: string;
  body: string;
  parentId?: number | null;
  website?: string;
}): Promise<GuestbookEntry> {
  if (!API_BASE) {
    throw new Error("Локальный демо-режим: укажи VITE_API_URL для отправки.");
  }
  const res = await fetch(`${API_BASE}/api/guestbook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Ошибка ${res.status}`);
  }
  return payload.entry as GuestbookEntry;
}

export async function toggleGuestbookReaction(
  entryId: number,
  emoji: string,
): Promise<{ count: number; reacted: boolean }> {
  if (!API_BASE) {
    throw new Error("Локальный демо-режим");
  }
  const res = await fetch(`${API_BASE}/api/guestbook/${entryId}/reactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ emoji }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof payload.error === "string" ? payload.error : `Ошибка ${res.status}`);
  }
  return { count: Number(payload.count ?? 0), reacted: Boolean(payload.reacted) };
}
