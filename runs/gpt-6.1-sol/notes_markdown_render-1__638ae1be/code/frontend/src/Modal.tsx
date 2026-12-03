import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export default function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }} className={`fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_32px)] overflow-y-auto rounded-2xl border border-[#e4e8df] bg-[#fdfefb] p-0 text-[#303b34] shadow-2xl backdrop:bg-[#14291f]/35 backdrop:backdrop-blur-sm ${wide ? "max-w-xl" : "max-w-[420px]"}`}>
      <button aria-label="Close dialog" onClick={onClose} className="absolute right-4 top-4 z-10 rounded-lg p-2 text-[#7a847b] transition hover:bg-[#edf1e9]"><X size={18} /></button>
      {children}
    </dialog>
  );
}
