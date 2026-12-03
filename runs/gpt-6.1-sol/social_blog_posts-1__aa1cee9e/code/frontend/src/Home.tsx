import { useEffect, useState, type FormEvent } from "react";
import { api, date, readingTime, type Filters, type Post, type PostList } from "./api";
import { useAuth } from "./auth";
import { Avatar, ConfirmDialog, CoverArt, ErrorMessage, HeroArt, Icon, Link, navigate, primaryButton, secondaryButton, Spinner } from "./components";

const topics = ["Life & living", "Design", "Culture", "Technology", "Creativity"];
const topicTags = ["life", "design", "culture", "technology", "creativity"];

export function Home({ location, notify }: { location: string; notify: (message: string) => void }) {
  const { user } = useAuth();
  const params = new URLSearchParams(location.split("?")[1]);
  const q = params.get("q") || "";
  const tag = params.get("tag") || "";
  const author = params.get("author") || "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const hidden = params.get("view") === "hidden" && !!user?.is_admin;
  const [search, setSearch] = useState(q);
  const [result, setResult] = useState<PostList | null>(null);
  const [filters, setFilters] = useState<Filters>({ tags: [], authors: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [moderating, setModerating] = useState<Post | null>(null);
  const [busy, setBusy] = useState(false);
  const [moderationError, setModerationError] = useState("");
  const activeFilters = !!(q || tag || author);
  const writeLink = user ? "/write" : "/signin?next=%2Fwrite";

  useEffect(() => { document.title = "Commonplace — Ideas worth sharing"; }, []);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ q, tag, author, page: String(page), page_size: "6" });
    setLoading(true);
    setError("");
    api<PostList>(`${hidden ? "/admin/posts" : "/posts"}?${query}`, { signal: controller.signal }).then(setResult).catch((error: Error) => { if (error.name !== "AbortError") setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    api<Filters>("/filters", { signal: controller.signal }).then(setFilters).catch(() => {});
    return () => controller.abort();
  }, [q, tag, author, page, hidden, revision, user]);

  function updateFilters(values: Record<string, string>) {
    const next = new URLSearchParams(location.split("?")[1]);
    next.delete("page");
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    navigate(next.size ? `/?${next}` : "/", false);
  }

  function searchPosts(event: FormEvent) {
    event.preventDefault();
    updateFilters({ q: search.trim() });
  }

  async function togglePost() {
    if (!moderating) return;
    setBusy(true);
    setModerationError("");
    try {
      const post = await api<Post>(`/admin/posts/${moderating.id}/toggle`, { method: "POST" });
      notify(post.taken_down ? "Story taken down." : "Story restored.");
      setModerating(null);
      setRevision((value) => value + 1);
    } catch (error) { setModerationError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
    <section className="relative grid items-center gap-5 py-12 sm:py-14 lg:grid-cols-[1.1fr_1fr] lg:py-12">
      <div className="relative z-10">
        <p className="mb-5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em]"><span className="h-1.5 w-1.5 rounded-full bg-[#7a925e]" />A home for curious minds</p>
        <h1 className="font-serif text-[44px] leading-[1.09] tracking-[-1.9px] sm:text-[59px] lg:text-[62px]">A little curiosity.<br />A lot of <span className="italic text-[#6f865e]">possibility.</span></h1>
        <p className="mt-6 max-w-md text-[14px] leading-[1.8] text-muted sm:text-[15px]">Fresh perspectives, everyday discoveries, and stories<br className="hidden xl:block" /> that stay with you. From people just like you.</p>
        <div className="mt-7 flex flex-wrap items-center gap-5"><button className={primaryButton} onClick={() => document.getElementById("stories")?.scrollIntoView({ behavior: "smooth", block: "start" })}>Find your next read <Icon name="arrow" className="h-4 w-4" /></button><Link href={writeLink} className="group inline-flex items-center gap-2 text-sm font-medium">Share a story <Icon name="arrow-up" className="h-4 w-4 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></Link></div>
        <div className="mt-7 flex items-center gap-2 text-[11px] text-muted"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e7ecd9]"><Icon name="check" className="h-3 w-3 text-[#6f865e]" /></span>Free to read. Open to everyone. Always.</div>
      </div>
      <div className="relative hidden h-[340px] sm:block lg:h-[350px]"><HeroArt /><div className="absolute right-5 bottom-3 -rotate-5 rounded-md border border-line bg-[#fcfcf7] px-4 py-2 font-serif text-[13px] italic text-[#738065]">Good ideas grow here.</div></div>
    </section>

    <div className="flex items-center gap-3 overflow-x-auto border-y border-line py-4 text-xs sm:gap-5">
      <span className="mr-1 hidden shrink-0 text-[10px] font-semibold uppercase tracking-[.12em] text-muted sm:inline">Explore a little</span>
      <button onClick={() => updateFilters({ tag: "", q: "", author: "", view: "" })} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 transition ${!tag && !hidden ? "bg-ink text-white" : "hover:bg-line/60"}`}><Icon name="grid" className="h-3.5 w-3.5" />All stories</button>
      {topics.map((topic, index) => <button key={topic} onClick={() => updateFilters({ tag: tag === topicTags[index] ? "" : topicTags[index], view: "" })} className={`shrink-0 rounded-full px-3 py-2 transition ${tag === topicTags[index] ? "bg-ink text-white" : "text-muted hover:bg-line/60 hover:text-ink"}`}>{topic}</button>)}
      <Icon name="spark" className="ml-auto hidden h-4 w-4 shrink-0 text-[#87956d] xl:block" />
    </div>

    <section id="stories" className="scroll-mt-6 pt-9">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-muted">The community journal</p><h2 className="font-serif text-[31px] tracking-[-.8px]">{hidden ? "Taken-down stories" : activeFilters ? "A little more specific" : "The latest stories"}<span className="ml-2 font-sans text-xs font-normal tracking-normal text-muted">{result && !loading ? `(${result.total})` : ""}</span></h2></div><span className="flex items-center gap-1.5 pb-1 text-[11px] text-muted"><Icon name="chevron" className="h-3 w-3" />Newest first</span></div>
      <div className="mb-6 flex flex-col gap-3 md:flex-row">
        <form onSubmit={searchPosts} role="search" className="flex flex-1 items-center rounded-lg border border-line bg-white/70 focus-within:border-ink"><Icon name="search" className="ml-4 h-4 w-4 shrink-0 text-muted" /><input aria-label="Search stories" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search for a story, an idea, a little inspiration…" className="min-w-0 flex-1 bg-transparent px-3 py-3.5 text-xs outline-none placeholder:text-muted/80 focus-visible:outline-none" /><button type="submit" aria-label="Search" className="mr-2 rounded-md px-2 py-2 text-xs text-muted hover:bg-line/60"><Icon name="arrow" className="h-4 w-4" /></button></form>
        <div className="flex gap-3"><div className="relative flex-1 md:w-38"><Icon name="tag" className="pointer-events-none absolute top-4 left-3 h-3.5 w-3.5 text-muted" /><select aria-label="Filter by tag" value={tag} onChange={(event) => updateFilters({ tag: event.target.value })} className="h-full w-full appearance-none rounded-lg border border-line bg-white/70 py-3.5 pr-8 pl-9 text-xs"><option value="">All tags</option>{Array.from(new Set([...filters.tags, ...topicTags, ...(tag ? [tag] : [])])).sort().map((value) => <option key={value} value={value}>{value}</option>)}</select><Icon name="chevron" className="pointer-events-none absolute top-4 right-3 h-3.5 w-3.5" /></div>
        <div className="relative flex-1 md:w-38"><select aria-label="Filter by author" value={author} onChange={(event) => updateFilters({ author: event.target.value })} className="h-full w-full appearance-none rounded-lg border border-line bg-white/70 py-3.5 pr-8 pl-4 text-xs"><option value="">All authors</option>{Array.from(new Set([...filters.authors, ...(author ? [author] : [])])).map((value) => <option key={value} value={value}>{value}</option>)}</select><Icon name="chevron" className="pointer-events-none absolute top-4 right-3 h-3.5 w-3.5" /></div></div>
      </div>
      {user?.is_admin && <div className="mb-5 flex gap-4 text-xs"><button onClick={() => updateFilters({ view: "" })} className={!hidden ? "font-semibold underline underline-offset-4" : "text-muted"}>Published stories</button><button onClick={() => updateFilters({ view: "hidden" })} className={hidden ? "font-semibold underline underline-offset-4" : "text-muted"}>Taken down</button></div>}
      {activeFilters && <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted"><span>Showing {q && `“${q}”`}{tag && ` · #${tag}`}{author && ` · by ${author}`}</span><button onClick={() => updateFilters({ q: "", tag: "", author: "" })} className="flex items-center gap-1 rounded-full border border-line px-2 py-1 text-ink hover:bg-line">Clear filters <Icon name="close" className="h-3 w-3" /></button></div>}

      {loading ? <Spinner /> : error ? <div className="py-7"><ErrorMessage message={error} /><button className={`${secondaryButton} mt-4`} onClick={() => setRevision((value) => value + 1)}>Try again</button></div> : result?.items.length ? <>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{result.items.map((post) => <article key={post.id} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-[#fdfdf9] transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-ink/5"><Link href={`/posts/${post.id}`} aria-label={`Read ${post.title}`}><CoverArt variant={post.id % 4} className="h-44" label={post.tags[0] || "Perspectives"} /></Link><div className="flex flex-1 flex-col p-5"><div className="mb-3 flex items-center gap-2 text-[10px] text-muted"><span>{date(post.created_at)}</span><span>·</span><span>{readingTime(post.content)} min read</span>{post.taken_down && <span className="ml-auto text-red-700">Taken down</span>}</div><Link href={`/posts/${post.id}`}><h3 className="line-clamp-2 break-words font-serif text-[23px] leading-[1.25] tracking-[-.4px] group-hover:text-[#6f865e]">{post.title}</h3></Link><p className="mt-3 line-clamp-3 break-words text-xs leading-[1.8] text-muted">{post.excerpt}</p><div className="mt-4 flex flex-wrap gap-1.5">{post.tags.map((value) => <button key={value} onClick={() => updateFilters({ tag: value })} className="rounded-full bg-[#edf0e6] px-2.5 py-1 text-[9px] text-[#67745d] hover:bg-lime">#{value}</button>)}</div><div className="mt-auto flex items-center justify-between pt-5"><button className="flex min-w-0 items-center gap-2 text-[11px] hover:underline" onClick={() => updateFilters({ author: post.author })}><Avatar username={post.author} /><span className="truncate">{post.author}</span></button><Link href={`/posts/${post.id}`} aria-label={`Read ${post.title}`} className="flex h-8 w-8 items-center justify-center rounded-full border border-line transition group-hover:border-ink group-hover:bg-ink group-hover:text-paper"><Icon name="arrow-up" className="h-4 w-4" /></Link></div>{user?.is_admin && <button onClick={() => { setModerating(post); setModerationError(""); }} className="mt-4 border-t border-line pt-3 text-left text-xs text-red-700 hover:underline">{post.taken_down ? "Restore story" : "Take down story"}</button>}</div></article>)}</div>
        <div className="mt-8 flex items-center justify-between border-t border-line pt-5 text-xs text-muted"><span>Showing {(page - 1) * 6 + 1}–{Math.min(page * 6, result.total)} of {result.total} stories</span><div className="flex items-center gap-3"><button className={secondaryButton} disabled={page <= 1} onClick={() => updateFilters({ page: String(page - 1) })}><Icon name="back" className="h-3 w-3" /><span className="hidden sm:inline">Previous</span></button><span>{page} / {Math.ceil(result.total / 6)}</span><button className={secondaryButton} disabled={page * 6 >= result.total} onClick={() => updateFilters({ page: String(page + 1) })}><span className="hidden sm:inline">Next</span><Icon name="arrow" className="h-3 w-3" /></button></div></div>
      </> : <div className="grid gap-5 lg:grid-cols-[1fr_310px]">
        <div className="flex min-h-[270px] flex-col items-center justify-center rounded-xl border border-line bg-[#fdfdf9] px-6 py-9 text-center"><div className="relative mb-5 flex h-16 w-16 -rotate-6 items-center justify-center rounded-2xl border border-[#d8e1c7] bg-[#eaf0dd]"><Icon name={activeFilters ? "search" : "book"} className="h-8 w-8" /><span className="absolute -top-2 -right-2 text-[#819564]"><Icon name="spark" className="h-4 w-4" /></span></div><h3 className="font-serif text-[28px] tracking-[-.6px]">{hidden ? "Nothing to moderate." : activeFilters ? "A new direction, perhaps?" : page > 1 ? "You've reached the last page." : "Every story starts somewhere."}</h3><p className="mt-3 max-w-sm text-xs leading-6 text-muted">{hidden ? "Taken-down stories will appear here. You can restore them at any time." : activeFilters ? "No stories match just yet. Try a different search or explore all the stories." : page > 1 ? "Head back to the beginning for the latest from the community." : "Our journal is a fresh page, waiting for its first voice. Yours could be the one that starts it all."}</p><button className="mt-5 inline-flex items-center gap-2 text-xs font-semibold hover:underline" onClick={() => activeFilters || page > 1 ? updateFilters({ q: "", tag: "", author: "", page: "" }) : navigate(writeLink)}>{activeFilters || page > 1 ? "Explore all stories" : "Write the first story"}<Icon name="arrow" className="h-4 w-4" /></button></div>
        <div className="relative flex flex-col overflow-hidden rounded-xl bg-ink p-7 text-paper"><Icon name="spark" className="absolute -right-4 -bottom-5 h-36 w-36 rotate-12 text-[#355548]" /><p className="relative text-[9px] font-semibold uppercase tracking-[.2em] text-lime">Your next chapter</p><h3 className="relative mt-5 font-serif text-[31px] leading-[1.15] tracking-[-.5px]">Something on<br />your mind?</h3><p className="relative mt-4 max-w-55 text-xs leading-6 text-paper/65">A small observation. A big idea.<br />A story only you can tell.</p><Link href={writeLink} className="relative mt-6 flex w-fit items-center gap-3 rounded-lg bg-lime px-4 py-2.5 text-xs font-semibold text-ink hover:bg-[#e6f5b8]">Make it a story <Icon name="pen" className="h-3.5 w-3.5" /></Link></div>
      </div>}
    </section>

    <section className="mt-12 border-t border-line pt-8"><div className="mb-5 flex items-center justify-between"><h2 className="font-serif text-[25px] tracking-[-.5px]">A few places to begin</h2><span className="text-[10px] text-muted">A little inspiration for your next story</span></div><div className="grid gap-4 sm:grid-cols-3">{[{ title: "Find wonder in the ordinary.", tag: "Life & living", prompt: "The beauty of an ordinary day", variant: 0 }, { title: "Follow a fresh perspective.", tag: "Design & creativity", prompt: "A different way of seeing", variant: 1 }, { title: "Make room for a big idea.", tag: "Ideas & discoveries", prompt: "An idea worth exploring", variant: 2 }].map((item) => <Link key={item.title} href={`${writeLink}${user ? `?prompt=${encodeURIComponent(item.prompt)}` : `&prompt=${encodeURIComponent(item.prompt)}`}`} className="group relative flex items-center gap-4 overflow-hidden rounded-lg border border-line bg-white/40 pr-4 transition hover:border-[#a6b294]"><CoverArt variant={item.variant} className="h-23 w-25 shrink-0" /><div className="flex-1"><p className="mb-1.5 text-[8px] font-semibold uppercase tracking-[.1em] text-muted">{item.tag}</p><h3 className="font-serif text-[16px] leading-5">{item.title}</h3></div><Icon name="arrow-up" className="h-4 w-4 shrink-0 transition group-hover:-translate-y-0.5" /></Link>)}</div></section>

    {moderating && <ConfirmDialog title={moderating.taken_down ? "Restore this story?" : "Take this story down?"} confirmLabel={moderating.taken_down ? "Restore story" : "Take down story"} busy={busy} onConfirm={togglePost} onClose={() => setModerating(null)}><p>“{moderating.title}” {moderating.taken_down ? "will be visible to everyone again." : "will be hidden from readers. You can restore it later."}</p><div className="mt-3"><ErrorMessage message={moderationError} /></div></ConfirmDialog>}
  </div>;
}
