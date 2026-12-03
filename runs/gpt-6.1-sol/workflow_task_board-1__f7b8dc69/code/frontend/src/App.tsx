import { useCallback, useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, pointerWithin, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowRight, ArrowUpRight, BarChart3, Check, CheckCheck, ChevronDown, ChevronRight, Circle, Clock3, Columns3, Globe2, GripVertical, HelpCircle, LayoutGrid, Leaf, LoaderCircle, LogIn, LogOut, Menu, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, Sprout, Trash2, X } from "lucide-react";
import { ApiError, api, readToken, relativeDate, saveToken, type Priority, type Status, type Task, type TaskList } from "./api";
import { AuthDialog, BoardIllustration, DeleteDialog, EmptyIcon, GuideDialog, Logo, Modal, PriorityBadge, TaskDialog } from "./components";
import { primaryClass, statuses } from "./board";

type TaskModal = { task: Task | null; status: Status };
type Toast = { message: string; error?: boolean };

const collisionDetection: CollisionDetection = (args) => {
  const collisions = pointerWithin(args);
  const card = collisions.find((collision) => typeof collision.id === "number");
  return card ? [card] : collisions.length ? collisions : closestCorners(args);
};

function TaskContent({ task, overlay = false }: { task: Task; overlay?: boolean }) {
  return <>
    <div className="flex items-center justify-between"><PriorityBadge priority={task.priority} /><span className="text-[9px] font-medium tracking-wider text-[#a6aa9f]">FOL-{String(task.id).padStart(3, "0")}</span></div>
    <h3 className={`mt-3 break-words text-[14px] font-semibold leading-[1.55] tracking-[-.15px] ${task.status === "done" ? "text-[#77816e]" : "text-ink"}`}>{task.title}</h3>
    {task.description && <p className="mt-1.5 line-clamp-2 whitespace-pre-line break-words text-[11px] leading-[1.8] text-[#8b8e83]">{task.description}</p>}
    {overlay && <div className="mt-4 flex items-center gap-1.5 border-t border-[#f0f1eb] pt-3 text-[10px] text-muted"><Clock3 size={11} />{relativeDate(task.updated_at)}</div>}
  </>;
}

function TaskCard({ task, signedIn, disabled, onOpen, onDelete }: { task: Task; signedIn: boolean; disabled: boolean; onOpen: (task: Task) => void; onDelete: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { status: task.status }, disabled: !signedIn || disabled });
  return <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`group relative rounded-xl border border-[#e4e7dc] bg-white p-4 shadow-[0_2px_4px_#31422204] transition-[box-shadow,border-color] hover:border-[#c9d3bd] hover:shadow-[0_4px_12px_#31422208] ${isDragging ? "opacity-30" : ""}`}>
    <button onClick={() => onOpen(task)} disabled={disabled} aria-label={`${signedIn ? "Edit" : "View"} ${task.title}`} className="block w-full rounded-md text-left"><TaskContent task={task} /></button>
    <div className="mt-4 flex items-center justify-between border-t border-[#f0f1eb] pt-3">
      <span className="flex items-center gap-1.5 text-[10px] text-[#95998d]" title={`Updated ${new Date(task.updated_at).toLocaleString()}`}>{task.status === "done" ? <CheckCheck size={12} className="text-[#7a9870]" /> : <Clock3 size={11} />}{relativeDate(task.updated_at)}</span>
      {signedIn ? <div className="flex items-center gap-2"><button disabled={disabled} onClick={() => onDelete(task)} aria-label={`Delete ${task.title}`} className="rounded p-0.5 text-[#b7baaf] transition hover:text-[#bb705b] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"><Trash2 size={13} /></button><button {...attributes} {...listeners} disabled={disabled} aria-label={`Move ${task.title}`} title="Drag to move · Space and arrow keys to reorder" className="touch-none rounded p-0.5 text-[#b6baae] hover:text-green active:cursor-grabbing"><GripVertical size={14} /></button></div> : <ArrowUpRight size={13} className="text-[#b3b9aa]" />}
    </div>
  </article>;
}

