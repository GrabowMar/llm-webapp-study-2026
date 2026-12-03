import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AlignLeft, ArrowLeft, Bold, Check, ChevronDown, Code, Columns2, Copy, ExternalLink, Eye, Globe2, Heading, Italic, Link, List, LoaderCircle, LockKeyhole, MoreHorizontal, Quote, Trash2 } from "lucide-react";
import { api, errorMessage, proseClass, relativeDate, type Note } from "./api";

export type EditorHandle = { flush: () => Promise<void> };
type Draft = Pick<Note, "title" | "body" | "published">;
type SaveState = "saved" | "pending" | "saving" | "error";

const fields = (note: Note): Draft => ({ title: note.title, body: note.body, published: note.published });
const same = (left: Draft, right: Draft) => left.title === right.title && left.body === right.body && left.published === right.published;

const Editor = forwardRef<EditorHandle, { note: Note; token: string | null; onSaved: (note: Note) => void; onDelete: () => void; onSignIn: () => void; onBack: () => void; onGuide: () => void }>(function Editor({ note, token, onSaved, onDelete, onSignIn, onBack, onGuide }, ref) {
  const [draft, setDraft] = useState<Draft>(() => fields(note));
  const draftRef = useRef(draft);
  const lastSaved = useRef(draft);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(note.updated_at);
  const [html, setHtml] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(true);
  const [view, setView] = useState<"write" | "preview" | "split">(() => window.innerWidth >= 1280 ? "split" : "write");
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const publicUrl = `${window.location.origin}/public/notes/${note.id}`;
  const wordCount = draft.body.trim() ? draft.body.trim().split(/\s+/).length : 0;

  const persist = useCallback((snapshot: Draft): Promise<void> => {
    const operation = queue.current.catch(() => {}).then(async () => {
      if (same(lastSaved.current, snapshot)) return;
      setSaveState("saving");
      try {
        const saved = token
          ? await api<Note>(`/notes/${note.id}`, token, { method: "PATCH", body: JSON.stringify(snapshot) })
          : { ...note, ...snapshot, updated_at: new Date().toISOString() };
        lastSaved.current = snapshot;
        setUpdatedAt(saved.updated_at);
        onSaved(saved);
        if (same(draftRef.current, snapshot)) setSaveState("saved");
        setSaveError("");
      } catch (error) {
        setSaveState("error");
        setSaveError(errorMessage(error));
        throw error;
      }
    });
    queue.current = operation;
    return operation;
  }, [note, onSaved, token]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    await persist({ ...draftRef.current });
  }, [persist]);

  useImperativeHandle(ref, () => ({ flush }), [flush]);

  useEffect(() => {
    if (same(lastSaved.current, draft)) return;
    timer.current = setTimeout(() => { void persist({ ...draft }).catch(() => {}); }, 650);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [draft, persist]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setPreviewLoading(true);
      api<string>("/preview", token, { method: "POST", body: JSON.stringify({ body: draft.body }), signal: controller.signal })
        .then(rendered => { setHtml(rendered); setPreviewError(""); })
        .catch(error => { if (!controller.signal.aborted) setPreviewError(errorMessage(error)); })
        .finally(() => { if (!controller.signal.aborted) setPreviewLoading(false); });
    }, 200);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [draft.body, token]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (token && !same(lastSaved.current, draftRef.current)) { event.preventDefault(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [token]);

  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("mousedown", dismiss); document.removeEventListener("keydown", keydown); };
  }, [menuOpen]);

  function change(next: Partial<Draft>) {
    const updated = { ...draftRef.current, ...next };
    draftRef.current = updated;
    setDraft(updated);
    setSaveState("pending");
  }

  function format(before: string, after = "", placeholder = "text") {
    const field = textarea.current;
    if (!field) { setView("write"); return; }
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selection = draft.body.slice(start, end) || placeholder;
    change({ body: draft.body.slice(0, start) + before + selection + after + draft.body.slice(end) });
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + before.length, start + before.length + selection.length); });
  }

  async function copyLink() {
    setCopyError("");
    try {
      await flush();
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      linkRef.current?.select();
      setCopyError("Select the link and copy it manually.");
    }
  }

  return (
    <section aria-label="Note editor" className={`flex min-h-[650px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#e1e7da] bg-white shadow-[0_2px_8px_0_#263e3003] xl:min-h-[500px] ${token ? "xl:h-[calc(100dvh_-_272px)]" : "xl:h-[calc(100dvh_-_334px)]"}`}>
      <div className="flex min-h-[59px] items-center justify-between gap-2 border-b border-[#edf0e7] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-[#899582]">
          <button aria-label="Back to notes" onClick={onBack} className="mr-1 rounded p-1.5 md:hidden"><ArrowLeft size={15} /></button>
          {saveState === "saving" ? <LoaderCircle size={13} className="animate-spin" /> : saveState === "error" ? <span className="size-1.5 rounded-full bg-red-400" /> : <span className={`size-1.5 rounded-full ${saveState === "pending" ? "bg-amber-400" : "bg-forest-500"}`} />}
          <span className="truncate">{!token ? "Demo workspace" : saveState === "saved" ? "All changes saved" : saveState === "pending" ? "Unsaved changes" : saveState === "saving" ? "Saving…" : "Couldn’t save"}</span>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <span className="hidden text-[#e0e6d9] sm:block">|</span>
          <label className="flex items-center gap-2.5 text-[11px] font-medium text-[#788572]">
            Published
            <button role="switch" aria-checked={draft.published} aria-label="Publish note" onClick={() => { if (!token) onSignIn(); else change({ published: !draft.published }); }} className={`flex h-[19px] w-[33px] items-center rounded-full p-[3px] transition-colors ${draft.published ? "bg-forest-700" : "bg-[#dfe5d8]"}`}><span className={`size-[13px] rounded-full bg-white shadow-sm transition-transform ${draft.published ? "translate-x-[14px]" : "translate-x-0"}`} /></button>
          </label>
          <div className="relative" ref={menuRef}>
            <button aria-label="Note options" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} className="rounded-md p-1.5 text-[#98a08f] hover:bg-[#f2f5ed]"><MoreHorizontal size={19} /></button>
            {menuOpen && <div className="absolute right-0 top-9 z-20 w-44 rounded-lg border border-[#e1e6da] bg-white p-1.5 shadow-lg"><button onClick={() => { setMenuOpen(false); if (token) onDelete(); else onSignIn(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-xs text-red-600 hover:bg-red-50"><Trash2 size={14} />Delete note</button></div>}
          </div>
        </div>
      </div>
      {saveError && <div role="alert" className="flex items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-2 text-xs text-red-700"><span>{saveError}</span><button onClick={() => void flush().catch(() => {})} className="shrink-0 font-semibold underline">Retry save</button></div>}
      {draft.published && token && <div className="flex flex-wrap items-center gap-2 border-b border-forest-100 bg-forest-50 px-5 py-2.5 text-xs text-forest-700"><Globe2 size={14} /><input ref={linkRef} aria-label="Public note link" readOnly value={publicUrl} className="min-w-0 flex-1 bg-transparent text-[11px]" /><button onClick={() => void copyLink()} aria-label="Copy public link" className="flex items-center gap-1.5 rounded p-1 hover:bg-forest-100">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy link"}</button><a href={publicUrl} target="_blank" rel="noreferrer" aria-label="Open public note" className="rounded p-1"><ExternalLink size={13} /></a>{copyError && <span className="w-full text-[10px]">{copyError}</span>}</div>}
      <div className="px-5 pb-5 pt-7 sm:px-7">
        <input aria-label="Note title" value={draft.title} onChange={event => change({ title: event.target.value })} maxLength={300} placeholder="Untitled note" className="w-full rounded-sm bg-transparent text-[22px] font-semibold tracking-[-0.8px] text-[#354335] placeholder:text-[#adb5a5] sm:text-[25px]" />
        <div className="mt-3 flex items-center gap-1.5 text-[10px] text-[#98a28f]">{draft.published ? <Globe2 size={11} /> : <LockKeyhole size={11} />}<span>{draft.published ? "A little piece of your world, shared." : "Just for you. A little room to think."}</span></div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#e9ede2] bg-[#fcfdf9] px-4 py-2.5 sm:px-6">
        <div className="flex gap-0.5 rounded-md bg-[#f0f3ea] p-0.5">
          {([{ id: "write", label: "Write", Icon: AlignLeft }, { id: "preview", label: "Preview", Icon: Eye }, { id: "split", label: "Split view", Icon: Columns2 }] as const).map(({ id, label, Icon }) => <button key={id} onClick={() => setView(id)} aria-pressed={view === id} className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[10px] transition ${view === id ? "bg-white font-medium text-forest-700 shadow-xs" : "text-[#8c9780] hover:text-forest-700"}`}><Icon size={12} />{label}</button>)}
        </div>
        <button onClick={onGuide} className="flex items-center gap-1.5 text-[10px] text-[#94a087] hover:text-forest-700"><Code size={12} /><span className="hidden sm:inline">Markdown supported</span><ChevronDown size={11} /></button>
      </div>
      <div className={`grid min-h-0 flex-1 ${view === "split" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}>
        {view !== "preview" && <div className={`flex min-h-[300px] min-w-0 flex-col bg-[#fdfefb] xl:min-h-0 ${view === "split" ? "border-b border-[#e9ede2] xl:border-b-0 xl:border-r" : ""}`}>
          <div className="flex shrink-0 items-center gap-0.5 border-b border-[#f0f3eb] px-4 py-2 text-[#929d87]">
            {[
              { label: "Heading", Icon: Heading, action: () => format("## ", "", "Heading") },
              { label: "Bold", Icon: Bold, action: () => format("**", "**") },
              { label: "Italic", Icon: Italic, action: () => format("*", "*") },
              { label: "Bullet list", Icon: List, action: () => format("- ", "", "List item") },
              { label: "Link", Icon: Link, action: () => format("[", "](url)", "Link text") },
              { label: "Quote", Icon: Quote, action: () => format("> ", "", "A thought worth keeping") },
              { label: "Code", Icon: Code, action: () => format("`", "`", "code") },
            ].map(({ label, Icon, action }) => <button key={label} title={label} aria-label={label} onMouseDown={event => event.preventDefault()} onClick={action} className="rounded p-1.5 transition hover:bg-[#edf2e7] hover:text-forest-700"><Icon size={13} strokeWidth={1.6} /></button>)}
            <span className="ml-auto text-[9px] uppercase tracking-widest text-[#a4ad9b]">Markdown</span>
          </div>
          <textarea ref={textarea} aria-label="Markdown body" value={draft.body} onChange={event => change({ body: event.target.value })} onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void flush().catch(() => {}); }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") { event.preventDefault(); format("**", "**"); }
            if (event.key === "Tab") { event.preventDefault(); format("  ", "", ""); }
          }} maxLength={1000000} spellCheck={false} placeholder="Start with a thought…" className="min-h-[300px] w-full flex-1 resize-none overflow-y-auto bg-transparent px-5 py-5 font-mono text-[11px] leading-[2] text-[#7d8874] placeholder:text-[#b0b7a8] focus-visible:ring-inset sm:px-6 xl:min-h-0" />
        </div>}
        {view !== "write" && <div className="flex min-h-[300px] min-w-0 flex-col overflow-hidden bg-white xl:min-h-0">
          <div className="flex min-h-[43px] shrink-0 items-center justify-between border-b border-[#f0f3eb] px-6 text-[9px] uppercase tracking-widest text-[#a4ad9b]"><span>Live preview</span>{previewLoading ? <LoaderCircle size={11} className="animate-spin" /> : <span className="size-1 rounded-full bg-forest-500" />}</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-2 sm:px-7">
            {previewError ? <p role="alert" className="my-5 text-xs text-red-600">{previewError}</p> : html ? <article className={proseClass} dangerouslySetInnerHTML={{ __html: html }} /> : <div className="py-14 text-center"><Eye size={26} className="mx-auto text-[#c1ccb6]" /><p className="mt-3 font-serif text-xl text-[#94a189]">Your words, taking shape.</p><p className="mt-2 text-xs text-[#a2ac97]">Start writing to see your preview here.</p></div>}
          </div>
        </div>}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#e8ede1] bg-[#fdfefb] px-5 py-3 text-[9px] text-[#99a38e]"><span>{wordCount} {wordCount === 1 ? "word" : "words"}<span className="mx-2.5 text-[#d5ddcc]">·</span>{draft.body.length.toLocaleString()} characters</span><span className="flex items-center gap-1.5"><Check size={11} />{token ? `Edited ${relativeDate(updatedAt).toLowerCase()}` : "A little preview of what’s possible"}</span></div>
    </section>
  );
});

export default Editor;
