export default function TableIllustration() {
  return (
    <svg viewBox="0 0 560 320" fill="none" role="img" aria-label="An inviting table set with ceramic plates, fresh herbs, and a glass of wine" className="h-full w-full">
      <defs>
        <linearGradient id="table-bg" x1="100" y1="0" x2="460" y2="320" gradientUnits="userSpaceOnUse"><stop stopColor="#dce2d2" /><stop offset="1" stopColor="#bcc9ad" /></linearGradient>
        <linearGradient id="plate" x1="228" y1="90" x2="390" y2="245" gradientUnits="userSpaceOnUse"><stop stopColor="#fffef8" /><stop offset="1" stopColor="#e4e6db" /></linearGradient>
        <linearGradient id="linen" x1="50" y1="60" x2="210" y2="240" gradientUnits="userSpaceOnUse"><stop stopColor="#eeece0" /><stop offset="1" stopColor="#d7d6c6" /></linearGradient>
        <filter id="table-shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="5" dy="8" stdDeviation="6" floodColor="#3e5237" floodOpacity=".16" /></filter>
        <pattern id="cloth-texture" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 0H5M0 0V5" stroke="#fff" strokeOpacity=".09" strokeWidth=".5" /></pattern>
      </defs>
      <rect width="560" height="320" rx="16" fill="url(#table-bg)" />
      <rect width="560" height="320" rx="16" fill="url(#cloth-texture)" />
      <path d="M0 274L560 123M0 283L560 132" stroke="#f6f5e9" strokeOpacity=".14" />
      <g transform="rotate(-17 125 180)" filter="url(#table-shadow)">
        <path d="M66 58L175 62L180 294L58 289Z" fill="url(#linen)" />
        <path d="M74 64L165 66L169 284L68 279Z" stroke="#b5b6a5" strokeWidth=".6" strokeDasharray="2 2" />
        <path d="M107 63L115 281M139 64L143 282" stroke="#b8baa8" strokeOpacity=".25" />
      </g>
      <g filter="url(#table-shadow)">
        <circle cx="302" cy="177" r="108" fill="#dadfd1" />
        <circle cx="300" cy="171" r="108" fill="url(#plate)" />
        <circle cx="300" cy="171" r="98" stroke="#cbd0c1" strokeWidth="1" />
        <circle cx="300" cy="171" r="80" stroke="#dce0d3" strokeWidth="1.3" />
        <circle cx="300" cy="171" r="75" fill="#f5f5ed" />
        <path d="M298 139C268 144 269 177 297 185C320 192 338 173 328 157C322 146 309 144 298 139Z" fill="#dfc69d" />
        <path d="M296 145C277 152 281 170 298 177C316 183 330 171 320 158" stroke="#bc9561" strokeWidth="3" strokeLinecap="round" />
        <path d="M277 167C286 160 300 161 308 171M287 181C296 172 311 174 317 164" stroke="#8b9c68" strokeWidth="3" strokeLinecap="round" />
        <circle cx="276" cy="192" r="8" fill="#ac5c42" /><circle cx="320" cy="192" r="7" fill="#be7050" /><circle cx="334" cy="180" r="5" fill="#a65840" />
        <path d="M279 190L279 194M318 190L321 193" stroke="#e2a27b" strokeWidth="1.5" />
        <path d="M287 134C295 149 308 158 319 163" stroke="#526c43" strokeWidth="2" />
        <path d="M292 143C278 142 278 133 284 130C291 129 295 137 292 143ZM298 150C300 136 310 136 312 141C312 147 304 151 298 150ZM310 158C309 146 319 141 322 148C322 153 316 158 310 158Z" fill="#6e8455" />
        <circle cx="268" cy="173" r="1.2" fill="#67734f" /><circle cx="308" cy="205" r="1" fill="#67734f" /><circle cx="336" cy="153" r="1.5" fill="#67734f" />
      </g>
      <g transform="rotate(-8 159 170)">
        <path d="M154 101V137C154 144 163 144 163 137V101M151 101V130M157 101V133M166 101V130" stroke="#a4a88f" strokeWidth="3" strokeLinecap="round" />
        <path d="M159 141V247" stroke="#949c83" strokeWidth="5" strokeLinecap="round" />
        <path d="M184 101C172 134 176 157 185 157V246" stroke="#929a81" strokeWidth="5" strokeLinecap="round" />
        <path d="M185 103V155" stroke="#c7cbb6" strokeWidth="2" />
      </g>
      <g filter="url(#table-shadow)">
        <ellipse cx="441" cy="75" rx="30" ry="12" fill="#f7f9ec" fillOpacity=".35" stroke="#f9faef" strokeWidth="1.3" />
        <path d="M411 74C411 119 469 119 471 74" fill="#f1f0df" fillOpacity=".2" stroke="#f9faef" strokeWidth="1.4" />
        <path d="M416 87C420 114 462 114 466 87" fill="#a77750" fillOpacity=".62" />
        <ellipse cx="441" cy="87" rx="25" ry="7" fill="#b7895b" fillOpacity=".65" />
        <path d="M441 109V145" stroke="#f6f7e8" strokeWidth="2" /><ellipse cx="441" cy="148" rx="22" ry="6" fill="#eaf0dd" fillOpacity=".5" stroke="#f4f6e6" />
        <path d="M418 76C417 86 420 93 424 97" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g transform="rotate(20 480 260)">
        <path d="M434 322C450 286 486 245 503 207" stroke="#5d7552" strokeWidth="2.3" />
        <path d="M459 281C437 281 432 266 440 259C449 255 461 268 459 281ZM472 265C474 243 491 239 496 249C499 258 481 268 472 265ZM484 244C463 245 457 231 465 225C474 222 487 234 484 244ZM495 223C495 208 507 198 513 206C517 212 506 225 495 223ZM444 303C423 306 414 292 422 285C431 281 445 293 444 303Z" fill="#6c845b" />
        <path d="M459 280L441 262M474 263L492 250M484 242L466 228" stroke="#849775" strokeWidth="1" />
      </g>
      <g filter="url(#table-shadow)"><circle cx="87" cy="-1" r="50" fill="#edeee1" /><circle cx="87" cy="-1" r="40" fill="#acb795" /><path d="M66 12C80 0 91 10 107 2" stroke="#738658" strokeWidth="5" strokeLinecap="round" /></g>
    </svg>
  );
}
