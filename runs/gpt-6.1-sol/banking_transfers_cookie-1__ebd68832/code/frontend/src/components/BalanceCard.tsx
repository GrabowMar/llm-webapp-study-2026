import { useState } from "react";
import { currency, type Account } from "../api";
import { Icon } from "./Icon";

export function BalanceCard({ account, onTransfer }: { account: Account | null; onTransfer: () => void }) {
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const hidden = Boolean(account && hiddenFor === account.username);
  const formatted = currency(account?.balance || "1000.00");
  const [whole, fractional] = formatted.split(".");

  return <section aria-label={account ? "Account balance" : "New account starting balance"} className="relative isolate min-h-[274px] overflow-hidden rounded-2xl bg-forest px-7 py-7 text-white sm:px-8">
    <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 -z-10 h-[370px] w-[370px] rounded-full border-[55px] border-white/[0.035]" />
    <div aria-hidden="true" className="pointer-events-none absolute -right-[72px] -top-[72px] -z-10 h-[390px] w-[390px] rounded-full border border-white/[0.08]" />
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 right-10 -z-10 h-[330px] w-[330px] rounded-full border-[55px] border-white/[0.025]" />
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-xs font-medium text-white/75"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10"><Icon name="wallet" className="h-3.5 w-3.5" /></span>{account ? "Available balance" : "Your starting balance"}</div>
      <span className="flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-[9px] font-medium tracking-wide text-white/65"><span className="h-1.5 w-1.5 rounded-full bg-lime" /> USD ACCOUNT</span>
    </div>
    <div className="mt-6 flex items-center gap-4">
      <p className="text-[46px] leading-none font-medium tracking-[-2px] sm:text-[54px]" aria-live="polite">{hidden ? "••••••" : <>{whole}<span className="text-[32px] text-white/45 sm:text-[36px]">.{fractional}</span></>}</p>
      {account && <button type="button" onClick={() => setHiddenFor(hidden ? null : account.username)} aria-label={hidden ? "Show balance" : "Hide balance"} className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white"><Icon name={hidden ? "eye-off" : "eye"} className="h-4 w-4" /></button>}
    </div>
    <p className="mt-3 text-xs text-white/50">{account ? "Ready for whatever your day brings." : "Every new account begins with a little possibility."}</p>
    <div className="mt-7 flex items-center justify-between border-t border-white/10 pt-5">
      <button type="button" onClick={onTransfer} className="flex items-center gap-2 rounded-lg bg-lime px-4 py-2.5 text-xs font-semibold text-forest transition hover:bg-[#e1f3b9]">{account ? "Send money" : "Make it yours"}<Icon name="arrow-up-right" className="h-3.5 w-3.5" /></button>
      <span className="flex items-center gap-1.5 text-[10px] text-white/50"><Icon name={account ? "shield" : "sparkles"} className="h-3.5 w-3.5" />{account ? "Simple. Secure. Yours." : "A fresh start, on us."}</span>
    </div>
  </section>;
}
