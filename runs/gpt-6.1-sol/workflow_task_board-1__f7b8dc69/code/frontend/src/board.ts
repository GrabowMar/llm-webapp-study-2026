import type { Priority, Status } from "./api";

export const statuses: { id: Status; label: string; subtitle: string; color: string; dot: string }[] = [
  { id: "todo", label: "To Do", subtitle: "The start of something good", color: "bg-[#e7e9e2] text-[#757e6b]", dot: "bg-[#929b86]" },
  { id: "in_progress", label: "In Progress", subtitle: "A little closer, every day", color: "bg-[#f8e9d4] text-[#b78846]", dot: "bg-[#d5a25e]" },
  { id: "done", label: "Done", subtitle: "Small wins worth celebrating", color: "bg-[#dfeadd] text-[#5d855f]", dot: "bg-[#6d9870]" },
];

export const priorityStyles: Record<Priority, string> = {
  high: "bg-[#fbe9e3] text-[#bb705b]",
  medium: "bg-[#f8efd9] text-[#ad8a42]",
  low: "bg-[#e9efe5] text-[#728568]",
};

export const inputClass = "w-full rounded-xl border border-[#dde1d6] bg-white px-3.5 py-3 text-sm text-ink transition placeholder:text-[#a3a79c] focus:border-green focus:ring-2 focus:ring-green/10";
export const primaryClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-green px-4 py-2.5 text-[13px] font-medium text-white shadow-sm transition hover:bg-[#264a38] disabled:opacity-50";
