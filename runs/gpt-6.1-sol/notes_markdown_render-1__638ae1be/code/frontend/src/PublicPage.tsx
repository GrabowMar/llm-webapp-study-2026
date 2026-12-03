import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Globe2, LoaderCircle, LockKeyhole } from "lucide-react";
import { api, errorMessage, proseClass, type PublicNote } from "./api";
import Logo from "./Logo";

export default function PublicPage({ id }: { id: string }) {
  const [note, setNote] = useState<PublicNote | null>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([api<PublicNote>(`/public/notes/${id}`), api<string>(`/public/notes/${id}/html`)])
      .then(([note, rendered]) => { if (active) { setNote(note); setHtml(rendered); document.title = `${note.title || "Untitled note"} — Folio`; } })
      .catch(error => { if (active) setError(errorMessage(error)); });
    return () => { active = false; };
  }, [id]);

  return <div className="min-h-dvh bg-[#fafbf7]">
    <header className="flex h-[85px] items-center justify-between border-b border-[#e6ebdf] px-6 sm:px-12"><Logo small /><a href="/" className="flex items-center gap-2 text-xs text-[#7b8c72]">Your own space to write<ArrowUpRight size={14} /></a></header>
    <main className="mx-auto max-w-[790px] px-6 pb-20 pt-16 sm:px-10 sm:pt-20">
      {error ? <div className="py-16 text-center"><LockKeyhole size={35} className="mx-auto text-[#a2b597]" /><h1 className="mt-6 font-serif text-3xl">Some thoughts are just for their author.</h1><p role="alert" className="mt-4 text-sm text-[#829477]">{error}</p><a href="/" className="mt-8 inline-flex items-center gap-2 text-sm text-forest-700"><ArrowLeft size={15} />Back to Folio</a></div> : !note ? <div className="flex justify-center py-20"><LoaderCircle aria-label="Loading note" className="animate-spin text-forest-700" /></div> : <>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-forest-100 bg-forest-50 px-3 py-1.5 text-[10px] text-forest-700"><Globe2 size={11} />A published note</span>
        <h1 className="mb-5 mt-7 break-words font-serif text-[42px] leading-tight tracking-tight text-[#2e4533] sm:text-[52px]">{note.title || "Untitled note"}</h1>
        <div className="mb-10 flex items-center gap-3 border-b border-[#e1e8d9] pb-8"><span className="flex size-8 items-center justify-center rounded-full bg-[#e7eee0] text-xs font-semibold text-[#69825b]">{note.author.slice(0, 1).toUpperCase()}</span><span className="text-xs text-[#7c8a72]">By <strong className="font-medium text-[#42583a]">{note.author}</strong><span className="mx-2.5 text-[#b4bfaa]">·</span>{new Date(note.updated_at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</span></div>
        <article className={`${proseClass} prose-p:text-base prose-li:text-base prose-h1:text-4xl prose-h2:text-3xl`} dangerouslySetInnerHTML={{ __html: html }} />
      </>}
    </main>
    <footer className="mx-auto max-w-[790px] border-t border-[#e6ecdd] px-6 py-8 text-center text-[11px] text-[#97a28d]">A thought, shared with <a href="/" className="font-medium text-forest-700">Folio.</a></footer>
  </div>;
}
