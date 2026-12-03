import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ArrowRight, Check, Clock3, LoaderCircle, LockKeyhole, X } from "lucide-react";
import { api, ApiError } from "./api";
import { formatHours, projectColors } from "./types";
import type { Summary } from "./types";

export const inputClass = "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] text-ink placeholder:text-[#a3a79e] transition focus:border-primary focus:ring-2 focus:ring-primary/10";
export const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2.5 text-xs font-medium transition hover:border-primary/40 hover:bg-primary/5";
export const primaryClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-[13px] font-medium text-white transition hover:bg-[#40553a]";

export function Logo() {
  return <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white"><Clock3 size={22} strokeWidth={1.8} /></span><span className="text-[27px] font-semibold tracking-[-1.5px]">tempo<span className="text-primary">.</span></span></div>;
}

export function Field({ label, error, children, optional }: { label: string; error?: string; children: ReactNode; optional?: boolean }) {
  return <div className="min-w-0"><label className="block"><span className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#5e675b]">{label}{optional && <span className="font-normal text-muted">(optional)</span>}</span>{children}</label>{error && <span className="mt-1.5 block text-xs text-red-600">{error}</span>}</div>;
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLElement>("input, button")?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "Tab") {
        const focusable = ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]');
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", handleKey); document.body.style.overflow = overflow; previous?.focus(); };
  }, [close]);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 px-5 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-7 shadow-2xl"><button type="button" className="absolute right-4 top-4 rounded-lg p-2 text-muted hover:bg-paper" aria-label="Close dialog" onClick={close}><X size={18} /></button>{children}</div></div>;
}

export function AuthModal({ close, success, initialMode }: { close: () => void; success: (token: string, username: string) => void; initialMode: "login" | "register" }) {
  const [mode, setMode] = useState(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setErrors({});
    try {
      const body = JSON.stringify({ username, password });
      if (mode === "register") await api("/auth/register", null, { method: "POST", body });
      const result = await api<{ token: string }>("/auth/login", null, { method: "POST", body });
      success(result.token, username.trim());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to sign in.");
      if (failure instanceof ApiError) setErrors(failure.errors);
    } finally { setBusy(false); }
  }
  return <Modal title={mode === "login" ? "Sign in" : "Create account"} close={close}><Logo /><h2 className="mt-8 text-2xl font-semibold tracking-tight">{mode === "login" ? "Welcome back." : "Make time for what matters."}</h2><p className="mt-2 text-sm leading-6 text-muted">{mode === "login" ? "Sign in to your personal workspace." : "Your projects, your progress. All in one little place."}</p><div className="my-6 flex rounded-lg bg-paper p-1">{(["login", "register"] as const).map((value) => <button key={value} type="button" onClick={() => { setMode(value); setError(""); setErrors({}); }} className={`flex-1 rounded-md py-2 text-sm ${mode === value ? "bg-white font-medium shadow-sm" : "text-muted"}`}>{value === "login" ? "Sign in" : "Create account"}</button>)}</div><form onSubmit={submit} className="space-y-4"><Field label="Username" error={errors.username}><input autoComplete="username" className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your username" required maxLength={64} /></Field><Field label="Password" error={errors.password}><input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" required minLength={8} maxLength={256} /></Field>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}<button disabled={busy} className={`${primaryClass} w-full !py-3`}>{busy ? <LoaderCircle size={16} className="animate-spin" /> : <>{mode === "login" ? "Sign in" : "Create your account"}<ArrowRight size={16} /></>}</button></form><p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted"><LockKeyhole size={12} /> A private workspace. Just for you.</p></Modal>;
}

export function ProjectSummary({ items, projects, total, onProject }: { items: Summary[]; projects: string[]; total: number; onProject: (project: string) => void }) {
  let offset = 0;
  return <section className="flex h-full flex-col rounded-xl border border-line bg-white"><div className="flex items-center justify-between border-b border-line px-5 py-5"><h2 className="text-sm font-semibold">By project</h2><span className="rounded-md bg-paper px-2 py-1 text-[10px] font-medium text-muted">CURRENT PERIOD</span></div><div className="relative mx-auto mb-2 mt-5 h-40 w-40"><svg viewBox="0 0 160 160" className="h-full w-full -rotate-90"><circle cx="80" cy="80" r="64" fill="none" stroke="#f0f2eb" strokeWidth="13" />{items.map((item) => {
    const fraction = total ? item.hours / total : 0;
    const current = offset;
    offset += fraction * 402.12;
    return <circle key={item.project} cx="80" cy="80" r="64" fill="none" stroke={projectColors[Math.max(0, projects.indexOf(item.project)) % 4].hex} strokeWidth="13" strokeDasharray={`${Math.max(0, fraction * 402.12 - 5)} 402.12`} strokeDashoffset={-current} strokeLinecap="round" />;
  })}</svg><div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-[28px] font-semibold tracking-tight">{formatHours(total)}<span className="ml-1 text-lg font-normal text-muted">h</span></span><span className="mt-1 text-[11px] text-muted">total hours</span></div></div><div className="space-y-4 px-5 pb-6 pt-3">{items.length === 0 ? <p className="py-4 text-center text-xs text-muted">Your project breakdown will appear here.</p> : items.map((item) => {
    const color = projectColors[Math.max(0, projects.indexOf(item.project)) % 4];
    return <button key={item.project} onClick={() => onProject(item.project)} className="group block w-full text-left"><div className="mb-2 flex items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-2"><span className={`h-2 w-2 shrink-0 rounded-full ${color.dot}`} /><span className="truncate group-hover:text-primary">{item.project}</span></span><span className="shrink-0 font-medium">{formatHours(item.hours)} <span className="font-normal text-muted">h</span></span></div><div className="h-1.5 rounded-full bg-paper"><div className={`h-full rounded-full ${color.dot}`} style={{ width: `${total ? item.hours / total * 100 : 0}%` }} /></div></button>;
  })}</div><div className="mt-auto flex items-center gap-2 border-t border-line px-5 py-3.5 text-[11px] text-muted"><Check size={13} className="text-primary" /> Every little bit adds up.</div></section>;
}
