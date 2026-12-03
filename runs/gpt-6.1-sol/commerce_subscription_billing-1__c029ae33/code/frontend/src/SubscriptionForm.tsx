import { useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { api, errorMessage, statuses, statusLabels, type Subscription } from "./api";
import { Button, ErrorBox, Field, inputClass } from "./ui";

export function SubscriptionForm({ subscription, plans = [], onSaved, onCancel }: { subscription?: Subscription; plans?: string[]; onSaved: (subscription: Subscription) => void; onCancel?: () => void }) {
  const [values, setValues] = useState({
    customer_name: subscription?.customer_name || "",
    plan: subscription?.plan || "",
    monthly_amount: subscription?.monthly_amount.toFixed(2) || "",
    renewal_date: subscription?.renewal_date || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    status: subscription?.status || "active",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function change(field: keyof typeof values, value: string) {
    setValues(previous => ({ ...previous, [field]: value }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload: Record<string, string | number> = { ...values, monthly_amount: Number(values.monthly_amount) };
    if (subscription) {
      for (const field of Object.keys(payload) as (keyof typeof values)[]) {
        if (payload[field] === subscription[field]) delete payload[field];
      }
    }
    try {
      const result = await api<Subscription>(subscription ? `/subscriptions/${subscription.id}` : "/subscriptions", { method: subscription ? "PATCH" : "POST", body: JSON.stringify(payload) });
      onSaved(result);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-5">{error && <ErrorBox message={error} />}<Field label="Customer name"><input className={inputClass} value={values.customer_name} onChange={event => change("customer_name", event.target.value)} placeholder="e.g. Acme Studio" required maxLength={200} disabled={busy} /></Field><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Field label="Plan"><input className={inputClass} value={values.plan} onChange={event => change("plan", event.target.value)} list="subscription-plans" placeholder="e.g. Growth" required maxLength={80} disabled={busy} /><datalist id="subscription-plans">{Array.from(new Set([...plans, "Starter", "Growth", "Business", "Enterprise"])).map(plan => <option value={plan} key={plan} />)}</datalist></Field><Field label="Monthly amount (USD)"><div className="relative"><span className="pointer-events-none absolute left-3.5 top-2.5 text-sm text-muted">$</span><input type="number" className={`${inputClass} pl-7`} value={values.monthly_amount} onChange={event => change("monthly_amount", event.target.value)} placeholder="0.00" min="0" max="999999999.99" step="0.01" required disabled={busy} /></div></Field></div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Field label="Next renewal date"><input type="date" className={inputClass} value={values.renewal_date} onChange={event => change("renewal_date", event.target.value)} required disabled={busy} /></Field><Field label="Status"><select className={inputClass} value={values.status} onChange={event => change("status", event.target.value)} disabled={busy}>{statuses.map(status => <option value={status} key={status}>{statusLabels[status]}</option>)}</select></Field></div><p className="rounded-lg bg-canvas px-3.5 py-3 text-[11px] leading-relaxed text-muted">Active and past-due subscriptions contribute to MRR. Trial and cancelled subscriptions are excluded.</p><div className="flex justify-end gap-2 border-t border-line pt-5">{onCancel && <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>}<Button type="submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : null}{subscription ? "Save changes" : "Create subscription"}{!subscription && !busy && <ArrowRight size={15} />}</Button></div></form>;
}
