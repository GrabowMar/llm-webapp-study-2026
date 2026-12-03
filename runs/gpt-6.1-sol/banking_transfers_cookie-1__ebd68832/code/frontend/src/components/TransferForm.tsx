import { useState, type FormEvent } from "react";
import { api, ApiError, currency, errorMessage, type Account, type Transfer } from "../api";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export function TransferForm({ account, token, csrf, onSent, onExpired }: { account: Account; token: string; csrf: string; onSent: (transfer: Transfer) => void; onExpired: () => void }) {
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function confirm(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setError("Enter a positive amount with at most two decimal places.");
      return;
    }
    setReview(true);
  }

  async function send() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const transfer = await api<Transfer>("/transfers", token, {
        method: "POST",
        headers: { "X-CSRF-Token": csrf },
        body: JSON.stringify({ to_username: recipient.trim(), amount, memo }),
      });
      setReview(false);
      setRecipient("");
      setAmount("");
      setMemo("");
      onSent(transfer);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section id="send-money" className="scroll-mt-6 rounded-2xl border border-line bg-white p-6 sm:p-7">
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold tracking-[-0.5px]">Send a little their way.</h2><span className="rounded-lg bg-[#f0f4e9] p-2 text-forest"><Icon name="arrow-up-right" className="h-4 w-4" /></span></div>
      <p className="mt-1.5 text-xs text-muted">Good company. Easy transfers. No fees.</p>
      <form onSubmit={confirm} className="mt-6 space-y-4">
        <div><label htmlFor="recipient" className="mb-2 block text-xs font-semibold">Recipient username</label><div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-muted">@</span><input id="recipient" autoComplete="off" required maxLength={32} pattern="[A-Za-z0-9_.\-]+" value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="Who’s it for?" className="h-11 w-full rounded-lg border border-line pl-9 pr-3 text-sm placeholder:text-[#a1a69f] focus:border-[#93aa73]" /></div></div>
        <div><label htmlFor="amount" className="mb-2 block text-xs font-semibold">Amount</label><div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-muted">$</span><input id="amount" type="number" inputMode="decimal" required min="0.01" max="9999999999.99" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="h-11 w-full rounded-lg border border-line pl-9 pr-14 text-sm placeholder:text-[#a1a69f] focus:border-[#93aa73]" /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[10px] text-muted">USD</span></div></div>
        <div><label htmlFor="memo" className="mb-2 block text-xs font-semibold">Memo <span className="font-normal text-muted">(optional)</span></label><input id="memo" maxLength={280} value={memo} onChange={(event) => setMemo(event.target.value)} placeholder="Dinner, rent, a little thank you…" className="h-11 w-full rounded-lg border border-line px-3.5 text-sm placeholder:text-[#a1a69f] focus:border-[#93aa73]" /></div>
        {error && !review && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}
        <button type="submit" disabled={!csrf} className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-forest text-xs font-medium text-white transition hover:bg-forest-light disabled:opacity-50">Review transfer<Icon name="arrow-right" className="h-4 w-4" /></button>
      </form>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-muted"><Icon name="lock" className="h-3 w-3" />You’ll confirm before any money moves.</p>
    </section>
    {review && <Modal title="A quick double-check." onClose={() => { setReview(false); setError(""); }} busy={busy}>
      <div className="p-7">
        <div className="mb-6 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#eef4e2] text-forest"><Icon name="arrow-up-right" className="h-6 w-6" /></span><p className="mt-4 text-4xl font-semibold tracking-[-1.5px]">{currency(amount)}</p><p className="mt-2 text-sm text-muted">to <span className="font-medium text-ink">@{recipient}</span></p></div>
        <dl className="space-y-3 rounded-xl bg-paper p-4 text-xs"><div className="flex justify-between gap-4"><dt className="text-muted">From</dt><dd className="truncate font-medium">@{account.username}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted">Transfer fee</dt><dd className="font-medium">$0.00</dd></div><div className="flex justify-between gap-4"><dt className="shrink-0 text-muted">Memo</dt><dd className="max-w-[220px] text-right leading-relaxed break-words">{memo || "No memo"}</dd></div><div className="flex justify-between gap-4 border-t border-line pt-3"><dt className="text-muted">Current balance</dt><dd className="font-medium">{currency(account.balance)}</dd></div></dl>
        <p className="mt-4 text-center text-[11px] leading-relaxed text-muted">Transfers are instant and can’t be undone.<br />Make sure the username is the one you intended.</p>
        {error && <div role="alert" className="mt-4 flex gap-2 rounded-lg bg-red-50 p-3 text-xs leading-relaxed text-red-700"><Icon name="info" className="h-4 w-4 shrink-0" /><span>{error}</span></div>}
        <button type="button" onClick={send} disabled={busy} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-forest text-sm font-medium text-white transition hover:bg-forest-light disabled:opacity-50">{busy ? "Sending securely…" : "Confirm & send"}<Icon name="arrow-right" className="h-4 w-4" /></button>
        <button type="button" onClick={() => { setReview(false); setError(""); }} disabled={busy} className="mt-2 h-10 w-full rounded-lg text-xs font-medium text-muted hover:bg-paper disabled:opacity-50">Go back and edit</button>
      </div>
    </Modal>}
  </>;
}
