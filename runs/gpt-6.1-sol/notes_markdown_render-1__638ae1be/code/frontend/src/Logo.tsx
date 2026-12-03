export default function Logo({ small = false }: { small?: boolean }) {
  return (
    <a href="/" aria-label="Folio home" className="inline-flex items-center gap-2.5 rounded-md">
      <svg width={small ? 28 : 34} height={small ? 28 : 34} viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="15" y="11" width="19" height="26" rx="4" fill="#b9d2bb" />
        <rect x="6" y="3" width="21" height="29" rx="4" fill="#176b5b" />
        <path d="M12 11h9m-9 6h9m-9 6h5" stroke="#f0f5eb" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className={`${small ? "text-2xl" : "text-[29px]"} font-semibold tracking-[-1.4px] text-[#263e30]`}>folio<span className="text-forest-600">.</span></span>
    </a>
  );
}
