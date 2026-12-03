export type NoteItem = {
  id: string;
  title: string;
  published: boolean;
  updated_at: string;
};

export type Note = NoteItem & { body: string; author: string };
export type PublicNote = NoteItem & { author: string };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, token: string | null = null, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(error.error || "Something went wrong. Please try again.", response.status);
  }
  if (response.status === 204) return undefined as T;
  if (response.headers.get("content-type")?.includes("text/html")) return await response.text() as T;
  return response.json() as Promise<T>;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function relativeDate(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 2880) return "Yesterday";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const proseClass = "prose prose-sm max-w-none break-words prose-headings:font-serif prose-headings:font-normal prose-headings:tracking-tight prose-headings:text-[#2e3d33] prose-h1:text-[30px] prose-h2:text-[24px] prose-h3:text-[19px] prose-p:leading-[1.9] prose-p:text-[#68716a] prose-a:text-forest-700 prose-a:decoration-forest-200 prose-strong:font-semibold prose-strong:text-[#455548] prose-blockquote:border-forest-200 prose-blockquote:font-serif prose-blockquote:font-normal prose-blockquote:text-[#748773] prose-li:text-[#68716a] prose-code:rounded prose-code:bg-[#f1f4ee] prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal prose-code:text-forest-700 prose-code:before:content-none prose-code:after:content-none prose-pre:bg-[#f3f5ef] prose-pre:text-[#4b6253] prose-pre:border prose-pre:border-[#e6eae1] prose-pre:font-mono prose-pre:rounded-lg prose-pre:leading-7 prose-pre:whitespace-pre-wrap prose-img:rounded-lg prose-th:text-[#3c5144] prose-hr:border-[#e8ece4]";
