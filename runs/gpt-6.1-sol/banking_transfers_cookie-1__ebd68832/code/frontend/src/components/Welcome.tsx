import { Icon, type IconName } from "./Icon";

export function WelcomeNote({ onStart }: { onStart: () => void }) {
  return <section className="relative isolate overflow-hidden rounded-2xl border border-[#e5e9dc] bg-[#eef1e7] px-7 py-6 sm:px-8">
    <div className="relative z-10 max-w-[65%]"><span className="text-[9px] font-semibold tracking-[1.7px] text-[#8b967e] uppercase">Less friction. More living.</span><h2 className="mt-3 text-[22px] leading-[1.25] font-medium tracking-[-0.7px]">For the moments<br />money makes possible.</h2><button type="button" onClick={onStart} className="mt-5 flex items-center gap-2 rounded text-[11px] font-semibold text-forest hover:gap-3">Find your everyday flow<Icon name="arrow-right" className="h-3.5 w-3.5" /></button></div>
    <div aria-hidden="true" className="absolute top-4 right-4 h-40 w-36 sm:right-6"><div className="absolute top-7 right-3 h-24 w-24 rotate-[-15deg] rounded-[24px] border border-[#b6c8a2] bg-[#d6e4c1] shadow-[0_8px_16px_-8px_#748768]"><div className="absolute inset-4 rounded-full border border-[#9db585]" /><div className="absolute inset-6 rounded-full border border-[#9db585]" /><div className="absolute inset-8 rounded-full border border-[#9db585]" /></div><div className="absolute top-11 right-12 flex h-24 w-24 rotate-[13deg] items-center justify-center rounded-[24px] border border-white/60 bg-[#fafbf4] shadow-[0_10px_20px_-8px_#748768]"><Icon name="arrow-up-right" className="h-10 w-10 text-[#829b66]" /></div><span className="absolute top-1 right-4 text-[#839961]"><Icon name="sparkles" className="h-6 w-6" /></span><span className="absolute right-4 bottom-0 h-2 w-2 rounded-full bg-[#afc391]" /></div>
  </section>;
}

const benefits: { icon: IconName; number: string; title: string; description: string }[] = [
  { icon: "arrows", number: "01", title: "Send money, not a headache.", description: "Just a username, an amount, and a little note. The rest is taken care of." },
  { icon: "overview", number: "02", title: "The whole picture. At a glance.", description: "Every payment, every balance. A clear view of where your money goes." },
  { icon: "shield", number: "03", title: "Your money. Your business.", description: "Private accounts and protected transfers. Only you see your activity." },
];

export function Benefits() {
  return <section className="mt-9"><div className="mb-5 flex flex-wrap items-end justify-between gap-2"><h2 className="text-lg font-semibold tracking-[-0.5px]">All the essentials. None of the noise.</h2><span className="text-[9px] font-medium tracking-[1.5px] text-muted uppercase">The Folio way</span></div><div className="grid gap-4 sm:grid-cols-3">{benefits.map((benefit) => <article key={benefit.number} className="rounded-xl border border-line bg-white px-5 py-5"><div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-paper text-forest"><Icon name={benefit.icon} className="h-4 w-4" /></span><span className="text-[10px] text-[#b5bcb0]">{benefit.number}</span></div><h3 className="mt-4 text-xs font-semibold">{benefit.title}</h3><p className="mt-2 max-w-[270px] text-[11px] leading-[1.75] text-muted">{benefit.description}</p></article>)}</div></section>;
}
