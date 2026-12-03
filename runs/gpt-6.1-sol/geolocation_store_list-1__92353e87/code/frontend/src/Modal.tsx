import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";

export default function Modal({ title, subtitle, children, onClose }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const activeElement = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      activeElement?.focus();
    };
  }, []);

  return (
    <dialog ref={ref} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border-0 bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40 backdrop:backdrop-blur-sm" aria-labelledby="modal-title">
      <div className="flex items-start justify-between border-b border-line px-7 py-6">
        <div><h2 id="modal-title" className="text-2xl font-semibold tracking-tight">{title}</h2>{subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} className="-mr-2 rounded-full p-2 text-muted transition hover:bg-stone-200 hover:text-ink" aria-label="Close dialog"><Icon name="close" /></button>
      </div>
      <div className="p-7">{children}</div>
    </dialog>
  );
}
