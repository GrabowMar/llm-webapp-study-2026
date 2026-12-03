import { useState } from "react";
import type { FormEvent } from "react";
import { api, errorMessage, notificationTypes, typeLabel } from "./api";
import { Icon } from "./Icon";

export default function Composer({ token, broadcast = false, onSuccess, onError }: { token: string; broadcast?: boolean; onSuccess: (message: string) => void; onError: (error: unknown) => void }) {
  const [message, setMessage] = useState("");
  const [type, setType] = useState(broadcast ? "announcement" : "info");
  const [customType, setCustomType] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prefix = broadcast ? "broadcast" : "notification";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ delivered?: number }>(broadcast ? "/admin/broadcast" : "/notifications", token, {
        method: "POST", body: JSON.stringify({ message, type: type === "custom" ? customType.trim() : type }),
      });
      setMessage("");
      onSuccess(broadcast ? `Announcement delivered to ${result.delivered} ${result.delivered === 1 ? "inbox" : "inboxes"}.` : "A new notification, just for you.");
    } catch (error) {
      setError(errorMessage(error));
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  return <section id={broadcast ? "broadcast" : "compose"} className="scroll-mt-6 rounded-2xl border border-line bg-white p-6">
    <div className="mb-5 flex items-start gap-3">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${broadcast ? "bg-[#f7efdf] text-[#9a7b3f]" : "bg-paper text-leaf"}`}><Icon name={broadcast ? "megaphone" : "plus"} className="size-5" /></span>
      <div><h2 className="text-sm font-semibold">{broadcast ? "Send an announcement" : "Something to remember?"}</h2><p className="mt-1 text-[11px] leading-5 text-muted">{broadcast ? "Keep everyone in the loop." : "Add a note to your own inbox."}</p></div>
    </div>
    <form onSubmit={submit} className="space-y-4">
      <div><label htmlFor={`${prefix}-message`} className="mb-2 block text-[11px] font-semibold">Message</label><textarea id={`${prefix}-message`} required maxLength={5000} rows={4} value={message} onChange={(event) => setMessage(event.target.value)} disabled={busy} placeholder={broadcast ? "What would you like everyone to know?" : "A quick reminder, an update, a little good news…"} className="w-full resize-y rounded-lg border border-line bg-paper/40 p-3 text-xs leading-6 placeholder:text-[#a0a697] focus:border-leaf" /><div className="mt-1 text-right text-[10px] text-muted">{message.length.toLocaleString()} / 5,000</div></div>
      <div><label htmlFor={`${prefix}-type`} className="mb-2 block text-[11px] font-semibold">Notification type</label><div className="relative"><select id={`${prefix}-type`} value={type} onChange={(event) => setType(event.target.value)} disabled={busy} className="h-10 w-full appearance-none rounded-lg border border-line bg-white px-3 pr-9 text-xs focus:border-leaf">{notificationTypes.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}<option value="custom">Custom type…</option></select><Icon name="down" className="pointer-events-none absolute top-3 right-3 size-4 text-muted" /></div></div>
      {type === "custom" && <input required maxLength={50} aria-label="Custom notification type" value={customType} onChange={(event) => setCustomType(event.target.value)} placeholder="Enter a type" className="h-10 w-full rounded-lg border border-line px-3 text-xs focus:border-leaf" />}
      {broadcast && <p className="flex gap-2 rounded-lg bg-[#fbf6eb] p-3 text-[11px] leading-5 text-[#9a7b3f]"><Icon name="info" className="mt-0.5 size-3.5 shrink-0" />This will be sent to every user, including you.</p>}
      {error && <p role="alert" className="text-xs leading-5 text-red-700">{error}</p>}
      <button disabled={busy || !message.trim() || (type === "custom" && !customType.trim())} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-ink text-xs font-medium text-white transition-colors hover:bg-leaf disabled:opacity-40"><Icon name={broadcast ? "megaphone" : "plus"} className="size-4" />{busy ? "Sending…" : broadcast ? "Broadcast announcement" : "Add notification"}</button>
    </form>
    {!broadcast && <p className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-muted"><Icon name="lock" className="size-3" />Only you can see this notification.</p>}
  </section>;
}
