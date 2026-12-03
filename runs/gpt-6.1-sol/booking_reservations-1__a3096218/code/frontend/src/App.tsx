import { ArrowDown, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3, Flower2, Info, Leaf, LoaderCircle, LogOut, Mail, MapPin, Pencil, Plus, ShieldCheck, Sprout, Trash2, Users, Utensils, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, dateLabel, localDate, timeLabel, type AdminList, type Reservation, type ReservationInput, type ReservationList, type Session, type Slot, type User } from "./api";
import Calendar from "./Calendar";
import Modal from "./Modal";
import TableIllustration from "./TableIllustration";

const inputClass = "w-full rounded-lg border border-line bg-white px-3.5 py-2.5 text-[13px] text-ink transition placeholder:text-muted/60 focus:border-forest/50 disabled:bg-sage/50";
const labelClass = "mb-2 block text-xs font-medium text-ink/90";
const buttonClass = "inline-flex items-center justify-center gap-2 rounded-lg bg-forest px-5 py-3 text-[13px] font-medium text-white transition hover:bg-[#263e2d] disabled:opacity-60";
const defaultTimes = ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00"];
type Notice = { message: string; kind: "success" | "error" };

function NoticeBox({ notice, onClose }: { notice: Notice; onClose?: () => void }) {
  return <div role={notice.kind === "error" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs leading-relaxed ${notice.kind === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-forest/15 bg-sage text-forest"}`}>{notice.kind === "success" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <Info size={16} className="mt-0.5 shrink-0" />}<span className="flex-1">{notice.message}</span>{onClose && <button type="button" aria-label="Dismiss message" onClick={onClose}><X size={14} /></button>}</div>;
}

function AuthForm({ mode, setMode, onSignedIn }: { mode: "login" | "register"; setMode: (mode: "login" | "register") => void; onSignedIn: (session: Session) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const body = JSON.stringify({ username, password });
      if (mode === "register") await api("/auth/register", { method: "POST", body });
      const { token } = await api<{ token: string }>("/auth/login", { method: "POST", body });
      const user = await api<User>("/auth/me", {}, token);
      onSignedIn({ ...user, token });
    } catch (error) {
      setNotice({ message: (error as Error).message, kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  return <>
    <p className="-mt-2 mb-6 text-sm leading-relaxed text-muted">{mode === "login" ? "Your next good evening starts here. Sign in to book and manage your tables." : "Make yourself at home. Create an account to reserve a little time together."}</p>
    <form onSubmit={submit} className="space-y-4">
      <div><label htmlFor="auth-username" className={labelClass}>Username</label><input id="auth-username" autoFocus autoComplete="username" required maxLength={80} value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your username" className={inputClass} /></div>
      <div><label htmlFor="auth-password" className={labelClass}>Password</label><input id="auth-password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required maxLength={512} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" className={inputClass} /></div>
      {notice && <NoticeBox notice={notice} />}
      <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? <LoaderCircle size={16} className="animate-spin" /> : <ArrowRight size={16} />}{mode === "login" ? "Sign in" : "Create account"}</button>
    </form>
    <p className="mt-6 text-center text-xs text-muted">{mode === "login" ? "New to our table?" : "Already have an account?"} <button type="button" onClick={() => { setNotice(null); setMode(mode === "login" ? "register" : "login"); }} className="font-semibold text-forest hover:underline">{mode === "login" ? "Create an account" : "Sign in"}</button></p>
  </>;
}

function ReservationCard({ reservation, admin, onEdit, onCancel }: { reservation: Reservation; admin?: boolean; onEdit: (reservation: Reservation) => void; onCancel: (reservation: Reservation) => void }) {
  return <article className="flex flex-col gap-4 rounded-xl border border-line bg-white p-5 sm:flex-row sm:items-center">
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sage text-forest"><Utensils size={21} strokeWidth={1.5} /></div>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-3"><h4 className="min-w-0 break-words text-sm font-semibold [overflow-wrap:anywhere]">{reservation.name}</h4><span className="rounded-full bg-sage px-2 py-0.5 text-[9px] font-medium uppercase tracking-wider text-forest">Reserved</span></div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted"><span className="flex items-center gap-1.5"><Clock3 size={13} />{timeLabel(reservation.time)}</span><span className="flex items-center gap-1.5"><Users size={13} />{reservation.party_size} {reservation.party_size === 1 ? "guest" : "guests"}</span><span className="flex items-center gap-1.5 break-all"><Mail size={13} className="shrink-0" />{reservation.email}</span></div>
      {reservation.notes && <p className="mt-2 break-words text-xs text-muted"><span className="font-medium">Note:</span> {reservation.notes}</p>}
    </div>
    {!admin && <div className="flex shrink-0 gap-2 self-end sm:self-center"><button type="button" onClick={() => onEdit(reservation)} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs transition hover:border-forest/30 hover:bg-sage"><Pencil size={12} />Edit</button><button type="button" onClick={() => onCancel(reservation)} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-muted transition hover:bg-red-50 hover:text-red-700"><Trash2 size={13} />Cancel</button></div>}
  </article>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(localDate);
  const [selectedTime, setSelectedTime] = useState("18:00");
  const [partySize, setPartySize] = useState(2);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState("");
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [reservationsError, setReservationsError] = useState("");
  const [adminReservations, setAdminReservations] = useState<Reservation[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [activeTab, setActiveTab] = useState<"own" | "admin">("own");
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Reservation | null>(null);
  const [canceling, setCanceling] = useState<Reservation | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [bookingNotice, setBookingNotice] = useState<Notice | null>(null);
  const [pageNotice, setPageNotice] = useState<Notice | null>(null);
  const bookingRef = useRef<HTMLDivElement>(null);
  const reservationsRef = useRef<HTMLElement>(null);
  const availabilityRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const token = localStorage.getItem("sage-salt-token");
    if (!token) { setRestoring(false); return; }
    let active = true;
    api<User>("/auth/me", {}, token).then((user) => {
      if (active) { setSession({ ...user, token }); if (user.is_admin) setActiveTab("admin"); }
    }).catch((error: ApiError) => {
      if (active) {
        if (error.status === 401) localStorage.removeItem("sage-salt-token");
        else setPageNotice({ message: error.message, kind: "error" });
      }
    }).finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setAvailabilityLoading(true);
    setAvailabilityError("");
    api<{ items: Slot[] }>(`/availability?date=${selectedDate}`, { signal: controller.signal }).then((result) => setSlots(result.items)).catch((error: Error) => {
      if (!controller.signal.aborted) setAvailabilityError(error.message);
    }).finally(() => { if (!controller.signal.aborted) setAvailabilityLoading(false); });
    return () => controller.abort();
  }, [selectedDate, revision]);

  useEffect(() => {
    if (!session) { setReservations([]); return; }
    const controller = new AbortController();
    setReservationsLoading(true);
    setReservationsError("");
    api<ReservationList>("/reservations", { signal: controller.signal }, session.token).then((result) => setReservations(result.items)).catch((error: ApiError) => {
      if (!controller.signal.aborted) {
        setReservationsError(error.message);
        if (error.status === 401) { localStorage.removeItem("sage-salt-token"); setSession(null); setPageNotice({ message: error.message, kind: "error" }); }
      }
    }).finally(() => { if (!controller.signal.aborted) setReservationsLoading(false); });
    return () => controller.abort();
  }, [session, revision]);

  useEffect(() => {
    if (!session?.is_admin) { setAdminReservations([]); return; }
    const controller = new AbortController();
    setAdminLoading(true);
    setAdminError("");
    async function load() {
      const items: Reservation[] = [];
      let page = 1;
      let total: number;
      do {
        const result = await api<AdminList>(`/admin/reservations?date=${selectedDate}&page=${page}&page_size=100`, { signal: controller.signal }, session!.token);
        items.push(...result.items);
        total = result.total;
        page += 1;
        if (!result.items.length) break;
      } while (items.length < total);
      if (!controller.signal.aborted) setAdminReservations(items);
    }
    load().catch((error: Error) => { if (!controller.signal.aborted) setAdminError(error.message); }).finally(() => { if (!controller.signal.aborted) setAdminLoading(false); });
    return () => controller.abort();
  }, [session, selectedDate, revision]);

  function signedIn(value: Session) {
    localStorage.setItem("sage-salt-token", value.token);
    setSession(value);
    setAuthMode(null);
    if (value.is_admin) setActiveTab("admin");
    setPageNotice({ kind: "success", message: `Welcome ${value.username}. There’s a place for you here.` });
  }

  async function signOut() {
    const current = session;
    localStorage.removeItem("sage-salt-token");
    setSession(null);
    setEditing(null);
    setCanceling(null);
    setName("");
    setEmail("");
    setNotes("");
    setActiveTab("own");
    setBookingNotice(null);
    setPageNotice(null);
    if (current) {
      try { await api("/auth/logout", { method: "POST" }, current.token); }
      catch { setPageNotice({ message: "You’re signed out on this device. We couldn’t revoke the server session; it will expire automatically.", kind: "error" }); }
    }
  }

  function chooseDate(value: string) {
    setSelectedDate(value);
    setBookingNotice(null);
  }

  function edit(reservation: Reservation) {
    setEditing(reservation);
    setSelectedDate(reservation.date);
    setSelectedTime(reservation.time);
    setPartySize(reservation.party_size);
    setName(reservation.name);
    setEmail(reservation.email);
    setNotes(reservation.notes);
    setBookingNotice(null);
    bookingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function stopEditing() {
    setEditing(null);
    setNotes("");
    setBookingNotice(null);
  }

  async function book(event: FormEvent) {
    event.preventDefault();
    if (!session) { setAuthMode("login"); return; }
    setBusy(true);
    setBookingNotice(null);
    const body: ReservationInput = { name, email, date: selectedDate, time: selectedTime, party_size: partySize, notes };
    try {
      await api<Reservation>(editing ? `/reservations/${editing.id}` : "/reservations", { method: editing ? "PUT" : "POST", body: JSON.stringify(body) }, session.token);
      setBookingNotice({ message: editing ? "Your reservation has been updated. We look forward to seeing you." : `You’re booked! ${partySize} ${partySize === 1 ? "guest" : "guests"} on ${dateLabel(selectedDate, { month: "long", day: "numeric" })} at ${timeLabel(selectedTime)}. We’ll see you at the table.`, kind: "success" });
      setEditing(null);
      setNotes("");
      setRevision((value) => value + 1);
    } catch (error) {
      setBookingNotice({ message: (error as Error).message, kind: "error" });
      if (error instanceof ApiError && error.status === 401) { setSession(null); localStorage.removeItem("sage-salt-token"); setAuthMode("login"); }
      if (error instanceof ApiError && error.status === 409) setRevision((value) => value + 1);
    } finally { setBusy(false); }
  }

  async function confirmCancel() {
    if (!canceling || !session) return;
    setCancelBusy(true);
    setCancelError("");
    try {
      await api(`/reservations/${canceling.id}`, { method: "DELETE" }, session.token);
      if (editing?.id === canceling.id) stopEditing();
      setCanceling(null);
      setRevision((value) => value + 1);
      setPageNotice({ message: "Your reservation has been canceled and the seats are available again.", kind: "success" });
    } catch (error) { setCancelError((error as Error).message); }
    finally { setCancelBusy(false); }
  }

  const allTimes = [...new Set([...defaultTimes, ...slots.map((slot) => slot.time), selectedTime])].sort();
  const grouped = reservations.reduce<Record<string, Reservation[]>>((groups, reservation) => {
    (groups[reservation.date] ||= []).push(reservation);
    return groups;
  }, {});
  const adminGuests = adminReservations.reduce((sum, reservation) => sum + reservation.party_size, 0);
  const currentSlot = slots.find((slot) => slot.time === selectedTime);
  const ownSeats = editing?.date === selectedDate && editing.time === selectedTime ? editing.party_size : 0;
  const selectedRemaining = (currentSlot?.remaining ?? 20) + ownSeats;

  return <div className="min-h-screen">
    <header className="border-b border-line bg-white/70">
      <div className="mx-auto flex h-[84px] max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <a href="#" aria-label="Sage and Salt home" className="flex items-center gap-2.5 text-forest"><span className="flex h-9 w-9 items-center justify-center rounded-full border border-forest/20"><Sprout size={24} strokeWidth={1.3} /></span><span className="font-display text-[26px] tracking-[-1px]">sage <span className="text-forest/60">&</span> salt<span className="ml-0.5 font-sans text-[8px] align-top">®</span></span></a>
        <nav aria-label="Main navigation" className="hidden h-full items-center gap-8 md:flex"><button type="button" onClick={() => availabilityRef.current?.scrollIntoView({ behavior: "smooth" })} className="relative flex h-full items-center text-xs font-medium after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-forest">Reserve a table</button><button type="button" onClick={() => reservationsRef.current?.scrollIntoView({ behavior: "smooth" })} className="text-xs text-muted hover:text-forest">My reservations</button><button type="button" onClick={() => setAboutOpen(true)} className="text-xs text-muted hover:text-forest">Our table</button></nav>
        {restoring ? <LoaderCircle size={18} className="animate-spin text-muted" /> : session ? <div className="flex items-center gap-3"><span className="hidden items-center gap-1.5 text-xs sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-forest" /><span className="max-w-28 truncate" title={session.username}>{session.username}</span>{session.is_admin && <ShieldCheck size={13} />}</span><button type="button" onClick={signOut} className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs text-muted transition hover:bg-sage"><LogOut size={13} /><span>Sign out</span></button></div> : <div className="flex shrink-0 items-center gap-3 sm:gap-4"><button type="button" onClick={() => setAuthMode("login")} className="text-xs font-medium hover:text-muted">Sign in</button><button type="button" aria-label="Create account" onClick={() => setAuthMode("register")} className="rounded-lg bg-forest px-3 py-2.5 text-xs font-medium text-white transition hover:bg-[#263e2d] sm:px-4"><span className="hidden sm:inline">Create account</span><span className="sm:hidden">Join us</span></button></div>}
      </div>
      {session && <div className="border-t border-line py-2 text-center text-xs text-muted sm:hidden">Signed in as <span className="inline-block max-w-48 truncate align-bottom font-medium text-forest" title={session.username}>{session.username}</span></div>}
    </header>

    <main className="mx-auto max-w-[1240px] px-5 pb-12 sm:px-8 lg:px-12">
      <section className="grid items-center gap-6 py-10 md:grid-cols-[1.05fr_1fr] md:gap-10 md:py-12">
        <div>
          <div className="mb-4 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[2.1px] text-forest/70"><span className="h-px w-6 bg-forest/40" /> Good food. Better company.</div>
          <h1 className="font-display text-[43px] leading-[1.12] tracking-[-1.8px] sm:text-[54px]">A seat at <span className="italic">our table.</span></h1>
          <p className="mt-4 max-w-[350px] text-[13px] leading-6 text-muted">For slow evenings, shared plates, and the people you love. Find your moment. We’ll save you a seat.</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] text-muted"><span className="flex items-center gap-1.5"><Leaf size={13} strokeWidth={1.6} />Seasonal & thoughtfully made</span><span className="h-3 w-px bg-line" /><span className="flex items-center gap-1.5"><Users size={13} strokeWidth={1.6} />20 guests per time slot</span></div>
        </div>
        <div className="relative hidden h-[246px] overflow-hidden rounded-2xl md:block"><TableIllustration /><div className="absolute bottom-4 left-5 flex items-center gap-2 rounded-full border border-white/50 bg-white/85 px-3 py-1.5 text-[9px] text-forest backdrop-blur-sm"><span className="h-1.5 w-1.5 rounded-full bg-forest/70" />A little time, well spent.</div></div>
      </section>

      {pageNotice && <div className="mb-5"><NoticeBox notice={pageNotice} onClose={() => setPageNotice(null)} /></div>}

      <div className="grid items-start gap-6 lg:grid-cols-[1.42fr_1fr]">
        <section ref={availabilityRef} id="availability" className="scroll-mt-6 rounded-2xl border border-line bg-white">
          <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5"><div><div className="mb-1.5 flex items-center gap-2"><span className="text-[10px] text-muted">01</span><h2 className="font-display text-[24px] tracking-[-0.5px]">Find your moment</h2></div><p className="text-xs text-muted">Choose a day and a time that feels right.</p></div><div className="rounded-lg bg-sage p-2.5 text-forest"><CalendarDays size={18} strokeWidth={1.5} /></div></div>
          <div className="grid gap-6 p-6 sm:grid-cols-[0.95fr_1.05fr] lg:gap-5">
            <Calendar key={selectedDate.slice(0, 7)} value={selectedDate} onChange={chooseDate} />
            <div className="border-t border-line pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
              <div className="mb-1 text-xs font-semibold">{dateLabel(selectedDate, { weekday: "short", month: "short", day: "numeric" })}</div>
              <p className="mb-4 flex items-center gap-1.5 text-[10px] text-muted"><Clock3 size={11} />Choose a time · 20 seats per slot</p>
              {availabilityLoading ? <div className="flex h-56 items-center justify-center gap-2 text-xs text-muted"><LoaderCircle size={16} className="animate-spin" />Checking the tables…</div> : availabilityError ? <div className="space-y-3"><NoticeBox notice={{ message: availabilityError, kind: "error" }} /><button type="button" onClick={() => setRevision((value) => value + 1)} className="text-xs font-medium text-forest underline">Try again</button></div> : <>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-2">
                  {allTimes.map((time) => {
                    const slot = slots.find((value) => value.time === time);
                    const booked = slot?.booked ?? 0;
                    const remaining = slot?.remaining ?? 20;
                    const editableSeats = editing?.date === selectedDate && editing.time === time ? editing.party_size : 0;
                    const full = remaining + editableSeats === 0;
                    const selected = time === selectedTime;
                    return <button type="button" key={time} disabled={full} aria-label={`${timeLabel(time)}, ${booked} booked, ${remaining} seats remaining${full ? ", fully booked" : ""}`} aria-pressed={selected} onClick={() => { setSelectedTime(time); setBookingNotice(null); }} className={`relative rounded-lg border px-1 py-2.5 text-center transition ${full ? "border-line bg-paper text-muted/60" : selected ? "border-forest bg-forest text-white shadow-sm" : "border-line bg-white hover:border-forest/40 hover:bg-sage/40"}`}><span className="block text-[11px] font-semibold">{timeLabel(time)}{selected && !full && <Check size={10} className="absolute right-1.5 top-1.5 text-white/70" />}</span><span className={`mt-1 block text-[9px] ${selected && !full ? "text-white/70" : full ? "text-muted/70" : "text-muted"}`}>{full ? "Fully booked" : booked ? `${booked} booked · ${remaining} left` : `${remaining} seats left`}</span>{booked > 0 && !full && <span className={`mx-auto mt-1.5 block h-0.5 w-8 rounded-full ${selected ? "bg-white/20" : "bg-line"}`}><span className={`block h-full rounded-full ${selected ? "bg-white/70" : "bg-forest/50"}`} style={{ width: `${booked / 20 * 100}%` }} /></span>}</button>;
                  })}
                </div>
                <div className="mt-4 flex items-center gap-3 text-[9px] text-muted"><span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-forest" />Selected</span><span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full border border-line bg-paper" />Fully booked</span></div>
                {!slots.length && <p className="mt-3 text-[10px] leading-relaxed text-muted">A fresh day, an open table. All slots have 20 seats available.</p>}
              </>}
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-b-2xl border-t border-line bg-paper/60 px-6 py-3.5 text-[10px] leading-relaxed text-muted"><Info size={13} className="mt-0.5 shrink-0" /><span>Availability is open to everyone. Sign in when you’re ready to reserve.</span></div>
        </section>

        <div ref={bookingRef} id="booking" className="scroll-mt-6 rounded-2xl border border-line bg-white">
          <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5"><div><div className="mb-1.5 flex items-center gap-2"><span className="text-[10px] text-muted">02</span><h2 className="font-display text-[24px] tracking-[-0.5px]">{editing ? "A change of plans" : "Make it a date"}</h2></div><p className="text-xs text-muted">{editing ? "Update your details. We’ll take care of the rest." : "A few details, and the table is yours."}</p></div><div className="rounded-lg bg-sage p-2.5 text-forest"><Utensils size={18} strokeWidth={1.5} /></div></div>
          <form onSubmit={book} className="space-y-4 p-6">
            {editing && <div className="flex items-center justify-between rounded-lg bg-sage px-3 py-2 text-xs text-forest"><span>Editing reservation #{editing.id}</span><button type="button" onClick={stopEditing} className="flex items-center gap-1 text-[10px] underline"><X size={12} />Discard edit</button></div>}
            <div className="grid grid-cols-2 gap-3"><div><label htmlFor="guest-name" className={labelClass}>Your name</label><input id="guest-name" required maxLength={120} autoComplete="name" placeholder="Full name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></div><div><label htmlFor="guest-email" className={labelClass}>Email address</label><input id="guest-email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></div></div>
            <div className="grid grid-cols-2 gap-3"><div><label htmlFor="booking-date" className={labelClass}>Date</label><input id="booking-date" type="date" required value={selectedDate} onChange={(event) => { if (event.target.value) chooseDate(event.target.value); }} className={`${inputClass} min-w-0`} /></div><div><label htmlFor="booking-time" className={labelClass}>Time</label><input id="booking-time" type="time" required value={selectedTime} onChange={(event) => { if (event.target.value) { setSelectedTime(event.target.value); setBookingNotice(null); } }} className={`${inputClass} min-w-0`} /></div></div>
            <div><label htmlFor="party-size" className={labelClass}>Party size</label><div className="relative"><Users size={15} className="pointer-events-none absolute top-3 left-3.5 text-muted" /><select id="party-size" value={partySize} onChange={(event) => setPartySize(Number(event.target.value))} className={`${inputClass} pl-10`}>{Array.from({ length: 20 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} {index === 0 ? "guest" : "guests"}</option>)}</select></div></div>
            <div><label htmlFor="booking-notes" className={labelClass}>Anything we should know? <span className="font-normal text-muted">(optional)</span></label><textarea id="booking-notes" maxLength={2000} rows={2} placeholder="Dietary needs, a special occasion, a favorite corner…" value={notes} onChange={(event) => setNotes(event.target.value)} className={`${inputClass} resize-y text-xs leading-5`} /></div>
            {bookingNotice && <NoticeBox notice={bookingNotice} />}
            {!availabilityLoading && !availabilityError && selectedRemaining < partySize && !bookingNotice && <NoticeBox notice={{ message: selectedRemaining === 0 ? "This slot is full. Please choose another time." : `Only ${selectedRemaining} seats remain at this time. Choose another time or a smaller party.`, kind: "error" }} />}
            {session ? <button disabled={busy || restoring} className={`${buttonClass} w-full`}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : editing ? <Check size={15} /> : <Plus size={15} />}{editing ? "Save changes" : "Reserve a table"}<ArrowRight size={14} className="ml-auto" /></button> : <button type="button" disabled={restoring} onClick={() => setAuthMode("login")} className={`${buttonClass} w-full`}>Sign in to reserve<ArrowRight size={14} /></button>}
            <p className="flex items-center justify-center gap-1.5 text-center text-[9px] leading-relaxed text-muted"><CheckCircle2 size={11} />No deposit. Just good company.</p>
          </form>
        </div>
      </div>

      <section ref={reservationsRef} id="reservations" className="mt-10 scroll-mt-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-[28px] tracking-[-0.6px]">{activeTab === "admin" && session?.is_admin ? "At the restaurant" : "Your upcoming gatherings"}</h2><p className="mt-1.5 text-xs text-muted">{activeTab === "admin" && session?.is_admin ? "The whole picture. Every guest, every table." : "Good things to look forward to, all in one place."}</p></div>{session?.is_admin ? <div className="flex rounded-lg border border-line bg-white p-1 text-xs"><button type="button" onClick={() => setActiveTab("own")} className={`rounded-md px-3 py-2 ${activeTab === "own" ? "bg-sage text-forest" : "text-muted"}`}>My reservations</button><button type="button" onClick={() => setActiveTab("admin")} className={`flex items-center gap-1.5 rounded-md px-3 py-2 ${activeTab === "admin" ? "bg-sage text-forest" : "text-muted"}`}><ShieldCheck size={13} />Restaurant overview</button></div> : session && <span className="rounded-full border border-line bg-white px-3 py-1.5 text-[10px] text-muted">{reservations.length} {reservations.length === 1 ? "reservation" : "reservations"}</span>}</div>
        {restoring ? <div className="flex justify-center p-10"><LoaderCircle size={22} className="animate-spin text-muted" /></div> : !session ? <div className="flex flex-col items-center rounded-2xl border border-dashed border-forest/20 bg-sage/25 px-6 py-8 text-center"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-forest/10 bg-white text-forest"><CalendarDays size={20} strokeWidth={1.4} /></div><h3 className="font-display text-xl">Something to look forward to</h3><p className="mt-2 max-w-sm text-xs leading-5 text-muted">Sign in to see your reservations, make a change, or plan your next visit.</p><button type="button" onClick={() => setAuthMode("login")} className="mt-4 flex items-center gap-2 text-xs font-semibold text-forest">Sign in to your account<ArrowRight size={13} /></button></div> : activeTab === "admin" && session.is_admin ? <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-sage/70 px-5 py-4"><span className="flex items-center gap-2 text-sm font-medium"><CalendarDays size={16} />{dateLabel(selectedDate)}</span><div className="flex items-center gap-5 text-xs text-forest"><span><strong className="text-base">{adminLoading || adminError ? "—" : adminReservations.length}</strong> reservations</span><span className="flex items-center gap-1.5"><Users size={15} /><strong className="text-base">{adminLoading || adminError ? "—" : adminGuests}</strong> guests total</span></div></div>
          {adminLoading ? <LoadingReservations /> : adminError ? <NoticeBox notice={{ message: adminError, kind: "error" }} /> : adminReservations.length ? <div className="space-y-3">{adminReservations.map((reservation) => <ReservationCard key={reservation.id} reservation={reservation} admin onEdit={edit} onCancel={setCanceling} />)}</div> : <EmptyReservations admin onBook={() => availabilityRef.current?.scrollIntoView({ behavior: "smooth" })} />}
        </> : reservationsLoading ? <LoadingReservations /> : reservationsError ? <NoticeBox notice={{ message: reservationsError, kind: "error" }} /> : reservations.length ? <div className="space-y-6">{Object.entries(grouped).map(([day, items]) => <div key={day}><div className="mb-3 flex items-center gap-3"><h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{dateLabel(day, { weekday: "short", month: "long", day: "numeric", year: "numeric" })}</h3><span className="h-px flex-1 bg-line" /></div><div className="space-y-3">{items.map((reservation) => <ReservationCard key={reservation.id} reservation={reservation} onEdit={edit} onCancel={(value) => { setCancelError(""); setCanceling(value); }} />)}</div></div>)}</div> : <EmptyReservations onBook={() => availabilityRef.current?.scrollIntoView({ behavior: "smooth" })} />}
      </section>

      <section className="mt-10 flex flex-col items-center justify-between gap-5 rounded-xl bg-sage px-6 py-6 text-center sm:flex-row sm:text-left"><div className="flex flex-col items-center gap-4 sm:flex-row"><Flower2 size={30} strokeWidth={1.2} className="shrink-0 text-forest/70" /><div><h3 className="font-display text-xl">The best memories happen around a table.</h3><p className="mt-1 text-[11px] text-muted">Bring your people. We’ll take care of the rest.</p></div></div><button type="button" onClick={() => setAboutOpen(true)} className="flex shrink-0 items-center gap-2 text-[11px] font-medium text-forest">A little about us<ChevronRight size={14} /></button></section>
    </main>

    <footer className="border-t border-line"><div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-[10px] text-muted sm:px-8 lg:px-12"><div className="flex items-center gap-2"><Sprout size={16} strokeWidth={1.5} /><span className="font-display text-base text-forest">sage & salt</span><span className="ml-2">© {new Date().getFullYear()} · Made for gathering.</span></div><span className="flex items-center gap-1.5"><Leaf size={11} />A thoughtful table. A warm welcome.</span></div></footer>

    {authMode && <Modal title={authMode === "login" ? "Welcome to the table" : "A place for you"} onClose={() => setAuthMode(null)}><AuthForm mode={authMode} setMode={setAuthMode} onSignedIn={signedIn} /></Modal>}
    {canceling && <Modal title="A change of plans?" onClose={() => { if (!cancelBusy) setCanceling(null); }}><p className="text-sm leading-6 text-muted">Cancel your reservation for <strong className="font-medium text-ink">{canceling.party_size} {canceling.party_size === 1 ? "guest" : "guests"}</strong> on {dateLabel(canceling.date)} at {timeLabel(canceling.time)}? Your seats will become available to other guests.</p>{cancelError && <div className="mt-4"><NoticeBox notice={{ message: cancelError, kind: "error" }} /></div>}<div className="mt-6 flex justify-end gap-3"><button type="button" disabled={cancelBusy} onClick={() => setCanceling(null)} className="rounded-lg border border-line px-4 py-2.5 text-xs hover:bg-sage">Keep my table</button><button type="button" disabled={cancelBusy} onClick={confirmCancel} className="flex items-center gap-2 rounded-lg bg-red-800 px-4 py-2.5 text-xs font-medium text-white hover:bg-red-900 disabled:opacity-60">{cancelBusy && <LoaderCircle size={14} className="animate-spin" />}Cancel reservation</button></div></Modal>}
    {aboutOpen && <Modal title="Good food. Better company." onClose={() => setAboutOpen(false)}><div className="mb-5 overflow-hidden rounded-xl"><TableIllustration /></div><p className="text-sm leading-6 text-muted">Sage & Salt is a place to slow down and come together. Seasonal plates, thoughtful details, and a table that always feels like home.</p><div className="mt-5 space-y-3 border-t border-line pt-5 text-xs text-muted"><p className="flex items-center gap-2"><Users size={15} />An intimate table, with 20 seats per time slot.</p><p className="flex items-center gap-2"><MapPin size={15} />A place for your favorite people.</p><p className="flex items-center gap-2"><Leaf size={15} />Dietary needs? Leave us a note when you book.</p></div><button type="button" className={`${buttonClass} mt-6 w-full`} onClick={() => { setAboutOpen(false); availabilityRef.current?.scrollIntoView({ behavior: "smooth" }); }}>Find your moment<ArrowDown size={14} /></button></Modal>}
  </div>;
}

function LoadingReservations() {
  return <div className="flex items-center justify-center gap-2 rounded-xl border border-line bg-white p-10 text-xs text-muted"><LoaderCircle size={16} className="animate-spin" />Getting your tables ready…</div>;
}

function EmptyReservations({ admin, onBook }: { admin?: boolean; onBook: () => void }) {
  return <div className="flex flex-col items-center rounded-2xl border border-dashed border-forest/20 bg-sage/25 py-8 text-center"><CalendarDays size={25} strokeWidth={1.2} className="mb-3 text-forest/70" /><h3 className="font-display text-xl">{admin ? "An open day ahead" : "Your next gathering starts here"}</h3><p className="mt-2 text-xs text-muted">{admin ? "There are no reservations for this day yet." : "No reservations yet. Let’s put something good on the calendar."}</p><button type="button" onClick={onBook} className="mt-4 flex items-center gap-2 text-xs font-semibold text-forest">{admin ? "Choose another day" : "Find a table"}<ArrowRight size={13} /></button></div>;
}
