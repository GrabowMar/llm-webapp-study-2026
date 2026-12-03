import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowDownToLine, ArrowRight, BarChart3, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, FolderClosed, Leaf, ListFilter, LoaderCircle, LogOut, Menu, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { api, ApiError, downloadCsv } from "./api";
import { AuthModal, buttonClass, Field, inputClass, Logo, Modal, primaryClass, ProjectSummary } from "./components";
import { demoEntries, formatHours, localDate, periodDates, projectColors, queryFor } from "./types";
import type { Entry, EntryForm, EntryPage, Filters, Summary } from "./types";

const blankForm = (): EntryForm => ({ project: "", description: "", hours: "", date: localDate() });
const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en", { month: "short", day: "numeric" });
const initialToken = () => { try { return localStorage.getItem("tempo-token"); } catch { return null; } };
function persistToken(token: string | null) {
  try { if (token) localStorage.setItem("tempo-token", token); else localStorage.removeItem("tempo-token"); }
  catch { return; }
}

export default function App() {
  const [token, setToken] = useState<string | null>(initialToken);
  const [username, setUsername] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [view, setView] = useState<"timesheet" | "projects">("timesheet");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [period, setPeriod] = useState("month");
  const [filters, setFilters] = useState<Filters>({ ...periodDates("month"), project: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [data, setData] = useState<EntryPage>({ items: [], total: 0, page: 1, page_size: 5 });
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [form, setForm] = useState<EntryForm>(blankForm);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [editForm, setEditForm] = useState<EntryForm>(blankForm);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editError, setEditError] = useState("");
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [exporting, setExporting] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const projectInput = useRef<HTMLInputElement>(null);

  const closeAuth = useCallback(() => setAuthMode(null), []);
  const closeDelete = useCallback(() => setDeleting(null), []);
  const clearSession = useCallback(() => {
    persistToken(null);
    setToken(null); setUsername(""); setEditing(null); setDeleting(null); setForm(blankForm()); setPage(1);
  }, []);
  const handleError = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) { clearSession(); setAuthMode("login"); }
    setError(failure instanceof Error ? failure.message : "Something went wrong. Please try again.");
  }, [clearSession]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api<{ username: string }>("/auth/me", token).then((result) => { if (active) setUsername(result.username); }).catch((failure) => { if (active) handleError(failure); });
    return () => { active = false; };
  }, [token, handleError]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const query = queryFor(filters);
    query.set("page", String(page)); query.set("page_size", String(pageSize));
    setLoading(true); setError("");
    Promise.all([
      api<EntryPage>(`/entries?${query}`, token, { signal: controller.signal }),
      api<{ items: Summary[] }>(`/summary?${queryFor(filters)}`, token, { signal: controller.signal }),
      api<{ items: string[] }>("/projects", token, { signal: controller.signal }),
    ]).then(([entries, summary, suggestions]) => {
      if (controller.signal.aborted) return;
      if (page > 1 && entries.items.length === 0) { setPage(Math.max(1, Math.ceil(entries.total / pageSize))); return; }
      setData(entries); setSummaries(summary.items); setProjects(suggestions.items);
    }).catch((failure) => { if (!controller.signal.aborted) handleError(failure); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, filters, page, pageSize, revision, handleError]);

  const preview = useMemo(() => {
    const entries = demoEntries.filter((entry) => (!filters.start_date || entry.date >= filters.start_date) && (!filters.end_date || entry.date <= filters.end_date) && (!filters.project || entry.project === filters.project));
    const totals = new Map<string, number>();
    entries.forEach((entry) => totals.set(entry.project, (totals.get(entry.project) || 0) + entry.hours));
    return { entries: { items: entries.slice((page - 1) * pageSize, page * pageSize), total: entries.length, page, page_size: pageSize }, summary: [...totals].map(([project, hours]) => ({ project, hours })), projects: [...new Set(demoEntries.map((entry) => entry.project))] };
  }, [filters, page, pageSize]);

  const current = token ? data : preview.entries;
  const currentSummary = token ? summaries : preview.summary;
  const currentProjects = token ? projects : preview.projects;
  const totalHours = currentSummary.reduce((sum, item) => sum + item.hours, 0);
  const totalPages = Math.max(1, Math.ceil(current.total / pageSize));
  const periodLabel = period === "month" ? "This month" : period === "week" ? "This week" : period === "today" ? "Today" : period === "all" ? "All time" : "Custom period";
  const filterInvalid = !!(filters.start_date && filters.end_date && filters.start_date > filters.end_date);

  function updateFilters(next: Partial<Filters>) { setFilters((previous) => ({ ...previous, ...next })); setPage(1); setEditing(null); }
  function selectPeriod(value: string) { setPeriod(value); if (value !== "custom") updateFilters(periodDates(value)); }
  function signedIn(nextToken: string, name: string) {
    persistToken(nextToken);
    setData({ items: [], total: 0, page: 1, page_size: pageSize }); setSummaries([]); setProjects([]);
    setToken(nextToken); setUsername(name); setAuthMode(null); setError(""); setPage(1); setFilters({ ...periodDates("month"), project: "" }); setPeriod("month"); setToast(`Welcome, ${name}. Make yourself at home.`);
  }
  async function signOut() {
    try { await api("/auth/logout", token, { method: "POST" }); clearSession(); setError(""); setToast("You’ve been signed out."); }
    catch (failure) { handleError(failure); }
  }
  async function addEntry(event: FormEvent) {
    event.preventDefault();
    if (!token) { setAuthMode("register"); return; }
    setBusy(true); setFieldErrors({}); setFormError("");
    try {
      await api<Entry>("/entries", token, { method: "POST", body: JSON.stringify({ ...form, hours: form.hours }) });
      setForm((previous) => ({ ...blankForm(), project: previous.project, date: previous.date })); setPage(1); setRevision((value) => value + 1); setToast("Time logged. A little more progress.");
    } catch (failure) {
      if (failure instanceof ApiError) { setFieldErrors(failure.errors); if (failure.status === 401) handleError(failure); }
      setFormError(failure instanceof Error ? failure.message : "Could not save entry.");
    } finally { setBusy(false); }
  }
  function beginEdit(entry: Entry) {
    if (!token) { setAuthMode("login"); return; }
    setEditing(entry); setEditForm({ project: entry.project, description: entry.description, hours: String(entry.hours), date: entry.date }); setEditErrors({}); setEditError("");
  }
  async function saveEdit(event: FormEvent) {
    event.preventDefault(); if (!editing || !token) return;
    setBusy(true); setEditErrors({}); setEditError("");
    const changed: Record<string, string> = {};
    for (const field of ["project", "description", "hours", "date"] as const) if (editForm[field] !== String(editing[field])) changed[field] = editForm[field];
    try {
      await api(`/entries/${editing.id}`, token, { method: "PATCH", body: JSON.stringify(changed) });
      setEditing(null); setRevision((value) => value + 1); setToast("Entry updated.");
    } catch (failure) {
      if (failure instanceof ApiError) { setEditErrors(failure.errors); if (failure.status === 401) handleError(failure); }
      setEditError(failure instanceof Error ? failure.message : "Could not update entry.");
    } finally { setBusy(false); }
  }
  async function confirmDelete() {
    if (!deleting || !token) return;
    setBusy(true); setDeleteError("");
    try { await api(`/entries/${deleting.id}`, token, { method: "DELETE" }); setDeleting(null); setRevision((value) => value + 1); setToast("Entry deleted."); }
    catch (failure) { setDeleteError(failure instanceof Error ? failure.message : "Could not delete entry."); if (failure instanceof ApiError && failure.status === 401) handleError(failure); }
    finally { setBusy(false); }
  }
  async function exportFile(kind: "entries" | "summary") {
    if (!token) { setAuthMode("login"); return; }
    setExporting(kind);
    try { await downloadCsv(kind, queryFor(filters, kind === "entries").toString(), token); setToast(kind === "entries" ? "Your timesheet is ready to download." : "Your project totals are ready to download."); }
    catch (failure) { handleError(failure); }
    finally { setExporting(null); }
  }

  return <div className="min-h-screen lg:flex">
    <aside className={`${mobileMenu ? "flex" : "hidden"} fixed inset-y-0 left-0 z-40 w-[224px] flex-col border-r border-[#e2e7dc] bg-[#eff2e9] px-5 py-7 lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0`}>
      <div className="px-2"><Logo /></div><button aria-label="Close navigation" onClick={() => setMobileMenu(false)} className="absolute right-3 top-3 rounded-lg p-1 text-muted lg:hidden"><X size={18} /></button>
      <div className="mt-10 px-3 text-[10px] font-semibold tracking-[1.6px] text-[#909888]">WORKSPACE</div>
      <nav className="mt-3 space-y-1.5">{([{ key: "timesheet", title: "Timesheet", icon: Clock3 }, { key: "projects", title: "Projects", icon: FolderClosed }] as const).map(({ key, title, icon: Icon }) => <button key={key} onClick={() => { setView(key); setMobileMenu(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-[13px] transition ${view === key ? "bg-[#dde5d5] font-semibold text-[#475f3e]" : "text-[#717b68] hover:bg-[#e5eadf]"}`}><Icon size={18} strokeWidth={1.7} />{title}{view === key && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}</button>)}<button onClick={() => void exportFile("summary")} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-[13px] text-[#717b68] hover:bg-[#e5eadf]"><BarChart3 size={18} strokeWidth={1.7} />Export totals<ArrowDownToLine size={14} className="ml-auto opacity-60" /></button></nav>
      <div className="mt-9 border-t border-[#dfe5d8] pt-6"><div className="flex items-center justify-between px-3 text-[10px] font-semibold tracking-[1.5px] text-[#909888]">YOUR PROJECTS<Plus size={13} /></div><div className="mt-3 space-y-1">{currentProjects.slice(0, 6).map((project, index) => <button key={project} onClick={() => { updateFilters({ project: filters.project === project ? "" : project }); setView("timesheet"); setMobileMenu(false); }} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs transition hover:bg-[#e5eadf] ${filters.project === project ? "bg-[#e2e9db] font-medium" : "text-[#717b68]"}`}><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${projectColors[index % 4].dot}`} /><span className="truncate">{project}</span></button>)}{currentProjects.length === 0 && <p className="px-3 py-2 text-xs leading-5 text-muted">Your projects will appear as you log time.</p>}</div></div>
      <div className="mt-auto pt-12"><div className="relative overflow-hidden rounded-xl border border-[#dce3d3] bg-[#e7eddc] px-4 py-5"><Leaf size={23} strokeWidth={1.4} className="mb-3 text-[#788e66]" /><p className="text-[13px] font-medium leading-5">A little time.<br />A lot of progress.</p><p className="mt-2 text-[11px] leading-5 text-[#87947a]">Make space for your best work.</p><div className="absolute -bottom-7 -right-7 h-24 w-24 rounded-full border-[16px] border-[#dce5d1]/70" /></div><div className="mt-5 flex items-center gap-2.5 border-t border-[#dfe5d8] px-1 pt-5"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#dce5d2] text-xs font-semibold text-primary">{token ? (username[0] || "T").toUpperCase() : "T"}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{token ? username || "Your workspace" : "Personal workspace"}</p><p className="mt-0.5 text-[10px] text-muted">{token ? "Just for you" : "Preview mode"}</p></div>{token ? <button aria-label="Sign out" title="Sign out" onClick={() => void signOut()} className="rounded-md p-1.5 text-muted hover:bg-[#dce5d2]"><LogOut size={15} /></button> : <button aria-label="Sign in" onClick={() => setAuthMode("login")} className="rounded-md p-1.5 text-muted hover:bg-[#dce5d2]"><ArrowRight size={15} /></button>}</div></div>
    </aside>
    {mobileMenu && <div className="fixed inset-0 z-30 bg-ink/25 lg:hidden" onClick={() => setMobileMenu(false)} />}
    <div className="min-w-0 flex-1">
      <header className="flex h-[76px] items-center justify-between gap-3 border-b border-line bg-white/70 px-5 sm:px-8 xl:px-10"><div className="flex items-center gap-3"><button aria-label="Open navigation" onClick={() => setMobileMenu(true)} className="rounded-lg p-1 text-muted lg:hidden"><Menu size={20} /></button><span className="text-xs text-muted">Workspace</span><ChevronRight size={12} className="text-[#b3b8ad]" /><span className="text-xs font-medium">{view === "timesheet" ? "Timesheet" : "Projects"}</span></div><div className="flex items-center gap-4"><span className="hidden items-center gap-2 text-[11px] text-muted sm:flex"><CalendarDays size={14} />{new Date().toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>{token ? <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[10px] text-muted md:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#88a275]" />Personal workspace</span> : <button className={`${buttonClass} !py-2`} onClick={() => setAuthMode("login")}>Sign in<ArrowRight size={13} /></button>}</div></header>
      <main className="mx-auto max-w-[1440px] px-5 pb-8 pt-8 sm:px-8 xl:px-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-5"><div><div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[1.8px] text-[#89967a]"><span className="h-1.5 w-1.5 rounded-full bg-[#93a783]" />A little more intentional</div><h1 className="text-[30px] font-semibold tracking-[-1.1px] sm:text-[33px]">{view === "timesheet" ? "Your time, well spent." : "The bigger picture."}</h1><p className="mt-2 text-[13px] text-muted">{view === "timesheet" ? "Keep track of your work. See where your time goes." : "A little clarity on every project you’re working on."}</p></div><div className="flex flex-wrap gap-2"><button onClick={() => void exportFile("summary")} disabled={!!exporting || filterInvalid} title="Export totals for all projects in the current period" className={buttonClass}>{exporting === "summary" ? <LoaderCircle size={14} className="animate-spin" /> : <BarChart3 size={14} />}Export totals</button><button onClick={() => void exportFile("entries")} disabled={!!exporting || filterInvalid} className={`${primaryClass} !text-xs`}>{exporting === "entries" ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowDownToLine size={14} />}Export CSV</button></div></div>
        {!token && <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e1e8d9] bg-[#eff3e9] px-4 py-3"><p className="flex items-center gap-2 text-xs text-[#728366]"><Sparkles size={14} /><span>You’re exploring a preview. <span className="hidden sm:inline">Make it yours and start tracking your time.</span></span></p><button onClick={() => setAuthMode("register")} className="flex items-center gap-1.5 text-xs font-semibold text-primary">Create your workspace<ArrowRight size={13} /></button></div>}
        {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-red-100 bg-red-50 p-3 text-xs text-red-700"><span>{error}</span><button onClick={() => setRevision((value) => value + 1)} className="shrink-0 underline">Try again</button></div>}
        <div className="mb-6 grid gap-4 sm:grid-cols-3">{[
          { title: "Total hours", value: formatHours(totalHours), unit: "hrs", icon: Clock3, sub: "Time well invested", accent: "bg-[#edf2e7] text-[#6b805a]" },
          { title: "Active projects", value: currentSummary.length, unit: "projects", icon: FolderClosed, sub: "A little focus, a lot of possibility", accent: "bg-[#f3eee5] text-[#ad9674]" },
          { title: "Time entries", value: current.total, unit: "entries", icon: ListFilter, sub: "One step at a time", accent: "bg-[#eeeff5] text-[#8a91a9]" },
        ].map(({ title, value, unit, icon: Icon, sub, accent }, index) => <section key={title} className="relative overflow-hidden rounded-xl border border-line bg-white px-5 py-5"><div className="flex items-center justify-between"><span className="text-xs font-medium text-[#76806e]">{title}</span><span className={`flex h-8 w-8 items-center justify-center rounded-lg ${accent}`}><Icon size={17} strokeWidth={1.7} /></span></div><div className="mt-3 flex items-baseline gap-2"><span className="text-[32px] font-semibold leading-none tracking-[-1px]">{loading ? "—" : value}</span><span className="text-xs text-muted">{unit}</span></div><div className="mt-5 flex items-center gap-1.5 text-[10px] text-muted">{index === 0 ? <><span className="h-1.5 w-1.5 rounded-full bg-[#91a87a]" />{periodLabel}</> : sub}</div>{index === 0 && <div className="absolute bottom-5 right-5 flex h-8 items-end gap-1" aria-hidden="true">{[30, 48, 38, 65, 50, 78, 65, 95, 80].map((height, i) => <span key={i} className={`w-1.5 rounded-t-sm ${i > 6 ? "bg-[#9bb18b]" : "bg-[#e2e9d9]"}`} style={{ height: `${height}%` }} />)}</div>}</section>)}</div>
        {view === "timesheet" && <section className="mb-7 rounded-xl border border-line bg-white"><div className="flex items-center justify-between border-b border-line px-5 py-4"><div className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#eff3e9] text-primary"><Plus size={15} /></span><h2 className="text-sm font-semibold">Log your time</h2></div><span className="hidden text-[11px] text-muted sm:block">Good work deserves to be counted.</span></div><form onSubmit={addEntry} className="p-5" noValidate><div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-[1.2fr_1.8fr_.65fr_1fr_auto]"><Field label="Project" error={fieldErrors.project}><div className="relative"><input ref={projectInput} list="project-suggestions" className={`${inputClass} pr-7`} value={form.project} onChange={(event) => setForm({ ...form, project: event.target.value })} placeholder="Select or create a project" maxLength={200} aria-invalid={!!fieldErrors.project} /><ChevronDown size={13} className="pointer-events-none absolute right-3 top-3.5 text-muted" /></div></Field><Field label="Description" optional error={fieldErrors.description}><input className={inputClass} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What did you work on?" maxLength={5000} /></Field><Field label="Hours" error={fieldErrors.hours}><input type="number" inputMode="decimal" step="any" className={inputClass} value={form.hours} onChange={(event) => setForm({ ...form, hours: event.target.value })} placeholder="0.00" aria-invalid={!!fieldErrors.hours} /></Field><Field label="Date" error={fieldErrors.date}><input type="date" className={inputClass} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} aria-invalid={!!fieldErrors.date} /></Field><button disabled={busy} className={`${primaryClass} mt-6 h-[41px] sm:col-span-2 xl:col-span-1`}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={16} />}Log time</button></div>{formError && <p role="alert" className="mt-3 text-xs text-red-600">{formError}</p>}</form></section>}
        <datalist id="project-suggestions">{currentProjects.map((project) => <option value={project} key={project} />)}</datalist>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><h2 className="text-base font-semibold tracking-tight">{view === "timesheet" ? "Your entries" : "Your projects"}</h2><span className="rounded-md border border-line bg-white px-2 py-0.5 text-[10px] text-muted">{view === "timesheet" ? current.total : currentSummary.length}</span></div><div className="flex flex-wrap items-center gap-2"><div className="relative"><CalendarDays size={13} className="pointer-events-none absolute left-3 top-3 text-muted" /><select aria-label="Period filter" value={period} onChange={(event) => selectPeriod(event.target.value)} className="h-9 appearance-none rounded-lg border border-line bg-white pl-8 pr-8 text-xs"><option value="month">This month</option><option value="week">This week</option><option value="today">Today</option><option value="all">All time</option><option value="custom">Custom period</option></select><ChevronDown size={12} className="pointer-events-none absolute right-3 top-3 text-muted" /></div><div className="relative"><FolderClosed size={13} className="pointer-events-none absolute left-3 top-3 text-muted" /><select aria-label="Project filter" value={filters.project} onChange={(event) => updateFilters({ project: event.target.value })} className="h-9 max-w-[210px] appearance-none rounded-lg border border-line bg-white pl-8 pr-8 text-xs"><option value="">All projects</option>{currentProjects.map((project) => <option key={project} value={project}>{project}</option>)}</select><ChevronDown size={12} className="pointer-events-none absolute right-3 top-3 text-muted" /></div>{(filters.project || period !== "month") && <button title="Reset filters" aria-label="Reset filters" onClick={() => { setPeriod("month"); updateFilters({ ...periodDates("month"), project: "" }); }} className="rounded-lg border border-line bg-white p-2.5 text-muted hover:text-primary"><X size={14} /></button>}</div></div>
        {period === "custom" && <div className="mb-4 flex flex-wrap items-start gap-3 rounded-lg border border-line bg-white p-4"><Field label="Start date"><input type="date" className={inputClass} value={filters.start_date} onChange={(event) => updateFilters({ start_date: event.target.value })} /></Field><Field label="End date" error={filterInvalid ? "End date must be on or after start date." : undefined}><input type="date" className={inputClass} value={filters.end_date} onChange={(event) => updateFilters({ end_date: event.target.value })} /></Field></div>}
        {view === "timesheet" ? <div className="grid items-stretch gap-5 2xl:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_270px]"><section className="min-w-0 self-start overflow-hidden rounded-xl border border-line bg-white"><div className="overflow-x-auto"><table className="w-full border-collapse text-left"><thead><tr className="border-b border-line bg-[#fbfcf9] text-[10px] font-medium uppercase tracking-[.8px] text-[#92998b]"><th className="whitespace-nowrap px-5 py-3.5 font-medium">Date</th><th className="px-3 py-3.5 font-medium">Project</th><th className="min-w-[150px] px-3 py-3.5 font-medium">Description</th><th className="px-3 py-3.5 text-right font-medium">Hours</th><th className="relative w-20 px-4 py-3.5"><span className="sr-only">Actions</span></th></tr></thead><tbody>{loading ? <tr><td colSpan={5} className="py-20 text-center text-xs text-muted"><LoaderCircle size={20} className="mx-auto mb-3 animate-spin" />Getting your timesheet…</td></tr> : current.items.length === 0 ? <tr><td colSpan={5} className="px-5 py-16 text-center"><span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#eff3e9] text-primary"><Clock3 size={24} strokeWidth={1.5} /></span><p className="text-sm font-medium">{currentProjects.length ? "A little room for more progress." : "Every great project starts somewhere."}</p><p className="mt-2 text-xs text-muted">{currentProjects.length ? "No entries match these filters. Try another period or project." : "Log your first entry above and make today count."}</p><button onClick={() => { if (!token) setAuthMode("register"); else projectInput.current?.focus(); }} className="mt-5 text-xs font-semibold text-primary">Log your first entry <ArrowRight size={13} className="inline" /></button></td></tr> : current.items.map((entry) => {
          const color = projectColors[Math.max(0, currentProjects.indexOf(entry.project)) % 4];
          return editing?.id === entry.id ? <tr key={entry.id} className="border-b border-line bg-[#f5f8f1]"><td colSpan={5} className="px-5 py-4"><form onSubmit={saveEdit} noValidate><div className="grid gap-3 sm:grid-cols-2"><Field label="Project" error={editErrors.project}><input autoFocus list="project-suggestions" className={inputClass} value={editForm.project} onChange={(event) => setEditForm({ ...editForm, project: event.target.value })} /></Field><Field label="Description" error={editErrors.description}><input className={inputClass} value={editForm.description} onChange={(event) => setEditForm({ ...editForm, description: event.target.value })} /></Field><Field label="Hours" error={editErrors.hours}><input type="number" step="any" className={inputClass} value={editForm.hours} onChange={(event) => setEditForm({ ...editForm, hours: event.target.value })} /></Field><Field label="Date" error={editErrors.date}><input type="date" className={inputClass} value={editForm.date} onChange={(event) => setEditForm({ ...editForm, date: event.target.value })} /></Field></div>{editError && <p role="alert" className="mt-2 text-xs text-red-600">{editError}</p>}<div className="mt-3 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setEditing(null)} className={buttonClass}>Cancel</button><button disabled={busy} className={primaryClass}>{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}Save changes</button></div></form></td></tr> : <tr key={entry.id} className="group border-b border-line transition last:border-b-0 hover:bg-[#fafbf7]"><td className="whitespace-nowrap px-5 py-[22px] text-xs text-[#7b8375]"><span className="block font-medium text-[#626c5b]">{dateLabel(entry.date)}</span><span className="mt-1 block text-[10px] text-[#a2a799]">{new Date(`${entry.date}T12:00:00`).toLocaleDateString("en", { weekday: "short" })}</span></td><td className="px-3 py-5"><span className={`inline-flex max-w-[150px] items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-[10px] font-medium ${color.pill}`}><span className={`h-1 w-1 shrink-0 rounded-full ${color.dot}`} /><span className="truncate">{entry.project}</span></span></td><td className="max-w-[230px] px-3 py-5 text-xs leading-5 text-[#7c8376]"><span className="line-clamp-2 whitespace-pre-wrap" title={entry.description}>{entry.description || <span className="text-[#b0b5aa]">—</span>}</span></td><td className="whitespace-nowrap px-3 py-5 text-right text-xs font-semibold tabular-nums">{formatHours(entry.hours)} <span className="font-normal text-muted">h</span></td><td className="px-3 py-5"><div className="flex gap-0.5"><button aria-label={`Edit ${entry.project} entry on ${entry.date}`} title="Edit entry" onClick={() => beginEdit(entry)} className="rounded-md p-1.5 text-[#a1a898] transition hover:bg-[#edf2e7] hover:text-primary"><Pencil size={13} /></button><button aria-label={`Delete ${entry.project} entry on ${entry.date}`} title="Delete entry" onClick={() => { if (!token) setAuthMode("login"); else { setDeleting(entry); setDeleteError(""); } }} className="rounded-md p-1.5 text-[#a1a898] transition hover:bg-red-50 hover:text-red-500"><Trash2 size={13} /></button></div></td></tr>;
        })}</tbody></table></div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4"><div className="flex items-center gap-3 text-[10px] text-muted"><span>{current.total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, current.total)} of ${current.total} entries` : "0 entries"}</span><select aria-label="Entries per page" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} className="rounded-md border border-line bg-white px-1.5 py-1 text-[10px]"><option value={5}>5 / page</option><option value={10}>10 / page</option><option value={25}>25 / page</option><option value={50}>50 / page</option></select></div><div className="flex items-center gap-1"><button aria-label="Previous page" disabled={page === 1 || loading} onClick={() => { setPage(page - 1); setEditing(null); }} className="rounded-md p-1.5 text-muted hover:bg-paper"><ChevronLeft size={14} /></button>{Array.from({ length: Math.min(5, totalPages) }, (_, index) => { const start = Math.max(1, Math.min(page - 2, totalPages - 4)); const number = start + index; return <button key={number} aria-label={`Page ${number}`} aria-current={page === number ? "page" : undefined} onClick={() => { setPage(number); setEditing(null); }} className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] ${page === number ? "bg-[#edf2e7] font-semibold text-primary" : "text-muted hover:bg-paper"}`}>{number}</button>; })}<button aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => { setPage(page + 1); setEditing(null); }} className="rounded-md p-1.5 text-muted hover:bg-paper"><ChevronRight size={14} /></button></div></div></section><ProjectSummary items={currentSummary} projects={currentProjects} total={totalHours} onProject={(project) => updateFilters({ project: filters.project === project ? "" : project })} /></div> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{currentSummary.length === 0 && <div className="col-span-full rounded-xl border border-line bg-white p-12 text-center text-sm text-muted">No projects in this period. Log an entry to get started.</div>}{currentSummary.map((item) => {
          const color = projectColors[Math.max(0, currentProjects.indexOf(item.project)) % 4];
          return <button key={item.project} onClick={() => { updateFilters({ project: item.project }); setView("timesheet"); }} className="rounded-xl border border-line bg-white p-6 text-left transition hover:border-primary/40 hover:shadow-sm"><span className={`mb-5 inline-flex rounded-lg p-3 ${color.pill}`}><FolderClosed size={20} /></span><h3 className="truncate text-sm font-semibold">{item.project}</h3><p className="mt-2 text-2xl font-semibold">{formatHours(item.hours)} <span className="text-sm font-normal text-muted">hours</span></p><div className="mt-5 h-1.5 rounded-full bg-paper"><div className={`h-full rounded-full ${color.dot}`} style={{ width: `${totalHours ? item.hours / totalHours * 100 : 0}%` }} /></div><div className="mt-4 flex justify-between text-[11px] text-muted"><span>{formatHours(totalHours ? item.hours / totalHours * 100 : 0)}% of your time</span><ArrowRight size={14} /></div></button>;
        })}</div>}
        <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#a0a796]"><span className="flex items-center gap-1.5"><Leaf size={12} />Less admin. More meaningful work.</span><span>Made for your own pace.<span className="mx-2 text-[#c4cbbd]">·</span>tempo.</span></footer>
      </main>
    </div>
    {authMode && <AuthModal close={closeAuth} success={signedIn} initialMode={authMode} />}
    {deleting && <Modal title="Delete time entry" close={closeDelete}><span className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-red-50 text-red-500"><Trash2 size={22} /></span><h2 className="text-xl font-semibold tracking-tight">Delete this entry?</h2><p className="mt-3 text-sm leading-6 text-muted">The <strong className="font-medium text-ink">{formatHours(deleting.hours)} hour</strong> entry for <strong className="font-medium text-ink">{deleting.project}</strong> on {dateLabel(deleting.date)} will be permanently deleted.</p>{deleteError && <p role="alert" className="mt-3 text-xs text-red-600">{deleteError}</p>}<div className="mt-6 flex justify-end gap-2"><button disabled={busy} onClick={closeDelete} className={buttonClass}>Keep entry</button><button disabled={busy} onClick={() => void confirmDelete()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-red-700">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}Delete entry</button></div></Modal>}
    {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-[#dce5d3] bg-white px-5 py-3.5 text-xs shadow-lg"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#e9f0e2] text-primary"><Check size={12} /></span>{toast}<button aria-label="Dismiss notification" onClick={() => setToast("")} className="ml-2 text-muted"><X size={13} /></button></div>}
  </div>;
}
