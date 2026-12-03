import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, Eye, EyeOff, Globe2, LayoutDashboard, Leaf, LoaderCircle, LockKeyhole, LogOut, Menu, PanelLeftClose, Repeat2, ShieldCheck, Sprout, Users, X } from "lucide-react";
import { api, errorMessage, initials, navigate, savedToken, type Stats, type User } from "./api";
import { Button, ErrorBox, Field, inputClass, Logo, Modal } from "./ui";
import { Overview } from "./Overview";
import { Subscriptions } from "./Subscriptions";
import { SubscriptionDetail } from "./SubscriptionDetail";

function subscribePath(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function AuthForm({ mode, onMode, onAuthenticated }: { mode: "login" | "register"; onMode: (mode: "login" | "register") => void; onAuthenticated: (user: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "register") await api("/auth/register", { method: "POST", body: JSON.stringify({ username, password }) });
      const data = await api<{ token: string }>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
      localStorage.setItem("folio-token", data.token);
      const user = await api<User>("/auth/me");
      onAuthenticated(user);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-5">{error && <ErrorBox message={error} />}<Field label="Username"><input className={inputClass} autoComplete="username" placeholder="Your team username" value={username} onChange={event => setUsername(event.target.value)} maxLength={80} required disabled={busy} /></Field><Field label="Password" hint={mode === "register" ? "Choose a strong password to keep your workspace secure." : undefined}><div className="relative"><input type={visible ? "text" : "password"} className={`${inputClass} pr-10`} autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder={mode === "register" ? "Create a password" : "Your password"} value={password} onChange={event => setPassword(event.target.value)} minLength={mode === "register" ? 8 : 1} maxLength={256} required disabled={busy} /><button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(value => !value)} className="absolute right-3 top-3 text-muted">{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></Field>{mode === "register" && <div className="flex items-start gap-2 rounded-lg bg-sage p-3 text-[11px] leading-relaxed text-[#708064]"><Users size={15} className="mt-0.5 shrink-0" />Every registered member joins this shared workspace and can manage all subscriptions.</div>}<Button type="submit" className="w-full" disabled={busy}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : null}{mode === "register" ? "Create your account" : "Sign in to workspace"}{!busy && <ArrowRight size={15} />}</Button><p className="text-center text-[12px] text-muted">{mode === "register" ? "Already part of the team?" : "New to the workspace?"}{" "}<button type="button" disabled={busy} className="font-medium text-brand hover:underline" onClick={() => onMode(mode === "register" ? "login" : "register")}>{mode === "register" ? "Sign in" : "Create an account"}</button></p></form>;
}

export default function App() {
  const path = useSyncExternalStore(subscribePath, () => window.location.pathname, () => "/");
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(!!savedToken());
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [workspaceInfo, setWorkspaceInfo] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [revision, setRevision] = useState(0);
  const [toast, setToast] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const notify = useCallback((message: string) => setToast(message), []);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!savedToken()) return;
    const controller = new AbortController();
    api<User>("/auth/me", { signal: controller.signal }).then(setUser).catch(error => { if (!controller.signal.aborted) { setToast(errorMessage(error)); localStorage.removeItem("folio-token"); } }).finally(() => { if (!controller.signal.aborted) setCheckingAuth(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const expired = () => { localStorage.removeItem("folio-token"); setUser(null); setToast("Your session has expired. Sign in to continue."); };
    const syncSession = (event: StorageEvent) => {
      if (event.key === "folio-token") window.location.reload();
    };
    window.addEventListener("folio-session-expired", expired);
    window.addEventListener("storage", syncSession);
    return () => { window.removeEventListener("folio-session-expired", expired); window.removeEventListener("storage", syncSession); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setStatsLoading(true);
    setStatsError("");
    api<Stats>("/public/stats", { signal: controller.signal }).then(setStats).catch(error => { if (!controller.signal.aborted) setStatsError(errorMessage(error)); }).finally(() => { if (!controller.signal.aborted) setStatsLoading(false); });
    return () => controller.abort();
  }, [revision, path]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 5000); return () => window.clearTimeout(timer); }, [toast]);
  async function signOut() {
    setLoggingOut(true);
    try { await api("/auth/logout", { method: "POST" }); }
    catch { notify("Signed out on this device."); }
    finally { localStorage.removeItem("folio-token"); setUser(null); setLoggingOut(false); navigate("/"); }
  }
  function openPage(nextPath: string) {
    setMobileMenu(false);
    if (nextPath === "/subscriptions" && !user) { setAuthMode("login"); return; }
    navigate(nextPath);
  }
  const detailMatch = path.match(/^\/subscriptions\/(\d+)\/?$/);
  const subscriptionsPage = path === "/subscriptions" || path === "/subscriptions/";
  const privatePage = subscriptionsPage || !!detailMatch;
  const section = privatePage && user ? "Subscriptions" : "Overview";
  const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return <div className="min-h-screen"><aside className={`fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col border-r border-line bg-[#f3f5ef] px-5 py-7 transition-transform lg:translate-x-0 ${mobileMenu ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}><div className="mb-8 flex items-center justify-between px-2"><button onClick={() => openPage("/")} aria-label="Folio overview"><Logo /></button><button className="rounded p-1 text-muted lg:hidden" aria-label="Close navigation" onClick={() => setMobileMenu(false)}><PanelLeftClose size={18} /></button></div><button onClick={() => setWorkspaceInfo(true)} className="mb-8 flex items-center gap-2.5 rounded-lg border border-[#dfe4d8] bg-white/60 px-3 py-3 text-left hover:bg-white"><span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#dce5d4] bg-sage text-brand"><Leaf size={17} strokeWidth={1.5} /></span><span className="flex-1"><span className="block text-[11px] font-semibold">The team workspace</span><span className="mt-0.5 block text-[9px] text-muted">Subscription billing</span></span><ChevronDown size={13} className="text-muted" /></button><p className="mb-2.5 px-3 text-[9px] font-medium uppercase tracking-[1.6px] text-[#99a090]">Workspace</p><nav className="space-y-1.5">{[{ title: "Overview", href: "/", icon: LayoutDashboard }, { title: "Subscriptions", href: "/subscriptions", icon: Repeat2 }].map(item => <a href={item.href} key={item.href} onClick={event => { event.preventDefault(); openPage(item.href); }} className={`flex items-center gap-3 rounded-lg px-3 py-3 text-[12px] transition ${section === item.title ? "bg-[#e3ebdb] font-medium text-brand" : "text-muted hover:bg-[#ebeee5] hover:text-ink"}`} aria-current={section === item.title ? "page" : undefined}><item.icon size={17} strokeWidth={1.6} />{item.title}{item.href === "/subscriptions" && !user && <LockKeyhole size={11} className="ml-auto opacity-70" />}{section === item.title && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#658257]" />}</a>)}</nav><div className="mt-8 border-t border-line pt-5"><p className="mb-2 px-3 text-[9px] font-medium uppercase tracking-[1.6px] text-[#99a090]">Made for your team</p><button onClick={() => setWorkspaceInfo(true)} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-[12px] text-muted hover:bg-[#ebeee5]"><Users size={17} strokeWidth={1.6} />Shared workspace<ArrowUpRight size={12} className="ml-auto" /></button></div><div className="mt-auto pt-10"><div className="relative overflow-hidden rounded-xl border border-[#dbe4d0] bg-[#e9eedf] p-4"><div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/70 text-[#7b9167]"><Sprout size={20} strokeWidth={1.4} /></div><h3 className="font-serif text-[19px] leading-tight tracking-[-0.3px]">Less busywork.<br />More room to grow.</h3><p className="mt-2 text-[10px] leading-relaxed text-[#849078]">A calmer home for your<br />recurring business.</p><svg className="absolute -bottom-4 -right-5 text-[#c3d0b3]" width="88" height="110" viewBox="0 0 88 110" fill="none" aria-hidden="true"><path d="M42 110C42 75 66 57 60 22M48 81C17 83 13 58 13 58C40 52 50 65 48 81ZM57 58C81 56 85 32 85 32C63 27 55 38 57 58ZM60 34C41 30 39 8 39 8C58 4 66 18 60 34Z" stroke="currentColor" strokeWidth="1.5" /></svg></div><div className="mt-5 flex items-center gap-2 px-2 text-[9px] text-[#99a090]"><span className="h-1.5 w-1.5 rounded-full bg-[#97ad81]" />Thoughtfully simple billing.</div></div></aside>{mobileMenu && <button className="fixed inset-0 z-30 bg-ink/30 lg:hidden" aria-label="Close navigation overlay" onClick={() => setMobileMenu(false)} />}<div className="lg:ml-[232px]"><header className="flex h-[77px] items-center justify-between gap-4 border-b border-line bg-white/60 px-5 sm:px-8 lg:px-10"><div className="flex items-center gap-3"><button aria-label="Open navigation" className="text-muted lg:hidden" onClick={() => setMobileMenu(true)}><Menu size={19} /></button><span className="hidden text-[11px] text-muted sm:inline">Workspace</span><ChevronRight className="hidden text-[#b6bdaf] sm:block" size={12} /><span className="text-[11px] font-medium">{section}</span>{detailMatch && user && <><ChevronRight size={12} className="text-[#b6bdaf]" /><span className="hidden text-[11px] text-muted md:inline">Subscription details</span></>}</div><div className="flex items-center gap-3">{checkingAuth ? <LoaderCircle size={16} className="animate-spin text-muted" /> : user ? <><span className="hidden h-5 border-l border-line sm:block" /><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-sage text-[10px] font-medium text-brand">{initials(user.username)}</span><span className="max-w-28 truncate text-[11px] font-medium">{user.username}</span></div><button title="Sign out" aria-label="Sign out" onClick={signOut} disabled={loggingOut} className="flex items-center gap-1.5 rounded-md p-2 text-[10px] text-muted hover:bg-sage">{loggingOut ? <LoaderCircle size={14} className="animate-spin" /> : <LogOut size={14} />}<span className="hidden sm:inline">Sign out</span></button></> : <><span className="hidden items-center gap-1.5 text-[10px] text-muted md:flex"><Globe2 size={12} />Public view</span><Button variant="ghost" className="!px-2 !py-2 !text-[11px]" onClick={() => setAuthMode("login")}>Sign in</Button><Button className="!px-3 !py-2 !text-[11px]" onClick={() => setAuthMode("register")}>Join workspace<ArrowRight size={12} /></Button></>}</div></header><main className="mx-auto max-w-[1510px] px-5 py-7 sm:px-8 lg:px-10 lg:py-8"><div className="mb-6 flex items-center justify-between text-[10px] text-muted"><span className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-[#9aa98d]" />{user ? "One team. Everything in sync." : "A clearer picture of your business."}</span><span className="flex items-center gap-1.5"><CalendarDays size={12} />{date}<span className="mx-1.5 hidden text-line sm:inline">|</span><span className="hidden sm:inline">USD</span></span></div>{statsError && <div className="mb-5"><ErrorBox message={statsError} retry={refresh} /></div>}{checkingAuth && privatePage ? <div className="flex min-h-80 items-center justify-center gap-2 text-sm text-muted"><LoaderCircle size={18} className="animate-spin" />Opening your workspace…</div> : user && subscriptionsPage ? <Subscriptions stats={stats} statsLoading={statsLoading} onChanged={refresh} notify={notify} /> : user && detailMatch ? <SubscriptionDetail key={detailMatch[1]} id={Number(detailMatch[1])} onChanged={refresh} notify={notify} /> : <>{privatePage && !user && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-4"><span className="flex items-center gap-2 text-[12px] text-muted"><LockKeyhole size={15} />Sign in to access subscriptions and invoices.</span><Button className="!py-2 !text-[11px]" onClick={() => setAuthMode("login")}>Sign in<ArrowRight size={13} /></Button></div>}<Overview stats={stats} loading={statsLoading} signedIn={!!user} onSignIn={() => setAuthMode("login")} /></>}<footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[9px] text-[#98a08e]"><span>© {new Date().getFullYear()} Folio. Built for the long run.</span><span className="flex items-center gap-1"><Leaf size={11} strokeWidth={1.5} />Keep growing, calmly.</span></footer></main></div>{authMode && <Modal title={authMode === "register" ? "Make yourself at home." : "Welcome back."} description={authMode === "register" ? "Join your team’s shared billing workspace. Good things grow together." : "Sign in to take care of your subscriptions, invoices, and customers."} onClose={() => setAuthMode(null)}><AuthForm key={authMode} mode={authMode} onMode={setAuthMode} onAuthenticated={user => { setUser(user); setAuthMode(null); refresh(); notify(`Welcome${authMode === "register" ? " to the team" : " back"}, ${user.username}.`); navigate("/subscriptions"); }} /></Modal>}{workspaceInfo && <Modal title="One workspace. One team." description="Folio brings your subscription billing together, without complicated permissions." onClose={() => setWorkspaceInfo(false)}><div className="space-y-4"><div className="flex items-start gap-3 rounded-lg bg-sage p-4"><Users size={19} className="mt-0.5 shrink-0 text-brand" /><div><h3 className="text-[12px] font-medium">Shared by every team member</h3><p className="mt-1 text-[11px] leading-relaxed text-muted">All signed-in members can create and update any subscription, issue invoices, and record collection outcomes.</p></div></div><div className="flex items-start gap-3 rounded-lg bg-canvas p-4"><ShieldCheck size={19} className="mt-0.5 shrink-0 text-muted" /><div><h3 className="text-[12px] font-medium">Private where it matters</h3><p className="mt-1 text-[11px] leading-relaxed text-muted">Visitors see only MRR and subscription counts. Customer details and invoices require a valid account.</p></div></div><div className="flex justify-end pt-2"><Button onClick={() => setWorkspaceInfo(false)}>Got it<CheckCircle2 size={14} /></Button></div></div></Modal>}{toast && <div role="status" className="fixed bottom-6 left-4 right-4 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-[#dce5d3] bg-white p-4 text-[12px] text-brand shadow-lg sm:left-auto sm:right-6"><CheckCircle2 size={18} className="shrink-0" /><span className="flex-1">{toast}</span><button aria-label="Dismiss notification" className="text-muted" onClick={() => setToast("")}><X size={14} /></button></div>}</div>;
}
