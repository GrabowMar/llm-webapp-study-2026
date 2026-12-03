import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

export function Modal({ title, onClose, children, busy = false }: { title: string; onClose: () => void; children: ReactNode; busy?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    element?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  return <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }} className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-3xl border-0 bg-white p-0 text-ink shadow-2xl backdrop:bg-forest/45 backdrop:backdrop-blur-sm" aria-labelledby="modal-title">
    <div className="flex items-center justify-between border-b border-line px-7 py-6">
      <h2 id="modal-title" className="text-xl font-semibold tracking-tight">{title}</h2>
      <button type="button" onClick={onClose} disabled={busy} aria-label="Close dialog" className="rounded-full p-2 text-muted transition hover:bg-paper disabled:opacity-40"><Icon name="close" /></button>
    </div>
    {children}
  </dialog>;
}
