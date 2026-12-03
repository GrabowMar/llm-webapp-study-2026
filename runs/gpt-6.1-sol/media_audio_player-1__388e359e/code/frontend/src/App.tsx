import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowRight, AudioLines, Check, ChevronLeft, ChevronRight, Disc3, Globe2, Headphones, Library, Link, LoaderCircle, LogOut, Menu, Music2, Play, Plus, Search, Sparkles, Trash2, Users, X } from "lucide-react";
import { AlbumArt, MoodArt, RecordIllustration } from "./Artwork";
import { AddTrackForm, AuthForm } from "./Forms";
import Modal, { primaryButton } from "./Modal";
import Player from "./Player";
import { api, ApiError, errorMessage, formatNumber, formatTime, type Session, type Stats, type Track, type TrackPage } from "./lib";

const PAGE_SIZES = [8, 16, 32];
type Dialog = "login" | "register" | "add" | "about" | null;

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [addAfterAuth, setAddAfterAuth] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [mine, setMine] = useState(false);
  const [sort, setSort] = useState("newest");
  const [data, setData] = useState<TrackPage>({ items: [], total: 0, page: 1, page_size: 8 });
  const [stats, setStats] = useState<Stats>({ tracks: 0, artists: 0, plays: 0, duration: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [current, setCurrent] = useState<Track | null>(null);
  const [playRequest, setPlayRequest] = useState(0);
  const [queue, setQueue] = useState<Track[]>([]);
  const [deleting, setDeleting] = useState<Track | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const token = localStorage.getItem("sonora-token");
    if (token) void api<{ username: string }>("/auth/me", {}, token).then((user) => setSession({ token, username: user.username })).catch((error: unknown) => { if (error instanceof ApiError && error.status === 401) localStorage.removeItem("sonora-token"); });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError("");
    const params = new URLSearchParams({ q: query, page: String(page), page_size: String(pageSize), sort, ...(mine ? { mine: "true" } : {}) });
    void api<TrackPage>(`/tracks?${params}`, { signal: controller.signal }, session?.token).then((result) => {
      if (controller.signal.aborted) return;
      if (page > 1 && page > Math.max(1, Math.ceil(result.total / pageSize))) { setPage(Math.max(1, Math.ceil(result.total / pageSize))); return; }
      setData(result); setLoading(false);
    }).catch((err: unknown) => { if (!controller.signal.aborted) { setLoadError(errorMessage(err)); setLoading(false); } });
    return () => controller.abort();
  }, [query, page, pageSize, mine, sort, session?.token, refresh]);

  useEffect(() => {
    void api<Stats>("/stats").then(setStats).catch(() => {});
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.error ? 6500 : 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const showError = useCallback((message: string) => setNotice({ message, error: true }), []);
  const updateTrack = useCallback((track: Track) => {
    setData((prev) => ({ ...prev, items: prev.items.map((item) => item.id === track.id ? track : item) }));
    setCurrent((prev) => prev?.id === track.id ? track : prev);
    setQueue((prev) => prev.map((item) => item.id === track.id ? track : item));
    setStats((prev) => ({ ...prev, plays: prev.plays + 1 }));
  }, []);

  function chooseTrack(track: Track, fromQueue = false) {
    setCurrent(track);
    setPlayRequest((prev) => prev + 1);
    if (!fromQueue) setQueue(data.items);
  }

  function openAdd() {
    if (session) setDialog("add");
    else { setAddAfterAuth(true); setDialog("register"); }
  }

  function authenticate(value: Session) {
    localStorage.setItem("sonora-token", value.token);
    setSession(value);
    setDialog(addAfterAuth ? "add" : null);
    setAddAfterAuth(false);
    setNotice({ message: `You're in. Welcome, ${value.username}!`, error: false });
  }

  function clearSession() {
    localStorage.removeItem("sonora-token");
    setSession(null); setMine(false); setPage(1);
  }

  async function signOut() {
    if (session) { try { await api("/auth/logout", { method: "POST" }, session.token); } catch (err) { if (!(err instanceof ApiError && err.status === 401)) { showError("Couldn't sign out securely. Please try again."); return; } } }
    clearSession();
    setNotice({ message: "Signed out. The music is still yours to enjoy.", error: false });
  }

  function changeView(own: boolean) {
    if (own && !session) { setDialog("login"); return; }
    setMine(own); setPage(1); setSearch(""); setQuery(""); setMobileMenu(false);
  }

  function moodSearch(q: string) {
    setMine(false); setSearch(q);
    libraryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function confirmDelete() {
    if (!deleting || !session) return;
    setDeleteBusy(true); setDeleteError("");
    try {
      await api(`/tracks/${deleting.id}`, { method: "DELETE" }, session.token);
      if (current?.id === deleting.id) setCurrent(null);
      setQueue((prev) => prev.filter((item) => item.id !== deleting.id));
      setDeleting(null); setRefresh((prev) => prev + 1);
      setNotice({ message: "Track removed from the library.", error: false });
    } catch (err) { setDeleteError(errorMessage(err)); if (err instanceof ApiError && err.status === 401) clearSession(); }
    finally { setDeleteBusy(false); }
  }

  const pageCount = Math.max(1, Math.ceil(data.total / pageSize));

  return <div className="min-h-dvh pb-[152px] sm:pb-[98px]">
    {mobileMenu && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm lg:hidden" onClick={() => setMobileMenu(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-[224px] flex-col border-r border-line bg-[#f3f5ef] pb-[98px] transition-transform lg:z-20 lg:translate-x-0 ${mobileMenu ? "translate-x-0" : "-translate-x-full"}`}>
      <a href="/" className="flex h-[88px] shrink-0 items-center gap-2.5 px-7" aria-label="Sonora home"><span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-ink text-accent"><AudioLines size={22} strokeWidth={2.1} /></span><span className="text-[27px] font-bold tracking-[-1.5px]">sonora<span className="text-[#86a86c]">.</span></span></a>
      <div className="px-4 pt-7"><p className="mb-3 px-4 text-[9px] font-semibold tracking-[1.8px] text-muted">YOUR SPACE</p><nav className="space-y-1.5"><button onClick={() => changeView(false)} className={`flex w-full items-center gap-3 rounded-lg px-4 py-3.5 text-[13px] transition ${!mine ? "bg-[#e2eacf] font-semibold text-ink" : "text-muted hover:bg-line"}`}><Library size={18} strokeWidth={1.7} />The library{!mine && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#5c7950]" />}</button><button onClick={() => changeView(true)} className={`flex w-full items-center gap-3 rounded-lg px-4 py-3.5 text-[13px] transition ${mine ? "bg-[#e2eacf] font-semibold" : "text-muted hover:bg-line hover:text-ink"}`}><Music2 size={18} strokeWidth={1.7} />Your tracks{!session && <span className="ml-auto rounded border border-[#dfe3d6] px-1.5 py-0.5 text-[8px] tracking-wider">JOIN</span>}</button></nav></div>
      <div className="mx-8 my-7 border-t border-line" /><div className="px-8"><p className="mb-5 text-[9px] font-semibold tracking-[1.8px] text-muted">A LITTLE ABOUT US</p><button onClick={() => { setDialog("about"); setMobileMenu(false); }} className="flex items-center gap-3 text-xs text-muted transition hover:text-ink"><Globe2 size={17} strokeWidth={1.6} />How Sonora works<ArrowRight size={12} /></button></div>
      <div className="mt-auto px-5 pb-6 pt-12"><div className="rounded-xl border border-[#e2e7d8] bg-[#eaf0df] p-4"><div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/70"><Headphones size={16} strokeWidth={1.7} /></div><p className="text-xs font-semibold">Made to be shared.</p><p className="mt-2 text-[11px] leading-[1.7] text-[#819076]">Your favorite sounds.<br />Everyone's next discovery.</p><button onClick={openAdd} className="mt-4 flex items-center gap-2 text-[11px] font-semibold">{session ? "Share a track" : "Join the community"}<ArrowRight size={13} /></button></div><p className="mt-5 flex items-center justify-center gap-1.5 text-[9px] text-muted"><span className="h-1 w-1 rounded-full bg-[#8da477]" />Less noise. More music.</p></div>
    </aside>

    <div className="lg:ml-[224px]">
      <header className="flex h-[88px] items-center justify-between gap-4 border-b border-line bg-paper px-5 sm:px-9 xl:px-12">
        <div className="flex items-center gap-3"><button aria-label="Open navigation" onClick={() => setMobileMenu(true)} className="p-1 lg:hidden"><Menu size={21} /></button><p className="hidden text-xs text-muted sm:block">Your space <span className="mx-3 text-[#c0c7bb]">/</span><span className="font-medium text-ink">{mine ? "Your tracks" : "The library"}</span></p><a href="/" className="text-xl font-bold tracking-tight sm:hidden">sonora.</a></div>
        <div className="flex items-center gap-4 sm:gap-6"><div className="relative hidden md:block"><Search size={15} className="absolute left-3 top-[11px] text-muted" /><input ref={searchRef} aria-label="Search tracks and artists" placeholder="Search tracks, artists..." value={search} onChange={(event) => setSearch(event.target.value)} className="w-[220px] rounded-lg border border-line bg-white/70 py-2.5 pl-9 pr-8 text-[11px] outline-none transition placeholder:text-muted focus:border-[#a8b69a] xl:w-[250px]" />{search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-2.5 text-muted"><X size={14} /></button>}</div>
          {session ? <div className="flex items-center gap-3"><span className="hidden h-8 w-8 items-center justify-center rounded-full bg-[#e7eddd] text-xs font-semibold sm:flex">{session.username.slice(0, 1).toUpperCase()}</span><span className="max-w-24 truncate text-xs font-medium">{session.username}</span><button onClick={() => void signOut()} aria-label="Sign out" title="Sign out" className="rounded-lg border border-line p-2.5 text-muted transition hover:bg-line hover:text-ink"><LogOut size={15} /><span className="sr-only">Sign out</span></button></div> : <><button onClick={() => setDialog("login")} className="whitespace-nowrap text-xs font-medium transition hover:text-[#6b8854]">Sign in</button><button onClick={() => setDialog("register")} className="whitespace-nowrap rounded-lg bg-ink px-4 py-2.5 text-[11px] font-medium text-white transition hover:bg-[#36574a]">Get started <ArrowRight size={12} className="ml-1.5 inline" /></button></>}
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-5 pb-10 pt-7 sm:px-9 sm:pt-9 xl:px-12">
        <section className="relative flex min-h-[295px] overflow-hidden rounded-2xl bg-[#e8efdc] sm:min-h-[306px]">
          <div className="absolute -right-16 -top-32 h-[520px] w-[520px] rounded-full border border-[#dae4cc]" /><div className="absolute -right-4 -top-20 h-[425px] w-[425px] rounded-full border border-[#dae4cc]" /><div className="absolute right-10 top-[-25px] h-[315px] w-[315px] rounded-full border border-[#dae4cc]" />
          <div className="relative z-10 w-full px-7 py-8 sm:px-9 sm:py-9 md:w-[63%] xl:px-10"><p className="mb-4 flex items-center gap-2 text-[9px] font-semibold tracking-[2px] text-[#6c7f58]"><span className="h-1 w-1 rounded-full bg-[#79965e]" />YOUR EVERYDAY SOUNDTRACK</p><h1 className="text-[35px] font-semibold leading-[1.15] tracking-[-1.8px] sm:text-[42px] xl:text-[47px]">A little discovery.<br /><span className="font-normal">A lot of good music.</span></h1><p className="mt-4 max-w-[330px] text-xs leading-[1.85] text-[#7e8b70]">An open library of sounds worth sharing.<br />Find something you love. Press play. Stay awhile.</p><div className="mt-6 flex items-center gap-5"><button onClick={() => { if (data.items.length) chooseTrack(data.items[0]); else libraryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className="inline-flex items-center gap-2.5 rounded-lg bg-ink px-5 py-3 text-[11px] font-medium text-white transition hover:bg-[#36574a]"><Play size={12} fill="currentColor" />Explore the library</button><span className="hidden items-center gap-1.5 text-[10px] text-[#7d8b70] sm:inline-flex"><Globe2 size={13} strokeWidth={1.5} />Free to listen. Always.</span></div></div>
          <div className="pointer-events-none absolute -right-6 top-1 hidden h-[310px] w-[395px] md:block xl:right-2 xl:w-[435px]"><RecordIllustration /></div>
        </section>

        <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-line px-1 py-5 text-[11px] text-muted"><span className="flex items-center gap-2"><Music2 size={14} strokeWidth={1.6} /><strong className="font-semibold text-ink">{formatNumber(stats.tracks)}</strong> tracks to discover</span><span className="h-3 w-px bg-line" /><span className="flex items-center gap-2"><Users size={14} strokeWidth={1.6} /><strong className="font-semibold text-ink">{formatNumber(stats.artists)}</strong> artists & counting</span><span className="hidden h-3 w-px bg-line sm:block" /><span className="hidden items-center gap-2 sm:flex"><Headphones size={14} strokeWidth={1.6} /><strong className="font-semibold text-ink">{formatNumber(stats.plays)}</strong> moments of music</span><span className="ml-auto hidden items-center gap-1.5 text-[10px] lg:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#94ad76]" />A community-built collection</span></div>

        <section className="py-7"><div className="mb-4 flex items-end justify-between"><h2 className="text-[15px] font-semibold tracking-[-.3px]">Find your kind of moment<span className="ml-2 inline-block text-[#a4b28f]"><Sparkles size={13} /></span></h2><span className="hidden text-[10px] text-muted sm:block">A mood. A sound. A place to start.</span></div><div className="grid gap-3 sm:grid-cols-3 xl:gap-4">{[
          { kind: "focus" as const, title: "Find your focus", description: "Ambient & instrumental", query: "ambient", bg: "bg-[#eef2e9]" },
          { kind: "slow" as const, title: "Take it slow", description: "Acoustic & easy listening", query: "acoustic", bg: "bg-[#f6f0e6]" },
          { kind: "energy" as const, title: "A little more energy", description: "Electronic & upbeat", query: "electronic", bg: "bg-[#f0ecf4]" },
        ].map((mood) => <button key={mood.kind} onClick={() => moodSearch(mood.query)} className={`group flex items-center gap-4 overflow-hidden rounded-xl border border-transparent p-2.5 pr-4 text-left transition hover:-translate-y-0.5 hover:border-ink/10 hover:shadow-sm ${mood.bg}`}><div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-lg"><MoodArt kind={mood.kind} /></div><div className="min-w-0"><h3 className="text-xs font-semibold">{mood.title}</h3><p className="mt-1.5 text-[10px] text-muted">{mood.description}</p></div><ArrowRight size={15} className="ml-auto shrink-0 text-[#a3ab9e] transition group-hover:translate-x-1 group-hover:text-ink" /></button>)}</div></section>

        <section ref={libraryRef} className="scroll-mt-5 pt-1">
          <div className="flex items-center justify-between"><div><h2 className="text-[23px] font-semibold tracking-[-.7px]">{mine ? "Your tracks" : "The library"}<span className="ml-3 rounded-full bg-[#edf0e6] px-2.5 py-1 align-middle text-[10px] font-medium tracking-normal text-[#839174]">{formatNumber(data.total)} tracks</span></h2><p className="mt-2 text-[11px] text-muted">{mine ? "Your contributions. Everyone's discoveries." : "Good finds, shared by good people."}</p></div><button onClick={openAdd} className="inline-flex items-center gap-2 rounded-lg border border-[#d5ddc8] bg-[#eef2e7] px-3.5 py-2.5 text-[11px] font-medium transition hover:bg-[#e3ebd7]"><Plus size={15} />Add a track</button></div>
          <div className="mb-1 mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-line"><div className="flex gap-6"><button onClick={() => changeView(false)} className={`border-b-2 pb-3.5 text-[11px] transition ${!mine ? "border-ink font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}>All tracks</button><button onClick={() => changeView(true)} className={`border-b-2 pb-3.5 text-[11px] transition ${mine ? "border-ink font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}>Your tracks</button></div><div className="mb-3 flex items-center gap-3"><button aria-label="Focus search" onClick={() => { searchRef.current?.focus(); if (window.innerWidth < 768) document.getElementById("mobile-search")?.focus(); }} className="text-muted hover:text-ink"><Search size={15} /></button><span className="h-3 w-px bg-line" /><ArrowDownWideNarrow size={14} className="text-muted" /><select aria-label="Sort tracks" value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }} className="bg-transparent pr-1 text-[10px] text-muted outline-none"><option value="newest">Recently added</option><option value="popular">Most played</option></select></div></div>
          <div className="relative my-4 md:hidden"><Search size={15} className="absolute left-3 top-3 text-muted" /><input id="mobile-search" aria-label="Search tracks and artists" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracks, artists..." className="w-full rounded-lg border border-line bg-white py-2.5 pl-9 pr-8 text-xs" />{search && <button aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-3 top-3 text-muted"><X size={14} /></button>}</div>
          {query && <div className="mt-4 flex items-center gap-2 text-xs text-muted">Results for <span className="flex items-center gap-2 rounded-md bg-[#edf0e6] px-2 py-1 font-medium text-ink">{query}<button aria-label="Clear search filter" onClick={() => setSearch("")}><X size={12} /></button></span></div>}
          <div className="mt-2 overflow-x-auto"><table className="w-full border-collapse text-left"><thead><tr className="h-11 border-b border-line text-[8px] font-medium tracking-[1px] text-[#929b8a]"><th className="w-9 pl-2 font-medium">#</th><th className="font-medium">TRACK</th><th className="hidden font-medium md:table-cell">ARTIST</th><th className="w-16 font-medium"><span className="flex items-center gap-1">TIME</span></th><th className="hidden w-20 font-medium sm:table-cell">PLAYS</th><th className="hidden w-24 font-medium xl:table-cell">ADDED BY</th><th className="w-8"><span className="sr-only">Actions</span></th></tr></thead><tbody>
            {!loading && !loadError && data.items.map((track, index) => <tr key={track.id} className={`group h-[69px] border-b border-line/80 transition hover:bg-[#f0f3e9] ${current?.id === track.id ? "bg-[#eaf0df]/70" : ""}`}><td className="pl-2 text-[10px] tabular-nums text-muted"><button aria-label={`Play ${track.title}`} onClick={() => chooseTrack(track)} className="relative flex h-6 w-5 items-center justify-center">{current?.id === track.id ? <AudioLines size={15} className="text-[#6e8a54]" /> : <><span className="group-hover:hidden">{String((page - 1) * pageSize + index + 1).padStart(2, "0")}</span><Play size={12} fill="currentColor" className="hidden text-ink group-hover:block" /></>}</button></td><td><button onClick={() => chooseTrack(track)} className="flex max-w-[200px] items-center gap-3 text-left sm:max-w-[290px] xl:max-w-[370px]"><AlbumArt seed={track.title} className="h-10 w-10" /><div className="min-w-0"><p className="truncate text-[11px] font-semibold">{track.title}</p><p className="mt-1 truncate text-[10px] text-muted md:hidden">{track.artist}</p><p className="mt-1 text-[9px] text-muted md:hidden sm:hidden">{formatNumber(track.play_count)} plays</p></div></button></td><td className="hidden max-w-[160px] truncate pr-4 text-[11px] text-muted md:table-cell">{track.artist}</td><td className="text-[10px] tabular-nums text-muted">{formatTime(track.duration)}</td><td className="hidden text-[10px] tabular-nums text-muted sm:table-cell"><span className="flex items-center gap-1.5"><Headphones size={11} className="text-[#a5af9c]" />{formatNumber(track.play_count)}</span></td><td className="hidden max-w-24 truncate pr-3 text-[10px] text-muted xl:table-cell">{track.added_by}</td><td>{track.added_by === session?.username && <button onClick={() => { setDeleting(track); setDeleteError(""); }} aria-label={`Delete ${track.title}`} title="Delete track" className="rounded-md p-1.5 text-muted opacity-60 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"><Trash2 size={13} /></button>}</td></tr>)}
          </tbody></table></div>
          {loading && <div className="flex h-[184px] items-center justify-center gap-2 text-xs text-muted"><LoaderCircle size={17} className="animate-spin" />Finding your next favorite...</div>}
          {!loading && loadError && <div className="py-12 text-center"><p role="alert" className="text-sm text-muted">{loadError}</p><button onClick={() => setRefresh((prev) => prev + 1)} className="mt-4 text-xs font-semibold underline underline-offset-4">Try again</button></div>}
          {!loading && !loadError && !data.items.length && <div className="flex min-h-[199px] flex-col items-center justify-center border-b border-line py-7 text-center"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[#e3e9d9] bg-[#eef2e6]"><Disc3 size={24} strokeWidth={1.3} className="text-[#7b9564]" /></div><h3 className="text-sm font-semibold">{query ? "A different sound is out there." : mine ? "Your collection starts here." : "Great music starts with you."}</h3><p className="mb-4 mt-2 max-w-sm px-4 text-[11px] leading-relaxed text-muted">{query ? "No tracks match your search. Try another title or artist." : mine ? "Add a track you love and give someone a new favorite." : "The library is a blank record. Share the first track and set the tone."}</p><button onClick={query ? () => setSearch("") : openAdd} className="flex items-center gap-1.5 text-[11px] font-semibold">{query ? "Clear search" : "Add the first track"}{query ? <X size={12} /> : <ArrowRight size={13} />}</button></div>}
          <div className="flex flex-wrap items-center justify-between gap-3 py-4"><p className="text-[10px] text-muted">{data.total ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)} of ${formatNumber(data.total)} tracks` : "0 tracks. Infinite possibilities."}</p><div className="flex items-center gap-4"><label className="hidden items-center gap-1.5 text-[10px] text-muted sm:flex">Per page <select aria-label="Tracks per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded-md border border-line bg-transparent py-1.5 pl-2 pr-1 text-ink">{PAGE_SIZES.map((size) => <option key={size}>{size}</option>)}</select></label><div className="flex items-center gap-1.5"><button aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} className="rounded-md border border-line p-1.5 transition hover:bg-line disabled:opacity-30"><ChevronLeft size={13} /></button><span className="min-w-8 px-2 text-center text-[10px] text-muted">{page} / {pageCount}</span><button aria-label="Next page" disabled={page >= pageCount || loading} onClick={() => setPage(page + 1)} className="rounded-md border border-line p-1.5 transition hover:bg-line disabled:opacity-30"><ChevronRight size={13} /></button></div></div></div>
        </section>
        <div className="mt-5 flex items-center justify-center gap-2 border-t border-line pt-5 text-[10px] text-muted"><AudioLines size={13} strokeWidth={1.5} /><span>Shared sounds. Direct links. No noise.</span><span className="mx-1 text-[#cad0c3]">·</span><button onClick={() => setDialog("about")} className="transition hover:text-ink">That's Sonora.</button></div>
      </main>
    </div>

    <Player track={current} playRequest={playRequest} queue={queue} onSelect={(track) => chooseTrack(track, true)} onUpdate={updateTrack} onError={showError} />
    {notice && <div role={notice.error ? "alert" : "status"} className={`fixed bottom-[150px] left-1/2 z-[60] flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-3.5 text-xs shadow-lg sm:bottom-[114px] ${notice.error ? "border-red-200 bg-red-50 text-red-800" : "border-[#d9e4cc] bg-white text-ink"}`}>{!notice.error && <Check size={16} className="shrink-0 text-[#739354]" />}<span className="flex-1 leading-relaxed">{notice.message}</span><button aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={14} /></button></div>}
    {(dialog === "login" || dialog === "register") && <AuthForm initialMode={dialog} onClose={() => { setDialog(null); setAddAfterAuth(false); }} onSuccess={authenticate} />}
    {dialog === "add" && session && <AddTrackForm session={session} onClose={() => setDialog(null)} onExpired={() => { clearSession(); setDialog("login"); setAddAfterAuth(true); }} onSuccess={() => { setDialog(null); setSearch(""); setQuery(""); setPage(1); setSort("newest"); setRefresh((prev) => prev + 1); setNotice({ message: "A new discovery, shared. Your track is in the library.", error: false }); }} />}
    {dialog === "about" && <Modal title="Less noise. More music." description="Sonora is a small space for sounds worth sharing." onClose={() => setDialog(null)}><div className="space-y-5">{[{ icon: Link, title: "Bring a link, not a file.", text: "Add a public audio URL, a title, and an artist. We only store the link and details — never download or host your audio." }, { icon: Users, title: "A library built together.", text: "Create an account to share tracks. Everyone can discover and listen, with or without an account. You can remove your own tracks anytime." }, { icon: Headphones, title: "Straight from the source.", text: "Your browser plays each track directly from its original address. Audio availability and playback depend on the source. Each new start counts as a play." }].map((item) => <div key={item.title} className="flex gap-3.5"><div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eaf0df]"><item.icon size={17} strokeWidth={1.7} /></div><div><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1.5 text-xs leading-[1.8] text-muted">{item.text}</p></div></div>)}</div><button onClick={() => setDialog(null)} className={`${primaryButton} mt-7 w-full`}>Sounds good<ArrowRight size={14} /></button></Modal>}
    {deleting && <Modal title="Remove this track?" description="This removes the link from the shared library, not the original audio file. This can't be undone." onClose={() => { if (!deleteBusy) setDeleting(null); }}><div className="mb-6 flex items-center gap-3 rounded-xl bg-[#eff2e9] p-3"><AlbumArt seed={deleting.title} className="h-11 w-11" /><div className="min-w-0"><p className="truncate text-sm font-semibold">{deleting.title}</p><p className="mt-1 truncate text-xs text-muted">{deleting.artist}</p></div></div>{deleteError && <p role="alert" className="mb-4 text-xs text-red-600">{deleteError}</p>}<div className="flex gap-3"><button disabled={deleteBusy} onClick={() => setDeleting(null)} className="flex-1 rounded-lg border border-line py-3 text-xs font-medium">Keep it</button><button disabled={deleteBusy || !session} onClick={() => void confirmDelete()} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#a94b3e] py-3 text-xs font-medium text-white transition hover:bg-[#923c30] disabled:opacity-40">{deleteBusy ? <LoaderCircle size={15} className="animate-spin" /> : <><Trash2 size={14} />Remove track</>}</button></div></Modal>}
  </div>;
}
