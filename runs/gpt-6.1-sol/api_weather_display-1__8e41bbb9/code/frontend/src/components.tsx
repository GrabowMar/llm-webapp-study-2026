import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun, X } from "lucide-react";

export function ConditionIcon({ condition, className = "size-6" }: { condition: string; className?: string }) {
  const text = condition.toLowerCase();
  const Icon = text.includes("thunder") || text.includes("storm") ? CloudLightning
    : text.includes("snow") ? CloudSnow
    : text.includes("rain") ? CloudRain
    : text.includes("drizzle") ? CloudDrizzle
    : text.includes("partly") || text.includes("mostly sunny") ? CloudSun
    : text.includes("cloud") || text.includes("fog") || text.includes("mist") || text.includes("overcast") ? Cloud
    : Sun;
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />;
}

export function WeatherArt({ condition }: { condition: string }) {
  const rainy = /rain|drizzle|storm|thunder/i.test(condition);
  const snowy = /snow/i.test(condition);
  const cloudy = /cloud|fog|overcast|mist/i.test(condition) || rainy || snowy;
  return (
    <svg viewBox="0 0 300 230" className="h-full w-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="sun-fill" x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#f6c56f" />
          <stop offset="1" stopColor="#efa160" />
        </linearGradient>
        <linearGradient id="cloud-fill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fffef8" />
          <stop offset="1" stopColor="#e8ebdf" />
        </linearGradient>
        <filter id="cloud-shadow" x="-30%" y="-40%" width="170%" height="200%">
          <feDropShadow dx="0" dy="12" stdDeviation="9" floodColor="#677855" floodOpacity="0.12" />
        </filter>
      </defs>
      <circle cx="172" cy="102" r="91" fill="#f4f6e9" opacity="0.45" />
      <g stroke="#e7ae66" strokeWidth="2.5" strokeLinecap="round" opacity="0.55">
        <path d="M172 15v11M172 178v11M86 102H75M258 102h11M111 41l8 8M226 157l8 8M111 164l8-8M226 48l8-8" />
      </g>
      <circle cx="172" cy="102" r="58" fill="url(#sun-fill)" />
      <circle cx="172" cy="102" r="48" fill="none" stroke="#ffdc96" strokeWidth="1" opacity="0.55" />
      {cloudy && <path d="M69 170c-19 0-32-13-32-29 0-16 13-29 29-30 5-28 29-47 57-43 19 2 33 14 40 31 22-5 44 10 47 32 16-1 30 11 30 25 0 15-12 25-28 25H77c-3 0-6 0-8-1Z" fill="url(#cloud-fill)" filter="url(#cloud-shadow)" />}
      {rainy && <g stroke="#7eacac" strokeWidth="3.5" strokeLinecap="round"><path d="m90 192-6 13m45-13-6 13m45-13-6 13" /></g>}
      {snowy && <g fill="#fffef8"><circle cx="89" cy="198" r="4" /><circle cx="130" cy="207" r="4" /><circle cx="170" cy="196" r="4" /></g>}
      <path d="M31 91h22m-11-11v22M260 176h14m-7-7v14" stroke="#9ba888" strokeWidth="1.5" opacity="0.55" />
      <circle cx="250" cy="46" r="3" fill="#c3ccaf" />
      <circle cx="40" cy="192" r="2.5" fill="#c3ccaf" />
    </svg>
  );
}

export function Skyline() {
  return (
    <svg viewBox="0 0 620 125" preserveAspectRatio="xMidYMax meet" className="pointer-events-none absolute bottom-[87px] right-0 h-28 w-[64%] text-[#bbc7a6] opacity-35" aria-hidden="true">
      <g fill="currentColor">
        <path d="M0 125V95h28V78h36v47h12V64h29v61h20V88h31v37h16V51h31v74h22V72h35v53h20V93h35v32h14V58h45v67h15V81h30v44h22V53h28v72h21V76h27v49h16V66h35v59h19V41h38v84h18V83h30v42h27V64h39v61Z" opacity="0.55" />
        <path d="M248 125V57h8V39h10V23h5V9h3v14h5v16h10v18h8v68Z" />
        <path d="M396 125V96h-8V80h10V61h8V47h5V32h4V47h5v14h8v19h10v16h-8v29Z" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="486" cy="65" r="43" />
        <circle cx="486" cy="65" r="4" />
        <path d="m486 65-29-31m29 31 31-29m-31 29 31 29m-31-29-31 29m31-29V22m0 43v43m0-43h43m-43 0h-43m30 60 13-60 15 60" />
      </g>
    </svg>
  );
}

export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, a[href], [tabindex="0"]');
    const firstInput = panel.current?.querySelector<HTMLElement>("input");
    (firstInput || panel.current)?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const elements = focusable();
      if (!elements?.length) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/80 bg-paper p-6 shadow-2xl sm:p-9">
        <button onClick={onClose} className="absolute right-5 top-5 rounded-full p-2 text-muted hover:bg-ink/5 hover:text-ink" aria-label="Close dialog"><X className="size-5" /></button>
        {children}
      </div>
    </div>
  );
}

export const inputClass = "w-full rounded-xl border border-[#dde2d8] bg-white px-4 py-3 text-sm text-ink placeholder:text-muted/65 transition focus:border-ink/40 focus:ring-2 focus:ring-ink/5";
export const primaryClass = "inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-medium text-white hover:bg-[#36584b] disabled:opacity-50";

export function Field({ label, name, error, children, optional = false }: { label: string; name: string; error?: string; children: ReactNode; optional?: boolean }) {
  return (
    <div>
      <label htmlFor={name} className="mb-2 flex items-center gap-2 text-xs font-semibold text-ink">{label}{optional && <span className="font-normal text-muted">Optional</span>}</label>
      {children}
      {error && <p id={`${name}-error`} className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}
