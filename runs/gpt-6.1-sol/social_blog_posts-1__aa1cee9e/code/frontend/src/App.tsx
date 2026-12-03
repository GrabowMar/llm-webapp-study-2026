import { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./auth";
import { Avatar, Icon, Link, navigate, primaryButton } from "./components";
import { Home } from "./Home";
import { AuthPage, Editor, PostPage, About } from "./pages";

function Shell() {
  const [location, setLocation] = useState(window.location.pathname + window.location.search);
  const [notice, setNotice] = useState("");
  const { user, loading, signOut } = useAuth();
  const pathname = location.split("?")[0];
  useEffect(() => {
    const update = () => setLocation(window.location.pathname + window.location.search);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const postMatch = pathname.match(/^\/posts\/(\d+)(\/edit)?\/?$/);
  const writeLink = user ? "/write" : "/signin?next=%2Fwrite";
  const isAuthPage = pathname === "/signin" || pathname === "/register";

  return <div className="flex min-h-screen flex-col">
    <a href="#main" className="sr-only z-50 rounded-lg bg-ink p-3 text-sm text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
    <div className="flex h-8 items-center justify-center gap-2 bg-ink px-4 text-center text-[10px] tracking-[.1em] text-paper/90 sm:text-[11px]"><Icon name="spark" className="h-3 w-3 text-lime" />Independent voices. Shared inspiration.</div>
    <header className="border-b border-line">
      <div className="mx-auto flex h-22 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <Link href="/" aria-label="Commonplace home" className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink text-lime"><Icon name="book" className="h-6 w-6" /></span><span className="font-serif text-[25px] font-bold tracking-[-1px] sm:text-[28px]">commonplace<span className="text-[#8ba16a]">.</span></span></Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-8 text-sm md:flex"><Link href="/" className={`relative py-8 transition hover:text-ink ${pathname === "/" ? "font-semibold after:absolute after:inset-x-0 after:bottom-5 after:h-0.5 after:bg-ink" : "text-muted"}`}>Discover</Link><Link href="/about" className={pathname === "/about" ? "font-semibold" : "text-muted hover:text-ink"}>Our story</Link></nav>
        <div className="flex items-center gap-3 sm:gap-5">
          {loading ? <span className="h-4 w-16 animate-pulse rounded bg-line" /> : user ? <>
            <span className="hidden items-center gap-2 text-xs sm:flex"><Avatar username={user.username} className="h-7 w-7" /><span className="max-w-28 truncate">{user.username}</span>{user.is_admin && <span className="rounded bg-lime px-1.5 py-0.5 text-[9px] uppercase">Admin</span>}</span>
            <button title={`Sign out ${user.username}`} aria-label={`Sign out ${user.username}`} className="flex items-center gap-1.5 text-xs text-muted hover:text-ink" onClick={async () => { try { await signOut(); } catch { setNotice("Signed out on this browser."); } navigate("/"); }}><Icon name="logout" className="h-4 w-4" /><span className="hidden lg:inline">Sign out</span></button>
          </> : <Link href="/signin" className="hidden text-sm hover:underline sm:block">Sign in</Link>}
          <Link href={user ? writeLink : "/register"} className={`${primaryButton} px-3 py-2.5 sm:px-4`}><Icon name={user ? "pen" : "arrow-up"} className="h-4 w-4" />{user ? <span>Write a story</span> : <><span className="sm:hidden">Join us</span><span className="hidden sm:inline">Join the community</span></>}</Link>
        </div>
      </div>
      {user && <div className="flex items-center justify-center gap-2 border-t border-line/60 py-2 text-xs sm:hidden"><Avatar username={user.username} className="h-5 w-5" />Signed in as <span className="font-semibold">{user.username}</span></div>}
    </header>
    <main id="main" className="flex-1">
      {pathname === "/" ? <Home location={location} notify={setNotice} /> : isAuthPage ? <AuthPage key={pathname} register={pathname === "/register"} location={location} /> : pathname === "/write" ? <Editor notify={setNotice} /> : postMatch ? postMatch[2] ? <Editor key={postMatch[1]} id={Number(postMatch[1])} notify={setNotice} /> : <PostPage key={postMatch[1]} id={Number(postMatch[1])} notify={setNotice} /> : pathname === "/about" ? <About /> : <div className="mx-auto max-w-2xl px-6 py-24 text-center"><p className="text-xs uppercase tracking-widest text-muted">404 · A wrong turn</p><h1 className="mt-5 font-serif text-4xl">Nothing on this page, yet.</h1><Link href="/" className={`${primaryButton} mt-8`}>Back to discover <Icon name="arrow" /></Link></div>}
    </main>
    <footer className="mt-12 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 px-5 py-8 text-xs sm:flex-row sm:items-center sm:px-8 lg:px-12"><div className="flex items-center gap-3"><Icon name="book" className="h-5 w-5" /><span className="font-serif text-lg font-bold tracking-tight">commonplace.</span><span className="hidden border-l border-line pl-3 text-muted sm:inline">A space for ideas. A place for everyone.</span></div><div className="flex items-center gap-6 text-muted"><Link href="/about" className="hover:text-ink">About Commonplace</Link><span>Made for curious minds.</span><span className="text-ink">© {new Date().getFullYear()}</span></div></div>
    </footer>
    {notice && <div role="status" className="fixed right-5 bottom-5 z-40 flex max-w-[calc(100%-2.5rem)] items-center gap-3 rounded-xl bg-ink px-5 py-4 text-sm text-white shadow-xl"><Icon name="check" className="h-5 w-5 text-lime" />{notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")} className="ml-3"><Icon name="close" className="h-4 w-4" /></button></div>}
  </div>;
}

export default function App() {
  return <AuthProvider><Shell /></AuthProvider>;
}
