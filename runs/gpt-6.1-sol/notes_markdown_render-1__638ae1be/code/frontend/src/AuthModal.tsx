import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, LoaderCircle } from "lucide-react";
import { api, errorMessage } from "./api";
import Logo from "./Logo";
import Modal from "./Modal";

export default function AuthModal({ mode: initialMode, onClose, onSuccess }: { mode: "login" | "register"; onClose: () => void; onSuccess: (token: string, username: string) => void }) {
  const [mode, setMode] = useState(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = JSON.stringify({ username: username.trim(), password });
      if (mode === "register") await api("/auth/register", null, { method: "POST", body });
      const session = await api<{ token: string }>("/auth/login", null, { method: "POST", body });
      onSuccess(session.token, username.trim());
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={mode === "login" ? "Sign in to Folio" : "Create your Folio account"} onClose={() => { if (!busy) onClose(); }}>
      <div className="px-8 pb-8 pt-9">
        <Logo small />
        <h2 className="mb-2 mt-8 font-serif text-[31px] tracking-tight">{mode === "login" ? "Welcome back." : "Make space for your ideas."}</h2>
        <p className="text-sm leading-6 text-[#7b847b]">{mode === "login" ? "Your thoughts are right where you left them." : "A private little corner of the internet, just for you."}</p>
        <form onSubmit={submit} className="mt-7 space-y-5">
          <div>
            <label htmlFor="username" className="mb-2 block text-xs font-semibold">Username</label>
            <input id="username" autoFocus autoComplete="username" required maxLength={64} value={username} onChange={event => setUsername(event.target.value)} placeholder="Your username" disabled={busy} className="w-full rounded-lg border border-[#dce2d6] bg-white px-3.5 py-3 text-sm placeholder:text-[#a5ada2]" />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-xs font-semibold">Password</label>
            <div className="relative">
              <input id="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required maxLength={1024} value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === "login" ? "Your password" : "Choose a strong password"} disabled={busy} className="w-full rounded-lg border border-[#dce2d6] bg-white py-3 pl-3.5 pr-11 text-sm placeholder:text-[#a5ada2]" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-2 top-2 rounded-md p-1.5 text-[#909a8b]">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-700">{error}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-forest-700 py-3 text-sm font-medium text-white transition hover:bg-forest-800 disabled:opacity-60">{busy ? <LoaderCircle size={17} className="animate-spin" /> : <>{mode === "login" ? "Sign in" : "Create account"}<ArrowRight size={16} /></>}</button>
        </form>
        <p className="mt-6 text-center text-xs text-[#84907e]">{mode === "login" ? "New to Folio?" : "Already have an account?"} <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }} disabled={busy} className="ml-1 font-semibold text-forest-700 hover:underline">{mode === "login" ? "Create an account" : "Sign in"}</button></p>
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-[#e7ecdf] bg-[#f3f6ef] px-6 py-4 text-[11px] text-[#819078]"><LockKeyhole size={12} />Private by default. Yours, always.</div>
    </Modal>
  );
}
