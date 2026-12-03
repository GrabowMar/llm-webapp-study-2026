export class ApiError extends Error {
  constructor(message: string, public errors: Record<string, string> = {}, public status = 400) {
    super(message);
  }
}

export async function api<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...options, headers });
  } catch {
    throw new ApiError("Could not connect. Check your connection and try again.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(data.error || "Something went wrong. Please try again.", data.errors || {}, response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export async function downloadCsv(kind: "entries" | "summary", query: string, token: string) {
  const response = await fetch(`/api/exports/${kind}.csv?${query}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(data.error || "Could not export. Please try again.", data.errors || {}, response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = `tempo-${kind}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
