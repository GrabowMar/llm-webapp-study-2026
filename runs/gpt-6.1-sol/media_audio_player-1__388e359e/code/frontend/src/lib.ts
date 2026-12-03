export type Track = {
  id: number;
  title: string;
  artist: string;
  url: string;
  duration: number | null;
  play_count: number;
  created_at: string;
  added_by: string;
};

export type TrackPage = { items: Track[]; total: number; page: number; page_size: number };
export type Session = { token: string; username: string };
export type Stats = { tracks: number; artists: number; plays: number; duration: number };

export class ApiError extends Error {
  fields: Record<string, string>;
  status: number;

  constructor(message: string, fields: Record<string, string>, status: number) {
    super(message);
    this.fields = fields;
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json();
  if (!response.ok) throw new ApiError(body.error || "Something went wrong. Please try again.", body.errors || {}, response.status);
  return body as T;
}

export function formatTime(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en", { notation: value >= 10000 ? "compact" : "standard" }).format(value);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