function Column({ status, tasks, filtered, signedIn, disabled, loading, onCreate, onOpen, onDelete }: { status: Status; tasks: Task[]; filtered: boolean; signedIn: boolean; disabled: boolean; loading: boolean; onCreate: (status: Status) => void; onOpen: (task: Task) => void; onDelete: (task: Task) => void }) {
  const column = statuses.find((item) => item.id === status)!;
  const { setNodeRef, isOver } = useDroppable({ id: status, data: { status }, disabled: !signedIn || disabled });
  return <section ref={setNodeRef} aria-label={`${column.label} column`} className={`flex min-h-[365px] min-w-0 flex-col rounded-[14px] border p-3.5 transition-colors ${isOver ? "border-[#a7bb91] bg-[#e8efdf]" : "border-[#e7e9e1] bg-[#f0f2eb]"}`}>
    <div className="mb-5 px-1 pt-1">
      <div className="flex items-center justify-between"><div className="flex items-center gap-2.5"><span className={`flex size-6 items-center justify-center rounded-lg ${column.color}`}>{status === "done" ? <Check size={13} strokeWidth={2.4} /> : status === "in_progress" ? <Circle size={12} strokeWidth={2.4} strokeDasharray="5 3" /> : <Circle size={11} strokeWidth={2.4} />}</span><h2 className="text-[13px] font-semibold tracking-[-.1px]">{column.label}</h2><span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-[#e5e8dd] px-1 text-[10px] font-medium text-[#88907e]">{loading ? "–" : tasks.length}</span></div><button onClick={() => onCreate(status)} disabled={disabled} aria-label={`Add task to ${column.label}`} className="rounded-md p-1 text-[#99a18c] transition hover:bg-white hover:text-green"><Plus size={16} /></button></div>
      <p className="mt-2 text-[10px] tracking-[.05px] text-[#969c8e]">{column.subtitle}</p>
    </div>
    <SortableContext items={tasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
      <div className="flex flex-1 flex-col gap-3">
        {loading ? [1, 2].map((id) => <div key={id} className="h-32 animate-pulse rounded-xl bg-white/70 p-4"><div className="h-4 w-20 rounded bg-[#e9ece2]" /><div className="mt-4 h-3 w-4/5 rounded bg-[#e9ece2]" /><div className="mt-2 h-3 w-3/5 rounded bg-[#edf0e7]" /></div>) : tasks.length ? tasks.map((task) => <TaskCard key={task.id} task={task} signedIn={signedIn} disabled={disabled} onOpen={onOpen} onDelete={onDelete} />) : <div className="flex min-h-[245px] flex-1 flex-col items-center justify-center rounded-[10px] border border-dashed border-[#d9dfd0] bg-[#f8f9f5]/65 px-6 py-7 text-center">
          <EmptyIcon status={status} /><h3 className="text-xs font-medium text-[#7d8873]">{filtered ? "Nothing here just yet" : status === "todo" ? "A blank canvas" : status === "in_progress" ? "Ready when you are" : "Good things take small steps"}</h3>
          <p className="mt-2 max-w-44 text-[10px] leading-[1.9] text-[#a0a696]">{filtered ? "Try another filter to find what you’re looking for." : status === "todo" ? "Big ideas, little to-dos. Give your next step a place to land." : status === "in_progress" ? "Bring a task over when it’s time to roll up your sleeves." : "Your finished tasks will feel right at home here."}</p>
          {status === "todo" && !filtered && <button onClick={() => onCreate(status)} disabled={disabled} className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-[#d8dfcf] bg-white/75 px-3 py-2 text-[10px] font-medium text-[#7a8c6a] transition hover:border-[#a9bc93] hover:bg-white"><Plus size={12} /> Add your first task</button>}
        </div>}
      </div>
    </SortableContext>
    {tasks.length > 0 && <button onClick={() => onCreate(status)} disabled={disabled} className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#d9dfd0] py-2.5 text-[10px] text-[#919d83] transition hover:bg-white/60 hover:text-green"><Plus size={13} /> Add task</button>}
  </section>;
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [token, setToken] = useState(readToken);
  const [username, setUsername] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [taskModal, setTaskModal] = useState<TaskModal | null>(null);
  const [deleteTask, setDeleteTask] = useState<Task | null>(null);
  const [viewTask, setViewTask] = useState<Task | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<"board" | "overview">("board");
  const [priority, setPriority] = useState<Priority | "all">("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const requestVersion = useRef(0);
  const filterRef = useRef<HTMLDivElement>(null);
  const signedIn = Boolean(token && username);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const refresh = useCallback((silent = false) => {
    const version = ++requestVersion.current;
    return api<TaskList>("/tasks").then((result) => {
      if (version === requestVersion.current) { setTasks(result.items); setLoadError(""); }
    }).catch((cause) => {
      if (!silent && version === requestVersion.current) setLoadError(cause instanceof Error ? cause.message : "Could not load the board.");
    }).finally(() => { if (version === requestVersion.current) setLoading(false); });
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (taskModal || deleteTask || activeTask || saving) return;
    const interval = window.setInterval(() => { void refresh(true); }, 15000);
    const focus = () => { void refresh(true); };
    window.addEventListener("focus", focus);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", focus); };
  }, [refresh, taskModal, deleteTask, activeTask, saving]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api<{ username: string }>("/auth/me", { token }).then((user) => { if (!cancelled) setUsername(user.username); }).catch((cause) => {
      if (!cancelled && cause instanceof ApiError && cause.status === 401) { setToken(""); setUsername(""); saveToken(""); }
    });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.error ? 7000 : 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!filterOpen) return;
    const close = (event: PointerEvent) => { if (!filterRef.current?.contains(event.target as Node)) setFilterOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setFilterOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
  }, [filterOpen]);

  function authExpired() {
    saveToken(""); setToken(""); setUsername(""); setTaskModal(null); setDeleteTask(null); setAuthMode("login");
    setToast({ message: "Your session has expired. Sign in to keep going.", error: true });
  }

  function createTask(status: Status = "todo") {
    setSidebarOpen(false);
    if (!signedIn) { setAuthMode("login"); return; }
    setTaskModal({ task: null, status });
  }

  function openTask(task: Task) {
    if (signedIn) setTaskModal({ task, status: task.status });
    else setViewTask(task);
  }

  async function signOut() {
    await api("/auth/logout", { method: "POST", token }).catch(() => undefined);
    saveToken(""); setToken(""); setUsername(""); setTaskModal(null); setDeleteTask(null);
    setToast({ message: "Signed out. You can still take a look around." });
  }

  async function dragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const task = tasks.find((item) => item.id === active.id);
    if (!task) return;
    const target = tasks.find((item) => item.id === over.id);
    const status = target?.status ?? statuses.find((column) => column.id === over.id)?.id;
    if (!status) return;
    const column = tasks.filter((item) => item.status === status && item.id !== task.id);
    const position = target?.position ?? column.length + 1;
    if (status === task.status && position === task.position) return;
    setSaving(true);
    try {
      await api(`/tasks/${task.id}`, { method: "PATCH", token, body: { status, position } });
      await refresh();
      setToast({ message: status === task.status ? "A little more organized. Task reordered." : `Moving forward. Task moved to ${statuses.find((item) => item.id === status)?.label}.` });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) authExpired();
      else setToast({ message: cause instanceof Error ? cause.message : "Could not move this task.", error: true });
      await refresh(true);
    } finally { setSaving(false); }
  }

  const visibleTasks = tasks.filter((task) => (priority === "all" || task.priority === priority) && `${task.title} ${task.description}`.toLowerCase().includes(search.toLowerCase().trim()));
  const filtered = priority !== "all" || Boolean(search.trim());
  const completed = tasks.filter((task) => task.status === "done").length;
  const progress = tasks.length ? Math.round(completed / tasks.length * 100) : 0;

  function navigate(next: "board" | "overview") { setView(next); setSidebarOpen(false); }

  return <div className="min-h-dvh">
    {sidebarOpen && <button aria-label="Close navigation" onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-30 bg-ink/25 backdrop-blur-[2px] lg:hidden" />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[224px] flex-col border-r border-[#e7e9df] bg-[#fdfdf9] transition-transform xl:w-[238px] ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
      <div className="flex h-[82px] items-center justify-between px-7"><Logo /><button onClick={() => setSidebarOpen(false)} aria-label="Close navigation" className="rounded-md p-1 text-muted lg:hidden"><X size={18} /></button></div>
      <div className="mx-5 mt-4 flex items-center gap-2.5 rounded-xl border border-[#e5e8dd] bg-white px-3 py-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#eff1e7] text-xs font-semibold text-[#7c8d6a]">S<span className="ml-0.5 text-[#a1b48e]">.</span></span><div><p className="text-[11px] font-semibold">Studio workspace</p><p className="mt-0.5 flex items-center gap-1 text-[9px] text-[#929988]"><Globe2 size={9} /> Open to everyone</p></div><span className="ml-auto size-1.5 rounded-full bg-[#8ba371]" /></div>
      <p className="mb-2 mt-8 px-7 text-[9px] font-medium tracking-[1.8px] text-[#a3aa99]">WORKSPACE</p>
      <nav className="space-y-1 px-4" aria-label="Main navigation"><button onClick={() => navigate("board")} className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-[12px] transition ${view === "board" ? "bg-[#eaf0e2] font-semibold text-green" : "text-[#899080] hover:bg-[#f0f3ea]"}`}><Columns3 size={16} strokeWidth={1.7} /> My board{view === "board" && <span className="ml-auto size-1.5 rounded-full bg-[#819c67]" />}</button><button onClick={() => navigate("overview")} className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-[12px] transition ${view === "overview" ? "bg-[#eaf0e2] font-semibold text-green" : "text-[#899080] hover:bg-[#f0f3ea]"}`}><BarChart3 size={16} strokeWidth={1.7} /> Overview{view === "overview" && <span className="ml-auto size-1.5 rounded-full bg-[#819c67]" />}</button></nav>
      <div className="mx-7 mt-6 border-t border-[#edf0e5]" />
      <button onClick={() => { setGuideOpen(true); setSidebarOpen(false); }} className="mx-4 mt-3 flex items-center gap-3 rounded-lg px-3.5 py-3 text-[12px] text-[#899080] transition hover:bg-[#f0f3ea]"><Sprout size={16} strokeWidth={1.7} /> Getting started<ArrowUpRight size={12} className="ml-auto text-[#a7ae9d]" /></button>
      <div className="mt-auto px-5 pb-5 pt-12">
        <div className="relative overflow-hidden rounded-xl border border-[#e5e9db] bg-[#f1f4e9] px-4 pb-4 pt-5"><span className="absolute -right-4 -top-5 size-24 rounded-full border-[14px] border-[#e5ebd9]/65" /><span className="relative mb-3 flex size-8 items-center justify-center rounded-lg border border-[#dee5d2] bg-[#f8faf1] text-[#8a9e73]"><Leaf size={17} strokeWidth={1.5} /></span><p className="relative text-xs font-semibold text-[#637b51]">Better, together.</p><p className="relative mt-2 text-[10px] leading-[1.9] text-[#98a187]">{signedIn ? "Your ideas. Our shared space. Let’s make a little progress." : "A little space for your team’s big ideas. Make yourself at home."}</p><button onClick={() => { setSidebarOpen(false); if (signedIn) createTask(); else setAuthMode("register"); }} className="relative mt-3 flex items-center gap-2 text-[10px] font-semibold text-[#688254]">{signedIn ? "Add your next idea" : "Join the workspace"}<ArrowRight size={12} /></button></div>
        <div className="mt-5 flex items-center gap-2 px-1"><span className="size-1.5 rounded-full bg-[#afbea0]" /><p className="text-[9px] text-[#a0a793]">A little more organized.</p></div>
      </div>
    </aside>

    <div className="lg:ml-[224px] xl:ml-[238px]">
      <header className="flex h-[76px] items-center justify-between gap-3 border-b border-[#e7e9df] bg-[#fdfdf9]/80 px-5 sm:px-8 xl:px-10">
        <div className="flex items-center gap-3"><button onClick={() => setSidebarOpen(true)} aria-label="Open navigation" className="rounded-md p-1 text-muted lg:hidden"><Menu size={20} /></button><LayoutGrid size={15} className="hidden text-[#9ba48d] sm:block" /><span className="hidden text-[11px] text-[#969d8c] sm:inline">Workspace</span><ChevronRight size={12} className="hidden text-[#b3b9a8] sm:block" /><span className="text-[11px] font-medium text-[#65765a]">Studio board</span></div>
        <div className="flex items-center gap-3 sm:gap-5"><span className="hidden items-center gap-1.5 rounded-full bg-[#eff2e8] px-2.5 py-1.5 text-[9px] text-[#88967a] sm:inline-flex"><Globe2 size={11} /> Shared board</span><span className="hidden h-5 w-px bg-[#e6e9df] sm:block" />{signedIn ? <><span className="flex items-center gap-2"><span className="flex size-7 items-center justify-center rounded-full border border-white bg-[#e0e9d4] text-[10px] font-semibold text-[#72885d]">{username.slice(0, 2).toUpperCase()}</span><span className="max-w-28 truncate text-[11px] font-medium">{username}</span></span><button onClick={() => { void signOut(); }} aria-label="Sign out" className="flex items-center gap-1.5 rounded-lg py-2 text-[11px] text-muted hover:text-green"><LogOut size={14} /><span className="hidden sm:inline">Sign out</span></button></> : <button onClick={() => setAuthMode("login")} className="flex items-center gap-2 rounded-lg border border-[#dfe5d5] bg-white px-3.5 py-2 text-[11px] font-medium text-[#6b815a] transition hover:border-[#a9bb96] hover:bg-[#f6f8ef]"><LogIn size={13} /> Sign in</button>}</div>
      </header>

      <main className="mx-auto max-w-[1500px] px-5 pb-7 pt-8 sm:px-8 sm:pt-9 xl:px-10">
        <div className="flex items-start justify-between gap-4"><div><div className="mb-2.5 flex items-center gap-1.5 text-[9px] font-medium tracking-[1.8px] text-[#9aa68b]"><span className="size-1 rounded-full bg-[#9db38a]" /> A LITTLE SPACE FOR BIG IDEAS</div><h1 className="text-[30px] font-semibold leading-tight tracking-[-1.2px] sm:text-[34px]">{view === "board" ? "Studio board" : "The big picture"}<span className="text-[#b4c79e]">.</span></h1><p className="mt-2.5 text-[11px] leading-relaxed text-[#929887] sm:text-xs">{view === "board" ? "A home for ideas, a plan for what’s next. Let’s make a little progress." : "A little perspective on how far you’ve come, and what’s next."}</p></div><button onClick={() => createTask()} disabled={saving} className={`${primaryClass} mt-6 shrink-0 px-3.5 text-[11px] sm:px-4`}><Plus size={15} /> New task</button></div>

        <section className="relative mt-7 flex min-h-[157px] items-center overflow-hidden rounded-[14px] border border-[#dfe6d5] bg-[#edf2e4] px-6 py-6 sm:px-7" aria-label="Welcome to your workspace"><div className="relative z-10 max-w-[65%] sm:max-w-[70%]"><span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#d6e0ca] bg-[#f4f7eb] px-2.5 py-1 text-[8px] font-medium tracking-[.6px] text-[#849772]"><Sparkles size={10} /> LESS CHAOS, MORE CLARITY</span><h2 className="text-[18px] font-medium leading-[1.4] tracking-[-.45px] text-[#4e6740] sm:text-[21px]">Good work starts<br className="sm:hidden" /> with a clear plan.</h2><p className="mt-2 text-[10px] leading-[1.9] text-[#96a388] sm:text-[11px]">Small steps. Shared goals. A satisfying move to Done.</p></div><div className="absolute -right-12 bottom-0 top-0 w-[240px] opacity-80 sm:right-2 sm:w-[285px] sm:opacity-100 xl:right-8 xl:w-[305px]"><BoardIllustration /></div></section>

        <div className="mb-5 mt-7 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-4"><div className="inline-flex items-center gap-1 rounded-lg border border-[#e3e7da] bg-[#eef1e7] p-0.5"><button onClick={() => setView("board")} aria-label="Board view" aria-pressed={view === "board"} className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[10px] ${view === "board" ? "bg-white font-medium text-[#688153] shadow-[0_1px_3px_#40533110]" : "text-[#969f8b] hover:text-green"}`}><Columns3 size={12} /> Board</button><button onClick={() => setView("overview")} aria-label="Overview" aria-pressed={view === "overview"} className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[10px] ${view === "overview" ? "bg-white font-medium text-[#688153] shadow-[0_1px_3px_#40533110]" : "text-[#969f8b] hover:text-green"}`}><BarChart3 size={12} /> Overview</button></div><span className="hidden text-[10px] text-[#a0a795] md:inline">{loading ? "Loading your workspace…" : `${visibleTasks.length} ${visibleTasks.length === 1 ? "task" : "tasks"}${filtered ? ` of ${tasks.length}` : " on the board"}`}</span></div><div className="flex flex-1 items-center justify-end gap-2.5 sm:flex-none"><div className="relative min-w-0 flex-1 sm:w-[185px] sm:flex-none"><Search size={13} className="pointer-events-none absolute left-3 top-2.5 text-[#a4ac99]" /><input aria-label="Search tasks" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a task…" className="h-[33px] w-full rounded-lg border border-[#e2e6d9] bg-[#fdfef9] pl-8 pr-7 text-[10px] placeholder:text-[#a5ad9c] focus:border-[#a7b98f]" />{search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-2 rounded text-[#9ca68e]"><X size={13} /></button>}</div><div ref={filterRef} className="relative"><button onClick={() => setFilterOpen(!filterOpen)} aria-expanded={filterOpen} aria-haspopup="menu" className={`flex h-[33px] items-center gap-2 rounded-lg border px-3 text-[10px] transition ${priority !== "all" ? "border-[#bbcbaa] bg-[#edf2e4] text-green" : "border-[#e2e6d9] bg-[#fdfef9] text-[#919d82] hover:border-[#c4cfb7]"}`}><SlidersHorizontal size={12} />{priority === "all" ? "All priorities" : `${priority.charAt(0).toUpperCase() + priority.slice(1)} priority`}<ChevronDown size={11} /></button>{filterOpen && <div role="menu" aria-label="Filter by priority" className="absolute right-0 top-10 z-20 w-44 animate-appear rounded-xl border border-[#e3e8d9] bg-white p-1.5 shadow-lg shadow-ink/5">{(["all", "high", "medium", "low"] as const).map((item) => <button key={item} role="menuitemradio" aria-checked={priority === item} onClick={() => { setPriority(item); setFilterOpen(false); }} className="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-[11px] text-[#7e8c71] hover:bg-[#f2f5ec]">{item === "all" ? "All priorities" : `${item.charAt(0).toUpperCase() + item.slice(1)} priority`}{priority === item && <Check size={12} />}</button>)}</div>}</div></div></div>

        {loadError && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#ecd7cd] bg-[#fcf0eb] px-4 py-3 text-xs text-[#b5775f]">{loadError}<button onClick={() => { setLoading(true); void refresh(); }} className="flex shrink-0 items-center gap-1.5 font-semibold"><RefreshCw size={13} /> Retry</button></div>}

        {view === "board" ? <DndContext sensors={sensors} collisionDetection={collisionDetection} onDragStart={(event) => setActiveTask(tasks.find((task) => task.id === event.active.id) ?? null)} onDragCancel={() => setActiveTask(null)} onDragEnd={(event) => { void dragEnd(event); }}>
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3 xl:gap-5">{statuses.map((column) => <Column key={column.id} status={column.id} tasks={visibleTasks.filter((task) => task.status === column.id)} filtered={filtered} signedIn={signedIn} disabled={saving} loading={loading} onCreate={createTask} onOpen={openTask} onDelete={setDeleteTask} />)}</div>
          <DragOverlay>{activeTask && <article className="w-full rotate-[2deg] rounded-xl border border-[#b9cba7] bg-white p-4 shadow-xl shadow-ink/10"><TaskContent task={activeTask} overlay /></article>}</DragOverlay>
        </DndContext> : <section aria-label="Board overview" className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{statuses.map((column) => <div key={column.id} className="rounded-xl border border-[#e3e7d9] bg-white p-5"><div className="flex items-center justify-between"><span className="text-[11px] font-medium text-[#8c9880]">{column.label}</span><span className={`size-2 rounded-full ${column.dot}`} /></div><p className="mt-3 text-3xl font-medium tracking-tight">{visibleTasks.filter((task) => task.status === column.id).length}<span className="ml-2 text-[10px] font-normal tracking-normal text-muted">tasks</span></p><p className="mt-2 text-[10px] text-[#a2aa95]">{column.subtitle}</p></div>)}</div>
          <div className="rounded-xl border border-[#e3e7d9] bg-white p-5"><div className="flex items-center justify-between"><h2 className="text-xs font-semibold">A little progress adds up.</h2><span className="text-xs font-medium text-green">{progress}% complete</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-[#eef2e7]"><div className="h-full rounded-full bg-[#9bb282] transition-all" style={{ width: `${progress}%` }} /></div><p className="mt-3 text-[10px] text-muted">{completed} of {tasks.length} tasks in Done. {completed ? "Look how far you’ve come." : "Every journey starts with one small step."}</p></div>
          <div className="overflow-hidden rounded-xl border border-[#e3e7d9] bg-white"><div className="flex items-center gap-2 border-b border-[#edf0e6] px-5 py-4"><Clock3 size={14} className="text-[#8ba276]" /><h2 className="text-xs font-semibold">Recently updated</h2></div>{visibleTasks.length ? [...visibleTasks].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6).map((task) => <button key={task.id} onClick={() => openTask(task)} className="flex w-full items-center justify-between gap-3 border-b border-[#f0f2eb] px-5 py-4 text-left last:border-0 hover:bg-[#fafbf6]"><div className="min-w-0"><p className="truncate text-xs font-medium">{task.title}</p><p className="mt-1 text-[10px] text-muted">{statuses.find((column) => column.id === task.status)?.label} · {relativeDate(task.updated_at)}</p></div><PriorityBadge priority={task.priority} /></button>) : <div className="p-8 text-center"><Sprout size={27} className="mx-auto mb-3 text-[#a4b592]" /><p className="text-xs text-[#8c9b7c]">{filtered ? "No tasks match your filters." : "A fresh start. Your first small win is waiting."}</p><button onClick={() => createTask()} className="mt-3 text-[11px] font-medium text-green">Create a task <ArrowRight size={12} className="ml-1 inline" /></button></div>}</div>
        </section>}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-1.5 text-[9px] text-[#a5ad9a]">{saving ? <><LoaderCircle size={11} className="animate-spin" /> Saving your progress…</> : signedIn ? <><Check size={11} className="text-[#94aa7c]" /> Changes save automatically<span className="mx-1 text-[#c7cdbc]">·</span><GripVertical size={11} /> Drag to organize</> : <><Globe2 size={11} /> A shared board. Everyone’s welcome.<button onClick={() => setAuthMode("login")} className="ml-1 text-[#7c9565] underline-offset-2 hover:underline">Sign in to make a move<ArrowRight size={10} className="ml-1 inline" /></button></>}</p><button onClick={() => setGuideOpen(true)} className="flex items-center gap-1.5 rounded-md text-[9px] text-[#97a18c] hover:text-green"><HelpCircle size={12} /> How it works</button></div>

        <footer className="mt-11 flex items-center justify-between gap-3 border-t border-[#e8ecdf] pt-5"><span className="flex items-center gap-2 text-[9px] tracking-[.15px] text-[#a8b09d]"><Sprout size={14} strokeWidth={1.4} /> A bit of focus. A little more flow.</span><span className="flex items-center gap-1.5 text-[9px] text-[#b0b7a6]">Made for moving forward<ArrowRight size={10} /></span></footer>
      </main>
    </div>

    {authMode && <AuthDialog mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} onSuccess={(newToken, name) => { saveToken(newToken); setToken(newToken); setUsername(name); setAuthMode(null); setToast({ message: `Welcome${authMode === "login" ? " back" : " aboard"}, ${name}. Let’s make a little progress.` }); }} />}
    {taskModal && <TaskDialog key={taskModal.task?.id ?? `new-${taskModal.status}`} task={taskModal.task} defaultStatus={taskModal.status} token={token} onClose={() => setTaskModal(null)} onAuthExpired={authExpired} onDelete={(task) => { setTaskModal(null); setDeleteTask(task); }} onSaved={async (editing) => { setTaskModal(null); await refresh(); setToast({ message: editing ? "All the details, just right. Task updated." : "A new beginning. Task created." }); }} />}
    {deleteTask && signedIn && <DeleteDialog task={deleteTask} token={token} onClose={() => setDeleteTask(null)} onAuthExpired={authExpired} onDeleted={async () => { setDeleteTask(null); await refresh(); setToast({ message: "Task deleted. A little room for what’s next." }); }} />}
    {guideOpen && <GuideDialog onClose={() => setGuideOpen(false)} signedIn={signedIn} onStart={() => { setGuideOpen(false); if (signedIn) createTask(); else setAuthMode("register"); }} />}
    {viewTask && <Modal title="Task details" onClose={() => setViewTask(null)} wide><PriorityBadge priority={viewTask.priority} /><h2 className="mt-5 break-words text-2xl font-semibold tracking-tight">{viewTask.title}</h2><span className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-paper px-2.5 py-1.5 text-[11px] text-[#8a977a]"><Circle size={10} />{statuses.find((column) => column.id === viewTask.status)?.label}</span><p className="mt-5 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{viewTask.description || "A small step, with room for more detail."}</p><div className="mt-6 flex items-center justify-between border-t border-[#edf0e6] pt-4"><span className="flex items-center gap-1.5 text-[10px] text-muted"><Clock3 size={12} /> Updated {relativeDate(viewTask.updated_at)}</span><button onClick={() => { setViewTask(null); setAuthMode("login"); }} className="flex items-center gap-1.5 text-[11px] font-medium text-green">Sign in to edit<ArrowRight size={12} /></button></div></Modal>}
    {toast && <div role={toast.error ? "alert" : "status"} className={`fixed bottom-5 right-5 z-50 flex max-w-[calc(100vw-2.5rem)] animate-appear items-center gap-3 rounded-xl border bg-white px-4 py-3.5 text-xs shadow-lg shadow-ink/10 ${toast.error ? "border-[#ecd4c9] text-[#b77860]" : "border-[#dce6d1] text-[#738a60]"}`}><span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${toast.error ? "bg-[#faeee8]" : "bg-[#edf3e5]"}`}>{toast.error ? <X size={13} /> : <Check size={13} />}</span><p className="max-w-xs leading-relaxed">{toast.message}</p><button onClick={() => setToast(null)} aria-label="Dismiss message" className="ml-1 rounded p-1 text-muted hover:text-ink"><X size={13} /></button></div>}
  </div>;
}
