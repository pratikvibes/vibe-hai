/* Auth brand art: the website icon (rounded tile, vinyl, tonearm) drawn inline so the label can spin
   while the grooves, shine and tonearm stay still. Exactly centred in a square box; ids are prefixed
   "bcd-" so they never clash with the other inline SVGs on the page. */
const GROOVES = Array.from({ length: 32 }, (_, i) => 100 + i * 2.7);

export default function BrandCd() {
  return (
    <svg className="bcd" viewBox="0 0 512 512" role="img" aria-label="Vibe Hai record" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bcd-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FF5A45" /><stop offset=".5" stopColor="#E8456B" /><stop offset="1" stopColor="#2FC2A8" /></linearGradient>
        <radialGradient id="bcd-bg" cx=".5" cy=".5" r=".75"><stop offset="0" stopColor="#18181F" /><stop offset="1" stopColor="#0E0E12" /></radialGradient>
        <radialGradient id="bcd-vinyl" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#15151B" /><stop offset=".65" stopColor="#0D0D11" /><stop offset="1" stopColor="#09090C" /></radialGradient>
        <linearGradient id="bcd-bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".3" /><stop offset=".5" stopColor="#fff" stopOpacity=".03" /><stop offset="1" stopColor="#fff" stopOpacity=".16" /></linearGradient>
        <linearGradient id="bcd-sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".55" stopColor="#fff" stopOpacity=".14" /><stop offset="1" stopColor="#fff" stopOpacity=".02" /></linearGradient>
        <linearGradient id="bcd-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#CFCCC2" /><stop offset=".35" stopColor="#FFFFFF" /><stop offset=".7" stopColor="#E9E6DC" /><stop offset="1" stopColor="#B9B6AB" /></linearGradient>
        <linearGradient id="bcd-metalV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#C9C6BB" /></linearGradient>
        <radialGradient id="bcd-cap" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".6" stopColor="#E4E1D6" /><stop offset="1" stopColor="#A9A69B" /></radialGradient>
        <linearGradient id="bcd-lg" x1=".15" y1=".1" x2=".85" y2=".9"><stop offset="0" stopColor="#FF5A45" /><stop offset=".48" stopColor="#E8456B" /><stop offset="1" stopColor="#2FC2A8" /></linearGradient>
        <radialGradient id="bcd-shine" cx=".3" cy=".2" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".12" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <clipPath id="bcd-disc"><circle cx="256" cy="256" r="192" /></clipPath>
        <filter id="bcd-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5" /></filter>
        <filter id="bcd-shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>

      {/* tile */}
      <rect width="512" height="512" rx="104" fill="url(#bcd-bg)" />
      <rect x="2" y="2" width="508" height="508" rx="102" fill="none" stroke="#6A6A7E" strokeWidth="5" />

      {/* record (still) */}
      <circle cx="256" cy="256" r="197" fill="#101015" stroke="#1D1D25" strokeWidth="2" />
      <circle cx="256" cy="256" r="192" fill="url(#bcd-vinyl)" />
      <g clipPath="url(#bcd-disc)">
        {GROOVES.map((r, i) => <circle key={r} cx="256" cy="256" r={r.toFixed(1)} fill="none" stroke={i % 2 ? '#1C1C24' : '#2A2A34'} strokeWidth={i % 2 ? 0.7 : 1.1} opacity={i % 2 ? 0.6 : 0.95} />)}
        {[122, 150, 172].map((r) => <g key={r}><circle cx="256" cy="256" r={r} fill="none" stroke="#0B0B0F" strokeWidth="5" /><circle cx="256" cy="256" r={r} fill="none" stroke="#3A3A46" strokeWidth=".8" /></g>)}
      </g>
      <g clipPath="url(#bcd-disc)" filter="url(#bcd-soft)">
        <path d="M256 256L89.72 160.00A192 192 0 0 1 184.08 77.98Z" fill="url(#bcd-sh)" />
        <path d="M256 256L422.28 352.00A192 192 0 0 1 327.92 434.02Z" fill="url(#bcd-sh)" />
        <path d="M256 256L222.66 66.92A192 192 0 0 1 249.30 64.12Z" fill="url(#bcd-sh)" opacity=".45" />
        <path d="M256 256L289.34 445.08A192 192 0 0 1 262.70 447.88Z" fill="url(#bcd-sh)" opacity=".45" />
      </g>
      <circle cx="256" cy="256" r="191" fill="none" stroke="url(#bcd-bevel)" strokeWidth="2" />
      <circle cx="256" cy="256" r="192" fill="none" stroke="#2A2A34" strokeWidth="2.5" />
      <circle cx="256" cy="256" r="92" fill="none" stroke="#34343F" strokeWidth="1.2" />

      {/* label (spins) */}
      <g className="bcd-spin">
        <circle cx="256" cy="256" r="80" fill="#0A0A0D" />
        <circle cx="256" cy="256" r="76" fill="url(#bcd-lg)" />
        <circle cx="256" cy="256" r="76" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.5" />
        <circle cx="256" cy="256" r="61" fill="none" stroke="#fff" strokeOpacity=".32" strokeWidth="1.2" />
        <circle cx="256" cy="256" r="46" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeDasharray="1.2 3.4" strokeLinecap="round" />
        <circle cx="256" cy="198" r="4.5" fill="#fff" fillOpacity=".85" />
      </g>
      <circle cx="256" cy="256" r="76" fill="url(#bcd-shine)" />
      <circle cx="256" cy="256" r="13" fill="#0E0E12" />
      <circle cx="256" cy="256" r="13" fill="none" stroke="#F4F3EE" strokeOpacity=".8" strokeWidth="2" />
      <circle cx="254.5" cy="254.5" r="1.6" fill="#fff" opacity=".6" />

      {/* tonearm (lowers onto the record when the page opens) */}
      <g className="bcd-arm">
        <g filter="url(#bcd-shadow)" opacity=".5" transform="translate(7 10)" fill="none" stroke="#000" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round"><path d="M432 86L418 262L342 350" /></g>
        <circle cx="432" cy="86" r="32" fill="#15151B" stroke="#2A2A34" strokeWidth="3" />
        <circle cx="432" cy="86" r="32" fill="none" stroke="url(#bcd-bevel)" strokeWidth="1.6" />
        <path d="M432 86L418 262L342 350" fill="none" stroke="#9B988D" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M432 86L418 262L342 350" fill="none" stroke="url(#bcd-metal)" strokeWidth="13.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M428.5 100L414.5 254" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".75" />
        <path d="M413 270L340 344" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".6" />
        <circle cx="432" cy="86" r="22" fill="url(#bcd-cap)" stroke="#8A877C" strokeWidth="1.2" />
        <circle cx="432" cy="86" r="13" fill="none" stroke="#9B988D" strokeWidth="1" />
        <circle cx="432" cy="86" r="6.5" fill="#6F6C63" /><path d="M428.2 82.2l7.6 7.6" stroke="#2A2A34" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="418" cy="262" r="10" fill="url(#bcd-cap)" stroke="#8A877C" strokeWidth="1.2" /><circle cx="418" cy="262" r="3.4" fill="#6F6C63" />
        <g transform="translate(327.6 366.7) rotate(130.8)">
          <rect x="-30" y="-15" width="60" height="30" rx="10" fill="#9B988D" /><rect x="-28.5" y="-13.5" width="57" height="27" rx="9" fill="url(#bcd-metalV)" />
          <rect x="-6" y="-8" width="26" height="16" rx="4" fill="#15151B" /><rect x="-4" y="-6" width="22" height="3" rx="1.5" fill="url(#bcd-g)" />
          <circle cx="-17" cy="0" r="3" fill="#8A877C" /><circle cx="-17" cy="0" r="1.1" fill="#2A2A34" />
          <rect x="22" y="-2" width="9" height="4" rx="2" fill="#6F6C63" />
        </g>
      </g>
    </svg>
  );
}
