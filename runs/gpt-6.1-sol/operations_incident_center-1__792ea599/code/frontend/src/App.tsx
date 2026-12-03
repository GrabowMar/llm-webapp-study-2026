import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, BellRing, BookOpen, Check,
  CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleDot,
  Clock3, Globe2, LayoutDashboard, ListFilter, LockKeyhole,
  LogIn, LogOut, Menu, MessageSquare, Plus, Radio, RefreshCw, Search,
  ShieldCheck, Sparkles, Timer, TriangleAlert, Users, X,
} from "lucide-react";
import { api, ApiError, dateTime, getSession, saveSession, severities, statuses, timeAgo, useApi } from "./api";
import type { Incident, IncidentList, Session, Severity, Stats, Status, TimelineEvent } from "./api";
import { Button, ErrorBanner, Field, inputClass, Loading, Modal, SeverityBadge, StatusBadge } from "./components";

function useNavigation() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const change = () => setPath(window.location.pathname);
    window.addEventListener("popstate", change);
    return () => window.removeEventListener("popstate", change);
  }, []);
  const navigate = useCallback((next: string) => {
    window.history.pushState({}, "", next);
    setPath(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  return { path, navigate };
}

function Logo({ compact = false }: { compact?: boolean }) {
  return <div className="flex items-center gap-2.5"><span className="flex size-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-[0_4px_9px_#6d4bd324]"><Activity size={23} strokeWidth={2.3} /></span>{!compact && <span className="text-[26px] font-semibold tracking-[-1.3px] text-[#2d273e]">signal<span className="text-brand-500">.</span></span>}</div>;
}

export default function App() {
  const { path, navigate } = useNavigation();
  const [session, setSession] = useState<Session | null>(getSession);
  const [auth, setAuth] = useState<"login" | "register" | null>(null);
  const [afterAuth, setAfterAuth] = useState<"create" | "incidents" | null>(null);
  const [create, setCreate] = useState(false);
  const [guide, setGuide] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const stats = useApi<Stats>("/public/stats", refresh);
  const health = useApi<{ status: string }>("/health", refresh);
  const isIncidents = path.startsWith("/incidents");
  const isPublic = path === "/status";
  const incidentId = /^\/incidents\/(\d+)\/?$/.exec(path)?.[1];
  const refreshData = useCallback(() => { setRefresh((value) => value + 1); setLastUpdated(new Date()); }, []);
  const closeAuth = useCallback(() => setAuth(null), []);
  const closeCreate = useCallback(() => setCreate(false), []);
  const closeGuide = useCallback(() => setGuide(false), []);

  useEffect(() => {
    const interval = window.setInterval(refreshData, 30000);
    return () => clearInterval(interval);
  }, [refreshData]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const expired = () => {
      saveSession(null); setSession(null); setToast("Your session expired. Please sign in again.");
    };
    const synced = () => setSession(getSession());
    window.addEventListener("session-expired", expired);
    window.addEventListener("storage", synced);
    return () => { window.removeEventListener("session-expired", expired); window.removeEventListener("storage", synced); };
  }, []);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    api<{ username: string }>("/auth/me", { signal: controller.signal }).catch((err) => {
      if (err instanceof ApiError && err.status === 401) { saveSession(null); setSession(null); }
    });
    return () => controller.abort();
  }, [session]);

  const openIncident = () => {
    if (session) setCreate(true);
    else { setAfterAuth("create"); setAuth("login"); }
  };

  const go = (route: string) => { navigate(route); setMobileMenu(false); };
  const signedIn = (value: Session) => {
    saveSession(value); setSession(value); setAuth(null); refreshData();
    if (afterAuth === "create") setCreate(true);
    else if (afterAuth === "incidents") navigate("/incidents");
    setAfterAuth(null);
    setToast(`Welcome to Signal, ${value.username}.`);
  };
  const signOut = async () => {
    try { await api("/auth/logout", { method: "POST" }); }
    catch { setToast("Signed out on this device."); }
    finally { saveSession(null); setSession(null); navigate("/"); }
  };

  const sidebar = <>
    <button onClick={() => go("/")} aria-label="Signal home" className="mx-7 mt-8 self-start"><Logo /></button>
    <div className="mx-7 mt-8 mb-5 flex items-center justify-between rounded-lg border border-[#ecebf2] bg-[#fafafd] px-3 py-2.5"><div className="flex items-center gap-2.5"><span className="flex size-6 items-center justify-center rounded-md bg-brand-100 text-brand-600"><Users size={13} /></span><span className="text-[11px] font-medium text-[#5c596b]">Operations workspace</span></div><span className="size-1.5 rounded-full bg-emerald-400" /></div>
    <div className="px-7 pt-3 pb-2 text-[9px] font-semibold tracking-[1.6px] text-[#a3a0b0]">WORKSPACE</div>
    <nav className="space-y-1 px-4" aria-label="Main navigation">
      <NavButton active={!isIncidents && !isPublic} icon={<LayoutDashboard size={17} />} onClick={() => go("/")}>Overview</NavButton>
      <NavButton active={isIncidents} icon={<BellRing size={17} />} onClick={() => go("/incidents")} badge={stats.data?.open_total}>Incidents</NavButton>
    </nav>
    <div className="px-7 pt-8 pb-2 text-[9px] font-semibold tracking-[1.6px] text-[#a3a0b0]">RESOURCES</div>
    <nav className="space-y-1 px-4" aria-label="Resources">
      <NavButton active={isPublic} icon={<Globe2 size={17} />} onClick={() => go("/status")} trailing={<ArrowUpRight size={13} />}>Public status</NavButton>
      <NavButton icon={<BookOpen size={17} />} onClick={() => { setGuide(true); setMobileMenu(false); }}>Response guide</NavButton>
    </nav>
    <div className="flex-1" />
    <div className="relative mx-5 mt-12 overflow-hidden rounded-xl border border-[#e8e2f7] bg-gradient-to-br from-[#f5f1ff] to-[#faf8ff] p-4"><div className="absolute -top-4 -right-4 size-20 rounded-full border-[12px] border-[#e9e1ff]/50" /><span className="relative flex size-7 items-center justify-center rounded-lg border border-[#e1d8fa] bg-white text-brand-500"><Sparkles size={15} /></span><p className="relative mt-3 text-[11px] font-semibold text-[#514068]">A little calm. A lot of clarity.</p><p className="mt-1.5 text-[10px] leading-[1.7] text-[#9688ac]">One place to coordinate, resolve,<br />and keep your team in sync.</p><button onClick={openIncident} className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-brand-600">Open an incident <ArrowRight size={12} /></button></div>
    <div className="mx-5 mt-5 mb-5 border-t border-[#eeedf3] pt-4">{session ? <div className="flex items-center gap-2.5"><Avatar username={session.username} /><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-medium">{session.username}</p><p className="mt-0.5 text-[9px] text-[#a0a0af]">Team member</p></div><button onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded-lg p-2 text-[#93909f] hover:bg-brand-50 hover:text-brand-600"><LogOut size={15} /></button></div> : <button onClick={() => { setAfterAuth(null); setAuth("login"); }} className="flex w-full items-center gap-2.5 text-left"><span className="flex size-8 items-center justify-center rounded-lg border border-[#e9e6f0] bg-[#faf9fc] text-[#8c829e]"><LogIn size={15} /></span><span><span className="block text-[11px] font-medium text-[#615a71]">Sign in to your team</span><span className="mt-0.5 block text-[9px] text-[#a4a0af]">Your workspace is ready</span></span><ChevronRight size={13} className="ml-auto text-[#a4a0af]" /></button>}</div>
  </>;

  return <div className="min-h-screen">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col border-r border-[#e9eaf0] bg-white lg:flex">{sidebar}</aside>
    {mobileMenu && <div className="fixed inset-0 z-40 bg-[#211b32]/30 backdrop-blur-sm lg:hidden" onClick={() => setMobileMenu(false)}><aside className="flex h-full w-[260px] flex-col bg-white" onClick={(event) => event.stopPropagation()}>{sidebar}</aside><button aria-label="Close menu" onClick={() => setMobileMenu(false)} className="absolute top-5 left-[276px] rounded-lg bg-white p-2"><X size={18} /></button></div>}
    <div className="lg:pl-[228px]">
      <header className="flex h-[72px] items-center justify-between gap-4 border-b border-[#e9eaf0] bg-white px-5 sm:px-8 xl:px-10"><div className="flex items-center gap-3"><button onClick={() => setMobileMenu(true)} aria-label="Open menu" className="rounded-md p-1 text-[#8c899b] lg:hidden"><Menu size={20} /></button><span className="hidden text-[11px] text-[#a5a3b0] sm:block">Workspace</span><ChevronRight size={12} className="hidden text-[#c7c5ce] sm:block" /><span className="text-[11px] font-medium text-[#625f72]">{isIncidents ? "Incidents" : isPublic ? "Public status" : "Overview"}</span>{incidentId && <><ChevronRight size={12} className="text-[#c7c5ce]" /><span className="text-[11px] text-[#8b879b]">INC-{incidentId.padStart(3, "0")}</span></>}</div><div className="flex items-center gap-4 sm:gap-6"><div className="hidden items-center gap-2 text-[10px] text-[#94919f] sm:flex"><span className={`relative flex size-1.5 rounded-full ${health.data ? "bg-emerald-400" : "bg-amber-400"}`} />{health.data ? "Live updates" : "Connecting"}</div><span className="hidden h-4 w-px bg-[#eae8ef] sm:block" />{session ? <button onClick={() => go("/incidents")} className="flex items-center gap-2"><Avatar username={session.username} small /><span className="max-w-32 truncate text-[11px] font-medium text-[#696477]">{session.username}</span></button> : <button onClick={() => { setAfterAuth(null); setAuth("login"); }} className="flex items-center gap-2 text-[11px] font-medium text-[#6c657b]"><Users size={15} /><span>Team sign in</span><ArrowUpRight size={12} /></button>}</div></header>
      <main className="mx-auto max-w-[1440px] px-5 pt-8 pb-8 sm:px-8 xl:px-10 xl:pt-9">
        {isIncidents ? session ? incidentId ? <IncidentDetail key={incidentId} id={Number(incidentId)} refresh={refresh} onRefresh={refreshData} navigate={navigate} onToast={setToast} /> : <IncidentsPage refresh={refresh} navigate={navigate} openIncident={openIncident} /> : <LockedWorkspace onSignIn={() => { setAfterAuth("incidents"); setAuth("login"); }} onRegister={() => { setAfterAuth("incidents"); setAuth("register"); }} /> : (path === "/" || isPublic) ? <Overview stats={stats.data} error={stats.error} loading={stats.loading} isPublic={isPublic} session={session} refresh={refresh} navigate={navigate} openIncident={openIncident} onRefresh={refreshData} lastUpdated={lastUpdated} onGuide={() => setGuide(true)} /> : <div className="rounded-xl border border-[#e8e8f0] bg-white p-12 text-center"><h1 className="text-xl font-semibold">Page not found</h1><p className="mt-3 text-sm text-[#9793a5]">Let's get you back to your workspace.</p><Button onClick={() => navigate("/")} className="mt-5">Back to overview</Button></div>}
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e7ee] pt-5 text-[10px] text-[#a5a3b2]"><div className="flex items-center gap-2"><Activity size={12} className="text-[#a498c1]" />A clearer signal. A calmer response.</div><div className="flex items-center gap-1.5"><ShieldCheck size={12} />{isPublic || !session ? "Public data. Team details stay private." : "A shared workspace for your operations team."}</div></footer>
      </main>
    </div>
    {auth && <AuthModal mode={auth} setMode={setAuth} onClose={closeAuth} onSuccess={signedIn} />}
    {create && session && <IncidentForm username={session.username} onClose={closeCreate} onSuccess={(incident) => { setCreate(false); refreshData(); navigate(`/incidents/${incident.id}`); setToast("Incident opened. Your team is in the loop."); }} />}
    {guide && <GuideModal onClose={closeGuide} />}
    {toast && <div role="status" className="fixed right-5 bottom-5 z-[60] flex max-w-[calc(100vw-40px)] items-center gap-3 rounded-xl border border-[#e6e0f2] bg-white px-5 py-4 text-[12px] text-[#615370] shadow-xl"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Check size={13} /></span>{toast}<button onClick={() => setToast(null)} aria-label="Dismiss notification" className="ml-3 text-[#a49caf]"><X size={13} /></button></div>}
  </div>;
}

function NavButton({ active = false, icon, children, onClick, badge, trailing }: { active?: boolean; icon: ReactNode; children: ReactNode; onClick: () => void; badge?: number; trailing?: ReactNode }) {
  return <button onClick={onClick} aria-current={active ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[11px] font-medium transition ${active ? "bg-brand-50 text-brand-600" : "text-[#8b879a] hover:bg-[#f8f7fb] hover:text-[#5e5476]"}`}><span>{icon}</span>{children}{badge !== undefined && <span className={`ml-auto flex h-4 min-w-5 items-center justify-center rounded px-1 text-[9px] ${active ? "bg-brand-100 text-brand-600" : "bg-[#f1eff6] text-[#9690a6]"}`}>{badge}</span>}{trailing && <span className="ml-auto opacity-60">{trailing}</span>}</button>;
}

function Avatar({ username, small = false }: { username: string; small?: boolean }) {
  return <span className={`flex shrink-0 items-center justify-center rounded-full border border-[#e5dcfa] bg-[#f1ebff] font-semibold uppercase text-[#8a69bb] ${small ? "size-7 text-[9px]" : "size-8 text-[10px]"}`}>{username.slice(0, 2)}</span>;
}

function PageHeading({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: ReactNode }) {
  return <div className="mb-7 flex flex-wrap items-center justify-between gap-5"><div><div className="mb-2 flex items-center gap-2 text-[9px] font-medium uppercase tracking-[1.7px] text-[#a09baa]"><span className="h-px w-4 bg-brand-400" />{eyebrow}</div><h1 className="text-[27px] font-semibold tracking-[-1px] text-[#2c2b3c] sm:text-[29px]">{title}</h1><p className="mt-2 text-[12px] leading-relaxed text-[#93909f]">{description}</p></div>{children}</div>;
}

function Overview({ stats, error, loading, isPublic, session, refresh, navigate, openIncident, onRefresh, lastUpdated, onGuide }: { stats: Stats | null; error: string | null; loading: boolean; isPublic: boolean; session: Session | null; refresh: number; navigate: (path: string) => void; openIncident: () => void; onRefresh: () => void; lastUpdated: Date; onGuide: () => void }) {
  const allClear = stats?.open_total === 0;
  return <>
    <PageHeading eyebrow={isPublic ? "Transparency, without the noise" : "Your response, in focus"} title={isPublic ? "Public status" : "Incident overview"} description={isPublic ? "A live snapshot of incident activity. Aggregate figures only, always." : "Stay on top of what's happening. Keep your team moving forward."}><div className="flex items-center gap-3"><Button variant="secondary" onClick={() => navigate(isPublic ? "/" : "/status")}><Globe2 size={14} />{isPublic ? "Workspace overview" : "Public status"}<ArrowUpRight size={12} /></Button>{!isPublic && <Button onClick={openIncident}><Plus size={15} />Open incident</Button>}</div></PageHeading>
    <ErrorBanner message={error} />
    <div className={`relative mb-6 flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-xl border px-5 py-5 ${allClear ? "border-[#dcebe5] bg-[#f0f8f4]" : stats ? "border-[#ebe2fa] bg-[#f3effb]" : "border-[#e8e6f0] bg-[#f5f4f9]"}`}><div className="flex items-center gap-4"><span className={`flex size-10 shrink-0 items-center justify-center rounded-full border bg-white/75 ${allClear ? "border-[#d5e8df] text-[#58a585]" : "border-[#e4dbf4] text-brand-500"}`}>{allClear ? <CheckCheck size={21} /> : <Radio size={21} />}</span><div><p className={`text-[13px] font-semibold ${allClear ? "text-[#3e6d58]" : "text-[#66527c]"}`}>{stats ? allClear ? "All clear. You're in good shape." : `${stats.open_total} open incident${stats.open_total === 1 ? "" : "s"}. Every update counts.` : "Getting a pulse on your operations."}</p><p className={`mt-1.5 text-[11px] ${allClear ? "text-[#85a291]" : "text-[#a293b6]"}`}>{allClear ? "No open incidents right now. A quiet moment to stay prepared." : stats ? "Stay connected, coordinate your response, and work toward resolution." : "Connecting to the incident center for the latest figures."}</p></div></div><span className={`flex items-center gap-1.5 rounded-full border bg-white/70 px-2.5 py-1.5 text-[9px] font-medium ${allClear ? "border-[#dcebe3] text-[#6b9b80]" : "border-[#e4dcf0] text-[#8b73a5]"}`}><span className={`size-1.5 rounded-full ${allClear ? "bg-[#69af8b]" : "bg-brand-500"}`} />{stats ? allClear ? "No active incidents" : "Response in progress" : "Awaiting data"}</span></div>
    <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:gap-5">
      <MetricCard label="Open incidents" value={stats?.open_total} icon={<CircleDot size={17} />} iconColor="bg-brand-50 text-brand-500" detail="Currently being worked on" tag="Right now" />
      <MetricCard label="Past resolution target" value={stats?.sla_breached_open} icon={<Timer size={17} />} iconColor="bg-[#fff4ed] text-[#d79a68]" detail="Open incidents beyond their SLA" tag="Needs attention" />
      <MetricCard label="Resolved incidents" value={stats?.resolved_last_30_days} icon={<CircleCheck size={17} />} iconColor="bg-[#edf7f2] text-[#67a58a]" detail="Closed by your operations team" tag="Last 30 days" />
    </div>
    <div className="mb-6 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
      <section className="overflow-hidden rounded-xl border border-[#e6e7ee] bg-white shadow-[0_2px_3px_#29204002]"><div className="flex items-center justify-between gap-3 border-b border-[#eff0f5] px-5 py-5"><div><h2 className="text-[13px] font-semibold text-[#484253]">Open incidents by severity</h2><p className="mt-1.5 text-[10px] text-[#a2a0ad]">A quick look at the impact across your workspace.</p></div><span className="rounded-md border border-[#eeedf3] bg-[#fcfcfe] px-2 py-1 text-[9px] text-[#9d98aa]">Live snapshot</span></div><div className="grid grid-cols-2 gap-x-6 gap-y-7 px-5 py-6 sm:grid-cols-4 sm:gap-x-4"><>{severities.map((severity) => <div key={severity.value} className="group"><div className="flex items-center gap-1.5"><span className={`size-1.5 rounded-full ${severity.dot}`} /><span className="text-[9px] font-semibold uppercase tracking-[0.5px] text-[#91899b]">{severity.value}</span></div><p className="mt-4 text-[31px] font-semibold leading-none tracking-[-1px] text-[#45404f]">{stats ? stats.open_by_severity[severity.value] : <span className="text-[#d5d1de]">—</span>}</p><p className="mt-2 text-[11px] text-[#928b9b]">{severity.label}</p><div className="mt-5 h-1 rounded-full bg-[#f2f1f6]"><div className={`h-1 rounded-full ${severity.bar} transition-all duration-700`} style={{ width: stats && stats.open_total ? `${Math.max(5, (stats.open_by_severity[severity.value] / stats.open_total) * 100)}%` : "0%" }} /></div></div>)}</></div><div className="flex items-center gap-2 border-t border-[#eff0f5] bg-[#fdfdff] px-5 py-3 text-[10px] text-[#a5a0af]"><CircleDot size={12} />{stats ? `${stats.open_total} open incident${stats.open_total === 1 ? "" : "s"} across all severity levels` : "Counts update automatically every 30 seconds"}</div></section>
      <section className="rounded-xl border border-[#e6e7ee] bg-white shadow-[0_2px_3px_#29204002]"><div className="flex items-start justify-between px-5 pt-5"><div><h2 className="text-[13px] font-semibold text-[#484253]">Resolution targets</h2><p className="mt-1.5 text-[10px] text-[#a2a0ad]">The right response, in the right time.</p></div><Clock3 size={15} className="mt-0.5 text-[#b8afc9]" /></div><div className="px-5 pt-4 pb-3">{severities.map((severity, index) => <div key={severity.value} className={`flex items-center justify-between py-3 ${index !== 3 ? "border-b border-[#f0eef5]" : ""}`}><div className="flex items-center gap-2.5"><span className={`size-1.5 rounded-full ${severity.dot}`} /><span className="text-[10px] font-medium uppercase text-[#8c839b]">{severity.value}</span><span className="text-[10px] text-[#aaa3b3]">{severity.label}</span></div><span className="flex items-center gap-1.5 text-[10px] font-medium text-[#6b607e]"><Clock3 size={11} className="text-[#b6adca]" />{severity.target}</span></div>)}</div></section>
    </div>
    {!isPublic && <>
      <section className="relative mb-6 overflow-hidden rounded-xl border border-[#e5dff0] bg-[#f1edf8] px-6 py-7 sm:px-7"><div className="relative z-10 max-w-[63%] sm:max-w-[65%]"><span className="mb-3 inline-flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[1.6px] text-[#a18cb9]"><Sparkles size={12} />READY WHEN IT MATTERS</span><h2 className="text-[20px] font-semibold leading-snug tracking-[-0.6px] text-[#58486f] sm:text-[22px]">Less noise.<br className="sm:hidden" /> More coordinated response.</h2><p className="mt-2 max-w-[430px] text-[11px] leading-[1.8] text-[#a093b3]">From the first alert to the final update, bring your team,<br className="hidden 2xl:block" /> your timeline, and your next steps together.</p><div className="mt-5 flex flex-wrap gap-2 sm:gap-3"><Button onClick={() => navigate("/incidents")} className="!border-[#d8cbe9] !bg-white !text-[#7a609b] !shadow-none hover:!bg-[#faf7ff]">Go to incidents <ArrowRight size={13} /></Button><button onClick={onGuide} className="flex items-center gap-1.5 px-1 text-[10px] font-medium text-[#a38ebc] hover:text-brand-600">Explore the response guide<ArrowUpRight size={11} /></button></div></div><ResponseIllustration /></section>
      {session && <RecentIncidents refresh={refresh} navigate={navigate} openIncident={openIncident} />}
    </>}
    {isPublic && <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e9e7ef] bg-white p-5"><div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-500"><ShieldCheck size={18} /></span><div><p className="text-[12px] font-medium text-[#62576f]">Transparent by design. Private by default.</p><p className="mt-1 text-[11px] text-[#a29aaa]">This page shares aggregate figures only. Incident details are visible to signed-in team members.</p></div></div><span className="rounded-full bg-[#f7f5fb] px-3 py-1.5 text-[10px] text-[#a494b5]">No sign-in required</span></div>}
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[9px] text-[#aaa5b5]"><div className="flex items-center gap-1.5"><RefreshCw size={11} className={loading ? "animate-spin" : ""} />Updated {lastUpdated.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })} <span className="mx-1 text-[#d4d0dc]">·</span> Refreshes every 30 seconds</div><button onClick={onRefresh} className="flex items-center gap-1.5 text-[#9a8eac] hover:text-brand-600">Refresh now <RefreshCw size={10} /></button></div>
  </>;
}

function MetricCard({ label, value, icon, iconColor, detail, tag }: { label: string; value?: number; icon: ReactNode; iconColor: string; detail: string; tag: string }) {
  return <section className="rounded-xl border border-[#e6e7ee] bg-white p-5 shadow-[0_2px_3px_#29204002]"><div className="flex items-center justify-between"><span className="text-[11px] font-medium text-[#96909f]">{label}</span><span className={`flex size-8 items-center justify-center rounded-lg ${iconColor}`}>{icon}</span></div><div className="mt-3 flex items-end justify-between gap-2"><span className="text-[38px] font-semibold leading-none tracking-[-1.5px] text-[#3e384b]">{value ?? <span className="text-[#d9d3e3]">—</span>}</span><span className="mb-1 rounded-md border border-[#efedf5] bg-[#faf9fd] px-2 py-1 text-[8px] text-[#a39aaf]">{tag}</span></div><p className="mt-4 text-[10px] text-[#aba5b3]">{detail}</p></section>;
}

function ResponseIllustration() {
  return <div className="pointer-events-none absolute inset-y-0 right-0 flex w-[37%] items-center justify-center overflow-hidden sm:w-[33%]" aria-hidden="true"><div className="absolute size-64 rounded-full border border-[#e0d6ed]/70" /><div className="absolute size-48 rounded-full border border-[#e0d6ed]/70" /><div className="absolute size-32 rounded-full border border-[#e0d6ed]/70" /><div className="absolute size-20 rounded-full bg-[#e6dcf2]/50" /><div className="relative -rotate-6 rounded-2xl border border-white bg-white/75 p-5 shadow-[0_10px_30px_#a897bf20] sm:p-7"><Activity size={49} strokeWidth={1.4} className="text-[#a78cbc]" /></div><div className="absolute top-[20%] left-[6%] flex size-8 rotate-[-8deg] items-center justify-center rounded-lg border border-white bg-[#fdfcff] text-[#b5a1cd] shadow-[0_4px_12px_#aa98bf14]"><MessageSquare size={15} /></div><div className="absolute top-[23%] right-[18%] flex size-7 rotate-12 items-center justify-center rounded-full border border-white bg-[#e8f4ed] text-[#97b7a4]"><Check size={14} /></div><div className="absolute bottom-[19%] right-[14%] flex size-9 rotate-[8deg] items-center justify-center rounded-xl border border-white bg-[#fcfbff] text-[#b5a1cd] shadow-[0_4px_12px_#aa98bf14]"><Users size={17} /></div><span className="absolute bottom-[21%] left-[23%] size-2 rounded-full bg-[#d7c9e6]" /><span className="absolute top-[18%] left-[45%] size-1 rounded-full bg-[#cdbadd]" /></div>;
}

function RecentIncidents({ refresh, navigate, openIncident }: { refresh: number; navigate: (path: string) => void; openIncident: () => void }) {
  const { data, error, loading } = useApi<IncidentList>("/incidents?page_size=3", refresh);
  return <section className="overflow-hidden rounded-xl border border-[#e6e7ee] bg-white"><div className="flex items-center justify-between border-b border-[#eff0f5] px-5 py-4"><h2 className="text-[13px] font-semibold text-[#62576e]">Recent incidents</h2><button onClick={() => navigate("/incidents")} className="flex items-center gap-1.5 text-[10px] text-brand-500">View all<ArrowRight size={12} /></button></div>{error ? <div className="p-5"><ErrorBanner message={error} /></div> : loading && !data ? <Loading /> : data?.items.length ? <IncidentTable items={data.items} navigate={navigate} /> : <EmptyIncidents openIncident={openIncident} compact />}</section>;
}

function IncidentsPage({ refresh, navigate, openIncident }: { refresh: number; navigate: (path: string) => void; openIncident: () => void }) {
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  useEffect(() => {
    const timeout = window.setTimeout(() => { setSearch(query); setPage(1); }, 300);
    return () => clearTimeout(timeout);
  }, [query]);
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (severity) params.set("severity", severity);
  if (status) params.set("status", status);
  if (onlyOpen) params.set("open", "true");
  if (search) params.set("q", search);
  const { data, loading, error } = useApi<IncidentList>(`/incidents?${params}`, refresh);
  const hasFilters = Boolean(severity || status || onlyOpen || query);
  const clearFilters = () => { setSeverity(""); setStatus(""); setOnlyOpen(false); setQuery(""); setSearch(""); setPage(1); };
  return <>
    <PageHeading eyebrow="Every incident. One shared view." title="Incidents" description="Find the context, coordinate your response, and keep things moving."><Button onClick={openIncident}><Plus size={15} />Open incident</Button></PageHeading>
    <div className="mb-5 flex items-center gap-2 text-[11px]"><span className="rounded-full bg-brand-50 px-3 py-1.5 font-medium text-brand-600">All incidents</span><span className="text-[#aaa4b5]">{data?.total ?? "—"} {hasFilters ? "matching" : "total"}</span></div>
    <section className="overflow-hidden rounded-xl border border-[#e6e7ee] bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#eeedf3] p-4 sm:p-5"><div className="relative min-w-[200px] flex-1"><Search size={15} className="absolute top-3 left-3 text-[#aaa2b6]" /><input aria-label="Search incidents" className={`${inputClass} pl-9`} placeholder="Search incidents, services, or keywords…" value={query} maxLength={200} onChange={(event) => setQuery(event.target.value)} />{query && <button onClick={() => setQuery("")} aria-label="Clear search" className="absolute top-3 right-3 text-[#aaa2b6]"><X size={14} /></button>}</div><div className="relative"><select aria-label="Filter by severity" value={severity} onChange={(event) => { setSeverity(event.target.value); setPage(1); }} className={`${inputClass} appearance-none pr-8 !text-[11px]`}><option value="">All severities</option>{severities.map((item) => <option key={item.value} value={item.value}>{item.value.toUpperCase()} · {item.label}</option>)}</select><ChevronDown size={12} className="pointer-events-none absolute top-3.5 right-3 text-[#a89fb5]" /></div><div className="relative"><select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className={`${inputClass} appearance-none pr-8 !text-[11px]`}><option value="">All statuses</option>{statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={12} className="pointer-events-none absolute top-3.5 right-3 text-[#a89fb5]" /></div><div className="ml-1 flex items-center gap-2"><button type="button" role="switch" aria-checked={onlyOpen} aria-label="Open incidents only" onClick={() => { setOnlyOpen(!onlyOpen); setPage(1); }} className={`relative h-[18px] w-8 rounded-full transition ${onlyOpen ? "bg-brand-500" : "bg-[#ded9e8]"}`}><span className={`absolute top-[3px] size-3 rounded-full bg-white shadow-sm transition-transform ${onlyOpen ? "translate-x-[17px]" : "translate-x-[3px]"} left-0`} /></button><span className="text-[10px] text-[#92869e]">Open only</span></div></div>
      {hasFilters && <div className="flex items-center justify-between border-b border-[#f0eef5] bg-[#fdfcff] px-5 py-2.5"><span className="flex items-center gap-1.5 text-[10px] text-[#a193b0]"><ListFilter size={12} />Filters applied</span><button onClick={clearFilters} className="text-[10px] text-brand-500">Clear filters</button></div>}
      {error ? <div className="p-5"><ErrorBanner message={error} /></div> : loading ? <Loading label="Finding your incidents…" /> : data?.items.length ? <IncidentTable items={data.items} navigate={navigate} /> : hasFilters ? <div className="py-16 text-center"><Search size={28} className="mx-auto text-[#cdc3df]" /><h2 className="mt-4 text-[15px] font-medium text-[#726280]">No matching incidents</h2><p className="mt-2 text-[12px] text-[#aaa0b4]">Try a different search or adjust your filters.</p><Button variant="secondary" className="mt-5" onClick={clearFilters}>Clear filters</Button></div> : <EmptyIncidents openIncident={openIncident} />}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#efedf4] px-5 py-4"><div className="flex items-center gap-3 text-[10px] text-[#a296b0]"><span>{data?.total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)} of ${data.total}` : "0 incidents"}</span><span className="h-3 w-px bg-[#e8e2ef]" /><label className="flex items-center gap-1.5">Rows per page<select aria-label="Rows per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded border border-[#e9e3f1] bg-white px-1.5 py-1 text-[#8f7f9f]"><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></select></label></div><div className="flex items-center gap-2"><button aria-label="Previous page" onClick={() => setPage(page - 1)} disabled={page <= 1 || loading} className="rounded-md border border-[#e7e2ef] p-1.5 text-[#8c7c9e] disabled:opacity-30"><ChevronLeft size={13} /></button><span className="px-1 text-[10px] text-[#a193b0]">Page {page} of {Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))}</span><button aria-label="Next page" onClick={() => setPage(page + 1)} disabled={!data || page * pageSize >= data.total || loading} className="rounded-md border border-[#e7e2ef] p-1.5 text-[#8c7c9e] disabled:opacity-30"><ChevronRight size={13} /></button></div></div>
    </section>
  </>;
}

function IncidentTable({ items, navigate }: { items: Incident[]; navigate: (path: string) => void }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead><tr className="border-b border-[#f0edf5] bg-[#fdfcff] text-[9px] font-medium uppercase tracking-[0.6px] text-[#aaa0b6]"><th className="px-5 py-3 font-medium">Incident</th><th className="px-3 py-3 font-medium">Severity</th><th className="px-3 py-3 font-medium">Status</th><th className="px-3 py-3 font-medium">Resolution target</th><th className="px-5 py-3 font-medium">Opened</th></tr></thead><tbody>{items.map((incident) => <tr key={incident.id} className="group border-b border-[#f1eef6] last:border-0 hover:bg-[#fcfaff]"><td className="px-5 py-4"><button onClick={() => navigate(`/incidents/${incident.id}`)} className="block max-w-[360px] text-left"><p className="truncate text-[12px] font-medium text-[#64566f] group-hover:text-brand-600">{incident.title}</p><p className="mt-1.5 flex items-center gap-2 text-[10px] text-[#aa9eb5]"><span className="text-[9px]">INC-{String(incident.id).padStart(3, "0")}</span><span className="size-0.5 rounded-full bg-[#c9bfd6]" />{incident.service}</p></button></td><td className="px-3 py-4"><SeverityBadge severity={incident.severity} /></td><td className="px-3 py-4"><StatusBadge status={incident.status} /></td><td className="px-3 py-4">{incident.sla_breached ? <span className="flex items-center gap-1.5 text-[10px] text-rose-500"><TriangleAlert size={12} />Target breached</span> : incident.status === "resolved" ? <span className="flex items-center gap-1.5 text-[10px] text-emerald-600"><CheckCheck size={12} />Within target</span> : <span className="flex items-center gap-1.5 text-[10px] text-[#9f91ae]"><Clock3 size={11} />{dateTime(incident.sla_due_at)}</span>}</td><td className="px-5 py-4 text-[10px] text-[#aa9eb5]" title={dateTime(incident.opened_at)}>{timeAgo(incident.opened_at)}</td></tr>)}</tbody></table></div>;
}

function EmptyIncidents({ openIncident, compact = false }: { openIncident: () => void; compact?: boolean }) {
  return <div className={`flex flex-col items-center px-6 text-center ${compact ? "py-9" : "py-16"}`}><span className="relative flex size-14 items-center justify-center rounded-2xl border border-[#e5ddf3] bg-[#f5f1fd] text-[#b6a0ce]"><BellRing size={24} strokeWidth={1.5} /><span className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border-2 border-white bg-[#e0f0e7] text-[#7ba28c]"><Check size={10} /></span></span><h2 className="mt-5 text-[16px] font-semibold tracking-tight text-[#776383]">A quiet workspace. A ready team.</h2><p className="mt-2 max-w-[320px] text-[12px] leading-relaxed text-[#b1a3bb]">No incidents have been opened yet. When something needs attention, this is where your response begins.</p><Button className="mt-6" onClick={openIncident}><Plus size={14} />Open your first incident</Button></div>;
}

function LockedWorkspace({ onSignIn, onRegister }: { onSignIn: () => void; onRegister: () => void }) {
  return <><PageHeading eyebrow="Better response starts together" title="Your team's incident workspace" description="The shared context your operations team needs, all in one place." /><section className="relative overflow-hidden rounded-2xl border border-[#e8e1f1] bg-white px-6 py-16 text-center"><div className="pointer-events-none absolute -top-40 left-1/2 size-96 -translate-x-1/2 rounded-full bg-[#f6f2fe]" /><div className="relative"><span className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-[#e5daf5] bg-[#f3ebfd] text-[#ab8cc7]"><LockKeyhole size={27} strokeWidth={1.5} /></span><h2 className="mt-6 text-[24px] font-semibold tracking-tight text-[#6f547f]">Your team. In sync.</h2><p className="mx-auto mt-3 max-w-sm text-[13px] leading-[1.8] text-[#ad9bb8]">Sign in to open incidents, coordinate updates, and keep your response on track. Your team's details stay within your team.</p><div className="mt-7 flex justify-center gap-3"><Button onClick={onSignIn}><LogIn size={15} />Sign in</Button><Button variant="secondary" onClick={onRegister}>Create an account<ArrowRight size={13} /></Button></div><div className="mt-10 flex flex-wrap justify-center gap-6 text-[10px] text-[#af9bbb]"><span className="flex items-center gap-1.5"><MessageSquare size={12} />Shared timeline</span><span className="flex items-center gap-1.5"><Timer size={12} />Severity-based targets</span><span className="flex items-center gap-1.5"><Users size={12} />Team-wide access</span></div></div></section></>;
}

function AuthModal({ mode, setMode, onClose, onSuccess }: { mode: "login" | "register"; setMode: (mode: "login" | "register") => void; onClose: () => void; onSuccess: (session: Session) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null); setErrors({});
    try {
      const body = JSON.stringify({ username, password });
      if (mode === "register") await api("/auth/register", { method: "POST", body });
      const result = await api<Session>("/auth/login", { method: "POST", body });
      onSuccess({ token: result.token, username: result.username || username.trim() });
    } catch (err) { setError((err as Error).message); if (err instanceof ApiError) setErrors(err.fields); }
    finally { setBusy(false); }
  };
  return <Modal title={mode === "login" ? "Welcome back." : "Find your team's signal."} subtitle={mode === "login" ? "Sign in to your shared incident workspace." : "Create an account and bring clarity to your response."} onClose={onClose}><form onSubmit={submit} className="space-y-4"><ErrorBanner message={error} /><Field label="Username" htmlFor="auth-username" error={errors.username}><input id="auth-username" autoComplete="username" className={inputClass} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your username" required maxLength={64} disabled={busy} /></Field><Field label="Password" htmlFor="auth-password" error={errors.password} hint={mode === "register" ? "At least 8 characters. Keep it unique and secure." : undefined}><input id="auth-password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} className={inputClass} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" required maxLength={128} disabled={busy} /></Field><Button type="submit" className="mt-2 w-full" disabled={busy}>{busy ? <RefreshCw size={14} className="animate-spin" /> : <ArrowRight size={14} />}{busy ? "Getting things ready…" : mode === "login" ? "Sign in to Signal" : "Create account"}</Button><p className="pt-3 text-center text-[11px] text-[#a79bb2]">{mode === "login" ? "New to the workspace?" : "Already have an account?"} <button type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(null); setErrors({}); }} className="ml-1 font-medium text-brand-600">{mode === "login" ? "Create an account" : "Sign in"}</button></p><div className="flex items-center justify-center gap-1.5 border-t border-[#f0ecf5] pt-4 text-[9px] text-[#b0a3bb]"><ShieldCheck size={12} />Incident details are only visible to your team.</div></form></Modal>;
}

function IncidentForm({ username, incident, onClose, onSuccess }: { username: string; incident?: Incident; onClose: () => void; onSuccess: (incident: Incident) => void }) {
  const [form, setForm] = useState({ title: incident?.title ?? "", service: incident?.service ?? "", severity: incident?.severity ?? "sev3" as Severity, commander: incident?.commander ?? username, impact_summary: incident?.impact_summary ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = (field: keyof typeof form, value: string) => setForm((old) => ({ ...old, [field]: value }));
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null); setErrors({});
    try {
      const result = await api<Incident>(incident ? `/incidents/${incident.id}` : "/incidents", { method: incident ? "PATCH" : "POST", body: JSON.stringify(form) });
      onSuccess(result);
    } catch (err) { setError((err as Error).message); if (err instanceof ApiError) setErrors(err.fields); }
    finally { setBusy(false); }
  };
  const selected = severities.find((item) => item.value === form.severity)!;
  return <Modal wide title={incident ? "Edit incident details" : "Open an incident"} subtitle={incident ? "Keep the context current for everyone on your team." : "A little context goes a long way. Give your team a clear starting point."} onClose={onClose}><form onSubmit={submit} className="space-y-4" noValidate><ErrorBanner message={error} /><Field label="Incident title" htmlFor="incident-title" error={errors.title}><input id="incident-title" className={inputClass} placeholder="e.g. Elevated error rates on the payments API" value={form.title} onChange={(event) => change("title", event.target.value)} disabled={busy} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Affected service" htmlFor="incident-service" error={errors.service}><input id="incident-service" className={inputClass} placeholder="e.g. Payments API" value={form.service} onChange={(event) => change("service", event.target.value)} disabled={busy} /></Field><Field label="Incident commander" htmlFor="incident-commander" optional error={errors.commander}><input id="incident-commander" className={inputClass} placeholder="Who is coordinating the response?" value={form.commander} onChange={(event) => change("commander", event.target.value)} disabled={busy} /></Field></div><Field label="Severity" htmlFor="incident-severity" error={errors.severity}><select id="incident-severity" className={inputClass} value={form.severity} onChange={(event) => change("severity", event.target.value)} disabled={busy}>{severities.map((item) => <option key={item.value} value={item.value}>{item.value.toUpperCase()} — {item.label}</option>)}</select></Field><div className="flex items-start gap-2.5 rounded-lg border border-[#e9e2f5] bg-brand-50 p-3 text-[11px] text-[#9b86b2]"><Timer size={15} className="mt-0.5 shrink-0" /><span>{selected.description}. <span className="font-medium text-[#7d6098]">Resolution target: {selected.target} from opening.</span>{incident && " Changing severity recalculates the target from the original opening time."}</span></div><Field label="Impact summary" htmlFor="incident-impact" optional error={errors.impact_summary}><textarea id="incident-impact" className={`${inputClass} min-h-24 resize-y`} rows={3} placeholder="What's happening, and who is affected?" value={form.impact_summary} onChange={(event) => change("impact_summary", event.target.value)} disabled={busy} /></Field><div className="flex items-center justify-between gap-4 border-t border-[#f0edf5] pt-5"><span className="flex items-center gap-1.5 text-[9px] text-[#b0a1ba]"><Users size={12} />Visible to your team</span><div className="flex gap-2"><Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? <RefreshCw size={14} className="animate-spin" /> : incident ? <Check size={14} /> : <Plus size={14} />}{busy ? "Saving…" : incident ? "Save changes" : "Open incident"}</Button></div></div></form></Modal>;
}

function IncidentDetail({ id, refresh, onRefresh, navigate, onToast }: { id: number; refresh: number; onRefresh: () => void; navigate: (path: string) => void; onToast: (message: string) => void }) {
  const { data: incident, loading, error } = useApi<Incident>(`/incidents/${id}`, refresh);
  const timeline = useApi<{ items: TimelineEvent[] }>(`/incidents/${id}/timeline`, refresh);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirmReopen, setConfirmReopen] = useState<Status | null>(null);
  const closeEdit = useCallback(() => setEdit(false), []);
  const closeReopen = useCallback(() => setConfirmReopen(null), []);
  const setStatus = async (status: Status) => {
    setBusy(true); setStatusError(null);
    try { await api(`/incidents/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); onRefresh(); onToast(status === "resolved" ? "Incident resolved. Nice work, team." : "Status updated and added to the timeline."); setConfirmReopen(null); }
    catch (err) { setStatusError((err as Error).message); }
    finally { setBusy(false); }
  };
  if (loading && !incident) return <Loading label="Loading incident context…" />;
  if (error || !incident) return <div className="space-y-5"><button onClick={() => navigate("/incidents")} className="flex items-center gap-1.5 text-[12px] text-brand-500"><ChevronLeft size={15} />Back to incidents</button><ErrorBanner message={error || "Incident not found."} /></div>;
  const target = severities.find((item) => item.value === incident.severity)!;
  return <><button onClick={() => navigate("/incidents")} className="mb-6 flex items-center gap-1.5 text-[11px] text-[#a58bb7] hover:text-brand-600"><ChevronLeft size={14} />All incidents</button><div className="mb-6 flex flex-wrap items-start justify-between gap-5"><div><div className="mb-3 flex items-center gap-2.5"><span className="text-[10px] font-medium tracking-wide text-[#b2a1bd]">INC-{String(id).padStart(3, "0")}</span><SeverityBadge severity={incident.severity} /><StatusBadge status={incident.status} /></div><h1 className="max-w-[750px] break-words text-[26px] font-semibold tracking-[-0.7px] text-[#62486f]">{incident.title}</h1><p className="mt-2 text-[11px] text-[#b2a1bd]">Opened {dateTime(incident.opened_at)} by <span className="font-medium text-[#9b7dab]">{incident.opened_by}</span></p></div><Button variant="secondary" onClick={() => setEdit(true)}>Edit details<ArrowUpRight size={12} /></Button></div><div className="grid items-start gap-5 xl:grid-cols-[1.65fr_1fr]"><div className="space-y-5"><section className="rounded-xl border border-[#e8e0f0] bg-white p-5"><h2 className="mb-4 text-[13px] font-semibold text-[#80628d]">Response status</h2><ErrorBanner message={statusError} /><div className="mt-3 flex flex-wrap gap-2">{statuses.map((status) => <button key={status.value} disabled={busy || status.value === incident.status} onClick={() => incident.status === "resolved" ? setConfirmReopen(status.value) : setStatus(status.value)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[10px] font-medium transition disabled:cursor-default ${status.value === incident.status ? "border-brand-100 bg-brand-50 text-brand-600" : "border-[#eae3f2] bg-white text-[#af97bb] hover:border-brand-100 hover:bg-brand-50 hover:text-brand-600 disabled:opacity-50"}`}>{status.value === incident.status ? <CircleDot size={12} /> : status.value === "resolved" ? <CheckCheck size={12} /> : <ArrowRight size={11} />}{status.label}</button>)}</div><p className="mt-4 text-[10px] text-[#bdaac7]">{incident.status === "resolved" ? "Changing status reopens this incident and keeps its original resolution target." : "Status changes are automatically added to the timeline."}</p></section><section className="overflow-hidden rounded-xl border border-[#e8e0f0] bg-white"><div className="flex items-center justify-between border-b border-[#f1ebf6] px-5 py-4"><h2 className="flex items-center gap-2 text-[13px] font-semibold text-[#80628d]"><Activity size={15} className="text-[#b695c9]" />Incident timeline</h2><span className="text-[9px] text-[#bdaac7]">Oldest first</span></div><div className="px-5 pt-5"><div className="relative flex gap-3 pb-6"><span className="absolute top-7 bottom-0 left-3 w-px bg-[#ebe1f3]" /><span className="z-10 flex size-6 shrink-0 items-center justify-center rounded-full border border-[#e6d9f0] bg-[#f7f1fc] text-[#b598c7]"><Plus size={11} /></span><div><p className="text-[11px] font-medium text-[#a082af]">Incident opened</p><p className="mt-1 text-[9px] text-[#c0adca]">{incident.opened_by} <span className="mx-1">·</span> {dateTime(incident.opened_at)}</p></div></div>{timeline.error && <ErrorBanner message={timeline.error} />}{timeline.loading && !timeline.data ? <Loading label="Loading timeline…" /> : timeline.data?.items.map((event, index) => <div key={event.id} className="relative flex gap-3 pb-6">{index !== timeline.data!.items.length - 1 && <span className="absolute top-7 bottom-0 left-3 w-px bg-[#ebe1f3]" />}<span className={`z-10 flex size-6 shrink-0 items-center justify-center rounded-full border ${event.type === "status_change" ? "border-[#e6d9f0] bg-[#f7f1fc] text-[#b598c7]" : "border-[#e3e9f5] bg-[#f4f7fc] text-[#9faeca]"}`}>{event.type === "status_change" ? <ArrowRight size={11} /> : <MessageSquare size={11} />}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-1"><span className="text-[11px] font-medium text-[#a082af]">{event.author}</span><span className="rounded bg-[#f9f5fc] px-1.5 py-0.5 text-[8px] capitalize text-[#b8a3c5]">{event.type.replaceAll("_", " ")}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-[12px] leading-[1.8] text-[#aa91b8]">{event.message}</p><p className="mt-2 text-[9px] text-[#c3b0cd]">{dateTime(event.created_at)}</p></div></div>)}</div><TimelineForm id={id} onSuccess={() => { onRefresh(); onToast("Update added to the timeline."); }} /></section></div><div className="space-y-5"><section className={`rounded-xl border p-5 ${incident.sla_breached ? "border-rose-100 bg-[#fff8f9]" : incident.status === "resolved" ? "border-emerald-100 bg-[#f3faf6]" : "border-[#e6ddf2] bg-[#f5f0fb]"}`}><div className="flex items-center gap-2 text-[11px] font-medium text-[#9f7eb3]"><Timer size={16} />Resolution target</div><p className="mt-4 text-[25px] font-semibold tracking-tight text-[#8b669e]">{target.target}</p><p className="mt-1 text-[11px] text-[#b79bc6]">From original incident opening</p><div className="mt-4 border-t border-[#e7dbf0] pt-4"><p className="text-[11px] text-[#a585b6]">Due {dateTime(incident.sla_due_at)}</p>{incident.sla_breached ? <p className="mt-2 flex items-center gap-1.5 text-[10px] font-medium text-rose-500"><TriangleAlert size={12} />{incident.status === "resolved" ? "Resolved after target" : "Resolution target breached"}</p> : incident.status === "resolved" ? <p className="mt-2 flex items-center gap-1.5 text-[10px] font-medium text-emerald-600"><CheckCheck size={12} />Resolved within target</p> : <p className="mt-2 flex items-center gap-1.5 text-[10px] text-[#b99ac9]"><Clock3 size={12} />On track</p>}</div></section><section className="rounded-xl border border-[#e8e0f0] bg-white p-5"><h2 className="mb-5 text-[13px] font-semibold text-[#80628d]">Incident details</h2><dl className="space-y-5"><DetailField label="Affected service" value={incident.service} /><DetailField label="Severity" value={`${incident.severity.toUpperCase()} · ${target.label}`} /><DetailField label="Commander" value={incident.commander || "Not assigned"} /><DetailField label="Opened by" value={incident.opened_by} /><DetailField label="Opened at" value={dateTime(incident.opened_at)} /><DetailField label="Resolved at" value={incident.resolved_at ? dateTime(incident.resolved_at) : "Not yet resolved"} /><DetailField label="Times reopened" value={String(incident.reopen_count)} /></dl></section><section className="rounded-xl border border-[#e8e0f0] bg-white p-5"><h2 className="mb-3 text-[13px] font-semibold text-[#80628d]">Impact summary</h2><p className="whitespace-pre-wrap break-words text-[12px] leading-[1.9] text-[#b399c1]">{incident.impact_summary || "No impact summary yet. Add context using Edit details to help your team understand the situation."}</p></section></div></div>{edit && <IncidentForm username={getSession()?.username ?? ""} incident={incident} onClose={closeEdit} onSuccess={() => { setEdit(false); onRefresh(); onToast("Incident details updated."); }} />}{confirmReopen && <Modal title="Reopen this incident?" subtitle="The original opening time and resolution target stay the same. The reopen count increases and your change is added to the timeline." onClose={closeReopen}><ErrorBanner message={statusError} /><div className="mt-6 flex justify-end gap-2"><Button variant="secondary" onClick={closeReopen}>Cancel</Button><Button disabled={busy} onClick={() => setStatus(confirmReopen)}>{busy ? "Reopening…" : "Reopen incident"}<ArrowRight size={13} /></Button></div></Modal>}</>;
}

function DetailField({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-[9px] text-[#c0a9ca]">{label}</dt><dd className="mt-1.5 break-words text-[11px] font-medium text-[#a084af]">{value}</dd></div>;
}

function TimelineForm({ id, onSuccess }: { id: number; onSuccess: () => void }) {
  const [message, setMessage] = useState("");
  const [type, setType] = useState("update");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(null); setErrors({});
    try { await api(`/incidents/${id}/timeline`, { method: "POST", body: JSON.stringify({ type, message }) }); setMessage(""); onSuccess(); }
    catch (err) { setError((err as Error).message); if (err instanceof ApiError) setErrors(err.fields); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} noValidate className="space-y-3 border-t border-[#f1ebf6] bg-[#fefcfe] p-5"><h3 className="text-[12px] font-medium text-[#a082af]">Keep your team in the loop</h3><ErrorBanner message={error} /><Field label="Timeline update" htmlFor="event-message" error={errors.message}><textarea id="event-message" className={`${inputClass} min-h-24 resize-y`} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Share an observation, action, or progress update…" rows={3} disabled={busy} /></Field><div className="flex flex-wrap items-end justify-between gap-3"><Field label="Event type" htmlFor="event-type" error={errors.type}><select id="event-type" className={`${inputClass} !text-[11px]`} value={type} onChange={(event) => setType(event.target.value)} disabled={busy}><option value="update">Progress update</option><option value="note">Note</option><option value="action">Action taken</option></select></Field><Button type="submit" disabled={busy}>{busy ? <RefreshCw size={13} className="animate-spin" /> : <MessageSquare size={13} />}{busy ? "Posting…" : "Post update"}</Button></div><p className="text-[9px] text-[#c0adca]">Posting an update does not change the incident status.</p></form>;
}

function GuideModal({ onClose }: { onClose: () => void }) {
  return <Modal wide title="A calmer path to resolution." subtitle="A quick reference for your team's incident response." onClose={onClose}><div className="space-y-5"><div><h3 className="mb-3 text-[12px] font-semibold text-[#9c7dae]">Choose the right severity</h3><div className="rounded-xl border border-[#eee4f5] p-4">{severities.map((item, index) => <div key={item.value} className={`flex items-center gap-3 py-3 ${index < 3 ? "border-b border-[#f2ebf7]" : ""}`}><SeverityBadge severity={item.value} /><div className="flex-1"><p className="text-[11px] font-medium text-[#a487b4]">{item.label}</p><p className="mt-1 text-[10px] text-[#bda5ca]">{item.description}</p></div><span className="text-[10px] font-medium text-[#ab90bb]">{item.target}</span></div>)}</div></div><div><h3 className="mb-3 text-[12px] font-semibold text-[#9c7dae]">Keep the response moving</h3><div className="space-y-3">{statuses.map((status, index) => <div key={status.value} className="flex items-start gap-3"><span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[9px] text-brand-600">{index + 1}</span><div><p className="text-[11px] font-medium text-[#a487b4]">{status.label}</p><p className="mt-1 text-[10px] leading-relaxed text-[#bda5ca]">{["Confirm the impact, assign a commander, and gather context.", "Share the cause and the actions your team is taking.", "Watch service recovery and verify the fix is holding.", "Confirm recovery and record the outcome for your team."][index]}</p></div></div>)}</div></div><div className="flex items-start gap-2 rounded-lg bg-brand-50 p-3 text-[10px] leading-relaxed text-[#ab8fc0]"><Timer size={14} className="mt-0.5 shrink-0" />Targets start at the original opening time and follow the current severity. Reopening an incident does not reset the clock.</div><Button className="w-full" onClick={onClose}>Got it<Check size={13} /></Button></div></Modal>;
}
