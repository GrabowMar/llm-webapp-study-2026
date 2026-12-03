export function RecordIllustration() {
  return (
    <svg viewBox="0 0 470 360" fill="none" aria-hidden="true" className="h-full w-full">
      <defs>
        <linearGradient id="record" x1="110" y1="55" x2="385" y2="300" gradientUnits="userSpaceOnUse"><stop stopColor="#344c42" /><stop offset="1" stopColor="#152f28" /></linearGradient>
        <linearGradient id="sleeve" x1="50" y1="60" x2="290" y2="305" gradientUnits="userSpaceOnUse"><stop stopColor="#ecad6f" /><stop offset="1" stopColor="#e07c4d" /></linearGradient>
        <pattern id="grooves" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 0L5 5" stroke="#fff" strokeOpacity=".03" /></pattern>
        <filter id="shadow"><feDropShadow dx="0" dy="13" stdDeviation="13" floodColor="#244236" floodOpacity=".15" /></filter>
      </defs>
      <ellipse cx="260" cy="320" rx="144" ry="12" fill="#325849" opacity=".09" />
      <g transform="rotate(-12 220 185)" filter="url(#shadow)">
        <rect x="60" y="49" width="240" height="268" rx="7" fill="url(#sleeve)" />
        <path d="M60 205C128 105 207 245 300 95V317H60Z" fill="#f4c189" />
        <path d="M60 275C150 134 180 314 300 163V317H60Z" fill="#f9ddb5" />
        <circle cx="124" cy="110" r="27" fill="#f8d899" />
        <path d="M81 69H151M81 75H123" stroke="#714b31" strokeOpacity=".5" strokeWidth="2" />
        <path d="M79 294H109" stroke="#714b31" strokeOpacity=".5" strokeWidth="2" />
      </g>
      <g filter="url(#shadow)">
        <circle cx="282" cy="178" r="137" fill="url(#record)" />
        <circle cx="282" cy="178" r="136" fill="url(#grooves)" />
        {[125, 118, 109, 101, 92, 83, 74, 65].map((r) => <circle key={r} cx="282" cy="178" r={r} stroke="#95a59a" strokeOpacity=".16" strokeWidth=".7" />)}
        <path d="M182 85A137 137 0 0 1 401 111L318 161Z" fill="#a3b1a6" opacity=".07" />
        <circle cx="282" cy="178" r="49" fill="#d3edb2" />
        <path d="M240 158C267 147 275 196 322 176V191A49 49 0 0 1 243 206Z" fill="#7f9c64" />
        <path d="M243 189C278 165 288 218 324 193A49 49 0 0 1 243 206Z" fill="#456449" />
        <circle cx="282" cy="178" r="8" fill="#e9ecdf" />
        <circle cx="282" cy="178" r="4" fill="#243d32" />
      </g>
      <path d="M402 43V66M390 55H414M394 47L410 63M394 63L410 47" stroke="#406850" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M81 233V247M74 240H88" stroke="#406850" strokeWidth="2" strokeLinecap="round" />
      <circle cx="427" cy="239" r="4" fill="#6d8d69" />
      <circle cx="109" cy="29" r="3" fill="#6d8d69" />
    </svg>
  );
}

export function AlbumArt({ seed = "sonora", className = "" }: { seed?: string; className?: string }) {
  const hash = [...seed].reduce((acc, char) => acc + char.charCodeAt(0), 0) % 4;
  const colors = [
    ["#d7e4bd", "#406749", "#98b178"],
    ["#f0c2a4", "#ae6650", "#e69b6b"],
    ["#c9d9e1", "#455b75", "#8ca6b5"],
    ["#ded3eb", "#766589", "#b2a1c9"],
  ][hash];
  return <svg viewBox="0 0 80 80" role="img" aria-label="Abstract track artwork" className={`shrink-0 rounded-lg ${className}`}>
    <rect width="80" height="80" fill={colors[0]} />
    <circle cx="57" cy="23" r="14" fill={colors[2]} />
    <path d="M0 63Q25 7 80 47V80H0Z" fill={colors[2]} />
    <path d="M0 70Q31 34 80 65V80H0Z" fill={colors[1]} />
    <path d="M13 13H28M13 17H22" stroke={colors[1]} strokeWidth="1" opacity=".5" />
  </svg>;
}

export function MoodArt({ kind }: { kind: "focus" | "slow" | "energy" }) {
  if (kind === "focus") return <svg viewBox="0 0 104 104" aria-hidden="true" className="h-full w-full"><rect width="104" height="104" fill="#dee8da" /><circle cx="77" cy="29" r="18" fill="#b9ceaa" /><path d="M0 90L44 25L91 104H0Z" fill="#537761" /><path d="M29 104L74 48L104 87V104Z" fill="#87a38b" /><path d="M0 93L44 25L35 83Z" fill="#6c8b73" /></svg>;
  if (kind === "slow") return <svg viewBox="0 0 104 104" aria-hidden="true" className="h-full w-full"><rect width="104" height="104" fill="#f3e3ce" /><circle cx="52" cy="49" r="31" fill="#e9b281" /><path d="M0 72Q26 52 52 72T104 72V104H0Z" fill="#d29b73" /><path d="M0 88Q26 68 52 88T104 88V104H0Z" fill="#b78161" /><path d="M30 49H74M34 57H70M40 65H64" stroke="#f3e3ce" strokeWidth="2" /></svg>;
  return <svg viewBox="0 0 104 104" aria-hidden="true" className="h-full w-full"><rect width="104" height="104" fill="#e7e1ee" /><circle cx="52" cy="52" r="40" fill="#b8a6cf" /><circle cx="52" cy="52" r="29" fill="#d3c7e2" /><circle cx="52" cy="52" r="18" fill="#8e78aa" /><path d="M56 25L39 55H51L47 80L66 47H54Z" fill="#f5f0fa" /></svg>;
}
