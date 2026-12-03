import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage, notificationTypes, typeLabel } from "./api";
import type { Inbox, User } from "./api";
import AuthPanel from "./AuthPanel";
import Composer from "./Composer";
import { Icon, Logo } from "./Icon";
import NotificationRow from "./NotificationRow";

type ReadFilter = "all" | "unread" | "read";
type Toast = { message: string; error?: boolean };
const PAGE_SIZE = 6;

function storedToken() {
  try { return sessionStorage.getItem("folio-token"); } catch { return null; }
}

function saveToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem("folio-token", token);
    else sessionStorage.removeItem("folio-token");
  } catch { return; }
}

export default function App() {
  const [token, setToken] = useState<string | null>(storedToken);
  const [user, setUser] = useState<User | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [customFilter, setCustomFilter] = useState(false);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [resource, setResource] = useState<{ key: string; data: Inbox | null; error: string }>({ key: "", data: null, error: "" });
  const [knownTypes, setKnownTypes] = useState<string[]>(notificationTypes);
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [allBusy, setAllBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [sessionRetry, setSessionRetry] = useState(0);
  const inboxRef = useRef<HTMLElement>(null);
  const queryKey = `${token}:${readFilter}:${typeFilter}:${page}:${refresh}`;
  const inbox = resource.data;
  const loading = resource.key !== queryKey;
  const unreadCount = user ? inbox?.unread_count || 0 : 0;
  const pageCount = Math.max(1, Math.ceil((inbox?.total || 0) / PAGE_SIZE));

  const clearSession = useCallback(() => {
    saveToken(null);
    setToken(null);
    setUser(null);
    setResource({ key: "", data: null, error: "" });
    setReadFilter("all");
    setTypeFilter("");
    setCustomFilter(false);
    setPage(1);
    setKnownTypes(notificationTypes);
  }, []);

  const handleError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) clearSession();
    setToast({ message: errorMessage(error), error: true });
  }, [clearSession]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    api<User>("/auth/me", token, { signal: controller.signal }).then((user) => {
      setUser(user);
      setSessionError("");
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) handleError(error);
      else setSessionError(errorMessage(error));
    });
    return () => controller.abort();
  }, [token, handleError, sessionRetry]);

  useEffect(() => {
    if (!token || !user) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
    if (readFilter !== "all") params.set("read", String(readFilter === "read"));
    if (typeFilter) params.set("type", typeFilter);
    api<Inbox>(`/notifications?${params}`, token, { signal: controller.signal }).then((data) => {
      const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
      if (page > lastPage) setPage(lastPage);
      setResource({ key: queryKey, data, error: "" });
      setKnownTypes((types) => [...new Set([...types, ...data.items.map((item) => item.type)])]);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setResource((previous) => ({ ...previous, key: queryKey, error: errorMessage(error) }));
      if (error instanceof ApiError && error.status === 401) handleError(error);
    });
    return () => controller.abort();
  }, [token, user, readFilter, typeFilter, page, queryKey, handleError]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (!token || !user) return;
    const interval = window.setInterval(() => setRefresh((value) => value + 1), 60_000);
    function onFocus() { setRefresh((value) => value + 1); }
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", onFocus); };
  }, [token, user]);

  function login(nextToken: string, nextUser: User) {
    saveToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setSessionError("");
    setToast({ message: `Welcome, ${nextUser.username}. Make yourself at home.` });
  }

  async function logout() {
    setSigningOut(true);
    try {
      await api("/auth/logout", token, { method: "POST" });
      clearSession();
      setToast({ message: "You’re signed out. See you soon." });
    } catch (error) { handleError(error); }
    finally { setSigningOut(false); }
  }

  function selectRead(filter: ReadFilter) {
    setReadFilter(filter);
    setPage(1);
    setMenuOpen(false);
  }

  function focusInbox(filter: ReadFilter = "all") {
    selectRead(filter);
    inboxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!user) document.getElementById("username")?.focus();
  }

  async function mutate(id: number, method: "PATCH" | "DELETE", read?: boolean) {
    setBusyIds((previous) => new Set(previous).add(id));
    try {
      await api(`/notifications/${id}`, token, { method, ...(method === "PATCH" ? { body: JSON.stringify({ read }) } : {}) });
      setRefresh((value) => value + 1);
      if (method === "DELETE") setToast({ message: "Notification deleted. A little less clutter." });
    } catch (error) { handleError(error); }
    finally { setBusyIds((previous) => { const next = new Set(previous); next.delete(id); return next; }); }
  }

  async function readAll() {
    setAllBusy(true);
    try {
      const result = await api<{ updated: number }>("/notifications/read-all", token, { method: "POST" });
      setRefresh((value) => value + 1);
      setToast({ message: result.updated ? `${result.updated} ${result.updated === 1 ? "notification" : "notifications"} marked as read. You’re all caught up.` : "You’re already all caught up." });
    } catch (error) { handleError(error); }
    finally { setAllBusy(false); }
  }

  function created(message: string) {
    setRefresh((value) => value + 1);
    setToast({ message });
  }

  const today = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  return (
    <div className="min-h-screen">
      {menuOpen && <button className="fixed inset-0 z-30 bg-ink/25 backdrop-blur-sm lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-58 flex-col border-r border-line bg-[#fcfcf9] px-5 py-7 transition-transform lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <a href="/" className="ml-3 flex w-fit items-center gap-2.5 rounded-lg" aria-label="folio home"><Logo className="size-8.5 text-ink" /><span className="text-[29px] font-semibold tracking-[-1.5px]">folio<span className="text-[#a2b483]">.</span></span></a>
        <div className="mt-11 flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#f0f2e9] text-[11px] font-semibold text-leaf">{user ? user.username.slice(0, 2).toUpperCase() : "P"}</span><div className="min-w-0"><div className="truncate text-[11px] font-semibold">{user ? `${user.username}’s workspace` : "Personal workspace"}</div><div className="mt-0.5 text-[9px] text-muted">A space of your own</div></div><Icon name="lock" className="ml-auto size-3.5 shrink-0 text-[#a0aa95]" /></div>
        <p className="mt-8 mb-3 pl-3 text-[9px] font-semibold tracking-[1.6px] text-[#a0a696]">YOUR SPACE</p>
        <nav className="space-y-1.5" aria-label="Main navigation">
          <button onClick={() => focusInbox("all")} className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium transition-colors ${readFilter !== "unread" ? "bg-[#eaf0df] text-leaf" : "text-[#7d8876] hover:bg-[#f0f3ea]"}`}><Icon name="inbox" className="size-4.5" />Inbox{user && <span className="ml-auto size-1.5 rounded-full bg-leaf" />}</button>
          <button onClick={() => focusInbox("unread")} className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium transition-colors ${readFilter === "unread" ? "bg-[#eaf0df] text-leaf" : "text-[#7d8876] hover:bg-[#f0f3ea]"}`}><Icon name="mail" className="size-4.5" />Unread<span className="ml-auto flex min-w-5 items-center justify-center rounded-md bg-[#edf0e6] px-1.5 py-0.5 text-[9px] font-semibold">{unreadCount}</span></button>
          {user?.is_admin && <button onClick={() => { document.getElementById("broadcast")?.scrollIntoView({ behavior: "smooth" }); setMenuOpen(false); }} className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-xs font-medium text-[#7d8876] hover:bg-[#f0f3ea]"><Icon name="megaphone" className="size-4.5" />Broadcast<span className="ml-auto rounded bg-[#f4eedc] px-1.5 py-0.5 text-[8px] text-[#a08651]">ADMIN</span></button>}
        </nav>
        <div className="mt-auto pt-12">
          <div className="relative overflow-hidden rounded-xl bg-[#eef1e5] px-4 pt-5 pb-4"><Icon name="leaf" className="mb-4 size-7 text-[#7d9563]" /><div className="absolute -top-4 -right-4 size-22 rounded-full border border-[#d7dec9]" /><div className="absolute top-0 right-0 size-14 rounded-full border border-[#d7dec9]" /><p className="text-[13px] leading-5 font-semibold">A calmer kind<br />of inbox.</p><p className="mt-2 text-[10px] leading-5 text-[#8d9780]">Less noise. More of<br />what matters to you.</p><div className="mt-4 h-px bg-[#dfe5d5]" /><p className="mt-3 flex items-center gap-1.5 text-[9px] text-[#7d8b6e]"><Icon name="sparkles" className="size-3" />A little clarity goes a long way</p></div>
          <div className="mt-6 flex items-center gap-2 px-2 text-[9px] text-muted"><span className="size-1.5 rounded-full bg-[#83a36a]" />All systems feeling good<Icon name="leaf" className="ml-auto size-3 text-[#9aab85]" /></div>
        </div>
      </aside>

      <div className="lg:ml-58">
        <header className="flex h-19 items-center justify-between gap-3 border-b border-line bg-[#fcfcf9]/80 px-5 sm:px-9 xl:px-11">
          <div className="flex items-center gap-3"><button onClick={() => setMenuOpen(true)} className="rounded-lg p-1 text-muted lg:hidden" aria-label="Open navigation"><Icon name="menu" /></button><div className="hidden items-center gap-2.5 text-[11px] sm:flex"><span className="text-muted">Workspace</span><Icon name="chevron" className="size-3 text-[#b3bbab]" /><span className="font-medium">Notifications</span></div><a href="/" className="flex items-center gap-2 text-xl font-semibold sm:hidden lg:hidden"><Logo className="size-7" />folio.</a></div>
          <div className="flex items-center gap-3 sm:gap-5"><button onClick={() => focusInbox("unread")} className="relative rounded-lg p-2 text-[#737f6b] hover:bg-[#edf1e5]" aria-label={`${unreadCount} unread notifications`}><Icon name="bell" className="size-4.5" />{unreadCount > 0 && <span className="absolute -top-0.5 -right-0.5 flex min-w-4.5 items-center justify-center rounded-full border-2 border-paper bg-leaf px-1 py-0.5 text-[8px] font-semibold text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}</button><span className="h-6 w-px bg-line" />{user ? <div className="flex items-center gap-3"><span className="hidden max-w-40 truncate text-[11px] font-medium sm:block">{user.username}{user.is_admin && <span className="ml-2 text-[8px] text-muted">ADMIN</span>}</span><span className="flex size-8 items-center justify-center rounded-full bg-[#e6edda] text-[10px] font-semibold text-leaf">{user.username.slice(0, 2).toUpperCase()}</span><button onClick={logout} disabled={signingOut} className="flex items-center gap-1.5 rounded-md p-1.5 text-[10px] text-muted hover:text-ink disabled:opacity-50" aria-label="Sign out"><Icon name="logout" className="size-4" /><span className="hidden xl:inline">{signingOut ? "Signing out…" : "Sign out"}</span></button></div> : <button onClick={() => document.getElementById("username")?.focus()} className="flex items-center gap-2 rounded-lg px-1 py-2 text-[11px] font-medium">Your personal space<Icon name="lock" className="size-3.5 text-muted" /></button>}</div>
        </header>

        <main className="mx-auto max-w-350 px-5 pt-9 pb-7 sm:px-9 sm:pt-11 xl:px-11">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
            <div><div className="mb-3 flex items-center gap-2 text-[9px] font-semibold tracking-[1.8px] text-[#8d9b7b]"><span className="size-1.5 rounded-full bg-[#94a976]" />YOUR DAILY DOSE OF CLARITY</div><h1 className="text-[35px] leading-tight font-semibold tracking-[-1.3px] sm:text-[38px]">Notifications<span className="text-[#9bab86]">.</span></h1><p className="mt-2.5 text-[12px] leading-5 text-muted">A little less noise. A little more in the know.</p></div>
            <div className="flex items-center gap-4"><span className="hidden items-center gap-2 text-[10px] text-[#939b89] xl:flex"><Icon name="calendar" className="size-3.5" />{today}</span>{user ? <button onClick={() => { document.getElementById("compose")?.scrollIntoView({ behavior: "smooth" }); document.getElementById("notification-message")?.focus({ preventScroll: true }); }} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-3 text-[11px] font-medium text-white transition-colors hover:bg-leaf"><Icon name="plus" className="size-3.5" />New notification</button> : <span className="flex items-center gap-1.5 rounded-full border border-[#dde5d2] bg-[#eef3e6] px-3 py-2 text-[10px] font-medium text-[#6e8454]"><Icon name="shield" className="size-3" />Private by design</span>}</div>
          </div>

          {!user ? <>
            {token ? <section className="flex min-h-125 flex-col items-center justify-center rounded-2xl border border-line bg-white px-6 text-center"><Icon name="inbox" className="size-10 text-leaf" /><h2 className="mt-5 text-lg font-medium">{sessionError ? "Let’s try that again." : "Opening your quiet corner…"}</h2><p className="mt-2 text-xs text-muted">{sessionError || "Getting your inbox ready."}</p>{sessionError && <div className="mt-5 flex gap-3"><button onClick={() => setSessionRetry((value) => value + 1)} className="rounded-lg bg-ink px-4 py-2 text-xs text-white">Try again</button><button onClick={clearSession} className="rounded-lg border border-line px-4 py-2 text-xs">Back to sign in</button></div>}</section> : <AuthPanel onLogin={login} />}
            <div className="mt-7 grid gap-6 rounded-xl px-2 py-3 sm:grid-cols-3">{([{ icon: "lock", title: "Just for you", text: "Your updates. Your private inbox." }, { icon: "checks", title: "A fresh start, in one click", text: "Catch up. Clear out. Carry on." }, { icon: "leaf", title: "Make room for what matters", text: "Simple filters. A little more focus." }] as const).map((feature) => <div key={feature.title} className="flex items-center gap-3.5"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-[#fcfcf9]"><Icon name={feature.icon} className="size-4 text-[#8c9c78]" /></span><div><h3 className="text-[11px] font-semibold">{feature.title}</h3><p className="mt-1.5 text-[10px] text-muted">{feature.text}</p></div></div>)}</div>
          </> : <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <section ref={inboxRef} className="scroll-mt-6 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_4px_30px_-20px_#24382d20]" aria-label="Your notification inbox">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-6"><div className="flex items-center gap-2.5"><h2 className="text-sm font-semibold">Your inbox</h2><span className="rounded-md bg-[#eff3e9] px-2 py-1 text-[9px] font-medium text-leaf">{unreadCount} unread</span></div><button onClick={readAll} disabled={allBusy || unreadCount === 0 || loading} className="flex items-center gap-1.5 rounded-md text-[10px] font-medium text-[#798b68] hover:text-ink disabled:opacity-40"><Icon name="checks" className="size-3.5" />{allBusy ? "Marking as read…" : "Mark all as read"}</button></div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 pt-3 sm:px-6">
                <div className="flex gap-5" aria-label="Filter by read state">{(["all", "unread", "read"] as const).map((filter) => <button key={filter} onClick={() => selectRead(filter)} aria-pressed={readFilter === filter} className={`border-b-2 pt-2 pb-3.5 text-[11px] font-medium transition-colors ${readFilter === filter ? "border-leaf text-leaf" : "border-transparent text-muted hover:text-ink"}`}>{filter === "all" ? "All notifications" : filter === "unread" ? "Unread" : "Read"}{filter === "unread" && unreadCount > 0 && <span className="ml-1.5 rounded bg-[#eff3e9] px-1.5 py-0.5 text-[8px] text-leaf">{unreadCount}</span>}</button>)}</div>
                <div className="relative mb-3"><label htmlFor="type-filter" className="sr-only">Filter by notification type</label><select id="type-filter" value={customFilter ? "__custom" : typeFilter} onChange={(event) => { setPage(1); if (event.target.value === "__custom") { setCustomFilter(true); setTypeFilter(""); } else { setCustomFilter(false); setTypeFilter(event.target.value); } }} className="h-8 max-w-38 appearance-none rounded-lg border border-line bg-white pl-3 pr-8 text-[10px] text-[#7a866f]"><option value="">All types</option>{knownTypes.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}<option value="__custom">Custom type…</option></select><Icon name="down" className="pointer-events-none absolute top-2.5 right-2.5 size-3 text-muted" /></div>
              </div>
              {customFilter && <div className="flex items-center gap-3 border-b border-line bg-paper/50 px-6 py-3"><label htmlFor="custom-filter" className="text-[10px] text-muted">Type</label><input id="custom-filter" maxLength={50} placeholder="Filter by an exact type…" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }} className="h-8 min-w-0 flex-1 rounded-md border border-line bg-white px-3 text-[11px]" /><button onClick={() => { setCustomFilter(false); setTypeFilter(""); setPage(1); }} aria-label="Clear custom type filter" className="rounded p-1 text-muted"><Icon name="close" className="size-3.5" /></button></div>}
              <div aria-busy={loading}>
                {loading ? <div className="space-y-0 motion-safe:animate-pulse" aria-label="Loading notifications">{[1, 2, 3].map((item) => <div key={item} className="flex gap-4 border-b border-line/70 p-6"><div className="size-10 rounded-xl bg-paper" /><div className="flex-1"><div className="h-3 w-20 rounded bg-paper" /><div className="mt-4 h-3 w-4/5 rounded bg-paper" /><div className="mt-3 h-2.5 w-2/3 rounded bg-paper" /><div className="mt-4 h-2 w-20 rounded bg-paper" /></div></div>)}</div> : resource.error ? <div role="alert" className="flex min-h-80 flex-col items-center justify-center p-8 text-center"><Icon name="warning" className="size-8 text-[#a3843d]" /><h3 className="mt-4 text-sm font-medium">Your inbox needs a moment.</h3><p className="mt-2 max-w-70 text-xs leading-5 text-muted">{resource.error}</p><button onClick={() => setRefresh((value) => value + 1)} className="mt-5 flex items-center gap-2 rounded-lg border border-line px-4 py-2 text-xs"><Icon name="refresh" className="size-3.5" />Try again</button></div> : inbox?.items.length ? <div>{inbox.items.map((item) => <NotificationRow key={item.id} item={item} busy={busyIds.has(item.id) || allBusy} onToggle={() => mutate(item.id, "PATCH", !item.read)} onDelete={() => mutate(item.id, "DELETE")} />)}</div> : <div className="flex min-h-96 flex-col items-center justify-center px-6 py-12 text-center"><div className="relative mb-6"><div className="flex size-23 items-center justify-center rounded-[28px] bg-[#eef2e5]"><Icon name={readFilter === "unread" ? "checks" : "inbox"} className="size-10 text-[#8b9f70]" /></div><Icon name="sparkles" className="absolute -top-2 -right-3 size-5 text-[#a8ba8a]" /><span className="absolute -bottom-1 -left-3 size-2 rounded-full bg-[#c4d1af]" /></div><h3 className="text-lg font-semibold tracking-[-0.5px]">{readFilter === "unread" && !typeFilter ? "A clean slate. Feels good, doesn’t it?" : readFilter !== "all" || typeFilter ? "Nothing here, for now." : "A little space for what’s next."}</h3><p className="mt-2 max-w-65 text-xs leading-6 text-muted">{readFilter !== "all" || typeFilter ? "No notifications match these filters. Try a different view of your inbox." : "Your inbox is ready. Add your first notification and make yourself at home."}</p>{readFilter !== "all" || typeFilter ? <button onClick={() => { selectRead("all"); setTypeFilter(""); setCustomFilter(false); }} className="mt-5 flex items-center gap-2 rounded-md text-[11px] font-medium text-leaf">View all notifications<Icon name="arrow" className="size-3.5" /></button> : <button onClick={() => document.getElementById("notification-message")?.focus()} className="mt-5 flex items-center gap-2 rounded-lg border border-[#dce5d0] bg-[#f6f9f0] px-4 py-2.5 text-[11px] font-medium text-leaf"><Icon name="plus" className="size-3.5" />Add your first notification</button>}</div>}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line bg-[#fcfdf9] px-5 py-4 sm:px-6"><span className="text-[10px] text-muted">{!inbox?.total ? "0 notifications" : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, inbox.total)} of ${inbox.total} notifications`}</span><div className="flex items-center gap-3"><button onClick={() => setPage((page) => page - 1)} disabled={page <= 1 || loading} aria-label="Previous page" className="flex size-7 items-center justify-center rounded-md border border-line bg-white text-[#79866f] hover:bg-paper disabled:opacity-35"><Icon name="chevron" className="size-3 rotate-180" /></button><span className="text-[10px] text-[#7d8872]">{page} <span className="text-[#a9b09e]">/ {pageCount}</span></span><button onClick={() => setPage((page) => page + 1)} disabled={page >= pageCount || loading} aria-label="Next page" className="flex size-7 items-center justify-center rounded-md border border-line bg-white text-[#79866f] hover:bg-paper disabled:opacity-35"><Icon name="chevron" className="size-3" /></button></div></div>
            </section>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-1">
              <Composer token={token!} onSuccess={created} onError={(error) => { if (error instanceof ApiError && error.status === 401) handleError(error); }} />
              {user.is_admin && <Composer token={token!} broadcast onSuccess={created} onError={(error) => { if (error instanceof ApiError && error.status === 401) handleError(error); }} />}
              <div className="relative overflow-hidden rounded-2xl border border-[#e0e7d5] bg-[#edf2e4] p-6"><Icon name="leaf" className="mb-4 size-6 text-[#78935f]" /><h3 className="text-sm font-semibold">Your attention is a good thing.<br />Spend it well.</h3><p className="mt-2 text-[11px] leading-6 text-[#879577]">Read what matters. Let the rest go.<br />Your inbox, your pace.</p><div className="absolute -right-6 -bottom-9 size-32 rounded-full border border-[#d8e2cb]" /><div className="absolute -right-1 -bottom-4 size-22 rounded-full border border-[#d8e2cb]" /></div>
              <p className="flex items-center justify-center gap-1.5 text-[10px] text-[#98a18c] md:col-span-2 xl:col-span-1"><Icon name="shield" className="size-3.5" />A private inbox. A peaceful mind.</p>
            </div>
          </div>}

          <footer className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5 text-[9px] text-[#a2aa98]"><span>Less noise. More life.</span><span className="flex items-center gap-1.5">Made with a little intention.<Icon name="leaf" className="size-3" /><span className="ml-2 font-semibold tracking-[-0.5px] text-[#89967a]">folio.</span></span></footer>
        </main>
      </div>
      {toast && <div role={toast.error ? "alert" : "status"} className={`fixed right-5 bottom-5 left-5 z-50 flex items-start gap-3 rounded-xl border bg-white px-4 py-4 shadow-[0_8px_40px_#24382d20] sm:left-auto sm:max-w-100 ${toast.error ? "border-red-100" : "border-[#dce7d0]"}`}><span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${toast.error ? "bg-red-50 text-red-600" : "bg-[#edf3e5] text-leaf"}`}><Icon name={toast.error ? "warning" : "check"} className="size-3.5" /></span><p className="mt-0.5 text-xs leading-5">{toast.message}</p><button onClick={() => setToast(null)} aria-label="Dismiss message" className="ml-2 rounded p-0.5 text-muted hover:text-ink"><Icon name="close" className="size-3.5" /></button></div>}
    </div>
  );
}
