import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Check, ChevronDown, Circle, LoaderCircle, LockKeyhole, Plus, Sparkles, Trash2, X } from "lucide-react";
import { ApiError, api, type Priority, type Status, type Task } from "./api";
import { inputClass, primaryClass, priorityStyles, statuses } from "./board";

export function Logo({ small = false }: { small?: boolean }) {
  return <span className={`inline-flex items-center gap-2.5 ${small ? "" : "gap-3"}`}>
    <span className={`${small ? "size-8 rounded-[10px]" : "size-9 rounded-[11px]"} flex items-center justify-center gap-1 bg-green`}>
      <span className="h-[19px] w-[7px] rounded-[2px] bg-lime" />
      <span className="mb-[6px] h-[13px] w-[7px] rounded-[2px] bg-lime" />
    </span>
    <span className={`${small ? "text-2xl" : "text-[30px]"} font-semibold tracking-[-1.5px] text-ink`}>folio<span className="text-[#8da478]">.</span></span>
  </span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium ${priorityStyles[priority]}`}>
    <span className="flex h-2.5 items-end gap-[2px]" aria-hidden="true">
      <span className="h-1 w-[2px] rounded-sm bg-current" />
      <span className={`h-[7px] w-[2px] rounded-sm bg-current ${priority === "low" ? "opacity-25" : ""}`} />
      <span className={`h-2.5 w-[2px] rounded-sm bg-current ${priority !== "high" ? "opacity-25" : ""}`} />
    </span>
    {priority.charAt(0).toUpperCase() + priority.slice(1)} priority
  </span>;
}

export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className={`fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-0 bg-white p-0 text-ink shadow-2xl backdrop:bg-[#203729]/35 backdrop:backdrop-blur-[3px] ${wide ? "max-w-lg" : "max-w-[430px]"}`}>
    <div className="relative animate-appear p-7 sm:p-8">
      <button type="button" onClick={onClose} aria-label="Close dialog" className="absolute right-4 top-4 rounded-lg p-2 text-muted transition hover:bg-paper hover:text-ink"><X size={18} /></button>
      {children}
    </div>
  </dialog>;
}

export function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-xs text-[#b85f4b]" role="alert">{message}</p> : null;
}

export function AuthDialog({ mode, onClose, onModeChange, onSuccess }: { mode: "login" | "register"; onClose: () => void; onModeChange: (mode: "login" | "register") => void; onSuccess: (token: string, username: string) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const registering = mode === "register";
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      const body = { username: username.trim(), password };
      if (registering) await api("/auth/register", { method: "POST", body });
      const result = await api<{ token: string }>("/auth/login", { method: "POST", body });
      const user = await api<{ username: string }>("/auth/me", { token: result.token });
      onSuccess(result.token, user.username);
    } catch (cause) {
      if (cause instanceof ApiError) { setError(cause.message); setFields(cause.fields); }
      else setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function changeMode() {
    setError("");
    setFields({});
    onModeChange(registering ? "login" : "register");
  }
  return <Modal title={registering ? "Create an account" : "Sign in"} onClose={() => { if (!busy) onClose(); }}>
    <Logo small />
    <h2 className="mt-7 text-2xl font-semibold tracking-tight">{registering ? "Make room for good work." : "Welcome back."}</h2>
    <p className="mb-6 mt-2 text-sm leading-relaxed text-muted">{registering ? "A shared space for ideas, plans, and a little progress." : "Sign in to turn your next idea into your next small win."}</p>
    <form onSubmit={submit} noValidate className="space-y-4">
      <div><label htmlFor="auth-username" className="mb-2 block text-xs font-semibold">Username</label>
        <input id="auth-username" autoComplete="username" autoFocus value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} placeholder="Your username" aria-invalid={Boolean(fields.username)} disabled={busy} />
        <FieldError message={fields.username} />
      </div>
      <div><label htmlFor="auth-password" className="mb-2 block text-xs font-semibold">Password</label>
        <input id="auth-password" type="password" autoComplete={registering ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder={registering ? "At least 8 characters" : "Your password"} aria-invalid={Boolean(fields.password)} disabled={busy} />
        <FieldError message={fields.password} />
      </div>
      {error && <p role="alert" className="rounded-lg bg-[#fbefeb] p-3 text-xs leading-relaxed text-[#b85f4b]">{error}</p>}
      <button type="submit" disabled={busy} className={`${primaryClass} mt-1 w-full py-3`}>{busy ? <LoaderCircle size={16} className="animate-spin" /> : <>{registering ? "Create account" : "Sign in"}<ArrowRight size={15} /></>}</button>
    </form>
    <p className="mt-5 text-center text-xs text-muted">{registering ? "Already have an account?" : "New around here?"} <button disabled={busy} onClick={changeMode} className="ml-1 font-semibold text-green underline-offset-4 hover:underline">{registering ? "Sign in" : "Create an account"}</button></p>
    <div className="mt-6 flex items-center justify-center gap-1.5 border-t border-[#eef0e9] pt-4 text-[10px] text-muted"><LockKeyhole size={12} /> Your password stays private. Your board is shared.</div>
  </Modal>;
}

export function TaskDialog({ task, defaultStatus, token, onClose, onSaved, onAuthExpired, onDelete }: { task: Task | null; defaultStatus: Status; token: string; onClose: () => void; onSaved: (editing: boolean) => Promise<void>; onAuthExpired: () => void; onDelete: (task: Task) => void }) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [status, setStatus] = useState<Status>(task?.status ?? defaultStatus);
  const [priority, setPriority] = useState<Priority>(task?.priority ?? "medium");
  const [position, setPosition] = useState(task?.position ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      const body: Record<string, unknown> = task ? {} : { title, description, status, priority };
      if (task) {
        if (title !== task.title) body.title = title;
        if (description !== task.description) body.description = description;
        if (status !== task.status) body.status = status;
        if (priority !== task.priority) body.priority = priority;
        if (status === task.status && position !== task.position) body.position = position;
      }
      await api<Task>(task ? `/tasks/${task.id}` : "/tasks", { method: task ? "PATCH" : "POST", body, token });
      await onSaved(Boolean(task));
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 401) { onAuthExpired(); return; }
        setError(cause.message);
        setFields(cause.fields);
      } else setError("Something went wrong. Please try again.");
    } finally { setBusy(false); }
  }
  return <Modal title={task ? "Edit task" : "New task"} wide onClose={() => { if (!busy) onClose(); }}>
    <span className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-[#eaf0e3] text-green">{task ? <Sparkles size={19} /> : <Plus size={22} />}</span>
    <h2 className="text-2xl font-semibold tracking-tight">{task ? "A little fine-tuning." : "Every big thing starts small."}</h2>
    <p className="mb-6 mt-2 text-sm text-muted">{task ? "Update the details and keep things moving." : "Give your next step a name. The rest will follow."}</p>
    <form onSubmit={submit} noValidate className="space-y-4">
      <div><label htmlFor="task-title" className="mb-2 block text-xs font-semibold">Title <span className="text-[#b97963]">*</span></label>
        <input id="task-title" autoFocus className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="What’s the next small step?" aria-invalid={Boolean(fields.title)} disabled={busy} />
        <FieldError message={fields.title} />
      </div>
      <div><label htmlFor="task-description" className="mb-2 block text-xs font-semibold">Description <span className="font-normal text-muted">(optional)</span></label>
        <textarea id="task-description" className={`${inputClass} min-h-28 resize-y`} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A little context goes a long way…" aria-invalid={Boolean(fields.description)} disabled={busy} />
        <FieldError message={fields.description} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div><label htmlFor="task-status" className="mb-2 block text-xs font-semibold">Column</label><div className="relative">
          <select id="task-status" className={`${inputClass} appearance-none pr-8`} value={status} onChange={(event) => setStatus(event.target.value as Status)} disabled={busy}>{statuses.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-3.5 text-muted" />
        </div><FieldError message={fields.status} /></div>
        <div><label htmlFor="task-priority" className="mb-2 block text-xs font-semibold">Priority</label><div className="relative">
          <select id="task-priority" className={`${inputClass} appearance-none pr-8`} value={priority} onChange={(event) => setPriority(event.target.value as Priority)} disabled={busy}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-3.5 text-muted" />
        </div><FieldError message={fields.priority} /></div>
      </div>
      {task && status === task.status && <div className="flex items-center gap-3"><label htmlFor="task-position" className="text-xs font-semibold">Position in column</label><input id="task-position" type="number" min="1" step="1" className={`${inputClass} max-w-20 py-2`} value={position} onChange={(event) => setPosition(Number(event.target.value))} disabled={busy} /><FieldError message={fields.position} /></div>}
      {task && status !== task.status && <p className="flex items-center gap-1.5 text-xs text-muted"><ArrowRight size={13} /> This task will move to the end of {statuses.find((column) => column.id === status)?.label}.</p>}
      {error && <p role="alert" className="rounded-lg bg-[#fbefeb] p-3 text-xs text-[#b85f4b]">{error}</p>}
      <div className="flex items-center justify-between border-t border-[#eef0e9] pt-5">
        {task ? <button type="button" disabled={busy} onClick={() => onDelete(task)} className="flex items-center gap-1.5 rounded-lg py-2 text-xs text-[#b96e5a] hover:text-[#994d39]"><Trash2 size={14} /> Delete task</button> : <span className="text-[10px] text-muted">One step at a time.</span>}
        <div className="flex gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded-lg px-3 py-2 text-xs text-muted hover:bg-paper">Cancel</button><button type="submit" disabled={busy} className={primaryClass}>{busy ? <LoaderCircle size={15} className="animate-spin" /> : <>{task ? "Save changes" : "Create task"}<Check size={15} /></>}</button></div>
      </div>
    </form>
  </Modal>;
}

export function DeleteDialog({ task, token, onClose, onDeleted, onAuthExpired }: { task: Task; token: string; onClose: () => void; onDeleted: () => Promise<void>; onAuthExpired: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    try {
      await api(`/tasks/${task.id}`, { method: "DELETE", token });
      await onDeleted();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) { onAuthExpired(); return; }
      setError(cause instanceof Error ? cause.message : "Could not delete this task.");
    } finally { setBusy(false); }
  }
  return <Modal title="Delete task" onClose={() => { if (!busy) onClose(); }}>
    <span className="mb-5 flex size-11 items-center justify-center rounded-xl bg-[#fbece6] text-[#b96e5a]"><Trash2 size={20} /></span>
    <h2 className="text-2xl font-semibold tracking-tight">Let this one go?</h2>
    <p className="mt-3 text-sm leading-relaxed text-muted">“<span className="break-words font-medium text-ink">{task.title}</span>” will be removed from the shared board. This can’t be undone.</p>
    {error && <p role="alert" className="mt-4 text-xs text-[#b85f4b]">{error}</p>}
    <div className="mt-7 flex justify-end gap-3"><button disabled={busy} onClick={onClose} className="rounded-lg border border-[#e0e4d9] px-4 py-2.5 text-xs hover:bg-paper">Keep task</button><button disabled={busy} onClick={remove} className="flex items-center gap-2 rounded-lg bg-[#b96e5a] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#a35d4a]">{busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete task</button></div>
  </Modal>;
}

export function GuideDialog({ onClose, onStart, signedIn }: { onClose: () => void; onStart: () => void; signedIn: boolean }) {
  return <Modal title="How Folio works" onClose={onClose}>
    <span className="mb-5 inline-flex size-11 items-center justify-center rounded-xl bg-lime text-green"><Sparkles size={21} /></span>
    <h2 className="text-2xl font-semibold tracking-tight">A little more flow.</h2>
    <p className="mt-2 text-sm text-muted">Less keeping track. More moving forward.</p>
    <div className="my-6 space-y-5">{[
      ["Make it a task", "Add a title, some context, and a priority. Start wherever you need to."],
      ["Move it forward", "Drag cards between columns or rearrange them. On a keyboard, focus the grip and press Space, then use the arrow keys."],
      ["Work together", "Anyone can view this board. Every signed-in member can create, edit, and organize all tasks. Changes save automatically."],
    ].map(([title, detail], index) => <div key={title} className="flex gap-3"><span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-paper text-[11px] font-medium text-green">{index + 1}</span><div><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1 text-xs leading-relaxed text-muted">{detail}</p></div></div>)}</div>
    <button className={`${primaryClass} w-full`} onClick={onStart}>{signedIn ? "Create your next task" : "Join the workspace"}<ArrowRight size={15} /></button>
  </Modal>;
}

export function BoardIllustration() {
  return <svg viewBox="0 0 340 190" fill="none" aria-hidden="true" className="h-full w-full">
    <circle cx="224" cy="95" r="72" fill="#DCE7D1" />
    <path d="M265 18v12M291 30l-8 8M299 55h-12M239 28l8 8" stroke="#ABB894" strokeWidth="2" strokeLinecap="round" />
    <circle cx="266" cy="58" r="23" fill="#EBC589" />
    <path d="M39 157c33-19 44 14 76-6s47 8 72-10" stroke="#B3C3A7" strokeWidth="2" strokeLinecap="round" strokeDasharray="5 6" />
    <g transform="rotate(-10 164 95)"><rect x="101" y="27" width="113" height="138" rx="10" fill="#BACBAA" opacity=".3" /><rect x="97" y="22" width="113" height="138" rx="10" fill="#FCFDF8" stroke="#D0DCC3" /><rect x="111" y="37" width="38" height="7" rx="3.5" fill="#DAE5CD" /><rect x="111" y="59" width="73" height="5" rx="2.5" fill="#566C4C" /><rect x="111" y="69" width="53" height="5" rx="2.5" fill="#566C4C" /><rect x="111" y="89" width="10" height="10" rx="3" stroke="#BDCCAE" /><path d="m114 94 2 2 3-4" stroke="#6F8C5A" strokeWidth="1.5" strokeLinecap="round" /><rect x="128" y="91" width="51" height="4" rx="2" fill="#CFD9C5" /><rect x="111" y="109" width="10" height="10" rx="3" stroke="#BDCCAE" /><rect x="128" y="112" width="41" height="4" rx="2" fill="#CFD9C5" /><rect x="111" y="137" width="28" height="9" rx="4.5" fill="#F1E7CD" /></g>
    <g transform="rotate(8 223 119)"><rect x="161" y="74" width="126" height="94" rx="10" fill="#9BB087" opacity=".2" /><rect x="157" y="68" width="126" height="94" rx="10" fill="#FFFDF6" stroke="#D0DCC3" /><circle cx="176" cy="88" r="7" fill="#DFEACC" /><path d="m173 88 2 2 4-4" stroke="#73915A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><rect x="190" y="85" width="57" height="5" rx="2.5" fill="#657A57" /><rect x="171" y="106" width="90" height="4" rx="2" fill="#D9DFCF" /><rect x="171" y="116" width="66" height="4" rx="2" fill="#D9DFCF" /><rect x="171" y="136" width="42" height="12" rx="6" fill="#E5ECD9" /><rect x="178" y="141" width="28" height="3" rx="1.5" fill="#9AAE85" /><circle cx="262" cy="142" r="8" fill="#ECCDA2" /><path d="m259 142 2 2 4-4" stroke="#AD8755" strokeWidth="1.5" strokeLinecap="round" /></g>
    <path d="M300 173c-1-17 2-33 13-51" stroke="#5F7950" strokeWidth="2" strokeLinecap="round" /><path d="M302 153c-14-1-21-9-22-21 14 0 22 8 22 21ZM308 139c-2-15 6-25 18-29 4 14-3 25-18 29Z" fill="#91A77E" />
    <path d="m62 54 3 7 8 1-6 5 1 8-6-4-7 4 2-8-6-5 8-1 3-7Z" fill="#BDCCA9" />
  </svg>;
}

export function EmptyIcon({ status }: { status: Status }) {
  return <span className="relative mb-4 flex size-14 items-center justify-center rounded-2xl border border-white bg-[#e9ece2] text-[#9ba88c]">
    {status === "todo" ? <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true"><path d="M5 8h16l3 12H2L5 8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M3 16h6l2 3h4l2-3h6M9 4h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg> : status === "in_progress" ? <Circle size={25} strokeWidth={1.4} className="text-[#b7a17c]" strokeDasharray="5 4" /> : <Check size={26} strokeWidth={1.5} className="text-[#8ba17c]" />}
    <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-paper bg-[#d4dfc5]" />
  </span>;
}
