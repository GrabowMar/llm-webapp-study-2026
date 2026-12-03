export type User = { username: string; is_admin: boolean };
export type Notification = { id: number; message: string; type: string; read: boolean; created_at: string };
export type Inbox = { items: Notification[]; total: number; page: number; page_size: number; unread_count: number };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, token: string | null = null, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api${path}`, { ...options, headers });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.error || "Something went wrong. Please try again.", response.status);
  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to connect. Please try again.";
}

export const notificationTypes = ["info", "success", "warning", "error", "announcement"];

export function typeLabel(type: string) {
  return type === "info" ? "Information" : type.charAt(0).toUpperCase() + type.slice(1);
}
