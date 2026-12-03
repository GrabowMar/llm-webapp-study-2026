import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { ApiError, api, date, readingTime, type Post } from "./api";
import { useAuth } from "./auth";
import { Avatar, ConfirmDialog, CoverArt, ErrorMessage, HeroArt, Icon, Link, navigate, inputClass, primaryButton, secondaryButton, Spinner } from "./components";

export function AuthPage({ register, location }: { register: boolean; location: string }) {
  const { user, signIn } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const params = new URLSearchParams(location.split("?")[1]);
  const requested = params.get("next") || "/";
  const prompt = params.get("prompt");
  const safeNext = /^\/(?!\/)/.test(requested) && !requested.includes("\\") ? requested : "/";
  const next = prompt && safeNext === "/write" ? `/write?prompt=${encodeURIComponent(prompt)}` : safeNext;
  const alternate = `${register ? "/signin" : "/register"}${params.size ? `?${params}` : ""}`;

  useEffect(() => {
    document.title = `${register ? "Join the community" : "Welcome back"} — Commonplace`;
  }, [register]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const credentials = JSON.stringify({ username, password });
    try {
      if (register) await api("/auth/register", { method: "POST", body: credentials });
      const response = await api<{ token: string }>("/auth/login", { method: "POST", body: credentials });
      await signIn(response.token);
      navigate(next);
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof ApiError) setFields(error.fields);
    } finally { setBusy(false); }
  }

  if (user) return <div className="mx-auto max-w-md px-6 py-24 text-center"><Avatar username={user.username} className="mx-auto h-14 w-14" /><h1 className="mt-5 font-serif text-3xl">You're right where you belong.</h1><p className="mt-4 text-sm text-muted">Signed in as {user.username}.</p><Link href={next} className={`${primaryButton} mt-6`}>Continue <Icon name="arrow" /></Link></div>;

  return <section className="mx-auto grid max-w-5xl overflow-hidden px-5 py-10 sm:px-8 sm:py-16 md:grid-cols-2">
    <div className="relative hidden flex-col justify-between overflow-hidden rounded-l-2xl bg-[#e5ebd9] p-10 md:flex"><div><p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em]"><Icon name="spark" className="h-4 w-4" />Your voice belongs here</p><h2 className="mt-8 font-serif text-[39px] leading-[1.13] tracking-[-1px]">Different minds.<br />Common ground.</h2><p className="mt-5 max-w-xs text-sm leading-7 text-[#68755b]">A place to share what moves you, discover what surprises you, and see the world a little differently.</p></div><div className="-mx-12 mt-6 h-60"><HeroArt /></div><p className="text-[10px] text-[#68755b]">No noise. No paywalls. Just good stories.</p></div>
    <div className="rounded-2xl border border-line bg-[#fdfdf9] p-7 sm:p-10 md:rounded-l-none"><Link href="/" className="mb-10 inline-flex items-center gap-2 text-xs text-muted hover:text-ink"><Icon name="back" className="h-4 w-4" />Back to discover</Link><p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#819564]">{register ? "A fresh beginning" : "Pull up a chair"}</p><h1 className="mt-3 font-serif text-[34px] tracking-[-.8px]">{register ? "Make yourself at home." : "Good to see you again."}</h1><p className="mt-3 text-xs leading-6 text-muted">{register ? "Join our community of readers, thinkers, and storytellers." : "Sign in to keep sharing your corner of the world."}</p>
      <form onSubmit={submit} noValidate className="mt-7 space-y-5"><ErrorMessage message={error} /><div><label htmlFor="username" className="mb-2 block text-xs font-semibold">Username</label><input id="username" name="username" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} placeholder="Your name around here" autoFocus aria-invalid={!!fields.username} aria-describedby={fields.username ? "username-error" : "username-help"} />{fields.username ? <p id="username-error" className="mt-2 text-xs text-red-700">{fields.username}</p> : register && <p id="username-help" className="mt-2 text-[10px] leading-5 text-muted">Letters, numbers, dots, underscores and hyphens. Up to 40 characters.</p>}</div><div><label htmlFor="password" className="mb-2 block text-xs font-semibold">Password</label><div className="relative"><input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} pr-12`} placeholder={register ? "Make it a good one" : "Your password"} aria-invalid={!!fields.password} aria-describedby={fields.password ? "password-error" : undefined} /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)} className="absolute top-3.5 right-4 text-muted hover:text-ink"><Icon name="eye" className="h-4 w-4" /></button></div>{fields.password && <p id="password-error" className="mt-2 text-xs text-red-700">{fields.password}</p>}</div><button type="submit" className={`${primaryButton} mt-2 w-full`} disabled={busy}>{busy ? "One moment…" : register ? "Join the community" : "Sign in"}<Icon name="arrow" className="h-4 w-4" /></button></form><p className="mt-6 text-center text-xs text-muted">{register ? "Already part of the community?" : "New around here?"} <Link href={alternate} className="font-semibold text-ink underline underline-offset-4">{register ? "Sign in" : "Make an account"}</Link></p><div className="mt-8 border-t border-line pt-5 text-center text-[10px] leading-5 text-muted">A little respect goes a long way.<br />Be curious. Be thoughtful. Be yourself.</div>
    </div>
  </section>;
}

export function Editor({ id, notify }: { id?: number; notify: (message: string) => void }) {
  const { user, loading: authLoading } = useAuth();
  const prompt = new URLSearchParams(window.location.search).get("prompt") || "";
  const [title, setTitle] = useState(id ? "" : prompt);
  const [content, setContent] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState(JSON.stringify({ title: id ? "" : prompt, content: "", tags: [] }));
  const [cancel, setCancel] = useState(false);
  const [preview, setPreview] = useState(false);
  const dirty = JSON.stringify({ title, content, tags }) !== original || !!tagInput.trim();

  useEffect(() => { document.title = `${id ? "Edit your story" : "Write a story"} — Commonplace`; }, [id]);
  useEffect(() => {
    if (!id || !user) return;
    const controller = new AbortController();
    api<Post>(`/posts/${id}`, { signal: controller.signal }).then((post) => {
      if (post.author !== user.username) throw new Error("This is someone else's story. Only its author can edit it.");
      setTitle(post.title);
      setContent(post.content);
      setTags(post.tags);
      setOriginal(JSON.stringify({ title: post.title, content: post.content, tags: post.tags }));
    }).catch((error: Error) => { if (error.name !== "AbortError") setLoadError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, user]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function pendingTags() {
    return Array.from(new Set([...tags, ...tagInput.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean)]));
  }
  function addTags() {
    setTags(pendingTags());
    setTagInput("");
  }
  function tagKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTags(); }
    if (event.key === "Backspace" && !tagInput) setTags(tags.slice(0, -1));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const allTags = pendingTags();
    setTags(allTags);
    setTagInput("");
    try {
      const post = await api<Post>(id ? `/posts/${id}` : "/posts", { method: id ? "PUT" : "POST", body: JSON.stringify({ title, content, tags: allTags }) });
      setOriginal(JSON.stringify({ title, content, tags: allTags }));
      notify(id ? "Your story has been updated." : "Your story is out in the world.");
      navigate(`/posts/${post.id}`);
    } catch (error) {
      setError((error as Error).message);
      if (error instanceof ApiError) setFields(error.fields);
    } finally { setBusy(false); }
  }

  if (authLoading) return <Spinner />;
  if (!user) return <section className="mx-auto max-w-xl px-6 py-20 text-center"><Icon name="pen" className="mx-auto h-10 w-10 text-[#819564]" /><h1 className="mt-6 font-serif text-4xl">A story only you can tell.</h1><p className="mt-4 text-sm leading-7 text-muted">Sign in to write, publish, and share your perspective with the community.</p><Link href={`/signin?next=${encodeURIComponent(id ? `/posts/${id}/edit` : `/write${prompt ? `?prompt=${encodeURIComponent(prompt)}` : ""}`)}`} className={`${primaryButton} mt-7`}>Sign in to write <Icon name="arrow" /></Link></section>;
  if (loading) return <Spinner />;
  if (loadError) return <div className="mx-auto max-w-xl px-6 py-16"><ErrorMessage message={loadError} /><Link href="/" className={`${secondaryButton} mt-6`}>Back to discover</Link></div>;

  return <section className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-12"><button onClick={() => dirty ? setCancel(true) : navigate(id ? `/posts/${id}` : "/")} className="mb-8 inline-flex items-center gap-2 text-xs text-muted hover:text-ink"><Icon name="back" className="h-4 w-4" />{id ? "Back to your story" : "Back to discover"}</button><div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#819564]">Your corner of the world</p><h1 className="mt-3 font-serif text-[39px] tracking-[-1px]">{id ? "Give it another thought." : "Let your story unfold."}</h1><p className="mt-3 text-xs text-muted">It doesn't have to be perfect. It just has to be yours.</p></div><div className="flex items-center gap-2 text-xs"><Avatar username={user.username} /><span>Writing as <strong className="font-semibold">{user.username}</strong></span></div></div>
    <form onSubmit={submit} noValidate className="grid items-start gap-6 lg:grid-cols-[1fr_240px]">
      <div className="space-y-6 rounded-xl border border-line bg-[#fdfdf9] p-6 sm:p-8"><ErrorMessage message={error} /><div><div className="mb-3 flex items-center justify-between"><label htmlFor="story-title" className="text-xs font-semibold">Story title</label><span className={`text-[10px] ${title.length > 200 ? "text-red-700" : "text-muted"}`}>{title.length}/200</span></div><input id="story-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give your story a name…" className={`${inputClass} font-serif text-[24px]`} aria-invalid={!!fields.title} aria-describedby={fields.title ? "title-error" : undefined} />{fields.title && <p id="title-error" className="mt-2 text-xs text-red-700">{fields.title}</p>}</div><div><div className="mb-3 flex items-center justify-between"><label htmlFor="story-content" className="text-xs font-semibold">Your story</label><button type="button" onClick={() => setPreview(!preview)} className="flex items-center gap-1.5 text-[10px] text-muted hover:text-ink"><Icon name={preview ? "pen" : "eye"} className="h-3.5 w-3.5" />{preview ? "Keep writing" : "Preview"}</button></div>{preview ? <div className="min-h-80 rounded-lg border border-line bg-paper p-5"><h2 className="mb-6 break-words font-serif text-3xl">{title || "Your story title"}</h2><div className="whitespace-pre-wrap break-words font-serif text-base leading-8">{content || "Your story will appear here as you write."}</div></div> : <textarea id="story-content" value={content} onChange={(event) => setContent(event.target.value)} rows={15} placeholder="Start with a thought, a moment, a question. See where it takes you…" className={`${inputClass} min-h-80 resize-y text-sm leading-7`} aria-invalid={!!fields.content} aria-describedby={fields.content ? "content-error" : "content-help"} />}{fields.content && <p id="content-error" className="mt-2 text-xs text-red-700">{fields.content}</p>}<div id="content-help" className="mt-3 flex justify-between gap-4 text-[10px] text-muted"><span>Plain text. Your paragraphs stay just as you write them.</span><span className="shrink-0">{content.trim() ? content.trim().split(/\s+/).length : 0} words · {readingTime(content)} min read</span></div></div><div><label htmlFor="story-tags" className="mb-3 block text-xs font-semibold">Tags <span className="ml-1 font-normal text-muted">(optional)</span></label><div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-3 focus-within:border-ink">{tags.map((tag) => <span key={tag} className="flex max-w-full items-center gap-1 rounded-full bg-[#edf0e6] py-1 pr-1 pl-2.5 text-xs"><span className="truncate">#{tag}</span><button type="button" aria-label={`Remove tag ${tag}`} onClick={() => setTags(tags.filter((value) => value !== tag))} className="rounded-full p-1 hover:bg-line"><Icon name="close" className="h-3 w-3" /></button></span>)}<input id="story-tags" value={tagInput} onChange={(event) => setTagInput(event.target.value)} onKeyDown={tagKey} onBlur={addTags} placeholder={tags.length ? "Add another…" : "life, design, things that inspire you…"} className="min-w-36 flex-1 bg-transparent py-1 text-xs outline-none focus-visible:outline-none" aria-invalid={!!fields.tags} aria-describedby={fields.tags ? "tags-error" : "tags-help"} /></div>{fields.tags ? <p id="tags-error" className="mt-2 text-xs text-red-700">{fields.tags}</p> : <p id="tags-help" className="mt-2 text-[10px] text-muted">Press Enter or use commas to add tags. Up to 20 tags, 40 characters each.</p>}</div></div>
      <aside className="space-y-5"><div className="rounded-xl border border-line bg-[#eaf0dd] p-6"><Icon name="spark" className="h-6 w-6 text-[#72865c]" /><h2 className="mt-4 font-serif text-[23px]">Ready when you are.</h2><p className="mt-3 text-xs leading-6 text-[#68755b]">{id ? "Your changes will replace the current story. Its original publication date stays the same." : "Once published, your story is open to everyone. You can always come back to edit it."}</p><button type="submit" disabled={busy} className={`${primaryButton} mt-6 w-full`}>{busy ? "Publishing…" : id ? "Save changes" : "Publish story"}<Icon name="arrow-up" className="h-4 w-4" /></button><button type="button" disabled={busy} onClick={() => dirty ? setCancel(true) : navigate(id ? `/posts/${id}` : "/")} className="mt-3 w-full py-2 text-xs text-muted hover:text-ink">Cancel</button></div><div className="px-3"><p className="text-[10px] font-semibold uppercase tracking-wider">A little writing wisdom</p><p className="mt-3 font-serif text-base italic leading-7 text-muted">“You don't have to see the whole staircase. Just take the first step.”</p><p className="mt-3 text-[10px] text-muted">Start small. Keep going. Be yourself.</p></div></aside>
    </form>
    {cancel && <ConfirmDialog title="Leave your story behind?" confirmLabel="Discard changes" busy={false} onClose={() => setCancel(false)} onConfirm={() => navigate(id ? `/posts/${id}` : "/")}><p>Your unpublished changes will be lost. Stay a little longer to keep writing.</p></ConfirmDialog>}
  </section>;
}

export function PostPage({ id, notify }: { id: number; notify: (message: string) => void }) {
  const { user } = useAuth();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState<"delete" | "toggle" | null>(null);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<Post>(`/posts/${id}`, { signal: controller.signal }).then((post) => { setPost(post); document.title = `${post.title} — Commonplace`; }).catch((error: Error) => { if (error.name !== "AbortError") setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, user]);

  async function doAction() {
    setBusy(true);
    setActionError("");
    try {
      if (action === "delete") {
        await api(`/posts/${id}`, { method: "DELETE" });
        notify("Your story has been deleted.");
        navigate("/");
      } else {
        const updated = await api<Post>(`/admin/posts/${id}/toggle`, { method: "POST" });
        setPost(updated);
        notify(updated.taken_down ? "Story taken down." : "Story restored.");
        setAction(null);
      }
    } catch (error) { setActionError((error as Error).message); }
    finally { setBusy(false); }
  }

  if (loading) return <Spinner />;
  if (error || !post) return <section className="mx-auto max-w-xl px-6 py-20 text-center"><Icon name="book" className="mx-auto h-10 w-10 text-[#819564]" /><h1 className="mt-6 font-serif text-4xl">This page is a quiet one.</h1><p className="mt-4 text-sm leading-7 text-muted">{error || "This story couldn't be found."}</p><Link href="/" className={`${primaryButton} mt-7`}>Find another story <Icon name="arrow" /></Link></section>;
  const own = user?.username === post.author;

  return <article className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-12"><div className="mb-8 flex flex-wrap items-center justify-between gap-3"><Link href="/" className="inline-flex items-center gap-2 text-xs text-muted hover:text-ink"><Icon name="back" className="h-4 w-4" />All stories</Link><div className="flex flex-wrap gap-2">{own && <><Link href={`/posts/${id}/edit`} className={secondaryButton}><Icon name="pen" className="h-3.5 w-3.5" />Edit story</Link><button className={`${secondaryButton} text-red-700`} onClick={() => { setAction("delete"); setActionError(""); }}><Icon name="trash" className="h-3.5 w-3.5" />Delete</button></>}{user?.is_admin && <button className={`${secondaryButton} ${post.taken_down ? "text-ink" : "text-red-700"}`} onClick={() => { setAction("toggle"); setActionError(""); }}>{post.taken_down ? "Restore story" : "Take down story"}</button>}</div></div>
    {post.taken_down && <div role="status" className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">This story has been taken down. Only you, the admin, can see it.</div>}
    <div className="mx-auto max-w-3xl"><div className="mb-5 flex flex-wrap gap-2">{post.tags.map((tag) => <Link key={tag} href={`/?tag=${encodeURIComponent(tag)}`} className="rounded-full bg-[#e7ecd9] px-3 py-1.5 text-[10px] font-medium text-[#68785b] hover:bg-lime">#{tag}</Link>)}</div><h1 className="break-words font-serif text-[39px] leading-[1.15] tracking-[-1px] sm:text-[51px]">{post.title}</h1><div className="mt-7 flex items-center justify-between gap-4 border-b border-line pb-7"><Link href={`/?author=${encodeURIComponent(post.author)}`} className="flex min-w-0 items-center gap-3"><Avatar username={post.author} className="h-10 w-10" /><div className="min-w-0"><p className="truncate text-xs font-semibold">{post.author}</p><p className="mt-1.5 text-[10px] text-muted"><time dateTime={post.created_at}>{date(post.created_at)}</time><span className="mx-2">·</span>{readingTime(post.content)} min read</p></div></Link><button className="flex shrink-0 items-center gap-2 text-[11px] text-muted hover:text-ink" onClick={async () => { try { await navigator.clipboard.writeText(window.location.href); notify("Story link copied."); } catch { notify("Copy the link from your address bar to share."); } }}><Icon name="arrow-up" className="h-4 w-4" />Share story</button></div><CoverArt variant={post.id % 4} className="mt-8 h-52 rounded-xl sm:h-72" /><div className="mt-9 whitespace-pre-wrap break-words font-serif text-[17px] leading-[1.95] text-[#35483d] sm:text-lg">{post.content}</div>{post.updated_at !== post.created_at && <p className="mt-7 text-[10px] italic text-muted">Last updated <time dateTime={post.updated_at}>{date(post.updated_at)}</time></p>}<div className="mt-12 flex items-center gap-4 border-y border-line py-7"><Avatar username={post.author} className="h-12 w-12" /><div><p className="text-[9px] uppercase tracking-widest text-muted">A perspective from</p><Link href={`/?author=${encodeURIComponent(post.author)}`} className="mt-1 block font-serif text-xl">{post.author} <span className="ml-2 inline-block text-muted">↗</span></Link></div><span className="ml-auto hidden text-xs italic text-muted sm:block">Every voice adds something.</span></div><div className="mt-8 text-center"><Link href="/" className={secondaryButton}>A little more to discover <Icon name="arrow" className="h-4 w-4" /></Link></div></div>
    {action && <ConfirmDialog title={action === "delete" ? "Delete this story?" : post.taken_down ? "Restore this story?" : "Take this story down?"} confirmLabel={action === "delete" ? "Delete story" : post.taken_down ? "Restore story" : "Take down story"} busy={busy} onClose={() => setAction(null)} onConfirm={doAction}><p>{action === "delete" ? "This will permanently delete your story. It can't be undone." : post.taken_down ? "This story will be visible to everyone again." : "Readers will no longer be able to see this story. You can restore it later."}</p><div className="mt-3"><ErrorMessage message={actionError} /></div></ConfirmDialog>}
  </article>;
}

export function About() {
  const { user } = useAuth();
  useEffect(() => { document.title = "Our story — Commonplace"; }, []);
  return <section className="mx-auto max-w-5xl px-5 py-14 sm:px-8"><div className="grid items-center gap-8 md:grid-cols-2"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#819564]">The story behind the stories</p><h1 className="mt-5 font-serif text-[48px] leading-[1.12] tracking-[-1.5px]">Not so ordinary.<br />Just <span className="italic text-[#6f865e]">common ground.</span></h1><p className="mt-6 text-sm leading-7 text-muted">Commonplace began with a simple idea: the world gets a little more interesting when we share how we see it.</p><p className="mt-4 text-sm leading-7 text-muted">We're a multi-author journal for everyday discoveries and unexpected perspectives. A place where a first-time writer belongs just as much as a lifelong storyteller.</p></div><div className="h-80"><HeroArt /></div></div><div className="mt-12 grid gap-8 border-y border-line py-10 sm:grid-cols-3">{[{ icon: "eye" as const, title: "Stay curious.", text: "Find a new perspective. Follow an unfamiliar thought. There's always more to discover." }, { icon: "pen" as const, title: "Share your world.", text: "Your small observations might be someone else's big inspiration. Every voice has a place here." }, { icon: "book" as const, title: "Make room for others.", text: "Read generously. Write thoughtfully. Our best stories begin with a little mutual respect." }].map((item) => <div key={item.title}><Icon name={item.icon} className="h-6 w-6 text-[#7b8d65]" /><h2 className="mt-4 font-serif text-2xl">{item.title}</h2><p className="mt-3 text-xs leading-7 text-muted">{item.text}</p></div>)}</div><div className="py-12 text-center"><h2 className="font-serif text-3xl">Pull up a chair. There's room for you.</h2><p className="mt-4 text-sm text-muted">Free to read, free to write, and better with you here.</p><Link href={user ? "/write" : "/register"} className={`${primaryButton} mt-7`}>{user ? "Write your next story" : "Join the community"}<Icon name="arrow" className="h-4 w-4" /></Link></div></section>;
}
