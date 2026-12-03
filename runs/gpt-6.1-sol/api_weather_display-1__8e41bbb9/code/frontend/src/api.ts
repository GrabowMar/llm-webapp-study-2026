export type WeatherReport = {
  id: number;
  city: string;
  country: string | null;
  temperature_c: number;
  condition: string;
  humidity: number | null;
  wind_kph: number | null;
  observed_at: string;
};

export type Lookup = {
  id: number;
  city: string;
  found: boolean;
  looked_up_at: string;
};

export type WeatherPage = {
  items: WeatherReport[];
  total: number;
  page: number;
  page_size: number;
};

export type User = { id: number; username: string };

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;

  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.error || "Something went wrong. Please try again.", response.status, data.errors);
  return data as T;
}

export function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function savePreference(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return;
  }
}
