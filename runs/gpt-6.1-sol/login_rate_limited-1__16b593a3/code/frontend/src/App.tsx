import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Check, CheckCheck,
  ChevronRight, CircleHelp, Clock3, Eye, EyeOff, Fingerprint, KeyRound,
  LayoutDashboard, LoaderCircle, LockKeyhole, LogOut, Menu, RefreshCw,
  Shield, ShieldCheck, ShieldEllipsis, Sparkles, UnlockKeyhole, UserRound,
  UsersRound, X,
} from "lucide-react";

type Account = { id: number; username: string; last_login_at: string | null };
type Attempt = { at: string; success: boolean };
type AccountLock = { username: string; locked_until: string };
type Page = "account" | "activity" | "security" | "admin";
type Cooldown = { username: string; until: number; code: string };

class ApiError extends Error {
  status: number;
  code: string;
  retryAfter: number;

  constructor(message: string, status: number, code: string, retryAfter: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

async function api<T>(path: string, token?: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new ApiError(
      data.error || "Something went wrong. Please try again.",
      response.status,
      data.code || "unknown",
      Number(response.headers.get("Retry-After")) || 0,
    );
  }
  return data as T;
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "Unable to connect. Please check your connection and try again.";
}

function dateTime(value: string | null) {
  return value ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "No sign-ins yet";
}

async function fetchAccount(session: string) {
  const account = await api<Account>("/me", session);
  const [history, locked] = await Promise.all([
    api<{ items: Attempt[] }>("/me/login-attempts", session),
    account.username === "admin" ? api<{ items: AccountLock[] }>("/admin/locks", session) : Promise.resolve({ items: [] as AccountLock[] }),
  ]);
  return { account, attempts: history.items, locks: locked.items };
}

function readCooldown(): Cooldown | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem("sentinel-cooldown") || "null");
    return saved && typeof saved.until === "number" && saved.until > Date.now() && typeof saved.username === "string" && typeof saved.code === "string" ? saved : null;
  } catch {
    return null;
  }
}

