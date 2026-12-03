import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { ArrowDown, ArrowRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Droplets, Earth, Leaf, LoaderCircle, LogOut, MapPin, Plus, Search, ShieldCheck, Sparkles, Sun, Trash2, Wind, Pencil, AlertCircle, CloudOff, X } from "lucide-react";
import { api, ApiError, readPreference, savePreference } from "./api";
import type { Lookup, User, WeatherPage, WeatherReport } from "./api";
import { ConditionIcon, Dialog, Field, inputClass, primaryClass, Skyline, WeatherArt } from "./components";

type Unit = "C" | "F";
type View = "overview" | "reports";
type AuthMode = "login" | "register";

function temperature(value: number, unit: Unit) {
  return Math.round(unit === "C" ? value : value * 9 / 5 + 32);
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Could not connect. Please try again.";
}

export default function App() {
  const [view, setView] = useState<View>("overview");
  const [unit, setUnit] = useState<Unit>(() => readPreference("weatherly-unit") === "F" ? "F" : "C");
  const [token, setToken] = useState<string | null>(() => readPreference("weatherly-token"));
  const [user, setUser] = useState<User | null>(null);
  const [reports, setReports] = useState<WeatherReport[]>([]);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState<WeatherReport | null>(null);
  const [recent, setRecent] = useState<Lookup[]>([]);
  const [city, setCity] = useState("");
  const [searchedCity, setSearchedCity] = useState("");
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [editor, setEditor] = useState<WeatherReport | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeatherReport | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState<WeatherPage | null>(null);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState("");
  const searchSequence = useRef(0);
  const today = new Date();

  const refreshReports = useCallback(async () => {
    const data = await api<WeatherPage>("/weather?page_size=100");
    setReports(data.items);
    setTotal(data.total);
    return data;
  }, []);

  const refreshRecent = useCallback(async () => {
    const data = await api<{ items: Lookup[] }>("/weather/recent?limit=5");
    setRecent(data.items);
  }, []);

  const refreshDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    setDirectoryError("");
    try {
      const data = await api<WeatherPage>(`/weather?page=${page}&page_size=6`);
      if (page > 1 && data.items.length === 0) {
        setPage(page - 1);
      } else {
        setDirectory(data);
      }
    } catch (error) {
      setDirectoryError(errorMessage(error));
    } finally {
      setDirectoryLoading(false);
    }
  }, [page]);

  useEffect(() => {
    let active = true;
    Promise.all([api<WeatherPage>("/weather?page_size=100"), api<{ items: Lookup[] }>("/weather/recent?limit=5")])
      .then(([data, history]) => {
        if (!active) return;
        setReports(data.items);
        setTotal(data.total);
        setCurrent(data.items.find((report) => report.city === "London") || data.items[0] || null);
        setRecent(history.items);
      })
      .catch((error) => { if (active) setError(errorMessage(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api<User>("/auth/me", {}, token).then((user) => {
      if (active) setUser(user);
    }).catch((error) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) {
        setToken(null);
        setUser(null);
        savePreference("weatherly-token", null);
      }
    });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (view === "reports") void refreshDirectory();
  }, [view, refreshDirectory]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);

  async function search(query: string) {
    const value = query.trim();
    if (!value) return;
    const sequence = ++searchSequence.current;
    setCity(value);
    setSearching(true);
    setError("");
    setView("overview");
    try {
      const data = await api<WeatherPage>(`/weather?city=${encodeURIComponent(value)}`);
      if (sequence !== searchSequence.current) return;
      setCurrent(data.items[0] || null);
      setSearchedCity(value);
      await refreshRecent();
    } catch (error) {
      if (sequence === searchSequence.current) setError(errorMessage(error));
    } finally {
      if (sequence === searchSequence.current) setSearching(false);
    }
  }

  function switchUnit(next: Unit) {
    setUnit(next);
    savePreference("weatherly-unit", next);
  }

  async function signOut() {
    try {
      await api<void>("/auth/logout", { method: "POST" }, token);
    } catch {
      setNotice("Signed out on this device.");
    }
    setToken(null);
    setUser(null);
    savePreference("weatherly-token", null);
    setEditor(null);
    setDeleteTarget(null);
    setNotice("You’re signed out. Stay curious.");
  }

  async function reportSaved(report: WeatherReport) {
    setEditor(null);
    setNotice("Weather report saved. A little more clarity.");
    if (current?.id === report.id || (!current && searchedCity.toLowerCase() === report.city.toLowerCase())) {
      setCurrent(report);
      setSearchedCity(report.city);
    }
    try {
      await refreshReports();
      if (view === "reports") await refreshDirectory();
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  function sessionExpired() {
    setToken(null);
    setUser(null);
    savePreference("weatherly-token", null);
    setEditor(null);
    setDeleteTarget(null);
    setAuthMode("login");
    setNotice("Your session expired. Please sign in again.");
  }

  async function deleteReport() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await api<void>(`/weather/${deleteTarget.id}`, { method: "DELETE" }, token);
      if (current?.id === deleteTarget.id) {
        setCurrent(null);
        setSearchedCity(deleteTarget.city);
      }
      setDeleteTarget(null);
      setNotice("Weather report deleted.");
      await refreshReports();
      await refreshDirectory();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) sessionExpired();
      else setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-[#e7e9e1] bg-paper">
        <div className="mx-auto flex h-[88px] max-w-[1280px] items-center justify-between gap-3 px-6 sm:gap-5 lg:px-10">
          <button onClick={() => setView("overview")} className="flex items-center gap-2.5" aria-label="Weatherly home">
            <Sun className="size-8 text-orange" strokeWidth={1.8} />
            <span className="text-[26px] font-bold tracking-[-1.2px]">weatherly<span className="text-orange">.</span></span>
          </button>
          <nav className="ml-12 hidden h-full items-center gap-8 md:flex" aria-label="Main navigation">
            <button onClick={() => setView("overview")} className={`relative h-full text-[13px] ${view === "overview" ? "font-semibold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink" : "text-muted hover:text-ink"}`}>Overview</button>
            <button onClick={() => setView("reports")} className={`relative h-full text-[13px] ${view === "reports" ? "font-semibold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink" : "text-muted hover:text-ink"}`}>Weather reports</button>
          </nav>
          <div className="ml-auto flex items-center gap-3 sm:gap-5">
            {user ? <>
              <span className="flex items-center gap-2 text-xs font-medium sm:text-sm"><span className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-mint text-xs font-semibold min-[390px]:flex">{user.username.slice(0, 1).toUpperCase()}</span><span className="max-w-14 truncate min-[390px]:max-w-20 sm:max-w-40">{user.username}</span></span>
              <button onClick={signOut} aria-label="Sign out" className="flex items-center gap-1.5 rounded-lg text-xs text-muted hover:text-ink"><LogOut className="size-4" /><span className="hidden sm:inline">Sign out</span></button>
            </> : <>
              <button onClick={() => setAuthMode("login")} className="rounded-lg text-[13px] font-medium hover:text-orange">Sign in</button>
              <button onClick={() => setAuthMode("register")} aria-label="Create account" className="flex items-center gap-2 rounded-lg border border-ink/20 px-3 py-2.5 text-xs font-medium hover:border-ink/50 hover:bg-ink/5 sm:px-4 sm:text-[13px]"><span className="hidden sm:inline">Create account</span><span className="sm:hidden">Join us</span><ArrowRight className="hidden size-3.5 sm:block" /></button>
            </>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-6 pb-10 pt-11 lg:px-10 lg:pt-14">
        <div className="mb-7 flex gap-5 md:hidden" aria-label="Mobile navigation">
          <button onClick={() => setView("overview")} className={`rounded-lg text-xs ${view === "overview" ? "font-semibold" : "text-muted"}`}>Overview</button>
          <button onClick={() => setView("reports")} className={`rounded-lg text-xs ${view === "reports" ? "font-semibold" : "text-muted"}`}>Weather reports</button>
        </div>
        <div className="mb-9 flex items-end justify-between gap-6">
          <div>
            <p className="mb-3 flex items-center gap-2 text-[10px] font-semibold tracking-[2.3px] text-muted"><span className="h-px w-5 bg-orange" /> THE WEATHER, SIMPLY.</p>
            <h1 className="text-[34px] font-semibold leading-[1.22] tracking-[-1.5px] sm:text-[43px] lg:text-[46px]">{view === "overview" ? <>A little clarity,<br /><span className="font-serif font-normal italic">whatever the weather.</span></> : <>The weather,<br /><span className="font-serif font-normal italic">on record.</span></>}</h1>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">{view === "overview" ? "Your city. Your conditions. A simpler way to see the day." : "Local observations, shared by our community. Keep the picture current."}</p>
          </div>
          <div className="hidden pb-1 text-right sm:block">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[1.7px] text-muted">{today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
            <p className="flex items-center justify-end gap-2 text-xs text-ink/70"><Sun className="size-4 text-orange" strokeWidth={1.5} /> A good day to look outside.</p>
          </div>
        </div>

        {notice && <div role="status" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#dbe4d3] bg-mint/70 px-4 py-3 text-sm"><span className="flex items-center gap-2"><CheckCircle2 className="size-4 shrink-0" />{notice}</span><button aria-label="Dismiss notification" onClick={() => setNotice("")}><X className="size-4" /></button></div>}

        {view === "overview" ? <>
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <form onSubmit={(event) => { event.preventDefault(); void search(city); }} className="flex w-full items-center gap-3 rounded-xl border border-[#e0e4db] bg-white p-1.5 pl-4 sm:max-w-[650px]">
              <Search className="size-[18px] shrink-0 text-muted" strokeWidth={1.7} />
              <input aria-label="Search for a city" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Find your city..." maxLength={100} className="min-w-0 flex-1 rounded-md bg-transparent py-2.5 text-[13px] placeholder:text-muted/80 focus-visible:ring-0" />
              <button type="submit" disabled={searching || !city.trim()} className="flex items-center justify-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-xs font-medium text-white hover:bg-[#36584b]">{searching ? <LoaderCircle className="size-4 animate-spin" /> : <>Search <ArrowRight className="size-3.5" /></>}</button>
            </form>
            <div className="flex items-center justify-end gap-3">
              <span className="text-[11px] text-muted">A degree of preference</span>
              <UnitSwitch unit={unit} onChange={switchUnit} />
            </div>
          </div>
          {error && <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"><AlertCircle className="size-4 shrink-0" />{error}<button onClick={() => { setError(""); setLoading(true); void Promise.all([refreshReports(), refreshRecent()]).then(([data]) => { if (!current) setCurrent(data.items[0] || null); }).catch((error) => setError(errorMessage(error))).finally(() => setLoading(false)); }} className="ml-auto shrink-0 underline">Retry</button></div>}

          <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
            <section aria-label="Current weather" aria-live="polite" aria-busy={loading || searching} className="relative min-h-[395px] overflow-hidden rounded-[20px] border border-[#e0e6d6] bg-mint">
              {loading ? <div className="flex h-[395px] items-center justify-center gap-2 text-sm text-muted"><LoaderCircle className="size-5 animate-spin" /> A little clarity is on its way...</div> : current ? <>
                <Skyline />
                <div className="relative z-10 px-7 pt-7 sm:px-8">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="mb-2.5 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[1.7px] text-ink/60"><MapPin className="size-3" />{searchedCity ? "Your city, right now" : "A moment in"}</div>
                      <h2 className="text-[27px] font-semibold tracking-[-0.9px]">{current.city}<span className="ml-2 text-[13px] font-normal tracking-normal text-ink/60">{current.country}</span></h2>
                    </div>
                    <span className="mt-1 flex shrink-0 items-center gap-1.5 rounded-full border border-ink/10 bg-white/35 px-2.5 py-1.5 text-[9px] font-medium text-ink/70"><span className="size-1.5 rounded-full bg-[#78986e]" /> Latest report</span>
                  </div>
                  <div className="relative mt-5 flex min-h-[175px] items-center justify-between">
                    <div className="relative z-10 pb-2">
                      <div className="flex items-start"><span className="text-[84px] font-light leading-none tracking-[-6px] sm:text-[100px]">{temperature(current.temperature_c, unit)}</span><span className="mt-2 text-[33px] font-light sm:text-[37px]">°{unit}</span></div>
                      <p className="mt-3 text-[16px] font-medium">{current.condition}</p>
                      <p className="mt-1.5 text-[11px] text-ink/55">{current.condition.toLowerCase().includes("rain") ? "A little rain. A little reason to slow down." : current.condition.toLowerCase().includes("sun") ? "A little sunshine goes a long way." : "A little cloud, a little possibility."}</p>
                    </div>
                    <div className="absolute -right-7 -top-5 h-[220px] w-[255px] opacity-85 max-[430px]:-right-16 max-[430px]:w-[190px] sm:-right-2 sm:h-[235px] sm:w-[300px]"><WeatherArt condition={current.condition} /></div>
                  </div>
                </div>
                <div className="absolute inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-ink/8 bg-[#edf2e5]/85 px-3 py-5 sm:px-7">
                  <WeatherMetric icon={<Droplets className="size-4" strokeWidth={1.5} />} label="Humidity" value={current.humidity === null ? "Not reported" : `${current.humidity}%`} />
                  <WeatherMetric icon={<Wind className="size-4" strokeWidth={1.5} />} label="Wind speed" value={current.wind_kph === null ? "Not reported" : `${current.wind_kph} km/h`} />
                  <WeatherMetric icon={<Clock3 className="size-4" strokeWidth={1.5} />} label="Observed at" value={formatTime(current.observed_at)} title={new Date(current.observed_at).toLocaleString()} />
                </div>
              </> : <div className="flex h-[395px] flex-col items-center justify-center px-8 text-center"><CloudOff className="mb-5 size-14 text-ink/35" strokeWidth={1} /><h2 className="text-xl font-medium">{searchedCity ? `No weather data for ${searchedCity}` : "A world of weather awaits"}</h2><p className="mt-3 max-w-sm text-sm leading-relaxed text-ink/60">{searchedCity ? "This city isn’t in our local reports just yet. Try another city, or sign in to add its first report." : "Search for a city or add the first weather report to get started."}</p>{searchedCity && user && <button onClick={() => setEditor("new")} className={`${primaryClass} mt-6`}><Plus className="size-4" />Add a report</button>}</div>}
            </section>

            <aside className="flex min-h-[395px] flex-col rounded-[20px] border border-[#e5e8df] bg-white p-6">
              <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Recently explored</h2><Clock3 className="size-[17px] text-muted" strokeWidth={1.5} /></div>
              <p className="mt-1.5 text-[11px] text-muted">Your next stop might be a familiar one.</p>
              {recent.length ? <div className="mt-5 flex-1 divide-y divide-[#eff0eb]">{recent.map((lookup) => <button key={lookup.id} onClick={() => void search(lookup.city)} className="group flex w-full items-center gap-3 rounded-md py-[13px] text-left hover:bg-paper">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${lookup.found ? "bg-[#f0f3eb] text-[#809277]" : "bg-[#f8f0e8] text-orange"}`}><MapPin className="size-4" strokeWidth={1.5} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{lookup.city}</span><span className="mt-1 block text-[10px] text-muted">{lookup.found ? "Weather found" : "No weather data"}</span></span>
                <span className="text-[9px] text-muted">{relativeTime(lookup.looked_up_at)}</span><ArrowRight className="size-3 text-muted opacity-0 transition-opacity group-hover:opacity-100" />
              </button>)}</div> : <div className="flex flex-1 flex-col items-center justify-center py-8 text-center"><span className="mb-4 flex size-14 items-center justify-center rounded-full bg-[#f3f5ef]"><Earth className="size-6 text-[#92a18b]" strokeWidth={1.2} /></span><p className="text-sm font-medium">Where will you wander?</p><p className="mt-2 max-w-[210px] text-xs leading-5 text-muted">Search for a city and your recent lookups will find a home here.</p><div className="mt-5 flex gap-2">{["London", "Paris", "Tokyo"].map((city) => <button key={city} onClick={() => void search(city)} className="rounded-full border border-[#e6e9df] px-3 py-1.5 text-[10px] text-ink/70 hover:border-ink/30 hover:bg-paper">{city}</button>)}</div></div>}
              <p className="mt-4 flex items-center gap-1.5 border-t border-[#eff0eb] pt-4 text-[10px] text-muted"><ArrowDown className="size-3" />The latest 5 lookups, all in one place.</p>
            </aside>
          </div>

          <section className="mt-10" aria-label="Explore cities">
            <div className="mb-5 flex items-center justify-between gap-4"><div><h2 className="text-[18px] font-semibold tracking-[-0.4px]">A world of weather</h2><p className="mt-1.5 text-xs text-muted">Different places. A shared sky.</p></div><button onClick={() => setView("reports")} className="flex items-center gap-2 rounded-md text-[11px] font-medium hover:text-orange">Explore all cities <ArrowRight className="size-3.5" /></button></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
              {reports.slice(0, 5).map((report) => <button key={report.id} onClick={() => void search(report.city)} className="group rounded-2xl border border-[#e5e8de] bg-white px-5 py-5 text-left transition-all hover:-translate-y-1 hover:border-[#bac8b0] hover:shadow-[0_6px_20px_-8px_#253f3820]">
                <div className="flex items-start justify-between"><div><h3 className="text-[13px] font-semibold">{report.city}</h3><p className="mt-1 text-[10px] text-muted">{report.country || "Around the world"}</p></div><ArrowRight className="mt-1 size-3 text-muted opacity-0 transition-opacity group-hover:opacity-100" /></div>
                <div className="mb-2 mt-6 flex items-center justify-between"><p className="text-[30px] font-medium leading-none tracking-[-1.3px]">{temperature(report.temperature_c, unit)}<span className="align-top text-[20px]">°</span><span className="ml-1 text-[12px] font-normal text-muted">{unit}</span></p><ConditionIcon condition={report.condition} className={`size-8 ${/sun|partly/i.test(report.condition) ? "text-[#dfa162]" : "text-[#91a3a4]"}`} /></div>
                <p className="text-[10px] text-muted">{report.condition}</p>
              </button>)}
              {!loading && !reports.length && <p className="col-span-full rounded-2xl border border-dashed border-ink/15 p-8 text-center text-sm text-muted">No reports yet. Sign in to share the first observation.</p>}
            </div>
          </section>

          <div className="mt-8 flex flex-col justify-between gap-5 rounded-2xl bg-[#f0f0e7] px-6 py-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4"><span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#dbdfcf]"><Leaf className="size-5 text-[#819276]" strokeWidth={1.3} /></span><div><h3 className="text-xs font-semibold">Small observations. A clearer picture.</h3><p className="mt-1.5 text-[11px] leading-relaxed text-muted">Locally stored, community maintained. No outside weather services.</p></div></div>
            <button onClick={() => user ? setView("reports") : setAuthMode("login")} className="flex shrink-0 items-center gap-2 self-start rounded-md text-[11px] font-medium sm:self-auto">{user ? "Manage weather reports" : "Sign in to contribute"}<ArrowRight className="size-3.5" /></button>
          </div>
        </> : <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><h2 className="text-lg font-semibold">City reports</h2><span className="rounded-full bg-mint px-2.5 py-1 text-[10px] font-medium">{directory?.total ?? total} cities</span></div><div className="flex items-center gap-3"><UnitSwitch unit={unit} onChange={switchUnit} />{user && <button onClick={() => setEditor("new")} className={primaryClass}><Plus className="size-4" />Add report</button>}</div></div>
          {!user && <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mint/70 px-5 py-4"><p className="flex items-center gap-2 text-xs"><ShieldCheck className="size-4" />Everyone can explore. Sign in to add, edit, or delete reports.</p><button onClick={() => setAuthMode("login")} className="text-xs font-semibold underline underline-offset-4">Sign in</button></div>}
          {directoryError && <div role="alert" className="mb-4 flex items-center justify-between rounded-xl bg-red-50 p-4 text-sm text-red-700">{directoryError}<button onClick={() => void refreshDirectory()} className="underline">Retry</button></div>}
          <div className="overflow-hidden rounded-2xl border border-[#e3e7dc] bg-white" aria-busy={directoryLoading}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs"><thead className="border-b border-[#e7eadf] bg-[#f1f4ed]"><tr>{["City", "Conditions", "Temperature", "Humidity", "Wind", "Observed", ...(user ? ["Actions"] : [])].map((label) => <th key={label} className="whitespace-nowrap px-5 py-4 text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</th>)}</tr></thead>
                <tbody className="divide-y divide-[#edf0e6]">{directory?.items.map((report) => <tr key={report.id} className="hover:bg-paper/70"><td className="px-5 py-5"><button onClick={() => void search(report.city)} className="rounded-md text-left hover:text-orange"><span className="block whitespace-nowrap text-sm font-semibold">{report.city}</span><span className="mt-1 block whitespace-nowrap text-[11px] text-muted">{report.country || "—"}</span></button></td><td className="whitespace-nowrap px-5 py-5"><span className="flex items-center gap-2"><ConditionIcon condition={report.condition} className="size-5 text-[#b69e78]" />{report.condition}</span></td><td className="whitespace-nowrap px-5 py-5 font-medium">{temperature(report.temperature_c, unit)}°{unit}</td><td className="px-5 py-5 text-muted">{report.humidity === null ? "—" : `${report.humidity}%`}</td><td className="whitespace-nowrap px-5 py-5 text-muted">{report.wind_kph === null ? "—" : `${report.wind_kph} km/h`}</td><td className="whitespace-nowrap px-5 py-5 text-muted" title={new Date(report.observed_at).toLocaleString()}>{new Date(report.observed_at).toLocaleDateString([], { month: "short", day: "numeric" })}<span className="mt-1 block text-[10px]">{formatTime(report.observed_at)}</span></td>{user && <td className="px-5 py-5"><div className="flex gap-2"><button aria-label={`Edit ${report.city}`} onClick={() => setEditor(report)} className="rounded-lg bg-paper p-2 text-ink/70 hover:bg-mint"><Pencil className="size-3.5" /></button><button aria-label={`Delete ${report.city}`} onClick={() => { setDeleteError(""); setDeleteTarget(report); }} className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-red-600"><Trash2 className="size-3.5" /></button></div></td>}</tr>)}</tbody>
              </table>
            </div>
            {directoryLoading && !directory && <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" />Loading reports...</div>}
            {directory && !directory.items.length && <div className="py-16 text-center"><Earth className="mx-auto mb-4 size-8 text-muted" strokeWidth={1.2} /><p className="text-sm text-muted">A clean slate. Add the first city report.</p>{user && <button onClick={() => setEditor("new")} className={`${primaryClass} mt-5`}><Plus className="size-4" />Add report</button>}</div>}
            <div className="flex items-center justify-between gap-3 border-t border-[#e7eadf] px-5 py-4"><p className="text-[11px] text-muted">{directory?.total ? `${(page - 1) * 6 + 1}–${Math.min(page * 6, directory.total)} of ${directory.total} reports` : "0 reports"}</p><div className="flex items-center gap-3"><button aria-label="Previous page" disabled={page === 1 || directoryLoading} onClick={() => setPage(page - 1)} className="rounded-lg border border-[#e5e8df] p-1.5 hover:bg-paper"><ChevronLeft className="size-4" /></button><span className="text-[11px] text-muted">Page {page}</span><button aria-label="Next page" disabled={!directory || page * 6 >= directory.total || directoryLoading} onClick={() => setPage(page + 1)} className="rounded-lg border border-[#e5e8df] p-1.5 hover:bg-paper"><ChevronRight className="size-4" /></button></div></div>
          </div>
          <p className="mt-5 flex items-center gap-2 text-[11px] text-muted"><Clock3 className="size-3.5" />Observation times are set automatically when a report is saved. All stored temperatures are in Celsius.</p>
        </>}

        <footer className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#e4e7dd] pt-6 text-[10px] text-muted sm:flex-row sm:items-center"><p className="flex items-center gap-1.5"><Sun className="size-3.5 text-orange" />weatherly<span className="mx-1 text-ink/20">/</span>A little closer to your world.</p><p className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[#8fa17b]" />{total} cities. One shared sky.</p></footer>
      </main>

      {authMode && <AuthDialog mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} onAuthenticated={(token, user) => { setToken(token); setUser(user); savePreference("weatherly-token", token); setAuthMode(null); setNotice(`Welcome, ${user.username}. Make yourself at home.`); }} />}
      {editor && token && <ReportDialog report={editor === "new" ? null : editor} initialCity={editor === "new" && !current ? searchedCity : ""} token={token} onClose={() => setEditor(null)} onSaved={reportSaved} onExpired={sessionExpired} />}
      {deleteTarget && <Dialog title="Delete weather report" onClose={() => { if (!deleting) setDeleteTarget(null); }}><span className="mb-5 flex size-12 items-center justify-center rounded-full bg-[#f8e9df]"><Trash2 className="size-5 text-orange" strokeWidth={1.5} /></span><h2 className="text-2xl font-semibold tracking-tight">A little less weather?</h2><p className="mt-3 text-sm leading-relaxed text-muted">Delete the report for <strong className="font-medium text-ink">{deleteTarget.city}</strong>? This can’t be undone. Past lookups will stay in the history.</p>{deleteError && <p role="alert" className="mt-4 text-sm text-red-600">{deleteError}</p>}<div className="mt-7 flex justify-end gap-3"><button disabled={deleting} onClick={() => setDeleteTarget(null)} className="rounded-xl border border-ink/15 px-5 py-3 text-sm hover:bg-ink/5">Keep report</button><button disabled={deleting} onClick={() => void deleteReport()} className="flex items-center gap-2 rounded-xl bg-[#b75540] px-5 py-3 text-sm font-medium text-white hover:bg-[#a34734]">{deleting && <LoaderCircle className="size-4 animate-spin" />}Delete report</button></div></Dialog>}
    </div>
  );
}

function UnitSwitch({ unit, onChange }: { unit: Unit; onChange: (unit: Unit) => void }) {
  return <div className="flex rounded-lg border border-[#e0e4d9] bg-[#eff1e9] p-1" role="group" aria-label="Temperature unit">{(["C", "F"] as Unit[]).map((value) => <button key={value} aria-pressed={unit === value} aria-label={value === "C" ? "Celsius" : "Fahrenheit"} onClick={() => onChange(value)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${unit === value ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>°{value}</button>)}</div>;
}

function WeatherMetric({ icon, label, value, title }: { icon: ReactNode; label: string; value: string; title?: string }) {
  return <div className="px-3 not-first:border-l not-first:border-ink/10 sm:px-4"><div className="mb-2 flex items-center gap-1.5 text-[9px] text-ink/55 sm:text-[10px]">{icon}{label}</div><p className="text-[12px] font-medium sm:text-sm" title={title}>{value}</p></div>;
}

function AuthDialog({ mode, onModeChange, onClose, onAuthenticated }: { mode: AuthMode; onModeChange: (mode: AuthMode) => void; onClose: () => void; onAuthenticated: (token: string, user: User) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const body = JSON.stringify({ username, password });
    try {
      if (mode === "register") await api<User>("/auth/register", { method: "POST", body });
      const { token } = await api<{ token: string }>("/auth/login", { method: "POST", body });
      const user = await api<User>("/auth/me", {}, token);
      onAuthenticated(token, user);
    } catch (error) {
      setError(errorMessage(error));
      if (error instanceof ApiError) setFields(error.fields);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={mode === "login" ? "Sign in" : "Create account"} onClose={() => { if (!busy) onClose(); }}>
    <Sun className="mb-6 size-8 text-orange" strokeWidth={1.5} />
    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[2px] text-muted">A shared sky starts with you</p>
    <h2 className="text-[30px] font-semibold tracking-[-1px]">{mode === "login" ? "Welcome back." : "Make yourself at home."}</h2>
    <p className="mt-3 text-sm leading-relaxed text-muted">{mode === "login" ? "Sign in to keep your community’s weather reports up to date." : "Create an account and add your little corner of the world."}</p>
    <div className="my-6 flex rounded-xl bg-[#e9ede2] p-1">{(["login", "register"] as AuthMode[]).map((value) => <button key={value} disabled={busy} onClick={() => { onModeChange(value); setError(""); setFields({}); }} className={`flex-1 rounded-lg py-2.5 text-xs font-medium ${mode === value ? "bg-white shadow-sm" : "text-muted hover:text-ink"}`}>{value === "login" ? "Sign in" : "Create account"}</button>)}</div>
    <form onSubmit={submit} noValidate className="space-y-5">
      <Field label="Username" name="username" error={fields.username}><input id="username" name="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} placeholder="Your username" aria-invalid={!!fields.username} aria-describedby={fields.username ? "username-error" : undefined} /></Field>
      <Field label="Password" name="password" error={fields.password}><input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder={mode === "login" ? "Your password" : "At least 8 characters"} aria-invalid={!!fields.password} aria-describedby={fields.password ? "password-error" : undefined} /></Field>
      {error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-600"><AlertCircle className="size-4 shrink-0" />{error}</p>}
      <button type="submit" disabled={busy} className={`${primaryClass} w-full`}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <>{mode === "login" ? "Sign in" : "Create account"}<ArrowRight className="size-4" /></>}</button>
    </form>
    <p className="mt-5 flex items-center justify-center gap-1.5 text-[10px] text-muted"><ShieldCheck className="size-3.5" />Your password is securely stored. Your curiosity is welcome.</p>
  </Dialog>;
}

function ReportDialog({ report, initialCity, token, onClose, onSaved, onExpired }: { report: WeatherReport | null; initialCity: string; token: string; onClose: () => void; onSaved: (report: WeatherReport) => Promise<void>; onExpired: () => void }) {
  const [values, setValues] = useState({ city: report?.city || initialCity, country: report?.country || "", temperature_c: report?.temperature_c.toString() || "", condition: report?.condition || "", humidity: report?.humidity?.toString() || "", wind_kph: report?.wind_kph?.toString() || "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const body = { ...values, temperature_c: values.temperature_c.trim() ? Number(values.temperature_c) : null, humidity: values.humidity.trim() ? Number(values.humidity) : null, wind_kph: values.wind_kph.trim() ? Number(values.wind_kph) : null, country: values.country.trim() || null };
    try {
      const saved = await api<WeatherReport>(report ? `/weather/${report.id}` : "/weather", { method: report ? "PUT" : "POST", body: JSON.stringify(body) }, token);
      await onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else {
        setError(errorMessage(error));
        if (error instanceof ApiError) setFields(error.fields);
      }
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={report ? "Edit weather report" : "Add weather report"} onClose={() => { if (!busy) onClose(); }}>
    <span className="mb-5 flex size-11 items-center justify-center rounded-full bg-mint"><Sparkles className="size-5 text-[#809276]" strokeWidth={1.5} /></span>
    <h2 className="text-[28px] font-semibold tracking-[-1px]">{report ? "A fresh observation." : "A new point of view."}</h2>
    <p className="mb-7 mt-2 text-sm text-muted">{report ? `Update the weather report for ${report.city}.` : "Share the current conditions in a city."}</p>
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="grid grid-cols-2 gap-4">{([{ name: "city", label: "City", placeholder: "e.g. London", optional: false }, { name: "country", label: "Country", placeholder: "e.g. United Kingdom", optional: true }, { name: "temperature_c", label: "Temperature (°C)", placeholder: "e.g. 16", optional: false }, { name: "condition", label: "Condition", placeholder: "e.g. Partly cloudy", optional: false }, { name: "humidity", label: "Humidity (%)", placeholder: "0–100", optional: true }, { name: "wind_kph", label: "Wind (km/h)", placeholder: "e.g. 12", optional: true }] as const).map(({ name, label, placeholder, optional }) => <Field key={name} name={name} label={label} error={fields[name]} optional={optional}><input id={name} name={name} value={values[name]} onChange={(event) => setValues({ ...values, [name]: event.target.value })} type={["temperature_c", "humidity", "wind_kph"].includes(name) ? "number" : "text"} step="any" placeholder={placeholder} className={`${inputClass} ${fields[name] ? "border-red-400" : ""}`} aria-invalid={!!fields[name]} aria-describedby={fields[name] ? `${name}-error` : undefined} /></Field>)}</div>
      <p className="flex items-start gap-2 rounded-xl bg-[#edf1e6] p-3 text-[10px] leading-relaxed text-muted"><Clock3 className="mt-0.5 size-3.5 shrink-0" />The observation time is set when you save. Blank optional fields will be cleared.</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-ink/15 px-5 py-3 text-sm hover:bg-ink/5">Cancel</button><button disabled={busy} type="submit" className={primaryClass}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Check className="size-4" />}{report ? "Save changes" : "Add report"}</button></div>
    </form>
  </Dialog>;
}
