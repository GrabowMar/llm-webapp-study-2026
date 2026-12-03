import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Modal({ title, description, onClose, children }: { title: string; description?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = original; };
  }, []);
  return <dialog ref={ref} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }} aria-labelledby="modal-title" className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-32px)] max-w-[460px] overflow-y-auto rounded-2xl border-0 bg-paper p-7 text-ink shadow-2xl backdrop:bg-ink/35 backdrop:backdrop-blur-sm sm:p-9">
    <button type="button" onClick={onClose} aria-label="Close dialog" className="absolute right-5 top-5 rounded-full p-1.5 text-muted transition hover:bg-line hover:text-ink"><X size={18} /></button>
    <div className="mb-6 pr-5"><h2 id="modal-title" className="text-2xl font-semibold tracking-tight">{title}</h2>{description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}</div>
    {children}
  </dialog>;
}

export const inputClass = "mt-2 w-full rounded-lg border border-line bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-muted/65 focus:border-ink focus:ring-2 focus:ring-ink/5 aria-invalid:border-red-400";
export const primaryButton = "inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-5 py-3 text-sm font-medium text-white transition hover:bg-[#36574a] disabled:opacity-40";
