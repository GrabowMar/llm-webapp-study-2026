import { useCallback, useEffect, useState } from "react";
import { api, ApiError, currency, errorMessage, type Account, type Transfer, type TransferPage } from "./api";
import { AuthForm } from "./components/AuthForm";
import { BalanceCard } from "./components/BalanceCard";
import { History } from "./components/History";
import { Icon, Logo } from "./components/Icon";
import { TransferForm } from "./components/TransferForm";
import { Benefits, WelcomeNote } from "./components/Welcome";

function storedToken() {
  try { return sessionStorage.getItem("folio-token") || ""; } catch { return ""; }
}

function saveToken(token: string) {
  try {
    if (token) sessionStorage.setItem("folio-token", token);
    else sessionStorage.removeItem("folio-token");
  } catch { return; }
}

export default function App() {
  const [token, setToken] = useState(storedToken);
  const [account, setAccount] = useState<Account | null>(null);
  const [csrf, setCsrf] = useState("");
  const [history, setHistory] = useState<TransferPage | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [refresh, setRefresh] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [notice, setNotice] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [activeNav, setActiveNav] = useState("overview");
  const [loggingOut, setLoggingOut] = useState(false);

  const clearSession = useCallback(() => {
    saveToken("");
    setToken("");
    setAccount(null);
    setCsrf("");
    setHistory(null);
    setPage(1);
    setAccountError("");
    setHistoryError("");
    setActiveNav("overview");
  }, []);

  const expired = useCallback(() => {
    clearSession();
    setNotice("Your session has expired. Please sign in again.");
  }, [clearSession]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setAccountError("");
    Promise.all([api<Account>("/account", token), api<{ csrf_token: string }>("/auth/csrf", token)])
      .then(([account, csrf]) => { if (active) { setAccount(account); setCsrf(csrf.csrf_token); } })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) expired();
        else setAccountError(errorMessage(error));
      });
    return () => { active = false; };
  }, [token, refresh, expired]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setHistoryLoading(true);
    setHistoryError("");
    api<TransferPage>(`/transfers?page=${page}&page_size=${pageSize}`, token)
      .then((history) => { if (active) setHistory(history); })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) expired();
        else setHistoryError(errorMessage(error));
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [token, page, pageSize, refresh, expired]);

  function navigate(section: string) {
    setActiveNav(section);
    const target = section === "overview" ? "overview" : account ? section === "transfers" ? "send-money" : "activity" : "auth";
    document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!account && section !== "overview") document.getElementById("username")?.focus({ preventScroll: true });
  }

  function startAccount() {
    setAuthMode("register");
    document.getElementById("auth")?.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("username")?.focus({ preventScroll: true });
  }

  function authenticated(token: string, message: string) {
    saveToken(token);
    setToken(token);
    setNotice(message);
    setActiveNav("overview");
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const result = await api<{ message: string }>("/auth/logout", token, { method: "POST", headers: { "X-CSRF-Token": csrf } });
      clearSession();
      setNotice(result.message);
      setAuthMode("login");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expired();
      else setAccountError(errorMessage(error));
    } finally {
      setLoggingOut(false);
    }
  }

  function sent(transfer: Transfer) {
    setNotice(`${currency(transfer.amount)} sent to @${transfer.to_username}. A little good, delivered.`);
    setPage(1);
    setRefresh((value) => value + 1);
  }

  const date = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const initialLoading = Boolean(token) && !account;

  return <div className="min-h-screen lg:flex">
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[218px] flex-col bg-forest px-5 py-8 text-white lg:flex xl:w-[236px]">
      <a href="/" aria-label="Folio home" className="ml-3 w-fit rounded"><Logo /></a>
      <div className="mt-14 px-3 text-[8px] font-medium tracking-[2px] text-white/35 uppercase">Your everyday banking</div>
      <nav aria-label="Main navigation" className="mt-4 space-y-1.5">
        {([{ key: "overview", label: "Overview", icon: "overview" }, { key: "transfers", label: "Send money", icon: "arrow-up-right" }, { key: "activity", label: "Transactions", icon: "arrows" }] as const).map((item) => <button type="button" key={item.key} onClick={() => navigate(item.key)} aria-current={activeNav === item.key ? "page" : undefined} className={`flex w-full items-center gap-3.5 rounded-lg px-3.5 py-3 text-xs transition ${activeNav === item.key ? "bg-white/[0.09] font-medium text-lime" : "text-white/55 hover:bg-white/5 hover:text-white"}`}><Icon name={item.icon} className="h-[17px] w-[17px]" />{item.label}{activeNav === item.key && <span className="ml-auto h-1 w-1 rounded-full bg-lime" />}</button>)}
      </nav>
      <div className="mt-auto">
        <div className="mx-1 rounded-xl border border-white/10 px-4 py-4"><span className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.07] text-lime"><Icon name="sparkles" className="h-4 w-4" /></span><p className="text-xs font-medium text-white/85">A little less complicated.</p><p className="mt-1.5 text-[10px] leading-[1.7] text-white/40">That’s how money should feel.<br />Make yourself at home.</p></div>
        <div className="mt-7 flex items-center gap-2 px-3 text-[9px] text-white/35"><Icon name="shield" className="h-3.5 w-3.5" />Your space. Safely kept.</div>
        {account && <div className="mt-6 flex items-center gap-2.5 border-t border-white/10 px-2 pt-5"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime/15 text-xs font-medium text-lime">{account.username[0].toUpperCase()}</span><div className="min-w-0"><p className="max-w-[115px] truncate text-[11px] font-medium">{account.username}</p><p className="mt-0.5 text-[9px] text-white/35">Personal account</p></div><button type="button" onClick={() => void logout()} disabled={loggingOut || !csrf} aria-label="Sign out" className="ml-auto rounded p-1.5 text-white/40 hover:bg-white/10 hover:text-white disabled:opacity-40"><Icon name="logout" className="h-4 w-4" /></button></div>}
      </div>
    </aside>
    <div className="min-w-0 flex-1 lg:ml-[218px] xl:ml-[236px]">
      <header className="flex min-h-[78px] items-center justify-between gap-4 border-b border-line bg-white/60 px-5 sm:px-9 xl:px-12">
        <div className="lg:hidden"><Logo dark /></div><div className="hidden items-center gap-2.5 lg:flex"><span className="text-xs font-medium">Personal banking</span><span className="text-line">/</span><span className="text-xs text-muted">{activeNav === "overview" ? "Overview" : activeNav === "transfers" ? "Send money" : "Transactions"}</span></div>
        <div className="flex items-center gap-5"><span className="hidden text-[11px] text-muted sm:block">{date}</span>{account ? <div className="flex items-center gap-3"><span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#dce5cf] bg-[#edf3e5] text-xs font-semibold text-[#638048]">{account.username[0].toUpperCase()}</span><span className="hidden max-w-32 truncate text-xs font-medium sm:block">{account.username}</span><button type="button" onClick={() => void logout()} disabled={loggingOut || !csrf} className="rounded-md border border-line px-3 py-2 text-[11px] text-muted transition hover:bg-white hover:text-forest disabled:opacity-50">{loggingOut ? "Signing out…" : "Sign out"}</button></div> : <span className="flex items-center gap-1.5 rounded-full border border-[#e0e7d5] bg-[#eef3e6] px-3 py-1.5 text-[9px] font-medium text-[#6f8357]"><span className="h-1.5 w-1.5 rounded-full bg-[#8ea66d]" />A fresh perspective</span>}</div>
      </header>
      <nav className="flex gap-2 border-b border-line bg-white/40 px-5 py-2 lg:hidden" aria-label="Mobile navigation">{[{ key: "overview", label: "Overview" }, { key: "transfers", label: "Send money" }, { key: "activity", label: "Transactions" }].map((item) => <button key={item.key} type="button" onClick={() => navigate(item.key)} aria-current={activeNav === item.key ? "page" : undefined} className={`rounded-md px-3 py-2 text-[11px] ${activeNav === item.key ? "bg-[#eaf0df] font-medium text-forest" : "text-muted"}`}>{item.label}</button>)}</nav>
      <main id="overview" className="mx-auto max-w-[1360px] scroll-mt-5 px-5 pt-8 pb-5 sm:px-9 sm:pt-10 xl:px-12">
        <div className="mb-7 flex items-end justify-between gap-4"><div><p className="mb-2 text-[9px] font-medium tracking-[2px] text-[#87917e] uppercase">{account ? "A good day to make things happen" : "A simpler home for your money"}</p><h1 className="text-[29px] leading-tight font-semibold tracking-[-1.2px] sm:text-[34px]">{account ? <>Welcome back, <span className="break-all">{account.username}</span><span className="text-[#8da76b]">.</span></> : <>Your money, made simple<span className="text-[#8da76b]">.</span></>}</h1><p className="mt-2.5 text-xs leading-relaxed text-muted">{account ? "A little clarity for your everyday. Here’s where you stand." : "Less to figure out. More to look forward to. Welcome to Folio."}</p></div>{!account && !initialLoading && <button type="button" onClick={startAccount} className="hidden shrink-0 items-center gap-2 rounded-lg border border-[#d9e1cc] bg-[#edf2e4] px-4 py-2.5 text-[11px] font-medium transition hover:bg-lime sm:flex">Open an account<Icon name="plus" className="h-3.5 w-3.5" /></button>}</div>
        {notice && <div role="status" className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#dce8cc] bg-[#edf4e4] px-4 py-3 text-xs leading-relaxed text-[#536d3e]"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" /><span className="flex-1">{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss message" className="rounded p-0.5 hover:bg-[#dfeacc]"><Icon name="close" className="h-3.5 w-3.5" /></button></div>}
        {accountError && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-4 text-xs text-red-700"><span>{accountError}</span><button type="button" onClick={() => setRefresh((value) => value + 1)} className="rounded font-medium underline underline-offset-4">Try again</button></div>}
        {initialLoading ? <div role="status" className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-line bg-white"><Icon name="refresh" className="mb-4 h-6 w-6 animate-spin text-[#8aa85f]" /><p className="text-sm text-muted">Making yourself at home…</p></div> : <>
          <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_1fr] min-[900px]:grid-cols-[1.25fr_1fr]">
            <div className="space-y-5"><BalanceCard account={account} onTransfer={account ? () => navigate("transfers") : startAccount} />{account ? <section className="flex items-center gap-4 rounded-xl border border-line bg-white px-6 py-5"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f0f4e8] text-[#7b9463]"><Icon name="shield" className="h-5 w-5" /></span><div><h2 className="text-xs font-semibold">Every transfer, taken care of.</h2><p className="mt-1.5 text-[11px] leading-relaxed text-muted">Instant delivery. No transfer fees. A clear record, every time.</p></div></section> : <WelcomeNote onStart={startAccount} />}</div>
            {account ? <TransferForm account={account} token={token} csrf={csrf} onSent={sent} onExpired={expired} /> : <AuthForm onAuthenticated={authenticated} mode={authMode} setMode={setAuthMode} />}
          </div>
          {account ? <div className="mt-7"><History history={history} loading={historyLoading} error={historyError} page={page} setPage={setPage} pageSize={pageSize} setPageSize={(size) => { setPageSize(size); setPage(1); }} onRetry={() => setRefresh((value) => value + 1)} onTransfer={() => navigate("transfers")} token={token} onExpired={expired} /></div> : <Benefits />}
        </>}
        <footer className="mt-9 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 pb-2 text-[9px] text-[#939b8d]"><span>© {new Date().getFullYear()} Folio. A little more peace of mind.</span><span className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-[#93a97b]" />Thoughtfully simple. By design.</span></footer>
      </main>
    </div>
  </div>;
}
