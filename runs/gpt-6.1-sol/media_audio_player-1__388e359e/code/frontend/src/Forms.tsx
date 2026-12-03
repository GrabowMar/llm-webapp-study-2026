import { useState, type FormEvent } from "react";
import { ArrowRight, Link, LoaderCircle, Music2, ShieldCheck } from "lucide-react";
import Modal, { inputClass, primaryButton } from "./Modal";
import { api, ApiError, errorMessage, type Session, type Track } from "./lib";

export function AuthForm({ initialMode, onClose, onSuccess }: { initialMode: "login" | "register"; onClose: () => void; onSuccess: (session: Session) => void }) {
  const [mode, setMode] = useState(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setFields({});
    try {
      const body = JSON.stringify({ username, password });
      if (mode === "register") await api("/auth/register", { method: "POST", body });
      const session = await api<Session>("/auth/login", { method: "POST", body });
      onSuccess(session);
    } catch (err) { setError(errorMessage(err)); if (err instanceof ApiError) setFields(err.fields); }
    finally { setBusy(false); }
  }
  return <Modal title={mode === "login" ? "Welcome back." : "Make yourself at home."} description={mode === "login" ? "Sign in to share the sounds you love." : "Good music is better when it's shared. Join the library."} onClose={onClose}>
    <div className="mb-6 flex rounded-lg bg-line/70 p-1">{(["login", "register"] as const).map((tab) => <button key={tab} type="button" onClick={() => { setMode(tab); setError(""); setFields({}); }} className={`flex-1 rounded-md py-2 text-sm font-medium transition ${mode === tab ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{tab === "login" ? "Sign in" : "Create account"}</button>)}</div>
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block text-xs font-medium">Username<input autoFocus autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your username" className={inputClass} aria-invalid={!!fields.username} aria-describedby={fields.username ? "username-error" : undefined} />{fields.username && <span id="username-error" className="mt-1.5 block text-xs text-red-600">{fields.username}</span>}</label>
      <label className="block text-xs font-medium">Password<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} className={inputClass} aria-invalid={!!fields.password} aria-describedby={fields.password ? "password-error" : undefined} />{fields.password && <span id="password-error" className="mt-1.5 block text-xs text-red-600">{fields.password}</span>}</label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs leading-relaxed text-red-700">{error}</p>}
      <button disabled={busy} className={`${primaryButton} mt-2 w-full`}>{busy ? <LoaderCircle size={17} className="animate-spin" /> : <>{mode === "login" ? "Sign in" : "Create account"}<ArrowRight size={16} /></>}</button>
    </form>
    <p className="mt-6 flex items-center justify-center gap-2 text-[11px] text-muted"><ShieldCheck size={14} />Your password is securely protected.</p>
  </Modal>;
}

export function AddTrackForm({ session, onClose, onSuccess, onExpired }: { session: Session; onClose: () => void; onSuccess: (track: Track) => void; onExpired: () => void }) {
  const [values, setValues] = useState({ title: "", artist: "", url: "", duration: "" });
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setFields({});
    try {
      const duration = values.duration.trim() ? Number(values.duration) : null;
      if (duration !== null && !Number.isFinite(duration)) { setFields({ duration: "Enter a valid number of seconds." }); setError("Check the highlighted fields."); return; }
      const track = await api<Track>("/tracks", { method: "POST", body: JSON.stringify({ ...values, duration }) }, session.token);
      onSuccess(track);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) { setFields(err.fields); if (err.status === 401) onExpired(); }
    } finally { setBusy(false); }
  }
  return <Modal title="A new sound for the library." description="Add a direct audio link. We'll keep the details, never the file." onClose={onClose}>
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">{(["title", "artist"] as const).map((name) => <label key={name} className="block text-xs font-medium">{name === "title" ? "Track title" : "Artist"}<input autoFocus={name === "title"} value={values[name]} onChange={(event) => setValues({ ...values, [name]: event.target.value })} placeholder={name === "title" ? "A great track" : "Who made it?"} className={inputClass} aria-invalid={!!fields[name]} />{fields[name] && <span className="mt-1.5 block text-xs text-red-600">{fields[name]}</span>}</label>)}</div>
      <label className="block text-xs font-medium">Audio URL<div className="relative"><Link size={15} className="absolute left-3.5 top-[22px] text-muted" /><input type="url" value={values.url} onChange={(event) => setValues({ ...values, url: event.target.value })} placeholder="https://example.com/track.mp3" className={`${inputClass} pl-10`} aria-invalid={!!fields.url} /></div>{fields.url ? <span className="mt-1.5 block text-xs text-red-600">{fields.url}</span> : <span className="mt-2 block text-[11px] leading-relaxed text-muted">A public http or https link to an audio file, not a streaming service page.</span>}</label>
      <label className="block text-xs font-medium">Duration <span className="font-normal text-muted">(seconds, optional)</span><input type="number" min="0" step="any" value={values.duration} onChange={(event) => setValues({ ...values, duration: event.target.value })} placeholder="e.g. 240" className={inputClass} aria-invalid={!!fields.duration} />{fields.duration && <span className="mt-1.5 block text-xs text-red-600">{fields.duration}</span>}</label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs leading-relaxed text-red-700">{error}</p>}
      <button disabled={busy} className={`${primaryButton} w-full`}>{busy ? <LoaderCircle size={17} className="animate-spin" /> : <><Music2 size={16} />Add to library</>}</button>
    </form>
  </Modal>;
}
