const paths = {
  inbox: <><path d="m4 4-2 10v6h20v-6L20 4Z" /><path d="M2 14h6l2 3h4l2-3h6" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  checks: <><path d="m2 12 4 4L16 6" /><path d="m12 16 10-10" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  arrow: <path d="M4 12h16m-5-5 5 5-5 5" />,
  chevron: <path d="m9 5 7 7-7 7" />,
  down: <path d="m6 9 6 6 6-6" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m3 7 9 6 9-6" /></>,
  mailOpen: <><path d="m3 9 9-7 9 7v11H3Z" /><path d="m3 9 9 6 9-6M3 20l6-6m12 6-6-6" /></>,
  trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></>,
  logout: <><path d="M9 4H4v16h5m6-12 4 4-4 4m-6-4h10" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2" /></>,
  sparkles: <><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" /><path d="M20 2v4m-2-2h4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v.2" /></>,
  warning: <><path d="m12 3 10 18H2Z" /><path d="M12 9v5m0 3v.2" /></>,
  megaphone: <><path d="m3 8 17-5v16L3 14Zm4 7 2 6h4l-2-5M20 9h2v4h-2" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-14 4h2m6 0h2" /></>,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="m3 3 18 18M10 5c7-1 12 7 12 7a23 23 0 0 1-4 4M6 6a23 23 0 0 0-4 6s4 7 10 7c2 0 4-1 5-2" /><path d="M10 10a3 3 0 0 0 4 4" /></>,
  leaf: <><path d="M20 3c-1 10-2 16-10 16a7 7 0 0 1-7-7C3 4 12 6 20 3Z" /><path d="M3 21 15 9" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  refresh: <><path d="M20 7a9 9 0 1 0 1 9M20 3v5h-5" /></>,
  shield: <><path d="m12 2 9 4v7c0 5-9 9-9 9s-9-4-9-9V6Z" /><path d="m8 12 3 3 5-5" /></>,
};

export type IconName = keyof typeof paths;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Logo({ className = "size-9" }: { className?: string }) {
  return <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect width="48" height="48" rx="13" fill="currentColor" /><g className="fill-lime"><path d="M23 23C8 25 9 8 18 10c5 1 6 7 5 13Z" /><path d="M25 23c-2-15 15-14 13-5-1 5-7 6-13 5Z" /><path d="M25 25c15-2 14 15 5 13-5-1-6-7-5-13Z" /><path d="M23 25c2 15-15 14-13 5 1-5 7-6 13-5Z" /></g></svg>;
}
