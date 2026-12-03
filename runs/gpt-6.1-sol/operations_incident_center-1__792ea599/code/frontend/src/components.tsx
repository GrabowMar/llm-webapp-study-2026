import { useEffect, useRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { AlertCircle, LoaderCircle, X } from "lucide-react";
import { severities, statuses } from "./api";
import type { Severity, Status } from "./api";

export const inputClass = "w-full rounded-lg border border-[#e2e4ec] bg-white px-3.5 py-2.5 text-[13px] text-[#353747] placeholder:text-[#a0a3b2] transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50";

export function Button({ children, variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" }) {
  const styles = {
    primary: "bg-brand-600 text-white shadow-[0_3px_6px_#6d4bd318] hover:bg-brand-700 border-brand-600",
    secondary: "bg-white text-[#545768] border-[#e3e5ec] hover:bg-[#fafafe] shadow-xs",
    ghost: "border-transparent text-[#77798c] hover:bg-brand-50 hover:text-brand-600",
  };
  return <button {...props} className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-[12px] font-medium transition disabled:opacity-50 ${styles[variant]} ${className}`}>{children}</button>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const item = severities.find((value) => value.value === severity)!;
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${item.color}`}><span className={`size-1.5 rounded-full ${item.dot}`} />{severity}</span>;
}

export function StatusBadge({ status }: { status: Status }) {
  const item = statuses.find((value) => value.value === status)!;
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${item.color}`}><span className="size-1.5 rounded-full bg-current opacity-70" />{item.label}</span>;
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-rose-100 bg-rose-50 p-3 text-[12px] leading-relaxed text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0" />{message}</div>;
}

export function Loading({ label = "Loading your workspace…" }: { label?: string }) {
  return <div role="status" className="flex min-h-48 items-center justify-center gap-3 text-[13px] text-[#9092a1]"><LoaderCircle size={18} className="animate-spin text-brand-500" />{label}</div>;
}

export function Field({ label, error, hint, children, htmlFor, optional }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string; optional?: boolean }) {
  return <div className="space-y-1.5"><label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[12px] font-medium text-[#4c4e60]">{label}{optional && <span className="font-normal text-[#a0a2ae]">(optional)</span>}</label>{children}{error ? <p role="alert" className="text-[11px] text-rose-600">{error}</p> : hint ? <p className="text-[11px] text-[#9799a8]">{hint}</p> : null}</div>;
}

export function Modal({ title, subtitle, onClose, children, wide = false }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const elements = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href], [tabindex="0"]');
        if (!elements?.length) return;
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handler);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", handler); previous?.focus(); };
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1e1735]/35 p-4 backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="modal-title" className={`my-auto w-full rounded-2xl border border-white bg-white p-6 shadow-2xl sm:p-8 ${wide ? "max-w-xl" : "max-w-[420px]"}`}><div className="mb-6 flex items-start justify-between gap-4"><div><h2 id="modal-title" className="text-xl font-semibold tracking-tight">{title}</h2>{subtitle && <p className="mt-2 text-[12px] leading-relaxed text-[#9294a3]">{subtitle}</p>}</div><button type="button" aria-label="Close dialog" onClick={onClose} className="-mr-1 -mt-1 rounded-md p-1.5 text-[#989aaa] hover:bg-slate-50 hover:text-[#353747]"><X size={18} /></button></div>{children}</div></div>;
}
