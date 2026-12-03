import { useEffect, useState } from "react";
import { api, ApiError, city, phoneHref, type Location, type Store, type User } from "./api";
import { DeleteForm, LoginForm, StoreForm } from "./AdminForms";
import Icon from "./Icon";
import MapPlot from "./MapPlot";
import Modal from "./Modal";
import NeighborhoodArt from "./NeighborhoodArt";

type Dialog = { type: "login" | "add" } | { type: "edit" | "delete" | "details"; store: Store } | null;
type Session = { token: string; user: User };

export default function App() {
  const [stores, setStores] = useState<Store[]>([]);
  const [inventory, setInventory] = useState<Store[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [location, setLocation] = useState<Location | null>(null);
  const [radius, setRadius] = useState("25");
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState("");
  const [completedRequest, setCompletedRequest] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState("");
  const requestKey = JSON.stringify([debouncedQuery, location, radius, revision]);
  const loading = completedRequest !== requestKey;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (location) {
      params.set("lat", String(location.latitude));
      params.set("lng", String(location.longitude));
      params.set("radius", radius);
    }
    api<{ items: Store[] }>(`/stores?${params}`, { signal: controller.signal }).then(({ items }) => {
      setError("");
      setStores(items);
      if (!debouncedQuery && !location) setInventory(items);
      setSelected((previous) => items.some((store) => store.id === previous) ? previous : null);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load stores.");
    }).finally(() => { if (!controller.signal.aborted) setCompletedRequest(requestKey); });
    return () => controller.abort();
  }, [debouncedQuery, location, radius, requestKey]);

  useEffect(() => {
    const controller = new AbortController();
    api<{ items: Store[] }>("/stores", { signal: controller.signal }).then(({ items }) => setInventory(items)).catch(() => {});
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const token = sessionStorage.getItem("around-token");
    if (!token) return;
    const controller = new AbortController();
    api<User>("/auth/me", { signal: controller.signal }, token).then((user) => {
      if (user.is_admin) setSession({ token, user });
    }).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 401) sessionStorage.removeItem("around-token");
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const cities = [...new Set(inventory.map(city))];
  const visible = stores.filter((store) => !selectedCity || city(store) === selectedCity);
  const isAdmin = session?.user.is_admin || false;
  const busy = loading || query.trim() !== debouncedQuery;

  function useLocation() {
    setLocationNote("");
    if (!navigator.geolocation) {
      setLocationNote("Your browser doesn’t support location. You can still explore all our stores.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setSelectedCity("");
      setLocating(false);
    }, (err) => {
      setLocation(null);
      setLocationNote(err.code === 1 ? "Location permission was denied. No worries — you can still browse all our stores." : "We couldn’t find your location. You can still browse all our stores.");
      setLocating(false);
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }

  function clearFilters() {
    setQuery("");
    setDebouncedQuery("");
    setSelectedCity("");
    setLocation(null);
    setLocationNote("");
  }

  function login(token: string, user: User) {
    sessionStorage.setItem("around-token", token);
    setSession({ token, user });
    setDialog(null);
    setNotice("You’re signed in. The directory is yours to look after.");
  }

  async function logout() {
    if (session) {
      try { await api("/auth/logout", { method: "POST" }, session.token); }
      catch { setNotice("Signed out on this browser. The server session will expire automatically."); }
    }
    sessionStorage.removeItem("around-token");
    setSession(null);
    setDialog(null);
  }

  function expired() {
    sessionStorage.removeItem("around-token");
    setSession(null);
    setDialog({ type: "login" });
    setNotice("Your session has expired. Please sign in again.");
  }

  function saved(message: string) {
    setDialog(null);
    setRevision((previous) => previous + 1);
    setNotice(message);
  }

  function selectStore(id: number) {
    setSelected(id);
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex h-[88px] max-w-[1320px] items-center justify-between px-5 sm:px-9 lg:px-14">
          <a href="/" className="flex items-center gap-2.5" aria-label="Around home"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-paper"><Icon name="pin" className="h-5 w-5" /></span><span className="text-[29px] font-semibold tracking-[-1.6px]">around<span className="text-accent">.</span></span></a>
          <nav aria-label="Main navigation" className="flex h-full items-center gap-7 sm:gap-10">
            <a href="#directory" className="relative hidden h-full items-center text-[13px] font-semibold after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-accent sm:flex">Find a store</a>
            <span className="hidden text-[13px] text-muted md:block">Good things, close by.</span>
            <span className="hidden h-5 border-l border-line sm:block" />
            {isAdmin ? <button onClick={logout} className="flex items-center gap-2 rounded-md px-1 py-2 text-xs font-medium text-muted hover:text-accent"><Icon name="logout" className="h-4 w-4" />Sign out</button> : <button onClick={() => setDialog({ type: "login" })} className="flex items-center gap-2 rounded-md px-1 py-2 text-xs font-medium text-muted transition hover:text-accent"><Icon name="lock" className="h-3.5 w-3.5" />Admin sign in</button>}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-5 pb-16 pt-12 sm:px-9 sm:pt-14 lg:px-14">
        <section className="mb-10 flex items-center justify-between gap-8 sm:mb-11">
          <div className="max-w-[680px]">
            <p className="mb-5 flex items-center gap-2.5 text-[10px] font-semibold tracking-[0.2em] text-accent"><span className="h-px w-6 bg-accent" />YOUR LOCAL STARTS HERE</p>
            <h1 className="text-[42px] leading-[1.12] font-medium tracking-[-2px] sm:text-[54px] sm:tracking-[-2.5px]">Good things are<br />just <span className="text-accent">around the corner.</span></h1>
            <p className="mt-5 max-w-[520px] text-sm leading-[1.85] text-muted sm:text-[15px]">A familiar face. A new favorite. Find your neighborhood store<br className="hidden md:block" /> and come make yourself at home.</p>
          </div>
          <div className="hidden w-[330px] shrink-0 lg:block"><NeighborhoodArt /><p className="-mt-1 text-center text-[10px] tracking-[0.1em] text-[#8b907f]">SMALL STOPS. EVERYDAY POSSIBILITIES.</p></div>
        </section>

        <section aria-label="Search and filter stores" className="rounded-xl border border-line bg-white p-3 shadow-[0_3px_14px_-9px_#4c513b30] sm:p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-paper px-4 py-3.5"><Icon name="search" className="h-5 w-5 shrink-0 text-[#89907f]" /><label htmlFor="store-search" className="sr-only">Search stores by name or address</label><input id="store-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a store, neighborhood, or city" className="w-full min-w-0 bg-transparent text-sm placeholder:text-[#96998f] focus-visible:ring-0" />{query && <button onClick={() => setQuery("")} aria-label="Clear search" className="rounded-full p-0.5 text-muted hover:text-accent"><Icon name="close" className="h-4 w-4" /></button>}</div>
            <div className="flex flex-col gap-3 min-[380px]:flex-row">
              <button onClick={useLocation} disabled={locating} className="flex flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-lg bg-accent px-5 py-3.5 text-[13px] font-semibold text-white transition hover:bg-accent-dark disabled:opacity-60 md:flex-none"><Icon name="locate" className={`h-4 w-4 ${locating ? "animate-pulse" : ""}`} />{locating ? "Finding you…" : "Use my location"}</button>
              <div className="relative flex items-center rounded-lg border border-line bg-white"><label htmlFor="radius" className="sr-only">Search radius in kilometres</label><select id="radius" value={radius} onChange={(event) => setRadius(event.target.value)} className="w-full appearance-none rounded-lg bg-transparent py-3.5 pl-4 pr-10 text-[13px] text-ink"><option value="5">Within 5 km</option><option value="10">Within 10 km</option><option value="25">Within 25 km</option><option value="50">Within 50 km</option><option value="100">Within 100 km</option><option value="500">Within 500 km</option></select><Icon name="down" className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-muted" /></div>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5"><span className="mr-2 hidden shrink-0 text-[11px] text-muted sm:block">Explore</span><button onClick={() => setSelectedCity("")} className={`shrink-0 rounded-md px-3 py-1.5 text-[11px] font-medium transition ${!selectedCity ? "bg-[#f2ede5] text-[#655947]" : "text-muted hover:bg-paper"}`}>All locations</button>{cities.map((name) => <button key={name} onClick={() => setSelectedCity(name)} className={`shrink-0 rounded-md px-3 py-1.5 text-[11px] font-medium transition ${selectedCity === name ? "bg-[#f2ede5] text-[#655947]" : "text-muted hover:bg-paper"}`}>{name}</button>)}</div>
            <span className="hidden shrink-0 items-center gap-1.5 text-[10px] text-muted lg:flex"><Icon name="leaf" className="h-3.5 w-3.5 text-[#8c987c]" />Always a little more local.</span>
          </div>
        </section>

        {(locationNote || location) && <div role="status" className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-[#f0f1e9] px-4 py-3 text-xs text-[#6b745f]"><span className="flex items-start gap-2"><Icon name={location ? "locate" : "info"} className="h-4 w-4 shrink-0" />{location ? `Showing stores within ${radius} km of you. Your location is only used for this search.` : locationNote}</span>{location && <button onClick={() => { setLocation(null); setLocationNote(""); }} className="shrink-0 rounded px-1 py-1 font-semibold underline underline-offset-4">Show all</button>}</div>}

        <section id="directory" className="scroll-mt-5 pt-8">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3"><h2 className="text-lg font-semibold tracking-[-0.6px] sm:text-xl">{location ? "Close to you" : "Find your next stop"}</h2><span className="rounded-full border border-line bg-white px-2 py-0.5 text-[11px] text-muted" aria-live="polite">{busy ? "…" : `${visible.length} stores`}</span></div>
            <div className="flex items-center gap-3">{isAdmin && <button onClick={() => setDialog({ type: "add" })} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-dark"><Icon name="plus" className="h-3.5 w-3.5" />Add store</button>}<span className="hidden items-center gap-1.5 text-[11px] text-muted lg:flex"><Icon name="map" className="h-3.5 w-3.5" />A local perspective</span><div className="flex rounded-lg border border-line bg-white p-0.5 lg:hidden"><button onClick={() => setView("list")} aria-label="Show store list" aria-pressed={view === "list"} className={`rounded-md p-2 ${view === "list" ? "bg-stone-100 text-accent" : "text-muted"}`}><Icon name="list" className="h-4 w-4" /></button><button onClick={() => setView("map")} aria-label="Show geographic plot" aria-pressed={view === "map"} className={`rounded-md p-2 ${view === "map" ? "bg-stone-100 text-accent" : "text-muted"}`}><Icon name="map" className="h-4 w-4" /></button></div></div>
          </div>

          {error && !busy && <div role="alert" className="mb-4 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button onClick={() => setRevision((previous) => previous + 1)} className="shrink-0 rounded px-2 py-1 font-semibold underline">Try again</button></div>}

          <div className="grid items-start gap-6 lg:grid-cols-[0.85fr_1.15fr]">
            <div className={`${view === "map" ? "hidden lg:block" : ""}`} aria-busy={busy}>
              <div className="mb-3 flex items-center justify-between px-1 text-[10px] text-muted"><span>{busy ? "Finding your local…" : location ? "NEAREST FIRST" : "A–Z, WITH A LITTLE LOCAL LOVE"}</span>{(query || selectedCity || location) && <button onClick={clearFilters} className="rounded px-1 py-1 text-accent hover:underline">Clear filters</button>}</div>
              <div className={`space-y-3 transition-opacity ${busy && stores.length ? "opacity-50" : ""}`}>
                {loading && !stores.length ? Array.from({ length: 4 }, (_, index) => <div key={index} className="flex animate-pulse gap-4 rounded-xl border border-line bg-white p-5"><div className="h-11 w-10 rounded-lg bg-stone-100" /><div className="flex-1 space-y-3"><div className="h-4 w-1/2 rounded bg-stone-100" /><div className="h-3 w-full rounded bg-stone-100" /><div className="h-3 w-1/3 rounded bg-stone-100" /></div></div>) : visible.map((store, index) => <article key={store.id} className={`group relative rounded-xl border bg-white px-4 py-4 transition sm:px-5 ${selected === store.id ? "border-accent/60 shadow-[0_2px_12px_-6px_#c4593645]" : "border-line hover:border-[#c9cfc0] hover:shadow-sm"}`}>
                  <div className="flex items-start gap-3.5"><button onClick={() => selectStore(store.id)} className={`mt-0.5 flex h-10 w-9 shrink-0 flex-col items-center justify-center rounded-lg transition ${selected === store.id ? "bg-accent text-white" : "bg-[#f6f0e9] text-accent group-hover:bg-[#f1e6d9]"}`} aria-label={`Highlight ${store.name} on the plot`} aria-pressed={selected === store.id}><Icon name="pin" className="h-4 w-4" /><span className="mt-0.5 text-[9px] font-semibold">{String(index + 1).padStart(2, "0")}</span></button>
                    <div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><button onClick={() => { selectStore(store.id); setDialog({ type: "details", store }); }} className="rounded-sm text-left text-[14px] font-semibold tracking-[-0.15px] transition hover:text-accent">{store.name}</button>{store.distance_km !== null ? <span className="shrink-0 rounded bg-[#eef1e8] px-1.5 py-1 text-[9px] font-medium text-[#677557]">{store.distance_km.toFixed(1)} km</span> : <span className="shrink-0 rounded bg-[#f4f5ef] px-1.5 py-1 text-[9px] text-[#7d846f]">{city(store)}</span>}</div><p className="mt-1.5 text-[11px] leading-relaxed text-muted">{store.address}</p><div className="mt-3 flex items-center justify-between gap-2">{store.phone ? <a href={phoneHref(store.phone)} className="flex items-center gap-1.5 rounded-sm text-[10px] text-[#818579] transition hover:text-accent"><Icon name="phone" className="h-3 w-3" />{store.phone}</a> : <span className="text-[10px] text-muted">Phone not listed</span>}<div className="flex items-center gap-2">{isAdmin && <><button onClick={() => setDialog({ type: "edit", store })} className="rounded p-1 text-muted hover:text-accent" aria-label={`Edit ${store.name}`}><Icon name="edit" className="h-3.5 w-3.5" /></button><button onClick={() => setDialog({ type: "delete", store })} className="rounded p-1 text-muted hover:text-red-700" aria-label={`Delete ${store.name}`}><Icon name="trash" className="h-3.5 w-3.5" /></button></>}<button onClick={() => { selectStore(store.id); setDialog({ type: "details", store }); }} className="rounded p-0.5 text-[#8e9483] transition group-hover:translate-x-0.5 hover:text-accent" aria-label={`View ${store.name}`}><Icon name="arrow" className="h-4 w-4" /></button></div></div></div>
                  </div>
                </article>)}
                {!busy && !error && !visible.length && <div className="rounded-xl border border-line bg-white px-7 py-12 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f6f0e9] text-accent"><Icon name="search" className="h-5 w-5" /></span><h3 className="mt-5 font-semibold">No stores around this corner.</h3><p className="mt-2 text-sm leading-relaxed text-muted">{location ? "Try a wider radius or explore all our locations." : "Try another store name, neighborhood, or city."}</p><button onClick={clearFilters} className="mt-5 rounded-lg border border-line px-4 py-2.5 text-xs font-semibold text-accent transition hover:bg-paper">Explore all stores</button></div>}
              </div>
              <p className="mt-5 flex items-center justify-center gap-2 text-[10px] text-[#8c9282]"><Icon name="leaf" className="h-3.5 w-3.5" />Each neighborhood has a story. Come be part of ours.</p>
            </div>

            <div className={`${view === "list" ? "hidden lg:block" : ""} lg:sticky lg:top-6`}><MapPlot stores={visible} location={location} selected={selected} onSelect={selectStore} onDetails={(store) => setDialog({ type: "details", store })} /><p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-muted"><Icon name="info" className="h-3 w-3" />A simple coordinate plot. Select a pin to get to know a store.</p></div>
          </div>
        </section>

        <section className="mt-11 flex flex-col items-start justify-between gap-5 rounded-xl border border-[#e6e7da] bg-[#f0f1e8] px-6 py-6 sm:flex-row sm:items-center sm:px-8"><div className="flex items-center gap-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d9dfcc] text-[#7a8968]"><Icon name="leaf" className="h-5 w-5" /></span><div><h3 className="text-sm font-semibold tracking-tight">Rooted in the neighborhood.</h3><p className="mt-1.5 text-xs leading-relaxed text-[#818773]">Thoughtfully local. Always welcoming. That’s the way around.</p></div></div><div className="flex items-center gap-4 self-center sm:gap-7 sm:self-auto"><div className="text-center"><p className="text-xl font-medium tracking-tight">{inventory.length || "—"}</p><p className="mt-1 text-[9px] tracking-wide text-[#818773]">LOCAL STORES</p></div><span className="h-8 border-l border-[#d9dfcc]" /><div className="text-center"><p className="text-xl font-medium tracking-tight">{cities.length || "—"}</p><p className="mt-1 text-[9px] tracking-wide text-[#818773]">NEIGHBORHOODS</p></div><span className="h-8 border-l border-[#d9dfcc]" /><div className="text-center"><p className="text-xl font-medium tracking-tight">You</p><p className="mt-1 text-[9px] tracking-wide text-[#818773]">RIGHT AT HOME</p></div></div></section>
      </main>

      <footer className="border-t border-line"><div className="mx-auto flex max-w-[1320px] flex-col items-center justify-between gap-4 px-5 py-7 sm:flex-row sm:px-9 lg:px-14"><div className="flex items-center gap-3"><span className="text-[17px] font-semibold tracking-[-0.8px]">around<span className="text-accent">.</span></span><span className="text-[10px] text-muted">Good things, close by.</span></div><p className="text-[10px] text-muted">© {new Date().getFullYear()} Around. Made for your neighborhood.</p><button onClick={() => isAdmin ? logout() : setDialog({ type: "login" })} className="flex items-center gap-1.5 rounded-sm text-[10px] text-muted hover:text-accent"><Icon name="lock" className="h-3 w-3" />{isAdmin ? "Admin · Sign out" : "Directory admin"}</button></div></footer>

      {notice && <div role="status" className="fixed right-5 bottom-5 left-5 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-white px-5 py-4 text-sm shadow-lg"><Icon name="check" className="h-5 w-5 shrink-0 text-accent" /><span className="flex-1">{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notification" className="rounded p-1 text-muted"><Icon name="close" className="h-4 w-4" /></button></div>}

      {dialog?.type === "login" && <Modal title="Welcome back." subtitle="Sign in to look after your local store directory." onClose={() => setDialog(null)}><LoginForm onLogin={login} /></Modal>}
      {dialog?.type === "add" && session && <Modal title="A new neighborhood stop." subtitle="Add a store to the Around directory." onClose={() => setDialog(null)}><StoreForm token={session.token} onSaved={() => saved("The new store is ready to be discovered.")} onCancel={() => setDialog(null)} onExpired={expired} /></Modal>}
      {dialog?.type === "edit" && session && <Modal title="A little refresh." subtitle={`Update ${dialog.store.name}.`} onClose={() => setDialog(null)}><StoreForm store={dialog.store} token={session.token} onSaved={() => saved("Store details updated.")} onCancel={() => setDialog(null)} onExpired={expired} /></Modal>}
      {dialog?.type === "delete" && session && <Modal title="Remove this store?" subtitle="Please confirm before changing the directory." onClose={() => setDialog(null)}><DeleteForm store={dialog.store} token={session.token} onDeleted={() => saved("The store has been removed from the directory.")} onCancel={() => setDialog(null)} onExpired={expired} /></Modal>}
      {dialog?.type === "details" && <Modal title={dialog.store.name} subtitle={`Your local in ${city(dialog.store)}.`} onClose={() => setDialog(null)}><div className="mb-6 flex h-24 items-center justify-center rounded-xl border border-[#e0e5d6] bg-[#f0f1e8]"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-accent"><Icon name="pin" className="h-6 w-6" /></span></div><p className="text-[10px] font-semibold tracking-widest text-muted">COME FIND US</p><p className="mt-2 text-sm leading-relaxed">{dialog.store.address}</p>{dialog.store.phone && <a href={phoneHref(dialog.store.phone)} className="mt-4 flex items-center gap-2 rounded-sm text-sm text-accent hover:underline"><Icon name="phone" className="h-4 w-4" />{dialog.store.phone}</a>}<div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 text-xs text-muted"><span>{dialog.store.latitude.toFixed(4)}°, {dialog.store.longitude.toFixed(4)}°</span>{dialog.store.distance_km !== null && <span className="rounded-full bg-[#eef1e8] px-3 py-1 text-[#677557]">{dialog.store.distance_km.toFixed(1)} km from you</span>}</div>{isAdmin && <div className="mt-6 flex gap-3"><button onClick={() => setDialog({ type: "edit", store: dialog.store })} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white hover:bg-accent-dark"><Icon name="edit" className="h-4 w-4" />Edit store</button><button onClick={() => setDialog({ type: "delete", store: dialog.store })} className="rounded-lg border border-line p-3 text-muted hover:text-red-700" aria-label="Delete store"><Icon name="trash" className="h-4 w-4" /></button></div>}</Modal>}
    </div>
  );
}
