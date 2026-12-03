import { Children, cloneElement, isValidElement, useEffect, useId, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { AlertCircle, ArrowDownLeft, ArrowUpRight, Check, CircleDollarSign, Layers3, Users, X } from "lucide-react";
import { money, statusLabels, type Stats, type Status } from "./api";

export const inputClass = "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm text-ink transition placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/10 disabled:bg-canvas";

export function Button({ children, variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  const variants = {
    primary: "border-brand bg-brand text-white hover:bg-[#244a37] shadow-sm",
    secondary: "border-line bg-white text-ink hover:bg-canvas",
    ghost: "border-transparent bg-transparent text-muted hover:bg-sage hover:text-ink",
    danger: "border-[#ead8d3] bg-[#fff8f5] text-[#a65742] hover:bg-[#f9eee9]",
  };
  return <button className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-[13px] font-medium transition disabled:opacity-50 ${variants[variant]} ${className}`} {...props}>{children}</button>;
}

export function Logo({ small = false }: { small?: boolean }) {
  return <div className="flex items-center gap-2.5"><span className={`${small ? "h-8 w-8" : "h-9 w-9"} flex items-center justify-center rounded-[10px] bg-brand text-white`}><svg width="22" height="23" viewBox="0 0 24 26" fill="none" aria-hidden="true"><path d="M6 22V7a3 3 0 0 1 3-3h10M6 12h11M11 22v-5h6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M18 3v5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg></span><span className={`${small ? "text-2xl" : "text-[29px]"} font-serif font-semibold tracking-[-1.5px]`}>folio<span className="text-brand">.</span></span></div>;
}

export function Badge({ status }: { status: Status | "open" | "paid" }) {
  const styles = { active: "bg-[#edf4e9] text-[#4c7040]", past_due: "bg-[#fff3df] text-[#a9792b]", trial: "bg-[#eef0fc] text-[#7375ae]", cancelled: "bg-[#f0f0ed] text-[#858881]", open: "bg-[#fff3df] text-[#a9792b]", paid: "bg-[#edf4e9] text-[#4c7040]" };
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium ${styles[status]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{status === "open" ? "Open" : status === "paid" ? "Paid" : statusLabels[status]}</span>;
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"><AlertCircle size={17} className="mt-0.5 shrink-0" /><div className="flex-1">{message}</div>{retry && <button onClick={retry} className="shrink-0 font-medium underline">Try again</button>}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  function controls(nodes: ReactNode): ReactNode {
    return Children.map(nodes, node => {
      if (!isValidElement<HTMLAttributes<HTMLElement>>(node)) return node;
      if (node.type === "input" || node.type === "select" || node.type === "textarea") return cloneElement(node, { id, "aria-describedby": hint ? `${id}-hint` : undefined });
      if (node.props.children) return cloneElement(node, { children: controls(node.props.children) });
      return node;
    });
  }
  return <div><label htmlFor={id} className="mb-2 block text-[12px] font-medium text-ink">{label}</label>{controls(children)}{hint && <span id={`${id}-hint`} className="mt-1.5 block text-[11px] text-muted">{hint}</span>}</div>;
}

export function Modal({ title, description, children, onClose }: { title: string; description?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => Array.from(ref.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, a[href], [tabindex='0']") || []);
    const timer = window.setTimeout(() => (ref.current?.querySelector<HTMLElement>("input") || focusable()[0])?.focus(), 20);
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener("keydown", keydown);
    return () => { window.clearTimeout(timer); document.body.style.overflow = overflow; window.removeEventListener("keydown", keydown); previous?.focus(); };
  }, []);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16281d]/35 p-4 backdrop-blur-[3px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><div ref={ref} role="dialog" aria-modal="true" aria-labelledby="modal-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/70 bg-white p-6 shadow-2xl sm:p-8"><div className="mb-6 flex items-start justify-between gap-4"><div><h2 id="modal-title" className="font-serif text-2xl tracking-tight">{title}</h2>{description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}</div><button onClick={onClose} aria-label="Close dialog" className="-mr-1 rounded-md p-1.5 text-muted hover:bg-canvas"><X size={20} /></button></div>{children}</div></div>;
}

export function MetricCards({ stats, loading }: { stats: Stats | null; loading: boolean }) {
  const total = stats ? Object.values(stats.counts).reduce((a, b) => a + b, 0) : 0;
  const metrics = [
    { label: "Monthly recurring revenue", value: money(stats?.mrr || 0), icon: CircleDollarSign, detail: "Active + past-due subscriptions", style: "bg-sage text-brand", marker: ArrowUpRight },
    { label: "Active subscriptions", value: stats?.counts.active || 0, icon: Users, detail: "Customers on a paid plan", style: "bg-[#f0f3e9] text-[#78844c]", marker: Check },
    { label: "Past-due subscriptions", value: stats?.counts.past_due || 0, icon: ArrowDownLeft, detail: "Payment needs a little attention", style: "bg-[#fff4e1] text-[#bd9450]", marker: null },
    { label: "Total subscriptions", value: total, icon: Layers3, detail: "Across all plans and statuses", style: "bg-[#eef0f5] text-[#8592a6]", marker: null },
  ];
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(metric => <div key={metric.label} className="rounded-xl border border-line bg-white p-5"><div className="flex items-center justify-between gap-2"><span className="text-[12px] font-medium text-muted">{metric.label}</span><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${metric.style}`}><metric.icon size={16} strokeWidth={1.7} /></span></div><div className={`my-3.5 text-[31px] font-medium leading-none tracking-[-1.2px] tabular-nums ${loading ? "animate-pulse text-line" : ""}`}>{loading ? "—" : metric.value}</div><p className="flex items-center gap-1 text-[10px] text-muted">{metric.marker && <metric.marker size={12} className="text-[#729267]" />}{metric.detail}</p></div>)}</div>;
}
