import { useState } from "react";
import type { FormEvent } from "react";
import { api, errorMessage } from "./api";
import type { User } from "./api";
import { Icon } from "./Icon";

export default function AuthPanel({ onLogin }: { onLogin: (token: string, user: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = JSON.stringify({ username: username.trim(), password });
      if (mode === "register" && !registered) {
        await api("/auth/register", null, { method: "POST", body });
        setRegistered(true);
      }
      const result = await api<{ token: string }>("/auth/login", null, { method: "POST", body });
      const user = await api<User>("/auth/me", result.token);
      onLogin(result.token, user);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: "login" | "register") {
    setMode(next);
    setError("");
    setRegistered(false);
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_4px_30px_-20px_#24382d30]">
      <div className="grid lg:grid-cols-[1.05fr_1fr]">
        <div className="p-7 sm:p-10 xl:px-12 xl:py-11">
          <div className="mb-9 flex w-fit rounded-lg bg-paper p-1" aria-label="Account access">
            {(["login", "register"] as const).map((tab) => <button key={tab} type="button" disabled={busy} onClick={() => changeMode(tab)} aria-pressed={mode === tab} className={`rounded-md px-5 py-2.5 text-xs font-semibold transition-all ${mode === tab ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{tab === "login" ? "Sign in" : "Create account"}</button>)}
          </div>
          <div className="mb-6 flex size-11 items-center justify-center rounded-xl border border-line bg-paper"><Icon name="inbox" className="size-5 text-leaf" /></div>
          <h2 className="text-[27px] font-semibold tracking-[-1px]">{mode === "login" ? "Welcome to your quiet corner." : "Make a little space for yourself."}</h2>
          <p className="mt-2 text-sm leading-6 text-muted">{mode === "login" ? "Sign in to see what’s new. We’ll keep it all in one place." : "Create an account. Your own inbox is just a moment away."}</p>
          <form onSubmit={submit} className="mt-7 space-y-5">
            <div>
              <label htmlFor="username" className="mb-2 block text-xs font-semibold">Username</label>
              <input id="username" name="username" autoComplete="username" required maxLength={80} value={username} onChange={(event) => { setUsername(event.target.value); setRegistered(false); }} disabled={busy} placeholder="Enter your username" className="h-12 w-full rounded-lg border border-line bg-white px-4 text-sm transition-colors placeholder:text-[#a6aaa0] focus:border-leaf" />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-xs font-semibold">Password</label>
              <div className="relative">
                <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} placeholder={mode === "login" ? "Enter your password" : "Choose a secure password"} className="h-12 w-full rounded-lg border border-line bg-white pr-12 pl-4 text-sm transition-colors placeholder:text-[#a6aaa0] focus:border-leaf" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-muted hover:text-ink"><Icon name={showPassword ? "eyeOff" : "eye"} className="size-4" /></button>
              </div>
            </div>
            {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-xs leading-5 text-red-700">{error}</p>}
            <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-3 rounded-lg bg-ink text-sm font-medium text-white transition-colors hover:bg-leaf disabled:opacity-60">{busy ? "One moment…" : registered ? "Sign in to your new account" : mode === "login" ? "Sign in to your inbox" : "Create your account"}<Icon name="arrow" className="size-4" /></button>
          </form>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-muted"><Icon name="lock" className="size-3" />Your inbox is private. Always.</p>
        </div>
        <div className="relative flex min-h-[480px] flex-col overflow-hidden bg-[#eef1e5] px-8 py-10 sm:px-12 lg:min-h-full">
          <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[2px] text-leaf"><span className="size-1.5 rounded-full bg-leaf" />A LITTLE LESS NOISE</div>
          <h3 className="mt-5 text-[39px] leading-[1.13] font-medium tracking-[-1.7px]">Stay in the loop.<br />Not in the weeds.</h3>
          <p className="mt-4 max-w-60 text-[13px] leading-6 text-[#7a8572]">The updates that matter, in a space that feels a little more you.</p>
          <div className="relative mx-auto mt-9 h-58 w-full max-w-80" aria-hidden="true">
            <div className="absolute top-4 left-1/2 size-44 -translate-x-1/2 rounded-full border border-[#d6ddc5]" />
            <div className="absolute top-[-10px] left-1/2 size-57 -translate-x-1/2 rounded-full border border-[#d6ddc5]/60" />
            <div className="absolute top-12 left-1/2 flex size-27 -translate-x-1/2 rotate-[-8deg] items-center justify-center rounded-[30px] bg-ink shadow-[7px_10px_0_#d5debd]"><Icon name="bell" className="size-13 text-lime" /><span className="absolute -top-1 -right-1 flex size-8 items-center justify-center rounded-full border-[3px] border-[#eef1e5] bg-lime text-xs font-semibold text-ink">3</span></div>
            <div className="absolute top-35 -left-3 flex w-52 rotate-[-5deg] items-center gap-3 rounded-xl border border-white bg-white/95 p-3.5 shadow-[0_5px_20px_#24382d0a]"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#eaf1e4]"><Icon name="check" className="size-4 text-leaf" /></span><div className="space-y-2"><div className="h-1.5 w-27 rounded bg-[#8d9b83]" /><div className="h-1.5 w-19 rounded bg-[#e0e6d9]" /></div><span className="ml-auto size-1.5 rounded-full bg-leaf" /></div>
            <div className="absolute top-47 -right-3 flex w-47 rotate-[5deg] items-center gap-3 rounded-xl border border-white/70 bg-white/75 p-3.5 shadow-[0_5px_20px_#24382d0a]"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#f2eadb]"><Icon name="megaphone" className="size-4 text-[#a08953]" /></span><div className="space-y-2"><div className="h-1.5 w-24 rounded bg-[#9ba48f]" /><div className="h-1.5 w-16 rounded bg-[#e0e6d9]" /></div></div>
            <Icon name="sparkles" className="absolute top-7 right-5 size-6 rotate-12 text-[#8a9e66]" />
            <span className="absolute top-27 left-4 size-2 rounded-full bg-[#b5c49a]" />
          </div>
          <div className="mt-auto flex items-center gap-2 pt-7 text-[11px] text-[#7a8572]"><Icon name="leaf" className="size-4" />Thoughtfully simple. Refreshingly focused.</div>
        </div>
      </div>
    </section>
  );
}
