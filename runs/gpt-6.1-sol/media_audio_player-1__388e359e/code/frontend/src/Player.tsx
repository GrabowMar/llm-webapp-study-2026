import { useEffect, useRef, useState } from "react";
import { AudioLines, ListMusic, LoaderCircle, Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { AlbumArt } from "./Artwork";
import { api, errorMessage, formatTime, type Track } from "./lib";

export default function Player({ track, playRequest, queue, onSelect, onUpdate, onError }: { track: Track | null; playRequest: number; queue: Track[]; onSelect: (track: Track) => void; onUpdate: (track: Track) => void; onError: (message: string) => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const source = useRef<{ id: number; url: string } | null>(null);
  const started = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.75);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [failed, setFailed] = useState(false);
  const index = queue.findIndex((item) => item.id === track?.id);
  const totalDuration = duration || track?.duration || 0;

  useEffect(() => {
    const audio = audioRef.current;
    if (audio && track && source.current?.id === track.id && source.current.url === track.url) {
      if (!audio.paused) audio.pause();
      else void audio.play().catch(() => { setLoading(false); onError("This audio link couldn't be played. Check its address and try again."); });
      return;
    }
    source.current = track ? { id: track.id, url: track.url } : null;
    started.current = false;
    setPlaying(false); setTime(0); setDuration(0); setFailed(false);
    if (audio && track) {
      setLoading(true);
      audio.src = track.url;
      audio.load();
      void audio.play().catch((err: unknown) => { if (err instanceof DOMException && err.name === "AbortError") return; setLoading(false); if (err instanceof DOMException && err.name === "NotAllowedError") return; setFailed(true); onError("This audio link couldn't be played. Check that it points to a public audio file."); });
    } else if (audio) { audio.pause(); audio.removeAttribute("src"); audio.load(); setLoading(false); }
  }, [track?.id, track?.url, playRequest]);

  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume; }, [volume]);

  function move(direction: number) {
    if (!queue.length) return;
    if (direction < 0 && audioRef.current && audioRef.current.currentTime > 3) { audioRef.current.currentTime = 0; return; }
    const nextIndex = shuffle && queue.length > 1 ? (Math.max(index, 0) + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length : (index + direction + queue.length) % queue.length;
    if (queue[nextIndex].id === track?.id) { if (audioRef.current) { audioRef.current.currentTime = 0; started.current = false; void audioRef.current.play().catch((err: unknown) => onError(errorMessage(err))); } }
    else onSelect(queue[nextIndex]);
  }

  async function toggle() {
    const audio = audioRef.current;
    if (!track && queue.length) { onSelect(queue[0]); return; }
    if (!audio || !track) return;
    if (playing) audio.pause();
    else {
      try { if (failed) { setFailed(false); audio.load(); } await audio.play(); }
      catch { onError("This audio link couldn't be played. Check its address and try again."); setLoading(false); }
    }
  }

  function onPlaying() {
    setPlaying(true); setLoading(false); setFailed(false);
    if (track && !started.current) {
      started.current = true;
      void api<Track>(`/tracks/${track.id}/plays`, { method: "POST" }).then(onUpdate).catch((err: unknown) => onError(errorMessage(err)));
    }
  }

  return <>
    <audio ref={audioRef} preload="none" onPlaying={onPlaying} onPause={() => setPlaying(false)} onWaiting={() => setLoading(true)} onCanPlay={() => setLoading(false)} onTimeUpdate={() => setTime(audioRef.current?.currentTime || 0)} onLoadedMetadata={() => { const value = audioRef.current?.duration; if (value && Number.isFinite(value)) setDuration(value); }} onError={() => { if (track) { setLoading(false); setPlaying(false); setFailed(true); onError("This audio link is unavailable or isn't a supported audio file."); } }} onEnded={() => { setPlaying(false); started.current = false; if (repeat && audioRef.current) { audioRef.current.currentTime = 0; void audioRef.current.play().catch((err: unknown) => onError(errorMessage(err))); } else if (index >= 0 && (shuffle || index < queue.length - 1)) move(1); }} />
    {showQueue && <div className="fixed bottom-[140px] right-4 z-30 max-h-[380px] w-[calc(100%-32px)] max-w-sm overflow-y-auto rounded-xl border border-line bg-white p-5 shadow-xl sm:bottom-[102px]">
      <div className="mb-4 flex items-center justify-between"><h3 className="text-sm font-semibold">Up next <span className="ml-1 font-normal text-muted">· {queue.length} tracks</span></h3><button aria-label="Close queue" onClick={() => setShowQueue(false)} className="p-1 text-muted"><X size={17} /></button></div>
      {queue.length ? queue.map((item) => <button key={item.id} onClick={() => onSelect(item)} className={`mb-1 flex w-full items-center gap-3 rounded-lg p-2 text-left transition hover:bg-paper ${item.id === track?.id ? "bg-accent/25" : ""}`}><AlbumArt seed={item.title} className="h-9 w-9" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{item.title}</p><p className="truncate text-[11px] text-muted">{item.artist}</p></div>{item.id === track?.id && <AudioLines size={16} />}</button>) : <p className="py-6 text-center text-sm text-muted">Your queue is waiting for a little music.</p>}
    </div>}
    <footer className="fixed inset-x-0 bottom-0 z-40 grid h-[134px] grid-cols-[1fr_auto] items-center gap-x-4 border-t border-line bg-white px-5 pt-3 sm:h-[98px] sm:grid-cols-[1fr_1.5fr_1fr] sm:gap-4 sm:px-7 sm:pt-0 lg:px-8">
      <div className="flex min-w-0 items-center gap-3.5">{track ? <AlbumArt seed={track.title} className="h-12 w-12" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#eff2ea] text-[#a0ad96]"><MusicIcon /></div>}<div className="min-w-0"><p className="truncate text-[13px] font-semibold">{track?.title || "Your next favorite is waiting"}</p><p className="mt-1 truncate text-[11px] text-muted">{track?.artist || "Pick a track. Find your rhythm."}</p></div></div>
      <div className="flex flex-col items-center gap-2"><div className="flex items-center gap-5"><button aria-label="Shuffle" aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)} className={`hidden transition hover:text-ink sm:block ${shuffle ? "text-[#649442]" : "text-muted"}`}><Shuffle size={15} /></button><button aria-label="Previous track" disabled={!queue.length} onClick={() => move(-1)} className="text-ink transition hover:scale-110 disabled:opacity-25"><SkipBack size={17} fill="currentColor" /></button><button aria-label={playing ? "Pause" : "Play"} disabled={!track && !queue.length} onClick={() => void toggle()} className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-white transition hover:scale-105 disabled:bg-[#e5e9e0] disabled:text-[#9ba593]">{loading ? <LoaderCircle size={16} className="animate-spin" /> : playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="ml-0.5" />}</button><button aria-label="Next track" disabled={!queue.length} onClick={() => move(1)} className="text-ink transition hover:scale-110 disabled:opacity-25"><SkipForward size={17} fill="currentColor" /></button><button aria-label="Repeat track" aria-pressed={repeat} onClick={() => setRepeat(!repeat)} className={`hidden transition hover:text-ink sm:block ${repeat ? "text-[#649442]" : "text-muted"}`}><Repeat2 size={16} /></button></div>
        <div className="hidden w-full max-w-[440px] items-center gap-3 sm:flex"><span className="w-7 text-right text-[9px] tabular-nums text-muted">{formatTime(time)}</span><input aria-label="Seek" type="range" min="0" max={totalDuration || 1} step="0.1" value={Math.min(time, totalDuration || 1)} disabled={!track || !totalDuration} onChange={(event) => { if (audioRef.current) { audioRef.current.currentTime = Number(event.target.value); setTime(Number(event.target.value)); } }} className="h-1 w-full cursor-pointer accent-ink disabled:opacity-50" /><span className="w-7 text-[9px] tabular-nums text-muted">{formatTime(totalDuration)}</span></div>
      </div>
      <div className="hidden items-center justify-end gap-3 sm:flex"><button aria-label={volume === 0 ? "Unmute" : "Mute"} onClick={() => setVolume(volume === 0 ? 0.75 : 0)} className="text-muted hover:text-ink">{volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}</button><input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} className="h-1 w-16 accent-ink lg:w-20" /><div className="mx-2 h-5 w-px bg-line" /><button aria-label="Show queue" aria-pressed={showQueue} onClick={() => setShowQueue(!showQueue)} className={`transition hover:text-ink ${showQueue ? "text-ink" : "text-muted"}`}><ListMusic size={19} /></button></div>
      <div className="col-span-2 flex items-center gap-2.5 pb-3 sm:hidden"><span className="text-[9px] tabular-nums text-muted">{formatTime(time)}</span><input aria-label="Seek" type="range" min="0" max={totalDuration || 1} step="0.1" value={Math.min(time, totalDuration || 1)} disabled={!track || !totalDuration} onChange={(event) => { if (audioRef.current) { audioRef.current.currentTime = Number(event.target.value); setTime(Number(event.target.value)); } }} className="h-1 min-w-0 flex-1 accent-ink disabled:opacity-50" /><span className="text-[9px] tabular-nums text-muted">{formatTime(totalDuration)}</span><button aria-label={volume === 0 ? "Unmute" : "Mute"} onClick={() => setVolume(volume === 0 ? 0.75 : 0)} className="ml-1 text-muted">{volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}</button><input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} className="h-1 w-12 accent-ink" /><button aria-label="Show queue" onClick={() => setShowQueue(!showQueue)} className="ml-1 text-muted"><ListMusic size={15} /></button></div>
    </footer>
  </>;
}

function MusicIcon() {
  return <AudioLines size={23} strokeWidth={1.4} />;
}
