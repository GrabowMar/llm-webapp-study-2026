export type Status = "active" | "past_due" | "trial" | "cancelled";
export type Subscription = {
  id: number;
  customer_name: string;
  plan: string;
  monthly_amount: number;
  renewal_date: string;
  status: Status;
  failed_payment_count: number;
  created_at: string;
};
export type Invoice = {
  id: number;
  subscription_id: number;
  amount_due: number;
  due_date: string;
  status: "open" | "paid";
  paid_at: string | null;
};
export type Stats = { mrr: number; counts: Record<Status, number> };
export type SubscriptionPage = { items: Subscription[]; total: number; page: number; page_size: number };
export type User = { id: number; username: string };
export const statuses: Status[] = ["active", "past_due", "trial", "cancelled"];
export const statusLabels: Record<Status, string> = { active: "Active", past_due: "Past due", trial: "Trial", cancelled: "Cancelled" };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function savedToken() {
  return localStorage.getItem("folio-token");
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  const token = savedToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { ...options, headers });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/login")) {
      window.dispatchEvent(new Event("folio-session-expired"));
    }
    throw new ApiError(data.error || "Something went wrong. Please try again.", response.status);
  }
  return data as T;
}

export function money(amount: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(amount);
}

export function displayDate(value: string) {
  return new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}

export function navigate(path: string) {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
