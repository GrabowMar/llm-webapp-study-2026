import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Icon } from "./Icon";

export function AuthForm({ onAuthenticated, mode, setMode }: { onAuthenticated: (token: string, message: string) => void; mode: "login" | "register"; setMode: (mode: "login" | "register") => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isRegister = mode === "register";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    let welcome = "Welcome back. Make yourself at home.";
    let registered = false;
    try {
      const body = JSON.stringify({ username: username.trim(), password });
      if (isRegister) {
        const result = await api<{ message: string }>("/auth/register", "", { method: "POST", body });
        welcome = result.message;
        registered = true;
      }
      const result = await api<{ token: string }>("/auth/login", "", { method: "POST", body });
      setPassword("");
      onAuthenticated(result.token, welcome);
    } catch (error) {
      if (registered) {
        setMode("login");
        setError(`Your account was created. ${errorMessage(error)} Sign in to continue.`);
      } else {
        setError(errorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: "login" | "register") {
    setMode(next);
    setError("");
  }

  return <section id="auth" className="scroll-mt-6 rounded-2xl border border-line bg-white p-6 sm:p-7">
    <div className="mb-7 flex rounded-lg bg-paper p-1" aria-label="Account access">
      {(["login", "register"] as const).map((tab) => <button key={tab} type="button" disabled={busy} onClick={() => changeMode(tab)} aria-pressed={mode === tab} className={`flex-1 rounded-md px-3 py-2.5 text-xs font-semibold transition ${mode === tab ? "bg-white text-forest shadow-sm" : "text-muted hover:text-forest"}`}>{tab === "login" ? "Sign in" : "Create an account"}</button>)}
    </div>
    <h2 className="text-[25px] font-semibold tracking-[-0.8px]">{isRegister ? "Your next chapter." : "Welcome home."}</h2>
    <p className="mt-2 text-[13px] leading-relaxed text-muted">{isRegister ? "A new account. A $1,000 starting balance. All yours." : "Sign in and pick up right where you left off."}</p>
    <form onSubmit={submit} className="mt-7 space-y-5">
      <div>
        <label htmlFor="username" className="mb-2 block text-xs font-semibold">Username</label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted"><Icon name="user" className="h-4 w-4" /></span>
          <input id="username" name="username" autoComplete="username" required maxLength={32} pattern="[A-Za-z0-9_.\-]+" value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} placeholder={isRegister ? "Choose your username" : "Enter your username"} className="h-12 w-full rounded-lg border border-line bg-white pl-10 pr-3 text-sm transition placeholder:text-[#a1a69f] focus:border-[#93aa73] disabled:bg-paper" />
        </div>
        {isRegister && <p className="mt-1.5 text-[10px] text-muted">Letters, numbers, dots, dashes and underscores.</p>}
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block text-xs font-semibold">Password</label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted"><Icon name="lock" className="h-4 w-4" /></span>
          <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={isRegister ? "new-password" : "current-password"} required maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} placeholder={isRegister ? "Make it a strong one" : "Enter your password"} className="h-12 w-full rounded-lg border border-line bg-white pl-10 pr-11 text-sm transition placeholder:text-[#a1a69f] focus:border-[#93aa73] disabled:bg-paper" />
          <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute inset-y-0 right-0 rounded-r-lg px-3 text-muted hover:text-forest"><Icon name={showPassword ? "eye-off" : "eye"} className="h-4 w-4" /></button>
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs leading-relaxed text-red-700">{error}</p>}
      <button disabled={busy} type="submit" className="flex h-12 w-full items-center justify-center gap-3 rounded-lg bg-forest text-sm font-medium text-white transition hover:bg-forest-light disabled:opacity-50">{busy ? "One moment…" : isRegister ? "Create my account" : "Sign in to Folio"}<Icon name="arrow-right" className="h-4 w-4" /></button>
    </form>
    <div className="mt-6 flex items-center justify-center gap-1.5 border-t border-line pt-5 text-[10px] text-muted"><Icon name="shield" className="h-3.5 w-3.5" /> A private space for you and your money.</div>
  </section>;
}
