import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

type Props = { title: string; children: ReactNode; onClose: () => void };

export default function Modal({ title, children, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { element?.close(); document.body.style.overflow = previous; };
  }, []);

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} aria-labelledby="modal-title" className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-line bg-paper p-7 text-ink shadow-2xl backdrop:bg-ink/40 backdrop:backdrop-blur-sm">
      <div className="mb-6 flex items-center justify-between gap-4"><h2 id="modal-title" className="font-display text-3xl">{title}</h2><button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-full p-2 text-muted hover:bg-sage"><X size={20} /></button></div>
      {children}
    </dialog>
  );
}
