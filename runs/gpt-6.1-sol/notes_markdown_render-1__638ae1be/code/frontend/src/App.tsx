import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, FileText, Globe2, Leaf, LoaderCircle, LockKeyhole, LogIn, LogOut, Menu, NotebookPen, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { api, ApiError, errorMessage, relativeDate, type Note, type NoteItem } from "./api";
import { demoNotes } from "./demo";
import Logo from "./Logo";
import Editor, { type EditorHandle } from "./Editor";
import AuthModal from "./AuthModal";
import MarkdownGuide from "./MarkdownGuide";
import Modal from "./Modal";
import PublicPage from "./PublicPage";

const primaryButton = "inline-flex items-center justify-center gap-2 rounded-lg bg-forest-700 px-4 py-2.5 text-xs font-medium text-white shadow-[0_2px_4px_#176b5b12] transition hover:bg-forest-800 disabled:opacity-60";
const demoDescriptions: Record<string, string> = {
  "demo-welcome": "A little introduction to your new space.",
  "demo-ideas": "A collection of sparks and possibilities.",
  "demo-markdown": "Simple characters. Beautiful words.",
};

function getStoredToken() {
  try { return localStorage.getItem("folio-token"); } catch { return null; }
}

function Workspace() {
  const [token, setToken] = useState<string | null>(getStoredToken);
  const [username, setUsername] = useState("");
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [demos, setDemos] = useState(demoNotes);
  const [selected, setSelected] = useState<Note | null>(() => getStoredToken() ? null : demoNotes[0]);
  const [loading, setLoading] = useState(Boolean(token));
  const [noteLoading, setNoteLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "published">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"updated" | "title">("updated");
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileNote, setMobileNote] = useState(false);
  const editorRef = useRef<EditorHandle>(null);
  const latestSelection = useRef(0);
  const sourceNotes = token ? notes : demos;
  const publishedCount = sourceNotes.filter(note => note.published).length;
  const visibleNotes = useMemo(() => sourceNotes.filter(note => (filter === "all" || note.published) && note.title.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : b.updated_at.localeCompare(a.updated_at)), [sourceNotes, filter, query, sort]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([api<{ username: string }>("/auth/me", token), api<{ items: NoteItem[] }>("/notes", token)])
      .then(async ([user, result]) => {
        if (!active) return;
        setUsername(user.username);
        setNotes(result.items);
        const first = result.items[0] ? await api<Note>(`/notes/${result.items[0].id}`, token) : null;
        if (active) { setSelected(first); setLoading(false); }
      })
      .catch(error => {
        if (!active) return;
        setLoading(false);
        setError(errorMessage(error));
        if (error instanceof ApiError && error.status === 401) {
          localStorage.removeItem("folio-token");
          setToken(null);
          setUsername("");
          setSelected(demoNotes[0]);
          setAuthMode("login");
        }
      });
    return () => { active = false; };
  }, [token]);

  const onSaved = useCallback((saved: Note) => {
    setSelected(current => current?.id === saved.id ? saved : current);
    if (token) {
      const { id, title, published, updated_at } = saved;
      setNotes(items => items.map(item => item.id === id ? { id, title, published, updated_at } : item).sort((a, b) => b.updated_at.localeCompare(a.updated_at)));
    } else {
      setDemos(items => items.map(item => item.id === saved.id ? saved : item));
    }
  }, [token]);

  async function pickNote(id: string) {
    if (noteLoading || busy) return;
    if (id === selected?.id) { setMobileNote(true); return; }
    try {
      await editorRef.current?.flush();
      const selection = ++latestSelection.current;
      setNoteLoading(true);
      const note = token ? await api<Note>(`/notes/${id}`, token) : demos.find(note => note.id === id)!;
      if (latestSelection.current === selection) { setSelected(note); setMobileNote(true); }
      setError("");
    } catch (error) { setError(errorMessage(error)); }
    finally { setNoteLoading(false); }
  }

  async function addNote() {
    if (!token) { setAuthMode("register"); return; }
    setBusy(true);
    try {
      await editorRef.current?.flush();
      const note = await api<Note>("/notes", token, { method: "POST", body: JSON.stringify({ title: "Untitled note", body: "", published: false }) });
      setNotes(items => [note, ...items]);
      setSelected(note);
      setFilter("all");
      setQuery("");
      setMobileNote(true);
      setError("");
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function deleteNote() {
    if (!token || !selected) return;
    setBusy(true);
    try {
      await editorRef.current?.flush();
      await api(`/notes/${selected.id}`, token, { method: "DELETE" });
      const remaining = notes.filter(note => note.id !== selected.id);
      const next = remaining[0] ? await api<Note>(`/notes/${remaining[0].id}`, token) : null;
      setNotes(remaining);
      setSelected(next);
      setShowDelete(false);
      setMobileNote(false);
      setError("");
    } catch (error) { setError(errorMessage(error)); setShowDelete(false); }
    finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true);
    try {
      try { await editorRef.current?.flush(); } catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
      try { await api("/auth/logout", token, { method: "POST" }); } catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
      localStorage.removeItem("folio-token");
      setToken(null);
      setUsername("");
      setNotes([]);
      setSelected(demoNotes[0]);
      setDemos(demoNotes);
      setFilter("all");
      setQuery("");
      setMobileNote(false);
      setError("");
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  function signedIn(newToken: string, newUsername: string) {
    localStorage.setItem("folio-token", newToken);
    setToken(newToken);
    setUsername(newUsername);
    setSelected(null);
    setNotes([]);
    setLoading(true);
    setAuthMode(null);
    setFilter("all");
    setQuery("");
    setError("");
    setMobileNote(false);
  }

  async function navigate(next: "all" | "published") {
    try {
      await editorRef.current?.flush();
      setFilter(next);
      setQuery("");
      setSidebarOpen(false);
      setMobileNote(false);
    } catch (error) { setError(errorMessage(error)); }
  }

  return <div className="flex min-h-dvh">
    {sidebarOpen && <button aria-label="Close navigation" onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-30 bg-[#1e3225]/30 backdrop-blur-sm lg:hidden" />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[220px] shrink-0 flex-col border-r border-[#e6ebdf] bg-[#f7f9f2] transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="flex h-[99px] shrink-0 items-center justify-between px-7"><Logo /><button aria-label="Close navigation" onClick={() => setSidebarOpen(false)} className="rounded p-1 text-[#93a084] lg:hidden"><X size={17} /></button></div>
      <div className="px-4 pt-5">
        <p className="mb-3 px-3 text-[9px] font-medium uppercase tracking-[1.8px] text-[#9aa48f]">Your workspace</p>
        <nav className="space-y-1.5">
          <button onClick={() => navigate("all")} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-3 text-xs transition ${filter === "all" ? "bg-[#e7efdf] font-medium text-forest-700" : "text-[#7e8b73] hover:bg-[#eef3e7]"}`}><NotebookPen size={16} strokeWidth={1.6} />All notes<span className={`ml-auto rounded px-1.5 py-0.5 text-[10px] ${filter === "all" ? "bg-[#dce8d4] text-forest-700" : "text-[#94a185]"}`}>{sourceNotes.length}</span></button>
          <button onClick={() => navigate("published")} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-3 text-xs transition ${filter === "published" ? "bg-[#e7efdf] font-medium text-forest-700" : "text-[#7e8b73] hover:bg-[#eef3e7]"}`}><Globe2 size={16} strokeWidth={1.6} />Published<span className="ml-auto px-1.5 text-[10px] text-[#94a185]">{publishedCount}</span></button>
        </nav>
        <div className="my-6 h-px bg-[#e6ecdc]" />
        <button onClick={() => { setShowGuide(true); setSidebarOpen(false); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs text-[#8e9982] transition hover:bg-[#edf2e6] hover:text-forest-700"><BookOpen size={16} strokeWidth={1.6} />Markdown guide<ArrowUpRight size={12} className="ml-auto text-[#a8b29c]" /></button>
      </div>
      <div className="mt-auto px-5 pb-7 pt-12">
        <div className="relative overflow-hidden rounded-xl border border-[#e3eada] bg-[#edf3e5] p-4">
          <svg viewBox="0 0 160 70" className="mb-3 h-16 w-full" fill="none" aria-hidden="true"><path d="M12 63c29 0 33-15 54-15 13 0 19 11 32 11 15 0 18-15 51-15" stroke="#d1ddc4" strokeWidth="1.2" /><path d="M70 48c0-17 10-22 11-35m-9 25c-14-2-17-13-19-17 10-1 18 6 19 17zm5-12c0-13 12-18 19-19 0 10-5 19-19 19z" stroke="#719768" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M84 46l5-6m-45 7l-4-3m59-9h5m-55-17v5m-3-3h6" stroke="#a9bc96" strokeWidth="1.2" strokeLinecap="round" /><circle cx="112" cy="18" r="2" fill="#c3d1b3" /></svg>
          <h3 className="font-serif text-[17px] tracking-tight text-[#55714a]">Room for a new idea.</h3>
          <p className="mt-2 text-[11px] leading-[1.8] text-[#8d9b7e]">A blank page is a beginning.<br />See where it takes you.</p>
          <button onClick={() => void addNote()} disabled={busy || loading} className="mt-4 flex items-center gap-1.5 text-[10px] font-medium text-forest-700">Start a note<ArrowRight size={12} /></button>
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-[9px] text-[#a0ac94]"><LockKeyhole size={10} />Private by default. Yours, always.</p>
      </div>
      <div className="flex min-h-[76px] items-center gap-2.5 border-t border-[#e4eadc] px-5 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[#dfe7d5] bg-[#e7eedf] text-xs font-semibold text-[#6b845b]">{token ? (username.slice(0, 1).toUpperCase() || "…") : <Leaf size={15} strokeWidth={1.5} />}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium text-[#56664b]">{token ? username || "Your workspace" : "A little preview"}</p><p className="mt-0.5 text-[9px] text-[#9aa58d]">{token ? "Your personal workspace" : "Make yourself at home"}</p></div>
        <button onClick={() => token ? void signOut() : setAuthMode("login")} disabled={busy} aria-label={token ? "Sign out" : "Sign in"} title={token ? "Sign out" : "Sign in"} className="rounded-md p-1.5 text-[#8fa080] hover:bg-[#e9efdf]">{token ? <LogOut size={14} /> : <LogIn size={14} />}</button>
      </div>
    </aside>
    <div className="min-w-0 flex-1">
      <header className="flex h-[72px] items-center justify-between gap-3 border-b border-[#e9ede3] bg-[#fdfefa] px-5 sm:px-8 xl:px-10">
        <div className="flex items-center gap-3 text-[11px]"><button aria-label="Open navigation" onClick={() => setSidebarOpen(true)} className="rounded p-1 text-[#87997a] lg:hidden"><Menu size={19} /></button><span className="hidden text-[#9ca68f] sm:inline">Workspace</span><ChevronRight size={11} className="hidden text-[#c0c8b6] sm:block" /><span className="text-[#6f8062]">{filter === "all" ? "All notes" : "Published"}</span></div>
        <div className="flex items-center gap-5"><span className="hidden items-center gap-1.5 text-[10px] text-[#98a28c] md:flex"><LockKeyhole size={12} />A space that’s yours</span><button aria-label="Open Markdown guide" onClick={() => setShowGuide(true)} className="rounded-full p-1 text-[#9ca68f] hover:text-forest-700"><CircleHelp size={17} strokeWidth={1.5} /></button>{!token && <button onClick={() => setAuthMode("login")} className="rounded-md border border-[#dce5d2] bg-white px-3 py-1.5 text-[11px] font-medium text-forest-700 hover:bg-forest-50">Sign in<ArrowUpRight size={11} className="ml-1.5 inline" /></button>}</div>
      </header>
      <main className="mx-auto max-w-[1630px] px-5 pb-7 pt-8 sm:px-8 sm:pt-9 xl:px-10">
        <div className="mb-7 flex items-center justify-between gap-4">
          <div><div className="flex items-center gap-3"><h1 className="text-[28px] font-semibold tracking-[-1.2px] text-[#334831]">{filter === "all" ? "All notes" : "Published notes"}</h1><span className="rounded-md border border-[#e2e8d9] bg-[#f4f7ef] px-2 py-0.5 text-[10px] text-[#8d9c7c]">{filter === "all" ? sourceNotes.length : publishedCount}</span></div><p className="mt-2 text-[12px] text-[#96a08b]">{filter === "all" ? "A quiet place for your thoughts, ideas, and everything in between." : "Your thoughts, ready for the world. Share something worth keeping."}</p></div>
          <button onClick={() => void addNote()} disabled={busy || loading} className={`${primaryButton} shrink-0`}><Plus size={15} strokeWidth={1.8} /><span className="hidden sm:inline">New note</span><span className="sm:hidden">New</span></button>
        </div>
        {!token && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e0e9d6] bg-[#f0f5e9] px-4 py-3"><div className="flex items-center gap-2.5"><Sparkles size={15} strokeWidth={1.5} className="shrink-0 text-[#89a371]" /><p className="text-[11px] text-[#849475]">A little preview of Folio.<span className="hidden text-[#9baa8c] sm:inline"> Your next great idea starts here.</span></p></div><button onClick={() => setAuthMode("register")} className="flex shrink-0 items-center gap-1.5 text-[10px] font-medium text-forest-700">Make it yours<ArrowRight size={12} /></button></div>}
        {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-xs text-red-700"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")} className="rounded p-1"><X size={14} /></button></div>}
        {loading ? <div className="flex min-h-[450px] items-center justify-center gap-3 text-xs text-[#8b9c7a]"><LoaderCircle size={20} className="animate-spin" />Making room for your thoughts…</div> : <div className="flex items-stretch gap-5 xl:gap-6">
          <section aria-label="Your notes" className={`w-full shrink-0 md:w-[245px] xl:w-[267px] ${mobileNote ? "hidden md:block" : "block"}`}>
            <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-[#e0e6d7] bg-white px-3 py-2.5"><Search size={14} strokeWidth={1.6} className="shrink-0 text-[#a0aa93]" /><input aria-label="Search notes" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a thought…" className="min-w-0 flex-1 bg-transparent text-[11px] text-[#6e805e] placeholder:text-[#a5ae9a]" />{query && <button aria-label="Clear search" onClick={() => setQuery("")} className="rounded text-[#9aa88b]"><X size={12} /></button>}</div>
            <div className="mb-4 flex items-center justify-between px-0.5"><span className="text-[9px] font-medium uppercase tracking-[1.1px] text-[#a0aa93]">{visibleNotes.length} {visibleNotes.length === 1 ? "note" : "notes"}</span><button onClick={() => setSort(sort === "updated" ? "title" : "updated")} className="flex items-center gap-1.5 text-[9px] text-[#99a58c]" title="Change note sort order">{sort === "updated" ? "Last updated" : "Title A–Z"}<ArrowDownWideNarrow size={11} /></button></div>
            <div className="space-y-3">
              {visibleNotes.map(note => <button key={note.id} onClick={() => void pickNote(note.id)} disabled={noteLoading || busy} className={`relative w-full rounded-xl border p-4 text-left transition ${note.id === selected?.id ? "border-[#b8d1aa] bg-[#f0f6e9] shadow-[0_2px_6px_#324e2210]" : "border-[#e3e8da] bg-[#fdfefb] hover:border-[#c7d6bc] hover:bg-[#f7f9f1]"}`}>
                <div className="mb-3 flex items-center justify-between"><span className={`flex size-7 items-center justify-center rounded-md ${note.id === selected?.id ? "bg-[#e2edd8] text-[#78985f]" : "bg-[#f0f3e9] text-[#9ead8c]"}`}><FileText size={14} strokeWidth={1.5} /></span>{note.published ? <span className="flex items-center gap-1 rounded-full bg-[#e2eee5] px-2 py-1 text-[8px] font-medium text-forest-700"><Globe2 size={9} />Published</span> : <LockKeyhole size={11} strokeWidth={1.4} className="text-[#a4b394]" />}</div>
                <h2 className="truncate text-[12px] font-semibold tracking-[-0.2px] text-[#526745]">{note.title || "Untitled note"}</h2>
                <p className="mt-2 line-clamp-2 text-[10px] leading-[1.8] text-[#9aa78c]">{demoDescriptions[note.id] || (note.published ? "A thought worth sharing with the world." : "Your own little space for a thought.")}</p>
                <div className="mt-4 flex items-center justify-between text-[9px] text-[#a1ae92]"><span>{relativeDate(note.updated_at)}</span>{note.id === selected?.id && <Check size={11} className="text-[#7f9c69]" />}</div>
              </button>)}
              {!visibleNotes.length && <div className="rounded-xl border border-dashed border-[#dce5d2] px-5 py-9 text-center"><Search size={23} className="mx-auto text-[#aabb97]" /><h2 className="mt-4 font-serif text-lg text-[#72865f]">{query ? "A thought yet to be found." : filter === "published" ? "Not shared. Not forgotten." : "A fresh start."}</h2><p className="mt-2 text-[11px] leading-5 text-[#a0ac93]">{query ? "Try a different search." : filter === "published" ? "Publish a note when it’s ready for the world." : "Your first note is a blank page away."}</p>{query ? <button onClick={() => setQuery("")} className="mt-4 text-xs text-forest-700">Clear search</button> : filter === "all" && <button onClick={() => void addNote()} className="mt-4 inline-flex items-center gap-1.5 text-xs text-forest-700"><Plus size={12} />Write your first note</button>}</div>}
            </div>
            {!!visibleNotes.length && <button onClick={() => void addNote()} disabled={busy} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#dce5d1] px-4 py-3.5 text-[10px] text-[#97a987] transition hover:border-forest-500 hover:text-forest-700"><Plus size={12} />A new page, a new possibility</button>}
          </section>
          <div className={`min-w-0 flex-1 ${mobileNote ? "block" : "hidden md:block"}`}>
            {noteLoading ? <div className="flex min-h-[600px] items-center justify-center rounded-xl border border-[#e1e7da] bg-white"><LoaderCircle size={22} className="animate-spin text-forest-700" /></div> : selected && (filter === "all" || notes.find(note => note.id === selected.id)?.published) ? <Editor key={`${token ? "private" : "demo"}-${selected.id}`} ref={editorRef} note={selected} token={token} onSaved={onSaved} onDelete={() => setShowDelete(true)} onSignIn={() => setAuthMode("register")} onBack={() => setMobileNote(false)} onGuide={() => setShowGuide(true)} /> : <div className="flex min-h-[600px] flex-col items-center justify-center rounded-xl border border-[#e1e7da] bg-[#fdfefb] px-6 text-center"><div className="flex size-16 items-center justify-center rounded-2xl border border-[#e5ecdc] bg-[#f2f6ec]"><NotebookPen size={27} strokeWidth={1.2} className="text-[#90a77c]" /></div><h2 className="mt-6 font-serif text-[31px] tracking-tight text-[#536f45]">{filter === "published" ? "Good thoughts deserve company." : "Every idea starts somewhere."}</h2><p className="mt-3 max-w-[310px] text-xs leading-6 text-[#96a488]">{filter === "published" ? "Select a published note to revisit it. Or find a private thought that’s ready to be shared." : "A passing thought, a plan, a moment worth keeping. Give it a little space of its own."}</p>{filter === "published" ? <button onClick={() => navigate("all")} className="mt-7 inline-flex items-center gap-2 text-xs text-forest-700">Explore your notes<ArrowRight size={13} /></button> : <button onClick={() => void addNote()} disabled={busy} className={`${primaryButton} mt-7`}><Plus size={14} />Write your first note</button>}<span className="mt-12 flex items-center gap-1.5 text-[10px] text-[#a7b29a]"><LockKeyhole size={11} />Private until you say otherwise.</span></div>}
          </div>
        </div>}
        <footer className="mt-6 flex items-center justify-center gap-2 text-[9px] text-[#a7b19b]"><Leaf size={11} strokeWidth={1.3} />Less noise. More room to think.</footer>
      </main>
    </div>
    {authMode && <AuthModal mode={authMode} onClose={() => setAuthMode(null)} onSuccess={signedIn} />}
    {showGuide && <MarkdownGuide onClose={() => setShowGuide(false)} />}
    {showDelete && <Modal title="Delete note" onClose={() => { if (!busy) setShowDelete(false); }}><div className="p-8"><span className="flex size-10 items-center justify-center rounded-xl bg-red-50 text-red-500"><Trash2 size={19} /></span><h2 className="mt-5 font-serif text-2xl">Let this thought go?</h2><p className="mt-3 break-words text-xs leading-6 text-[#8c9980]">“{selected?.title || "Untitled note"}” will be permanently deleted, including its public page. This can’t be undone.</p><div className="mt-6 flex justify-end gap-3"><button disabled={busy} onClick={() => setShowDelete(false)} className="rounded-lg border border-[#dfe6d6] px-4 py-2.5 text-xs text-[#78886b]">Keep note</button><button disabled={busy} onClick={() => void deleteNote()} className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60">{busy && <LoaderCircle size={13} className="animate-spin" />}Delete note</button></div></div></Modal>}
  </div>;
}

export default function App() {
  const publicMatch = window.location.pathname.match(/^\/public\/notes\/([^/]+)\/?$/);
  return publicMatch ? <PublicPage id={publicMatch[1]} /> : <Workspace />;
}
