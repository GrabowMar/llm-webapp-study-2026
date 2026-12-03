import { useEffect, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowRight, ChevronLeft, ChevronRight, CirclePlus, ListFilter, LoaderCircle, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { api, displayDate, errorMessage, initials, money, navigate, statuses, statusLabels, type Stats, type Status, type Subscription, type SubscriptionPage } from "./api";
import { Badge, Button, ErrorBox, inputClass, MetricCards, Modal } from "./ui";
import { SubscriptionForm } from "./SubscriptionForm";

export function Subscriptions({ stats, statsLoading, onChanged, notify }: { stats: Stats | null; statsLoading: boolean; onChanged: () => void; notify: (message: string) => void }) {
  const [status, setStatus] = useState<Status | "">("");
  const [plan, setPlan] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [result, setResult] = useState<SubscriptionPage | null>(null);
  const [plans, setPlans] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => { setQuery(search); setPage(1); }, 300); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ q: query, status, plan, page: String(page), page_size: String(pageSize) });
    api<SubscriptionPage>(`/subscriptions?${params}`, { signal: controller.signal }).then(setResult).catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, status, plan, page, pageSize, revision]);
  useEffect(() => {
    const controller = new AbortController();
    api<{ items: string[] }>("/plans", { signal: controller.signal }).then(data => setPlans(data.items)).catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); });
    return () => controller.abort();
  }, [revision]);
  function reset() { setStatus(""); setPlan(""); setSearch(""); setPage(1); }
  async function exportCsv() {
    setExporting(true);
    try {
      const items: Subscription[] = [];
      let currentPage = 1;
      let total = Infinity;
      while (items.length < total) {
        const params = new URLSearchParams({ q: query, status, plan, page: String(currentPage++), page_size: "100" });
        const data = await api<SubscriptionPage>(`/subscriptions?${params}`);
        items.push(...data.items);
        total = data.total;
        if (!data.items.length) break;
      }
      const cell = (value: string | number) => `"${String(value).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
      const rows = [["ID", "Customer", "Plan", "Monthly amount (USD)", "Renewal date", "Status", "Failed payments"], ...items.map(item => [item.id, item.customer_name, item.plan, item.monthly_amount, item.renewal_date, item.status, item.failed_payment_count])];
      const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(row => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "folio-subscriptions.csv";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(`Exported ${items.length} subscription${items.length === 1 ? "" : "s"}.`);
    } catch (error) { setError(errorMessage(error)); }
    finally { setExporting(false); }
  }
  const total = stats ? Object.values(stats.counts).reduce((a, b) => a + b, 0) : 0;
  const pages = Math.max(1, Math.ceil((result?.total || 0) / pageSize));
  const filtered = !!(status || plan || search);
  return <div className="space-y-6"><div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="font-serif text-[36px] leading-tight tracking-[-1px]">Subscriptions</h1><p className="mt-2 text-[13px] text-muted">Keep your customers, plans, and recurring revenue in a good place.</p></div><div className="flex gap-2 pt-1"><Button variant="secondary" onClick={exportCsv} disabled={exporting || loading || !result?.total}>{exporting ? <LoaderCircle size={14} className="animate-spin" /> : <ArrowDownToLine size={14} />}Export</Button><Button onClick={() => setCreating(true)}><CirclePlus size={15} />New subscription</Button></div></div><MetricCards stats={stats} loading={statsLoading} /><section className="overflow-hidden rounded-xl border border-line bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 pt-1"><div className="flex max-w-full gap-5 overflow-x-auto">{(["", ...statuses] as (Status | "")[]).map(tab => <button key={tab} onClick={() => { setStatus(tab); setPage(1); }} className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 py-4 text-[12px] transition ${status === tab ? "border-brand font-semibold text-brand" : "border-transparent text-muted hover:text-ink"}`}>{tab ? statusLabels[tab] : "All subscriptions"}<span className={`rounded px-1.5 py-0.5 text-[9px] ${status === tab ? "bg-sage text-brand" : "bg-canvas text-muted"}`}>{tab ? stats?.counts[tab] || 0 : total}</span></button>)}</div><div className="hidden items-center gap-1.5 text-[10px] text-muted xl:flex"><span className="h-1.5 w-1.5 rounded-full bg-[#7c9a6d]" />Shared with your team</div></div><div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="relative w-full sm:w-72"><Search size={15} className="pointer-events-none absolute left-3 top-3 text-muted" /><input aria-label="Search customers" placeholder="Search by customer name..." className={`${inputClass} !py-2.5 !pl-9 !text-[12px]`} value={search} onChange={event => setSearch(event.target.value)} />{search && <button aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-2.5 top-2.5 rounded p-0.5 text-muted hover:bg-canvas"><X size={14} /></button>}</div><div className="flex items-center gap-3"><div className="relative"><ListFilter size={14} className="pointer-events-none absolute left-3 top-3 text-muted" /><select aria-label="Filter by plan" className={`${inputClass} !w-40 !py-2.5 !pl-9 !text-[12px]`} value={plan} onChange={event => { setPlan(event.target.value); setPage(1); }}><option value="">All plans</option>{plans.map(plan => <option key={plan} value={plan}>{plan}</option>)}</select></div>{filtered && <button onClick={reset} className="flex items-center gap-1 text-[11px] text-muted hover:text-ink"><X size={12} />Reset</button>}<span title="Newest subscriptions first" className="hidden rounded-lg border border-line p-2.5 text-muted sm:block"><SlidersHorizontal size={15} /></span></div></div>{error && <div className="px-5 pb-4"><ErrorBox message={error} retry={() => setRevision(value => value + 1)} /></div>}<div className="overflow-x-auto"><table className="w-full min-w-[770px] border-collapse text-left"><thead className="border-y border-line bg-[#fafbf8]"><tr>{["Customer", "Plan", "Monthly amount", "Next renewal", "Status", ""].map((label, index) => <th key={index} className={`px-5 py-3 text-[10px] font-medium text-muted ${index === 2 ? "text-right" : ""}`}>{label}{index === 0 && <ArrowDown size={10} className="ml-1.5 inline" />}</th>)}</tr></thead><tbody>{loading ? Array.from({ length: 5 }, (_, index) => <tr key={index} className="animate-pulse border-b border-line/70"><td className="px-5 py-5"><div className="flex items-center gap-3"><div className="h-9 w-9 rounded-lg bg-sage" /><div className="h-3 w-28 rounded bg-canvas" /></div></td>{Array.from({ length: 5 }, (_, column) => <td key={column} className="px-5"><div className="h-3 w-16 rounded bg-canvas" /></td>)}</tr>) : !error && result?.items.map((subscription, index) => <tr key={subscription.id} className="group border-b border-line/70 transition hover:bg-[#f8faf5]"><td className="px-5 py-4"><a href={`/subscriptions/${subscription.id}`} onClick={event => { event.preventDefault(); navigate(`/subscriptions/${subscription.id}`); }} className="flex items-center gap-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-medium ${["bg-[#eaf0e4] text-[#788965]", "bg-[#f0eae3] text-[#aa8b69]", "bg-[#eeeaf4] text-[#9283ae]", "bg-[#e6edf0] text-[#6d91a3]"][index % 4]}`}>{initials(subscription.customer_name)}</span><span className="max-w-52 truncate text-[12px] font-medium group-hover:text-brand">{subscription.customer_name}</span></a></td><td className="px-5 text-[11px]"><span className="rounded border border-line bg-canvas px-2 py-1">{subscription.plan}</span></td><td className="px-5 text-right text-[12px] font-medium tabular-nums">{money(subscription.monthly_amount)}<span className="ml-1 text-[10px] font-normal text-muted">/ mo</span></td><td className="whitespace-nowrap px-5 text-[11px] text-muted">{displayDate(subscription.renewal_date)}</td><td className="px-5"><Badge status={subscription.status} /></td><td className="pr-5"><button aria-label={`View ${subscription.customer_name}`} onClick={() => navigate(`/subscriptions/${subscription.id}`)} className="rounded-md p-1.5 text-muted hover:bg-sage hover:text-brand"><ChevronRight size={16} /></button></td></tr>)}</tbody></table></div>{!loading && !error && !result?.items.length && <div className="flex flex-col items-center px-5 py-16 text-center"><span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#e0e7d9] bg-sage text-[#759068]">{filtered ? <Search size={23} strokeWidth={1.4} /> : <Sparkles size={25} strokeWidth={1.3} />}</span><h2 className="font-serif text-[23px] tracking-tight">{filtered ? "No subscriptions found" : "Good things start with a first customer."}</h2><p className="mb-5 mt-2 max-w-sm text-[12px] leading-relaxed text-muted">{filtered ? "Try a different search or adjust your filters to find what you’re looking for." : "Add your first subscription to bring your billing, invoices, and recurring revenue together."}</p><Button variant={filtered ? "secondary" : "primary"} onClick={filtered ? reset : () => setCreating(true)}>{filtered ? "Clear filters" : "Create your first subscription"}<ArrowRight size={14} /></Button></div>}<div className="flex flex-wrap items-center justify-between gap-3 bg-[#fcfdfb] px-5 py-3.5"><div className="text-[10px] text-muted">{loading ? "Loading subscriptions…" : `Showing ${result?.total ? (page - 1) * pageSize + 1 : 0}–${Math.min(page * pageSize, result?.total || 0)} of ${result?.total || 0} subscriptions`}</div><div className="flex items-center gap-3"><label className="flex items-center gap-2 text-[10px] text-muted">Rows per page<select className="rounded-md border border-line bg-white px-2 py-1.5 text-[10px] text-ink" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}>{[10, 25, 50].map(size => <option value={size} key={size}>{size}</option>)}</select></label><span className="text-[10px] text-muted">{page} of {pages}</span><div className="flex gap-1"><button aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)} className="rounded-md border border-line bg-white p-1.5 text-muted transition hover:bg-sage disabled:opacity-40"><ChevronLeft size={13} /></button><button aria-label="Next page" disabled={page >= pages || loading} onClick={() => setPage(value => value + 1)} className="rounded-md border border-line bg-white p-1.5 text-muted transition hover:bg-sage disabled:opacity-40"><ChevronRight size={13} /></button></div></div></div></section><div className="flex items-center justify-center gap-2 text-[10px] text-muted"><span className="h-1 w-1 rounded-full bg-[#a8b29c]" />A shared workspace. Every team member can manage every subscription.</div>{creating && <Modal title="A new beginning." description="Add a customer’s subscription to your team workspace." onClose={() => setCreating(false)}><SubscriptionForm plans={plans} onCancel={() => setCreating(false)} onSaved={subscription => { setCreating(false); setRevision(value => value + 1); setPage(1); reset(); onChanged(); notify(`${subscription.customer_name}’s subscription is ready.`); }} /></Modal>}</div>;
}
