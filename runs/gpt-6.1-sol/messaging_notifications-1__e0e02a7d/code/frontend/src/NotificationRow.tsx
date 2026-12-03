import { useState } from "react";
import { typeLabel } from "./api";
import type { Notification } from "./api";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

const typeStyles: Record<string, { icon: IconName; color: string; background: string }> = {
  info: { icon: "info", color: "text-[#64818b]", background: "bg-[#edf3f4]" },
  success: { icon: "check", color: "text-leaf", background: "bg-[#edf3e8]" },
  warning: { icon: "warning", color: "text-[#a3843d]", background: "bg-[#faf3e3]" },
  error: { icon: "warning", color: "text-[#ae6c62]", background: "bg-[#f9eeeb]" },
  announcement: { icon: "megaphone", color: "text-[#8b77a2]", background: "bg-[#f1edf6]" },
};

function relativeDate(date: string) {
  const elapsed = Math.max(0, Date.now() - new Date(date).getTime());
  if (elapsed < 60_000) return "Just now";
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)} min ago`;
  if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)} hr ago`;
  if (elapsed < 604_800_000) return `${Math.floor(elapsed / 86_400_000)} days ago`;
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function NotificationRow({ item, busy, onToggle, onDelete }: { item: Notification; busy: boolean; onToggle: () => void; onDelete: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const style = Object.hasOwn(typeStyles, item.type) ? typeStyles[item.type] : typeStyles.info;
  return <article className={`group relative border-b border-line/80 px-5 py-5 transition-colors last:border-b-0 sm:px-6 ${item.read ? "bg-white hover:bg-paper/50" : "bg-[#f8faf4] hover:bg-[#f2f6eb]"}`}>
    {!item.read && <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-[#8aa563]" />}
    <div className="flex gap-4">
      <div className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ${style.background} ${style.color}`}><Icon name={style.icon} className="size-5" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5"><span className={`max-w-full truncate rounded-md px-2 py-1 text-[9px] font-semibold tracking-wide ${style.background} ${style.color}`}>{typeLabel(item.type)}</span>{!item.read && <span className="flex items-center gap-1.5 text-[9px] font-medium text-leaf"><span className="size-1 rounded-full bg-leaf" />Unread</span>}<time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString()} className="ml-auto text-[10px] text-muted">{relativeDate(item.created_at)}</time></div>
        <p className={`mt-2.5 text-[13px] leading-[1.8] whitespace-pre-wrap [overflow-wrap:anywhere] ${item.read ? "font-normal text-[#737d70]" : "font-semibold text-ink"}`}>{item.message}</p>
        <div className="mt-3 flex items-center gap-4">
          <button disabled={busy} onClick={onToggle} className="flex items-center gap-1.5 rounded text-[10px] font-medium text-muted transition-colors hover:text-leaf disabled:opacity-40"><Icon name={item.read ? "mail" : "check"} className="size-3.5" />{busy ? "Updating…" : item.read ? "Mark as unread" : "Mark as read"}</button>
          {!confirmDelete ? <button disabled={busy} onClick={() => setConfirmDelete(true)} className="ml-auto flex items-center gap-1.5 rounded text-[10px] text-muted transition-colors hover:text-red-700 disabled:opacity-40" aria-label={`Delete notification: ${item.message.slice(0, 40)}`}><Icon name="trash" className="size-3.5" /><span className="hidden sm:inline">Delete</span></button> : <div className="ml-auto flex items-center gap-2 text-[10px]"><span className="hidden text-muted sm:inline">Delete?</span><button disabled={busy} onClick={onDelete} className="rounded px-2 py-1 text-red-700 hover:bg-red-50">Yes, delete</button><button onClick={() => setConfirmDelete(false)} className="rounded p-1 text-muted hover:text-ink" aria-label="Cancel deletion"><Icon name="close" className="size-3.5" /></button></div>}
        </div>
      </div>
    </div>
  </article>;
}