function Badge({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${dark ? "bg-white/8 text-[#dbedc5]" : "bg-[#edf5e6] text-[#4b6f34]"}`}><span className="size-1.5 rounded-full bg-[#8ba96a]" />{children}</span>;
}

function ProtectionArt() {
  return (
    <div className="relative flex h-[250px] items-center justify-center overflow-hidden" aria-hidden="true">
      <svg viewBox="0 0 420 280" className="absolute h-[280px] w-[420px] text-[#b8d79f]">
        <defs><radialGradient id="shield-glow"><stop offset="0%" stopColor="#9aba67" stopOpacity=".2" /><stop offset="100%" stopColor="#9aba67" stopOpacity="0" /></radialGradient></defs>
        <circle cx="210" cy="140" r="135" fill="url(#shield-glow)" />
        <g fill="none" stroke="currentColor"><circle cx="210" cy="140" r="112" opacity=".12" /><circle cx="210" cy="140" r="86" opacity=".2" strokeDasharray="3 7" /><circle cx="210" cy="140" r="62" opacity=".18" /></g>
        <circle cx="103" cy="107" r="4" fill="#c8e6a4" /><circle cx="291" cy="168" r="3" fill="#c8e6a4" />
        <path d="m104 107 44 14m144 47-33-14" stroke="#b8d79f" opacity=".3" strokeDasharray="2 4" />
      </svg>
      <div className="relative -rotate-6 rounded-[28px] border border-[#a0c67b]/30 bg-linear-to-br from-[#465b37] to-[#263c2c] p-7 shadow-[0_15px_50px_#00000035,inset_0_1px_0_#ffffff15]"><ShieldCheck size={66} strokeWidth={1.25} className="text-[#d6eeaa]" /></div>
      <div className="absolute top-7 right-5 flex items-center gap-2 rounded-lg border border-white/10 bg-[#2d3b2d] px-3 py-2 text-[10px] tracking-wide text-[#d4e5c2]"><span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-[#c0e391] opacity-30" /><span className="relative size-1.5 rounded-full bg-[#c0e391]" /></span>PROTECTION ACTIVE</div>
      <div className="absolute bottom-6 left-3 flex items-center gap-2 rounded-lg border border-white/10 bg-[#2b392e] px-3 py-2 text-[11px] text-[#cbd8c4]"><Fingerprint size={15} className="text-[#c3df9d]" />Built around your security</div>
      <div className="absolute bottom-12 right-7 flex size-8 items-center justify-center rounded-full border border-white/10 bg-[#2b392e]"><LockKeyhole size={13} className="text-[#c3df9d]" /></div>
    </div>
  );
}

function SecurityCard() {
  return (
    <aside className="relative flex flex-col overflow-hidden rounded-2xl bg-[#233429] p-7 text-white sm:p-8">
      <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-[11px] font-medium tracking-[.15em] text-[#c0cbbd]"><ShieldCheck size={15} />THE SENTINEL STANDARD</span><Sparkles size={16} className="text-[#aac58b]" /></div>
      <h2 className="mt-7 text-[29px] leading-[1.25] font-medium tracking-[-1px]">Good security.<br /><span className="text-[#cde5a9]">Quietly working.</span></h2>
      <p className="mt-3 max-w-72 text-[13px] leading-6 text-[#b2beb0]">A safer space for your account. Protection that steps in when something isn’t right.</p>
      <ProtectionArt />
      <div className="mt-auto grid grid-cols-2 border-t border-white/12 pt-6">
        <div><div className="flex items-baseline gap-1.5"><span className="text-[28px] font-medium tracking-tight text-[#e2edda]">5</span><span className="text-xs text-[#acbca8]">failed attempts</span></div><p className="mt-1 text-[11px] text-[#9aaa97]">Before automatic lockout</p></div>
        <div className="border-l border-white/12 pl-6"><div className="flex items-baseline gap-1.5"><span className="text-[28px] font-medium tracking-tight text-[#e2edda]">15</span><span className="text-xs text-[#acbca8]">minutes</span></div><p className="mt-1 text-[11px] text-[#9aaa97]">To reset and try again</p></div>
      </div>
    </aside>
  );
}

function PolicyCards({ onLearn }: { onLearn: () => void }) {
  const policies = [
    { icon: LockKeyhole, title: "A pause, not a dead end", text: "Five failed sign-ins trigger a 15-minute lock. Your account stays protected." },
    { icon: Activity, title: "Guessing gets a speed limit", text: "Each client gets 20 sign-in attempts per minute. No room for endless guesses." },
    { icon: Eye, title: "Your activity, in plain sight", text: "See your last sign-in and 20 recent attempts. Stay in the know, always." },
  ];
  return <div className="grid gap-4 md:grid-cols-3">{policies.map(({ icon: Icon, title, text }) => <button onClick={onLearn} key={title} className="group rounded-xl border border-[#e4e7df] bg-white p-5 text-left transition hover:border-[#a9ba93] hover:shadow-sm"><div className="mb-4 flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-lg bg-[#f1f4eb] text-[#64794f]"><Icon size={18} strokeWidth={1.7} /></span><ArrowUpRight size={16} className="text-[#9aab8d] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /></div><h3 className="text-[13px] font-semibold tracking-[-.15px]">{title}</h3><p className="mt-2 text-xs leading-[1.8] text-[#808579]">{text}</p></button>)}</div>;
}

function AuthForm({ onSignedIn, onNotice }: { onSignedIn: (token: string) => Promise<void>; onNotice: (message: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState<Cooldown | null>(readCooldown);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const remaining = cooldown ? Math.max(0, Math.ceil((cooldown.until - now) / 1000)) : 0;
  const blocked = mode === "login" && remaining > 0 && (cooldown?.code === "rate_limited" || cooldown?.username === username.trim());

  function changeMode(next: "login" | "register") {
    setMode(next);
    setError("");
    setPassword("");
    setConfirm("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || blocked) return;
    setError("");
    if (mode === "register" && password !== confirm) {
      setError("Your passwords don’t match. Please check them and try again.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        await api("/auth/register", undefined, { username: username.trim(), password });
        changeMode("login");
        onNotice("Account created. You’re ready to sign in.");
      } else {
        const result = await api<{ token: string }>("/auth/login", undefined, { username: username.trim(), password });
        sessionStorage.removeItem("sentinel-cooldown");
        setCooldown(null);
        await onSignedIn(result.token);
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 429) {
        const next = { username: username.trim(), code: caught.code, until: Date.now() + caught.retryAfter * 1000 };
        sessionStorage.setItem("sentinel-cooldown", JSON.stringify(next));
        setCooldown(next);
      } else {
        setError(messageOf(caught));
      }
    } finally {
      setBusy(false);
    }
  }

  const inputClass = "w-full rounded-lg border border-[#dedfd8] bg-[#fdfdfa] py-3.5 pl-11 pr-4 text-[13px] text-[#293228] outline-none transition placeholder:text-[#a1a398] focus:border-[#84956b] focus:ring-3 focus:ring-[#d7e5bd]/40";
  return (
    <section className="rounded-2xl border border-[#e3e5dd] bg-white p-7 sm:p-8">
      <div className="mb-6 flex items-center justify-between"><span className="text-[10px] font-semibold tracking-[.17em] text-[#838c78]">ACCOUNT ACCESS</span><LockKeyhole size={16} className="text-[#8e9b7f]" /></div>
      <h2 className="text-[27px] font-semibold tracking-[-1px]">{mode === "login" ? "Welcome back." : "Make yourself at home."}</h2>
      <p className="mt-2 text-[13px] text-[#85897e]">{mode === "login" ? "Sign in to your own little corner of Sentinel." : "A new account. A more secure beginning."}</p>
      <div className="mt-6 mb-6 flex gap-1 rounded-lg bg-[#f2f3ee] p-1" aria-label="Account access">
        {(["login", "register"] as const).map((tab) => <button type="button" aria-pressed={mode === tab} onClick={() => changeMode(tab)} key={tab} className={`flex-1 rounded-md py-2.5 text-xs font-medium transition ${mode === tab ? "bg-white text-[#293528] shadow-[0_1px_4px_#0000000c]" : "text-[#868b7f] hover:text-[#384631]"}`}>{tab === "login" ? "Sign in" : "Create account"}</button>)}
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div><label htmlFor="username" className="mb-2 block text-xs font-medium">Username</label><div className="relative"><UserRound size={16} className="pointer-events-none absolute top-4 left-4 text-[#919987]" /><input id="username" name="username" value={username} onChange={(event) => { setUsername(event.target.value); setError(""); }} placeholder="Enter your username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={64} pattern="[a-zA-Z0-9_.\-]+" title="Letters, numbers, dots, dashes, and underscores only" className={inputClass} /></div></div>
        <div><label htmlFor="password" className="mb-2 block text-xs font-medium">Password</label><div className="relative"><KeyRound size={16} className="pointer-events-none absolute top-4 left-4 text-[#919987]" /><input id="password" name="password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "login" ? "Enter your password" : "Choose a strong password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required maxLength={1024} className={`${inputClass} pr-12`} /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute top-3 right-3 rounded p-1 text-[#919987] hover:text-[#34412c]">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></div>
        {mode === "register" && <div><label htmlFor="confirm-password" className="mb-2 block text-xs font-medium">Confirm password</label><div className="relative"><CheckCheck size={16} className="pointer-events-none absolute top-4 left-4 text-[#919987]" /><input id="confirm-password" name="confirm-password" type={showPassword ? "text" : "password"} value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Enter your password again" autoComplete="new-password" required maxLength={1024} className={inputClass} /></div></div>}
        {error && <div role="alert" className="rounded-lg border border-[#efd5cf] bg-[#fff5f1] px-3 py-3 text-xs leading-5 text-[#9b5342]">{error}</div>}
        {blocked && cooldown && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900"><div className="mb-1 flex items-center gap-2 font-semibold"><Clock3 size={15} />{cooldown.code === "account_locked" ? "Your account is temporarily locked" : "Sign-in attempt limit reached"}</div><p>{cooldown.code === "account_locked" ? "Five failed sign-ins triggered a 15-minute pause. An admin can unlock you early." : "This client has reached 20 attempts in one minute."}</p><p className="mt-2 font-medium">Try again at {new Date(cooldown.until).toLocaleTimeString()} · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")} remaining</p></div>}
        <button type="submit" disabled={busy || blocked} className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#d6ecab] px-4 py-3.5 text-[13px] font-semibold text-[#314026] transition hover:bg-[#c9e494] disabled:cursor-not-allowed disabled:opacity-60">{busy ? <LoaderCircle size={17} className="animate-spin" /> : <>{mode === "login" ? "Sign in to your account" : "Create your account"}<ArrowRight size={17} /></>}</button>
      </form>
      <div className="mt-5 flex items-center justify-center gap-1.5 text-[10px] text-[#92998a]"><ShieldCheck size={13} />Your password is securely hashed. Always.</div>
      <div className="mt-6 border-t border-[#f0f0eb] pt-5 text-center text-[11px] text-[#8b9182]">{mode === "login" ? "New around here?" : "Already part of Sentinel?"} <button onClick={() => changeMode(mode === "login" ? "register" : "login")} className="ml-1 font-semibold text-[#5b7343] hover:underline">{mode === "login" ? "Create an account" : "Sign in"}<ArrowUpRight size={11} className="ml-1 inline" /></button></div>
    </section>
  );
}

function AttemptTable({ attempts, loading, onRefresh }: { attempts: Attempt[]; loading: boolean; onRefresh: () => void }) {
  const [filter, setFilter] = useState<"all" | "success" | "failed">("all");
  const items = attempts.filter((attempt) => filter === "all" || (filter === "success" ? attempt.success : !attempt.success));
  return <section className="overflow-hidden rounded-xl border border-[#e3e5dd] bg-white"><div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eceee6] p-6"><div><h2 className="text-[16px] font-semibold tracking-tight">Sign-in activity</h2><p className="mt-1 text-xs text-[#8a9080]">Your 20 most recent attempts, newest first.</p></div><button onClick={onRefresh} disabled={loading} className="flex items-center gap-2 rounded-lg border border-[#e3e5db] px-3 py-2 text-xs text-[#707c63] hover:bg-[#f4f6ee] disabled:opacity-50"><RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh</button></div><div className="flex gap-5 border-b border-[#eceee6] px-6 pt-4">{(["all", "success", "failed"] as const).map((option) => <button key={option} onClick={() => setFilter(option)} className={`border-b-2 pb-3 text-xs transition ${filter === option ? "border-[#728553] font-semibold text-[#445533]" : "border-transparent text-[#909586] hover:text-[#445533]"}`}>{option === "all" ? "All attempts" : option === "success" ? "Successful" : "Unsuccessful"}</button>)}</div><div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-[#fafbf7] text-[10px] tracking-wider text-[#8d9581]"><tr><th className="px-6 py-3.5 font-medium">EVENT</th><th className="px-6 py-3.5 font-medium">DATE & TIME</th><th className="px-6 py-3.5 font-medium">RESULT</th></tr></thead><tbody>{items.map((attempt, index) => <tr key={`${attempt.at}-${index}`} className="border-t border-[#eff0eb]"><td className="px-6 py-4"><span className="flex items-center gap-3 whitespace-nowrap"><span className={`flex size-8 items-center justify-center rounded-lg ${attempt.success ? "bg-[#f0f5e9] text-[#749155]" : "bg-[#fbf0eb] text-[#b17a62]"}`}>{attempt.success ? <ArrowDownLeft size={15} /> : <ShieldEllipsis size={15} />}</span>Account sign-in</span></td><td className="px-6 py-4 whitespace-nowrap text-[#7e8675]">{dateTime(attempt.at)}</td><td className="px-6 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] ${attempt.success ? "bg-[#eef5e5] text-[#668548]" : "bg-[#fcf0e9] text-[#ad765f]"}`}>{attempt.success ? <Check size={11} /> : <X size={11} />}{attempt.success ? "Successful" : "Unsuccessful"}</span></td></tr>)}</tbody></table></div>{items.length === 0 && <div className="px-6 py-12 text-center"><Activity size={25} className="mx-auto mb-3 text-[#a5b393]" /><p className="text-sm text-[#68775b]">{loading ? "Loading your activity…" : "No attempts to show"}</p><p className="mt-1 text-xs text-[#939b87]">{loading ? "Just a moment." : "Sign-in attempts will appear here."}</p></div>}<div className="border-t border-[#eceee6] px-6 py-3.5 text-[10px] text-[#989f8e]">Showing {items.length} of {attempts.length} recent attempts · Times are in your local timezone</div></section>;
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("sentinel-token") || "");
  const [account, setAccount] = useState<Account | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [locks, setLocks] = useState<AccountLock[]>([]);
  const [page, setPage] = useState<Page>("account");
  const [loading, setLoading] = useState(Boolean(token));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [help, setHelp] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [tick, setTick] = useState(Date.now);

  const clearSession = useCallback(() => {
    sessionStorage.removeItem("sentinel-token");
    setToken("");
    setAccount(null);
    setAttempts([]);
    setLocks([]);
    setPage("account");
  }, []);

  const loadAccount = useCallback(async (session: string) => {
    const result = await fetchAccount(session);
    setAccount(result.account);
    setAttempts(result.attempts);
    setLocks(result.locks);
  }, []);

  useEffect(() => {
    if (!token) return;
    let current = true;
    fetchAccount(token).then((result) => {
      if (!current) return;
      setAccount(result.account);
      setAttempts(result.attempts);
      setLocks(result.locks);
    }).catch((caught) => {
      if (!current) return;
      if (caught instanceof ApiError && caught.status === 401) {
        clearSession();
      }
      setError(messageOf(caught));
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [token, clearSession]);

  useEffect(() => {
    const interval = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!help) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setHelp(false);
      if (event.key === "Tab") {
        const controls = document.querySelector('[role="dialog"]')?.querySelectorAll<HTMLButtonElement>("button");
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [help]);

  async function signedIn(session: string) {
    await loadAccount(session);
    sessionStorage.setItem("sentinel-token", session);
    setToken(session);
    setPage("account");
    setError("");
    setNotice("You’re signed in. Good to have you here.");
  }

  async function refresh() {
    setLoading(true);
    setError("");
    try { await loadAccount(token); }
    catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) clearSession();
      setError(messageOf(caught));
    } finally { setLoading(false); }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await api("/auth/logout", token, {});
      clearSession();
      setNotice("You’ve been safely signed out.");
      setError("");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) clearSession();
      else setError(messageOf(caught));
    } finally { setSigningOut(false); }
  }

  async function unlock(username: string) {
    setUnlocking(username);
    setError("");
    try {
      await api(`/admin/locks/${encodeURIComponent(username)}/unlock`, token, {});
      setLocks((current) => current.filter((lock) => lock.username !== username));
      setNotice(`${username} has been unlocked. Their failure count is reset.`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) clearSession();
      setError(messageOf(caught));
    } finally { setUnlocking(null); }
  }

  function navigate(next: Page) {
    setMobileNav(false);
    setError("");
    setNotice("");
    if (next === "activity" && !account) {
      setPage("account");
      setNotice("Sign in to see your account’s recent activity.");
    } else setPage(next);
  }

  const activeLocks = locks.filter((lock) => new Date(lock.locked_until).getTime() > tick);
  const navigation = [
    { page: "account" as const, label: "My account", icon: LayoutDashboard },
    { page: "activity" as const, label: "Sign-in activity", icon: Activity },
    { page: "security" as const, label: "Security policies", icon: ShieldCheck },
    ...(account?.username === "admin" ? [{ page: "admin" as const, label: "Account locks", icon: UsersRound }] : []),
  ];
  const currentLabel = navigation.find((item) => item.page === page)?.label || "My account";
  const headings: Record<Page, { eyebrow: string; title: string; subtitle: string }> = {
    account: { eyebrow: "YOUR PERSONAL SPACE", title: account ? `Good to see you, ${account.username}.` : "Your account, protected.", subtitle: account ? "A clear view of your account. A little extra peace of mind." : "Sign in, settle in. We’ll take care of keeping your account safe." },
    activity: { eyebrow: "NOTHING GOES UNNOTICED", title: "Every sign-in has a story.", subtitle: "Keep an eye on your account with a clear record of recent activity." },
    security: { eyebrow: "SECURITY BY DESIGN", title: "Built to keep you safe.", subtitle: "Simple, thoughtful safeguards. Always on, without getting in your way." },
    admin: { eyebrow: "ADMINISTRATOR WORKSPACE", title: "A helping hand, when needed.", subtitle: "Review locked usernames and restore access before the timer runs out." },
  };
  const heading = headings[page];

  return (
    <div className="min-h-screen bg-[#f7f8f2] font-sans text-[#30372b] antialiased selection:bg-[#d6ecab] [&_button]:cursor-pointer [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-offset-4 [&_button]:focus-visible:outline-[#829964] [&_button:disabled]:cursor-not-allowed">
      <aside className={`${mobileNav ? "fixed inset-y-0 left-0 z-40 flex shadow-xl" : "hidden lg:flex"} w-[232px] flex-col border-r border-[#e5e8de] bg-[#fcfcf8] lg:fixed lg:inset-y-0`}>
        <a href="/" className="flex h-[88px] items-center gap-2.5 px-7"><span className="flex size-9 items-center justify-center rounded-[10px] bg-[#26382a] text-[#d6ecab]"><ShieldCheck size={23} strokeWidth={1.7} /></span><span className="text-[23px] font-semibold tracking-[-1px]">sentinel<span className="text-[#8ba56e]">.</span></span></a>
        <div className="mx-5 mt-5 flex items-center gap-3 rounded-lg border border-[#e2e6d9] bg-white p-3"><span className="flex size-8 items-center justify-center rounded-md bg-[#f0f3e8] text-[#7f8f69]"><Shield size={17} strokeWidth={1.5} /></span><div><p className="text-[11px] font-semibold">Personal workspace</p><p className="mt-1 text-[9px] text-[#919986]">A safer place to sign in</p></div></div>
        <p className="mt-9 mb-3 px-7 text-[9px] font-semibold tracking-[.15em] text-[#a1a793]">WORKSPACE</p>
        <nav className="space-y-1.5 px-4">{navigation.map(({ page: destination, label, icon: Icon }) => <button key={destination} onClick={() => navigate(destination)} className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-xs transition ${page === destination ? "bg-[#edf1e4] font-semibold text-[#52643c]" : "text-[#858b7a] hover:bg-[#f1f3eb] hover:text-[#52643c]"}`}><Icon size={17} strokeWidth={1.7} />{label}{destination === "admin" && activeLocks.length > 0 && <span className="ml-auto rounded bg-[#d6e5bf] px-1.5 py-0.5 text-[10px]">{activeLocks.length}</span>}{page === destination && destination !== "admin" && <span className="ml-auto size-1.5 rounded-full bg-[#899f68]" />}</button>)}</nav>
        <div className="mx-5 mt-auto mb-6"><div className="rounded-xl border border-[#e1e7d7] bg-[#f2f5e9] p-4"><span className="flex size-7 items-center justify-center rounded-full bg-[#e3ebd5] text-[#778c58]"><ShieldCheck size={15} /></span><h3 className="mt-3 text-[11px] font-semibold">Peace of mind, built in.</h3><p className="mt-2 text-[10px] leading-[1.8] text-[#8c957e]">Your account’s safety isn’t an extra. It’s the whole idea.</p><button onClick={() => { setHelp(true); setMobileNav(false); }} className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-[#687e4a]">How we protect you<ArrowRight size={12} /></button></div><button onClick={() => { setHelp(true); setMobileNav(false); }} className="mt-5 flex items-center gap-2 px-1 text-[11px] text-[#8b9280]"><CircleHelp size={15} />A little help</button></div>
      </aside>
      {mobileNav && <button aria-label="Close navigation" onClick={() => setMobileNav(false)} className="fixed inset-0 z-30 bg-black/30 lg:hidden" />}
      <div className="lg:ml-[232px]">
        <header className="flex h-[88px] items-center justify-between gap-4 border-b border-[#e5e8de] bg-[#fcfcf8]/80 px-5 sm:px-9 lg:px-11"><div className="flex items-center gap-3"><button aria-label="Open navigation" onClick={() => setMobileNav(true)} className="rounded-lg p-1.5 text-[#667759] lg:hidden"><Menu size={20} /></button><span className="hidden text-xs text-[#929886] sm:inline">Workspace</span><ChevronRight size={13} className="hidden text-[#bac0ae] sm:block" /><span className="text-xs font-medium text-[#5e6a50]">{currentLabel}</span></div><div className="flex items-center gap-5"><span className="hidden items-center gap-1.5 text-[10px] text-[#869579] sm:flex"><span className="size-1.5 rounded-full bg-[#8aaa6b]" />Security is active</span><span className="hidden h-5 w-px bg-[#e1e5d9] sm:block" />{account ? <div className="flex items-center gap-2.5"><span className="flex size-8 items-center justify-center rounded-full border border-[#dbe3ce] bg-[#ebf0e1] text-xs font-semibold text-[#6b7f50]">{account.username.slice(0, 2).toUpperCase()}</span><span className="max-w-28 truncate text-xs font-medium">{account.username}</span><button onClick={signOut} disabled={signingOut} aria-label="Sign out" title="Sign out" className="ml-1 rounded p-1.5 text-[#8c967e] hover:bg-[#edf1e4]">{signingOut ? <LoaderCircle size={16} className="animate-spin" /> : <LogOut size={16} />}</button></div> : <span className="flex items-center gap-2 text-[11px] text-[#7e8970]"><span className="flex size-8 items-center justify-center rounded-full border border-[#e4e8dc] bg-[#f2f4eb]"><UserRound size={15} /></span>Guest</span>}</div></header>
        <main className="mx-auto max-w-[1260px] px-5 pt-9 pb-7 sm:px-9 lg:px-11 lg:pt-11">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><div className="mb-3 flex items-center gap-2 text-[9px] font-semibold tracking-[.16em] text-[#929d80]"><span className="h-px w-5 bg-[#9db180]" />{heading.eyebrow}</div><h1 className="text-[30px] leading-tight font-semibold tracking-[-1.25px] sm:text-[35px]">{heading.title}</h1><p className="mt-3 text-[13px] leading-6 text-[#8a917e]">{heading.subtitle}</p></div><Badge>Protected by Sentinel</Badge></div>
          {(notice || error) && <div role={error ? "alert" : "status"} className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs leading-5 ${error ? "border-[#efd5cf] bg-[#fff5f1] text-[#9b5342]" : "border-[#dce7ca] bg-[#f0f5e7] text-[#637b46]"}`}><span className="flex items-center gap-2">{error ? <ShieldEllipsis size={16} className="shrink-0" /> : <Check size={16} className="shrink-0" />}{error || notice}</span><button aria-label="Dismiss message" onClick={() => { setError(""); setNotice(""); }} className="rounded p-1"><X size={14} /></button></div>}

          {page === "account" && !account && (loading ? <div className="flex min-h-[400px] items-center justify-center gap-3 text-sm text-[#7e8e68]"><LoaderCircle size={20} className="animate-spin" />Opening your workspace…</div> : <><div className="grid items-stretch gap-5 xl:grid-cols-[1.06fr_1fr]"><AuthForm onSignedIn={signedIn} onNotice={setNotice} /><SecurityCard /></div><div className="mt-8 mb-4 flex items-center gap-3"><h2 className="text-[11px] font-semibold text-[#78866a]">A few things looking out for you</h2><span className="h-px flex-1 bg-[#e2e7d8]" /><span className="text-[9px] tracking-wider text-[#9ba38e]">ALWAYS ON</span></div><PolicyCards onLearn={() => navigate("security")} /></>)}

          {page === "account" && account && <><div className="mb-6 grid gap-4 sm:grid-cols-3"><div className="rounded-xl border border-[#e0e5d7] bg-white p-6"><div className="mb-5 flex items-center justify-between text-[#839471]"><UserRound size={19} /><Badge>Signed in</Badge></div><p className="text-[10px] tracking-wider text-[#929d82]">YOUR ACCOUNT</p><h2 className="mt-2 truncate text-[23px] font-semibold tracking-tight">{account.username}</h2><p className="mt-2 text-[11px] text-[#98a08a]">Account #{account.id}{account.username === "admin" ? " · Administrator" : " · Personal"}</p></div><div className="rounded-xl border border-[#e0e5d7] bg-white p-6"><Clock3 size={19} className="mb-5 text-[#839471]" /><p className="text-[10px] tracking-wider text-[#929d82]">LAST SIGN-IN</p><h2 className="mt-3 text-sm font-semibold">{dateTime(account.last_login_at)}</h2><p className="mt-3 text-[11px] text-[#98a08a]">In your local timezone</p></div><div className="rounded-xl border border-[#dce5ce] bg-[#eef3e5] p-6"><ShieldCheck size={19} className="mb-5 text-[#78965a]" /><p className="text-[10px] tracking-wider text-[#8b9c78]">SECURITY STATUS</p><h2 className="mt-2 text-[23px] font-semibold tracking-tight text-[#526d3b]">Protected</h2><p className="mt-2 text-[11px] text-[#8a9c76]">Lockout & rate limiting enabled</p></div></div><AttemptTable attempts={attempts} loading={loading} onRefresh={refresh} /><div className="mt-5 flex justify-end"><button onClick={signOut} disabled={signingOut} className="flex items-center gap-2 rounded-lg border border-[#dfe5d5] bg-white px-4 py-2.5 text-xs text-[#778669]">{signingOut ? <LoaderCircle size={14} className="animate-spin" /> : <LogOut size={14} />}Sign out of your account</button></div></>}

          {page === "activity" && account && <AttemptTable attempts={attempts} loading={loading} onRefresh={refresh} />}

          {page === "security" && <><div className="grid gap-5 xl:grid-cols-[1fr_1.06fr]"><SecurityCard /><section className="rounded-2xl border border-[#e3e5dd] bg-white p-8"><span className="text-[10px] font-semibold tracking-[.15em] text-[#929e81]">THOUGHTFUL PROTECTION</span><h2 className="mt-5 text-[25px] font-semibold tracking-tight">Less worrying.<br />More being yourself.</h2><div className="mt-7 space-y-6">{[{ title: "Your username gets a safety net", text: "After 5 consecutive incorrect sign-ins, your username is locked for 15 minutes — even with the right password. A successful sign-in resets the count." }, { title: "Every client has a fair limit", text: "A maximum of 20 attempts in any rolling minute keeps guessing in check. The form tells you exactly when you can try again." }, { title: "Sometimes, a little help is all it takes", text: "An administrator can unlock your username early and reset its failed sign-in count. Your password never needs to be shared." }].map((policy, index) => <div key={policy.title} className="flex gap-4"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#edf3e4] text-[10px] font-semibold text-[#7a9060]">0{index + 1}</span><div><h3 className="text-[13px] font-semibold">{policy.title}</h3><p className="mt-2 text-xs leading-6 text-[#89917e]">{policy.text}</p></div></div>)}</div></section></div><div className="mt-6 rounded-xl border border-[#e1e7d6] bg-[#f0f4e7] p-5"><p className="flex items-center gap-2 text-xs font-medium text-[#6e8453]"><KeyRound size={16} />Your password is hashed. Your session is yours.</p><p className="mt-2 text-xs leading-6 text-[#89977a]">Passwords are stored as secure hashes, never plain text. Sign-in tokens expire after 7 days and are revoked when you sign out.</p></div></>}

          {page === "admin" && account?.username === "admin" && <section className="overflow-hidden rounded-xl border border-[#e3e5dd] bg-white"><div className="flex items-center justify-between gap-4 border-b border-[#e8ecdf] p-6"><div><h2 className="flex items-center gap-2 text-base font-semibold">Locked usernames<span className="rounded-md bg-[#edf2e5] px-2 py-0.5 text-xs text-[#7a905c]">{activeLocks.length}</span></h2><p className="mt-2 text-xs text-[#929b85]">Unlocking restores sign-in access and resets consecutive failures.</p></div><button onClick={refresh} disabled={loading} aria-label="Refresh locked usernames" className="rounded-lg border border-[#e2e7d8] p-2.5 text-[#81906e]"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button></div>{activeLocks.length === 0 ? <div className="px-6 py-20 text-center"><span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-[#f0f5e7] text-[#89a567]"><ShieldCheck size={30} strokeWidth={1.5} /></span><h3 className="mt-5 text-lg font-semibold tracking-tight">All clear. A good place to be.</h3><p className="mt-2 text-xs text-[#949e87]">There are no currently locked usernames.</p></div> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-[#fafbf7] text-[10px] tracking-wide text-[#929b85]"><tr><th className="px-6 py-4 font-medium">USERNAME</th><th className="px-6 py-4 font-medium">LOCKED UNTIL</th><th className="px-6 py-4 font-medium">TIME REMAINING</th><th className="px-6 py-4 font-medium">ACTION</th></tr></thead><tbody>{activeLocks.map((lock) => <tr key={lock.username} className="border-t border-[#ecf0e4]"><td className="px-6 py-5 font-medium"><span className="flex items-center gap-2"><LockKeyhole size={14} className="text-[#9c8d62]" />{lock.username}</span></td><td className="px-6 py-5 whitespace-nowrap text-[#8a947a]">{dateTime(lock.locked_until)}</td><td className="px-6 py-5 text-[#aa9168]">{Math.ceil((new Date(lock.locked_until).getTime() - tick) / 60000)} min</td><td className="px-6 py-5"><button onClick={() => unlock(lock.username)} disabled={unlocking !== null} className="flex items-center gap-2 rounded-lg bg-[#e7f0d7] px-3 py-2 font-medium text-[#6a834c] hover:bg-[#d8e8bd] disabled:opacity-50">{unlocking === lock.username ? <LoaderCircle size={13} className="animate-spin" /> : <UnlockKeyhole size={13} />}Unlock</button></td></tr>)}</tbody></table></div>}<div className="border-t border-[#e8ecdf] px-6 py-4 text-[10px] text-[#9aa28e]">Locks expire automatically after 15 minutes. Refresh to see new locks.</div></section>}

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#e1e6d7] pt-5 text-[10px] text-[#9ca48f]"><span className="flex items-center gap-1.5"><ShieldCheck size={12} />A little more secure. A little more at ease.</span><div className="flex items-center gap-4"><button onClick={() => setHelp(true)} className="hover:text-[#657a4a]">About your security</button><span className="h-3 w-px bg-[#dce2d2]" /><span>Sentinel © {new Date().getFullYear()}</span></div></footer>
        </main>
      </div>
      {help && <div onClick={() => setHelp(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#1b291b]/40 p-5 backdrop-blur-sm"><section role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(event) => event.stopPropagation()} className="relative w-full max-w-lg rounded-2xl border border-[#e5eadc] bg-[#fcfcf8] p-8 shadow-xl"><button autoFocus aria-label="Close security information" onClick={() => setHelp(false)} className="absolute top-5 right-5 rounded-lg p-1.5 text-[#849674]"><X size={18} /></button><span className="flex size-12 items-center justify-center rounded-xl bg-[#e9f1db] text-[#779551]"><ShieldCheck size={25} /></span><h2 id="help-title" className="mt-5 text-[24px] font-semibold tracking-tight">We’re looking out for you.</h2><p className="mt-3 text-[13px] leading-6 text-[#89957b]">Sentinel makes account security simple. Register a username and password, then sign in to see your recent account activity.</p><div className="mt-5 space-y-4 text-xs leading-6 text-[#768566]"><p><strong className="text-[#4b5e39]">Locked out?</strong> Wait 15 minutes after 5 consecutive failed sign-ins, or ask your administrator to unlock your username early.</p><p><strong className="text-[#4b5e39]">Too many attempts?</strong> Each client is limited to 20 sign-in attempts per minute. Follow the countdown on the sign-in form.</p><p><strong className="text-[#4b5e39]">Administrator?</strong> Sign in as admin with the password configured by your operator. No default admin password exists.</p></div><button onClick={() => setHelp(false)} className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-[#d6ecab] py-3 text-xs font-semibold text-[#475e30]">Got it. Peace of mind.<Check size={15} /></button></section></div>}
    </div>
  );
}
