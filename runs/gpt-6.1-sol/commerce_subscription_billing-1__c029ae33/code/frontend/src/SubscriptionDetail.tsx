import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Check, CircleDollarSign, Clock3, FilePlus2, FileText, LoaderCircle, RotateCcw, ShieldCheck, X } from "lucide-react";
import { api, displayDate, errorMessage, initials, money, navigate, type Invoice, type Subscription } from "./api";
import { Badge, Button, ErrorBox, Field, inputClass, Modal } from "./ui";
import { SubscriptionForm } from "./SubscriptionForm";

export function SubscriptionDetail({ id, onChanged, notify }: { id: number; onChanged: () => void; notify: (message: string) => void }) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [invoiceError, setInvoiceError] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [outcome, setOutcome] = useState<"failed" | "succeeded" | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [collectionError, setCollectionError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([api<Subscription>(`/subscriptions/${id}`, { signal: controller.signal }), api<{ items: Invoice[] }>(`/subscriptions/${id}/invoices`, { signal: controller.signal })]).then(([subscription, invoices]) => {
      setSubscription(subscription);
      setInvoices(invoices.items);
      setAmount(subscription.monthly_amount.toFixed(2));
      setDueDate(subscription.renewal_date);
    }).catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]);
  async function issueInvoice(event: FormEvent) {
    event.preventDefault();
    setIssuing(true);
    setInvoiceError("");
    try {
      const invoice = await api<Invoice>(`/subscriptions/${id}/invoices`, { method: "POST", body: JSON.stringify({ amount_due: Number(amount), due_date: dueDate }) });
      setInvoices(previous => [invoice, ...previous]);
      notify(`Invoice INV-${String(invoice.id).padStart(4, "0")} issued.`);
    } catch (error) { setInvoiceError(errorMessage(error)); }
    finally { setIssuing(false); }
  }
  async function collect() {
    setCollecting(true);
    setCollectionError("");
    try {
      const data = await api<{ subscription: Subscription; invoice_count: number }>(`/subscriptions/${id}/collections`, { method: "POST", body: JSON.stringify({ outcome }) });
      setSubscription(data.subscription);
      setRevision(value => value + 1);
      onChanged();
      notify(outcome === "succeeded" ? `${data.invoice_count} invoice${data.invoice_count === 1 ? "" : "s"} marked as paid.` : "Failed collection recorded. Invoices remain open.");
      setOutcome(null);
    } catch (error) { setCollectionError(errorMessage(error)); }
    finally { setCollecting(false); }
  }
  const open = invoices.filter(invoice => invoice.status === "open");
  const outstanding = open.reduce((total, invoice) => total + Math.round(invoice.amount_due * 100), 0) / 100;
  if (loading && !subscription) return <div className="flex min-h-80 items-center justify-center gap-2 text-sm text-muted"><LoaderCircle size={19} className="animate-spin" />Loading subscription…</div>;
  if (error) return <div className="space-y-5"><Button variant="ghost" onClick={() => navigate("/subscriptions")}><ArrowLeft size={15} />Back to subscriptions</Button><ErrorBox message={error} retry={() => setRevision(value => value + 1)} /></div>;
  if (!subscription) return null;
  return <div className="space-y-6"><button onClick={() => navigate("/subscriptions")} className="flex items-center gap-1.5 text-[11px] text-muted hover:text-brand"><ArrowLeft size={13} />Back to subscriptions</button><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-4"><span className="flex h-14 w-14 items-center justify-center rounded-xl border border-[#dce5d4] bg-sage text-lg font-medium text-[#728863]">{initials(subscription.customer_name)}</span><div><div className="flex flex-wrap items-center gap-3"><h1 className="font-serif text-[32px] tracking-[-1px]">{subscription.customer_name}</h1><Badge status={subscription.status} /></div><p className="mt-1 text-[11px] text-muted">Subscription SUB-{String(id).padStart(4, "0")}<span className="mx-2">·</span>Customer since {displayDate(subscription.created_at)}</p></div></div><span className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-[10px] text-muted"><ShieldCheck size={13} />Team-managed subscription</span></div><div className="grid gap-4 sm:grid-cols-3">{[{ title: "Monthly amount", value: money(subscription.monthly_amount), detail: subscription.plan + " plan", icon: CircleDollarSign }, { title: "Outstanding balance", value: money(outstanding), detail: `${open.length} open invoice${open.length === 1 ? "" : "s"}`, icon: FileText }, { title: "Failed collections", value: subscription.failed_payment_count, detail: "Resets after a successful collection", icon: RotateCcw }].map(metric => <div className="rounded-xl border border-line bg-white p-5" key={metric.title}><div className="mb-3 flex items-center justify-between text-[11px] text-muted">{metric.title}<metric.icon size={16} strokeWidth={1.6} /></div><div className="text-[27px] font-medium tracking-tight tabular-nums">{metric.value}</div><div className="mt-1.5 text-[10px] text-muted">{metric.detail}</div></div>)}</div><div className="grid items-start gap-5 xl:grid-cols-5"><div className="space-y-5 xl:col-span-3"><section className="rounded-xl border border-line bg-white p-6"><h2 className="mb-1 text-sm font-semibold">Subscription details</h2><p className="mb-6 text-[11px] text-muted">A few details that keep your billing running smoothly.</p><SubscriptionForm key={`${subscription.id}-${subscription.plan}-${subscription.status}-${subscription.monthly_amount}-${subscription.renewal_date}-${subscription.customer_name}`} subscription={subscription} onSaved={saved => { setSubscription(saved); onChanged(); notify("Subscription details updated."); }} /></section><section className="overflow-hidden rounded-xl border border-line bg-white"><div className="flex items-center justify-between border-b border-line p-5"><div><h2 className="text-sm font-semibold">Invoice history</h2><p className="mt-1 text-[11px] text-muted">Every invoice, from issued to paid.</p></div><span className="rounded-full bg-canvas px-2.5 py-1 text-[10px] text-muted">{invoices.length} invoices</span></div>{invoices.length ? <div className="overflow-x-auto"><table className="w-full min-w-[460px] text-left"><thead className="bg-canvas"><tr>{["Invoice", "Amount", "Due date", "Status"].map(label => <th className="px-5 py-3 text-[10px] font-medium text-muted" key={label}>{label}</th>)}</tr></thead><tbody>{invoices.map(invoice => <tr key={invoice.id} className="border-t border-line/70"><td className="px-5 py-4"><div className="flex items-center gap-2 text-[11px] font-medium"><FileText size={13} className="text-muted" />INV-{String(invoice.id).padStart(4, "0")}</div>{invoice.paid_at && <div className="mt-1 text-[9px] text-muted">Paid {displayDate(invoice.paid_at)}</div>}</td><td className="px-5 text-[11px] font-medium tabular-nums">{money(invoice.amount_due)}</td><td className="whitespace-nowrap px-5 text-[10px] text-muted">{displayDate(invoice.due_date)}</td><td className="px-5"><Badge status={invoice.status} /></td></tr>)}</tbody></table></div> : <div className="flex flex-col items-center py-10 text-center"><FileText size={25} strokeWidth={1.4} className="mb-3 text-[#9aaa90]" /><h3 className="text-[12px] font-medium">A clean slate.</h3><p className="mt-1 text-[11px] text-muted">Issue an invoice to start this customer’s billing history.</p></div>}</section></div><div className="space-y-5 xl:col-span-2"><section className="rounded-xl border border-line bg-white p-6"><div className="mb-2 flex items-center gap-2"><FilePlus2 size={17} strokeWidth={1.6} className="text-brand" /><h2 className="text-sm font-semibold">Issue an invoice</h2></div><p className="mb-5 text-[11px] leading-relaxed text-muted">Create an open invoice for this subscription.<br />You can record its collection outcome below.</p><form onSubmit={issueInvoice} className="space-y-4">{invoiceError && <ErrorBox message={invoiceError} />}<Field label="Amount due (USD)"><div className="relative"><span className="absolute left-3.5 top-2.5 text-sm text-muted">$</span><input type="number" className={`${inputClass} !pl-7`} value={amount} onChange={event => setAmount(event.target.value)} min="0" max="999999999.99" step="0.01" required disabled={issuing} /></div></Field><Field label="Due date"><input className={inputClass} type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} required disabled={issuing} /></Field><Button className="mt-1 w-full" disabled={issuing}>{issuing ? <LoaderCircle size={14} className="animate-spin" /> : <FilePlus2 size={14} />}Issue invoice</Button></form></section><section className="rounded-xl border border-[#dce5d3] bg-[#f0f4eb] p-6"><div className="mb-2 flex items-center gap-2"><RotateCcw size={16} className="text-brand" /><h2 className="text-sm font-semibold">Record a collection run</h2></div><p className="mb-5 text-[11px] leading-relaxed text-muted">Log the result of a payment collection across all open invoices. This records an outcome; it does not charge a customer.</p><div className="mb-5 flex items-center justify-between rounded-lg border border-[#dce5d3] bg-white/60 px-4 py-3"><div><span className="block text-[10px] text-muted">Ready for collection</span><span className="mt-1 block text-lg font-medium tabular-nums">{money(outstanding)}</span></div><span className="flex items-center gap-1 text-[10px] text-muted"><Clock3 size={12} />{open.length} open</span></div><div className="flex flex-col gap-2"><Button disabled={!open.length || loading} onClick={() => { setCollectionError(""); setOutcome("succeeded"); }}><Check size={14} />Record success</Button><Button disabled={!open.length || loading} variant="secondary" onClick={() => { setCollectionError(""); setOutcome("failed"); }}><X size={14} />Record failure</Button></div>{!open.length && <p className="mt-3 text-center text-[10px] text-muted">No open invoices. You’re all caught up.</p>}</section></div></div>{outcome && <Modal title={outcome === "succeeded" ? "A successful collection." : "Record a failed collection?"} description={outcome === "succeeded" ? `Mark all ${open.length} open invoice${open.length === 1 ? "" : "s"} (${money(outstanding)}) as paid and reset the failed payment count. This cannot be undone.` : `Record one failed attempt for ${open.length} open invoice${open.length === 1 ? "" : "s"} (${money(outstanding)}). The invoices will remain open and the failed payment count will increase by one.`} onClose={() => { if (!collecting) setOutcome(null); }}>{collectionError && <div className="mb-4"><ErrorBox message={collectionError} /></div>}<p className="mb-6 text-[11px] leading-relaxed text-muted">{subscription.status === "cancelled" ? "This subscription will remain cancelled." : outcome === "succeeded" ? "The subscription will become active." : "The subscription will become past due."} Only record this after confirming the result with your payment provider.</p><div className="flex justify-end gap-2"><Button variant="secondary" disabled={collecting} onClick={() => setOutcome(null)}>Cancel</Button><Button variant={outcome === "failed" ? "danger" : "primary"} disabled={collecting} onClick={collect}>{collecting && <LoaderCircle size={14} className="animate-spin" />}Confirm {outcome === "failed" ? "failure" : "success"}</Button></div></Modal>}</div>;
}
