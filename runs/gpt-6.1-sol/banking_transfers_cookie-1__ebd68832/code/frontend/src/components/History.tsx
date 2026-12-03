import { useEffect, useState } from "react";
import { api, ApiError, currency, errorMessage, type Transfer, type TransferPage } from "../api";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

function dateParts(value: string) {
  const date = new Date(value);
  return {
    date: date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
  };
}

export function History({ history, loading, error, page, setPage, pageSize, setPageSize, onRetry, onTransfer, token, onExpired }: { history: TransferPage | null; loading: boolean; error: string; page: number; setPage: (page: number) => void; pageSize: number; setPageSize: (size: number) => void; onRetry: () => void; onTransfer: () => void; token: string; onExpired: () => void }) {
  const [selected, setSelected] = useState<Transfer | null>(null);
  const [detail, setDetail] = useState<Transfer | null>(null);
  const [detailError, setDetailError] = useState("");
  const total = history?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function viewTransfer(transfer: Transfer) {
    setSelected(transfer);
    setDetail(null);
    setDetailError("");
  }

  useEffect(() => {
    if (!selected) return;
    let active = true;
    api<Transfer>(`/transfers/${selected.id}`, token)
      .then((transfer) => { if (active) setDetail(transfer); })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) onExpired();
        else setDetailError(errorMessage(error));
      });
    return () => { active = false; };
  }, [selected, token, onExpired]);

  return <>
    <section id="activity" className="scroll-mt-6 overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6 pb-5 sm:px-7"><div className="flex items-center gap-2.5"><h2 className="text-lg font-semibold tracking-[-0.4px]">Your activity</h2>{history && <span className="rounded-md bg-paper px-2 py-0.5 text-[10px] font-medium text-muted">{total}</span>}</div><button type="button" onClick={onRetry} disabled={loading} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] text-muted transition hover:bg-paper hover:text-forest disabled:opacity-40"><Icon name="refresh" className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Refresh</button></div>
      {error ? <div className="px-7 pb-7"><p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p><button type="button" onClick={onRetry} className="mt-3 text-xs font-medium underline underline-offset-4">Try again</button></div> : loading ? <div aria-live="polite" aria-busy="true" className="space-y-4 px-7 py-6"><span className="sr-only">Loading transactions</span>{[0, 1, 2].map((index) => <div key={index} className="flex animate-pulse items-center gap-4"><div className="h-10 w-10 rounded-full bg-paper" /><div className="h-8 w-2/3 rounded bg-paper" /><div className="ml-auto h-5 w-20 rounded bg-paper" /></div>)}</div> : !history?.items.length ? <div className="flex flex-col items-center border-t border-line px-6 py-12 text-center"><div className="relative mb-4"><span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#eff3e8] text-forest"><Icon name="arrows" className="h-7 w-7" /></span><span className="absolute -right-2 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-lime"><Icon name="plus" className="h-3 w-3" /></span></div><h3 className="text-sm font-semibold">{total ? "Nothing on this page." : "A clean slate. A clear picture."}</h3><p className="mt-2 max-w-xs text-xs leading-relaxed text-muted">{total ? "Head back to see your recent transfers." : "Every little send and receive will show up here. Your first transfer is a good place to start."}</p><button type="button" onClick={total ? () => setPage(1) : onTransfer} className="mt-5 flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-xs font-semibold text-forest hover:bg-paper">{total ? "Back to first page" : "Make your first transfer"}<Icon name="arrow-up-right" className="h-3.5 w-3.5" /></button></div> : <div className="overflow-x-auto"><table className="w-full border-collapse text-left"><thead><tr className="border-y border-line bg-[#fafbf8] text-[9px] font-medium tracking-[0.7px] text-muted uppercase"><th className="py-3 pl-6 font-medium sm:pl-7">Transaction</th><th className="hidden px-4 font-medium lg:table-cell">Memo</th><th className="hidden px-4 font-medium sm:table-cell">Date</th><th className="py-3 pr-6 text-right font-medium sm:pr-7">Amount</th></tr></thead><tbody>{history.items.map((transfer) => {
        const incoming = transfer.direction === "in";
        const other = incoming ? transfer.from_username : transfer.to_username;
        const date = dateParts(transfer.created_at);
        return <tr key={transfer.id} className="border-b border-line last:border-b-0 hover:bg-paper/60"><td className="py-4 pl-6 sm:pl-7"><button type="button" onClick={() => void viewTransfer(transfer)} className="flex max-w-full items-center gap-3 rounded-md text-left"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${incoming ? "bg-[#eef4e3] text-[#608335]" : "bg-[#f0f1ed] text-[#777e70]"}`}><Icon name={incoming ? "arrow-down-left" : "arrow-up-right"} className="h-4 w-4" /></span><span><span className="block max-w-[155px] truncate text-xs font-semibold sm:max-w-[185px]">{incoming ? "From" : "To"} @{other}</span><span className="mt-1 block text-[10px] text-muted">{incoming ? "Received" : "Sent"}<span className="sm:hidden"> · {date.date}</span></span></span></button><p className="mt-1 ml-12 max-w-[140px] truncate text-[10px] text-muted lg:hidden">{transfer.memo}</p></td><td className="hidden max-w-[160px] truncate px-4 text-xs text-muted lg:table-cell" title={transfer.memo}>{transfer.memo || "—"}</td><td className="hidden px-4 text-[11px] whitespace-nowrap sm:table-cell"><time dateTime={transfer.created_at}>{date.date}</time><span className="mt-1 block text-[10px] text-muted">{date.time}</span></td><td className={`pr-6 text-right text-xs font-semibold whitespace-nowrap sm:pr-7 ${incoming ? "text-[#608335]" : "text-ink"}`}>{incoming ? "+" : "−"}{currency(transfer.amount)}</td></tr>;
      })}</tbody></table></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4 sm:px-7"><div className="flex items-center gap-2 text-[10px] text-muted"><label htmlFor="page-size">Rows per page</label><select id="page-size" value={pageSize} disabled={loading} onChange={(event) => setPageSize(Number(event.target.value))} className="rounded-md border border-line bg-white px-1.5 py-1 text-xs text-ink">{[5, 10, 20].map((size) => <option key={size} value={size}>{size}</option>)}</select></div><div className="flex items-center gap-3"><span className="text-[10px] text-muted">Page {page} of {totalPages}</span><button type="button" aria-label="Previous page" onClick={() => setPage(page - 1)} disabled={page <= 1 || loading} className="rounded-md border border-line p-1.5 transition hover:bg-paper disabled:opacity-30"><Icon name="chevron-left" className="h-3.5 w-3.5" /></button><button type="button" aria-label="Next page" onClick={() => setPage(page + 1)} disabled={page >= totalPages || loading} className="rounded-md border border-line p-1.5 transition hover:bg-paper disabled:opacity-30"><Icon name="chevron-right" className="h-3.5 w-3.5" /></button></div></div>
    </section>
    {selected && <Modal title="Transfer details" onClose={() => setSelected(null)}>
      <div className="p-7">{detailError ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{detailError}</p> : !detail ? <p role="status" className="py-10 text-center text-sm text-muted">Loading your transfer…</p> : <>
        <div className="text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eef4e3] text-forest"><Icon name={detail.direction === "in" ? "arrow-down-left" : "arrow-up-right"} /></span><p className="mt-4 text-3xl font-semibold tracking-tight">{detail.direction === "in" ? "+" : "−"}{currency(detail.amount)}</p><span className="mt-3 inline-flex items-center gap-1 rounded-full bg-[#eef4e3] px-2.5 py-1 text-[10px] text-[#608335]"><Icon name="check" className="h-3 w-3" />Completed</span></div>
        <dl className="mt-6 space-y-4 rounded-xl bg-paper p-5 text-xs">{[["From", `@${detail.from_username}`], ["To", `@${detail.to_username}`], ["Memo", detail.memo || "No memo"], ["Date", `${dateParts(detail.created_at).date} at ${dateParts(detail.created_at).time}`], ["Transfer ID", `#${detail.id}`]].map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{label}</dt><dd className="max-w-[240px] text-right leading-relaxed break-words">{value}</dd></div>)}</dl>
      </>}</div>
    </Modal>}
  </>;
}
