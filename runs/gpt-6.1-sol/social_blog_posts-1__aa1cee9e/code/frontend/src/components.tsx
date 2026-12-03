import { useEffect, useRef, type AnchorHTMLAttributes, type ReactNode } from "react";

export type IconName = "book" | "arrow" | "arrow-up" | "search" | "chevron" | "pen" | "close" | "check" | "logout" | "trash" | "eye" | "spark" | "tag" | "grid" | "back";

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    book: <><path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z" /><path d="M12 7v15" /></>,
    arrow: <><path d="M4 12h15M13 6l6 6-6 6" /></>,
    "arrow-up": <path d="M6 18 18 6M6 6h12v12" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    chevron: <path d="m8 10 4 4 4-4" />,
    pen: <><path d="m16 3 5 5-12 12-6 1 1-6ZM13 6l5 5M3 21h18" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    check: <path d="m5 12 4 4 10-10" />,
    logout: <><path d="M10 4H4v16h6M10 12h11m-4-4 4 4-4 4" /></>,
    trash: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7" /></>,
    eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>,
    spark: <><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z" /></>,
    tag: <><path d="M3 3h8l10 10-8 8L3 11Z" /><circle cx="7" cy="7" r="1" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    back: <path d="M20 12H5m6-6-6 6 6 6" />,
  };
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function navigate(to: string, scroll = true) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  if (scroll) window.scrollTo({ top: 0, behavior: "instant" });
}

export function Link({ href = "/", children, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={href} {...props} onClick={(event) => {
    onClick?.(event);
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0 || props.target) return;
    event.preventDefault();
    navigate(href);
  }}>{children}</a>;
}

export const primaryButton = "inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-5 py-3 text-sm font-medium text-white transition hover:bg-[#2c5548] disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-white/50 px-4 py-2.5 text-sm font-medium transition hover:border-ink hover:bg-white disabled:cursor-not-allowed disabled:opacity-40";
export const inputClass = "w-full rounded-lg border border-line bg-white px-4 py-3 text-sm text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10";

export function ErrorMessage({ message }: { message: string }) {
  if (!message) return null;
  return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800">{message}</div>;
}

export function Spinner() {
  return <div role="status" className="flex min-h-48 items-center justify-center gap-3 text-sm text-muted"><span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-ink motion-reduce:animate-none" />Loading stories…</div>;
}

