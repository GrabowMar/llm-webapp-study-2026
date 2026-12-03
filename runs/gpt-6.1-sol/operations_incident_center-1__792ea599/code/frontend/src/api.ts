import { useEffect, useState } from "react";

export type Severity = "sev1" | "sev2" | "sev3" | "sev4";
export type Status = "investigating" | "identified" | "monitoring" | "resolved";
export type Session = { token: string; username: string };
export type Incident = {
  id: number;
  title: string;
  service: string;
  severity: Severity;
  status: Status;
  commander: string;
  impact_summary: string;
  opened_at: string;
  resolved_at: string | null;
  reopen_count: number;
  opened_by: string;
  sla_due_at: string;
  sla_breached: boolean;
};
export type TimelineEvent = { id: number; type: string; message: string; created_at: string; author: string };
export type IncidentList = { items: Incident[]; total: number; page: number; page_size: number };
export type Stats = {
  open_total: number;
  open_by_severity: Record<Severity, number>;
  sla_breached_open: number;
  resolved_last_30_days: number;
};

export const severities: { value: Severity; label: string; description: string; target: string; minutes: number; color: string; dot: string; bar: string }[] = [
  { value: "sev1", label: "Critical", description: "Widespread service disruption", target: "1 hour", minutes: 60, color: "bg-rose-50 text-rose-600 border-rose-100", dot: "bg-rose-500", bar: "bg-rose-400" },
  { value: "sev2", label: "High", description: "Significant service degradation", target: "4 hours", minutes: 240, color: "bg-orange-50 text-orange-600 border-orange-100", dot: "bg-orange-400", bar: "bg-orange-400" },
  { value: "sev3", label: "Moderate", description: "Limited impact on service", target: "24 hours", minutes: 1440, color: "bg-amber-50 text-amber-600 border-amber-100", dot: "bg-amber-400", bar: "bg-amber-400" },
  { value: "sev4", label: "Low", description: "Minor issue, minimal impact", target: "72 hours", minutes: 4320, color: "bg-blue-50 text-blue-600 border-blue-100", dot: "bg-blue-400", bar: "bg-blue-400" },
];
export const statuses: { value: Status; label: string; color: string }[] = [
  { value: "investigating", label: "Investigating", color: "bg-brand-50 text-brand-600" },
  { value: "identified", label: "Identified", color: "bg-orange-50 text-orange-600" },
  { value: "monitoring", label: "Monitoring", color: "bg-blue-50 text-blue-600" },
  { value: "resolved", label: "Resolved", color: "bg-emerald-50 text-emerald-600" },
];

export function getSession(): Session | null {
  try {
    const value = JSON.parse(localStorage.getItem("signal-session") || "null");
    return value && typeof value.token === "string" && typeof value.username === "string" ? value : null;
  } catch {
    return null;
  }
}

export function saveSession(value: Session | null) {
  if (value) localStorage.setItem("signal-session", JSON.stringify(value));
  else localStorage.removeItem("signal-session");
}

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const session = getSession();
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("session-expired"));
    throw new ApiError(data.error || "Something went wrong. Please try again.", response.status, data.errors);
  }
  return data as T;
}

export function useApi<T>(path: string, refresh = 0, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) { setData(null); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<T>(path, { signal: controller.signal })
      .then(setData)
      .catch((err: Error) => { if (err.name !== "AbortError") setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, refresh, enabled]);
  return { data, error, loading };
}

export function dateTime(value: string) {
  return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}