export function Avatar({ username, className = "h-8 w-8" }: { username: string; className?: string }) {
  const colors = ["bg-[#e6e9ce]", "bg-[#f0ded1]", "bg-[#dce9e4]", "bg-[#e7def0]"];
  return <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full text-xs font-semibold ${colors[username.charCodeAt(0) % colors.length]} ${className}`}>{username.slice(0, 2).toUpperCase()}</span>;
}

export function ConfirmDialog({ title, children, confirmLabel, busy, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel: string; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    return () => { dialog?.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} aria-labelledby="confirm-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-paper p-7 text-ink shadow-2xl backdrop:bg-ink/40 backdrop:backdrop-blur-sm">
    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700"><Icon name="trash" /></div>
    <h2 id="confirm-title" className="font-serif text-2xl">{title}</h2>
    <div className="mt-3 text-sm leading-6 text-muted">{children}</div>
    <div className="mt-7 flex justify-end gap-3"><button className={secondaryButton} disabled={busy} onClick={onClose} autoFocus>Cancel</button><button className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50" onClick={onConfirm} disabled={busy}>{busy ? "Please wait…" : confirmLabel}</button></div>
  </dialog>;
}

export function HeroArt() {
  return <svg viewBox="0 0 520 330" className="h-full w-full" fill="none" aria-hidden="true">
    <circle cx="280" cy="158" r="130" fill="#e4ebd6" />
    <circle cx="280" cy="158" r="106" stroke="#becbad" strokeDasharray="3 8" />
    <path d="M80 276h366" stroke="#bac6b2" strokeWidth="1.5" />
    <ellipse cx="279" cy="278" rx="135" ry="12" fill="#193c35" fillOpacity=".07" />
    <g transform="rotate(-8 267 210)">
      <path d="M151 145c46-15 77 1 107 24 32-23 66-29 116-13v115c-47-15-82-8-116 10-32-23-65-32-107-17Z" fill="#193c35" />
      <path d="M160 133c40-12 71 3 98 23 30-22 62-27 106-13v116c-43-14-76-6-106 12-28-22-60-32-98-22Z" fill="#fcfcf4" stroke="#193c35" strokeWidth="2" />
      <path d="M258 156v115" stroke="#193c35" strokeWidth="2" />
      <path d="M177 162c25-3 43 4 63 17M177 179c25-3 43 4 63 17M177 196c25-3 43 4 63 17M177 213c25-3 43 4 63 17M279 176c21-9 40-10 64-5M279 193c21-9 40-10 64-5M279 210c21-9 40-10 64-5M279 227c21-9 40-10 64-5" stroke="#bac6b2" strokeWidth="2" />
      <path d="m317 139 1 61 12-8 10 10-1-60" fill="#e4a17e" />
    </g>
    <path d="M379 267c-5-65 11-101 41-140M398 210c-25-5-35-20-31-40 24 2 32 20 31 40ZM399 194c24-2 36-13 37-32-22 1-34 13-37 32ZM412 159c-20-7-26-22-20-36 18 3 23 18 20 36ZM417 141c22-3 30-14 29-29-19 1-29 13-29 29Z" stroke="#193c35" strokeWidth="2" fill="#a7bc91" />
    <path d="M99 215c-7-35-1-63 17-86M105 174c-21-2-32-16-28-30 20 2 30 14 28 30ZM106 160c18-3 27-14 26-29-17 2-27 13-26 29Z" stroke="#193c35" strokeWidth="2" fill="#c5d5ad" />
    <path d="m199 64 7 19 19 7-19 7-7 19-7-19-19-7 19-7Z" fill="#193c35" />
    <path d="m373 63 4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" fill="#e4a17e" />
    <circle cx="141" cy="106" r="4" fill="#e4a17e" /><circle cx="429" cy="233" r="4" fill="#193c35" />
    <path d="m316 68 19-18 14 14-18 19-19 6Z" fill="#d9ef91" stroke="#193c35" strokeWidth="1.5" /><path d="m316 68 15 15M335 50l14 14" stroke="#193c35" strokeWidth="1.5" />
    <g transform="rotate(10 123 247)"><rect x="84" y="219" width="85" height="57" rx="5" fill="#d9ef91" stroke="#193c35" strokeWidth="1.5" /><path d="M96 235h40M96 244h57M96 253h31" stroke="#698357" strokeWidth="1.5" /></g>
  </svg>;
}

export function CoverArt({ variant = 0, className = "", label }: { variant?: number; className?: string; label?: string }) {
  const palettes = [
    { bg: "#dbe6ce", shape: "#647e5d", accent: "#eff4df", ink: "#193c35" },
    { bg: "#ecdccf", shape: "#bc8065", accent: "#f7eee1", ink: "#784d3a" },
    { bg: "#dce3ed", shape: "#71879f", accent: "#eff0e8", ink: "#354d62" },
    { bg: "#e8e3c8", shape: "#b2a664", accent: "#f5f2de", ink: "#5c5d39" },
  ];
  const p = palettes[variant % palettes.length];
  return <div className={`relative overflow-hidden ${className}`}>
    <svg viewBox="0 0 400 210" className="h-full w-full object-cover" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="400" height="210" fill={p.bg} />
      {variant % 3 === 0 ? <>
        <circle cx="270" cy="64" r="33" fill={p.accent} /><path d="M0 170C70 105 134 140 198 102c62-37 122 3 202-30v138H0Z" fill={p.shape} /><path d="M0 192c101-36 150 9 238-38 62-34 128-7 162 2v54H0Z" fill={p.ink} />
        <path d="M130 167V78m0 22c-40-3-49-24-46-40 32 0 48 18 46 40Zm0 32c39-1 51-20 47-39-30-1-47 17-47 39Z" stroke={p.ink} strokeWidth="2" fill={p.accent} />
      </> : variant % 3 === 1 ? <>
        <rect x="100" y="48" width="82" height="133" rx="41" fill={p.shape} /><rect x="185" y="31" width="92" height="150" rx="46" fill={p.ink} /><circle cx="277" cy="111" r="43" fill={p.accent} /><path d="M55 182h290" stroke={p.ink} /><path d="M141 90v59m-15-15 15 15 15-15" stroke={p.accent} strokeWidth="2" />
      </> : <>
        <circle cx="200" cy="105" r="81" fill={p.accent} /><ellipse cx="200" cy="105" rx="81" ry="31" stroke={p.ink} strokeWidth="1.5" transform="rotate(-35 200 105)" /><ellipse cx="200" cy="105" rx="81" ry="31" stroke={p.shape} strokeWidth="1.5" transform="rotate(35 200 105)" /><ellipse cx="200" cy="105" rx="31" ry="81" stroke={p.ink} strokeWidth="1.5" /><circle cx="200" cy="105" r="20" fill={p.ink} /><circle cx="263" cy="62" r="9" fill={p.shape} />
      </>}
      <path d="m348 26 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill={p.ink} />
    </svg>
    {label && <span className="absolute bottom-4 left-4 rounded-full bg-paper/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[.12em] text-ink">{label}</span>}
  </div>;
}
