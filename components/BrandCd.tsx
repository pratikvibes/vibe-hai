/* Auth brand art: the record from the website icon, on its own (no tile box, no tonearm), drawn inline so the
   label can spin while the grooves and shine stay still. Exactly centred in a square box; ids are prefixed
   "bcd-" so they never clash with the other inline SVGs on the page. */
const GROOVES = Array.from({ length: 32 }, (_, i) => 100 + i * 2.7);

export default function BrandCd() {
  return (
    <svg className="bcd" viewBox="54 54 404 404" role="img" aria-label="Vibe Hai record" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bcd-vinyl" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#15151B" /><stop offset=".65" stopColor="#0D0D11" /><stop offset="1" stopColor="#09090C" /></radialGradient>
        <linearGradient id="bcd-bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".3" /><stop offset=".5" stopColor="#fff" stopOpacity=".03" /><stop offset="1" stopColor="#fff" stopOpacity=".16" /></linearGradient>
        <linearGradient id="bcd-sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".55" stopColor="#fff" stopOpacity=".14" /><stop offset="1" stopColor="#fff" stopOpacity=".02" /></linearGradient>
        <linearGradient id="bcd-lg" x1=".15" y1=".1" x2=".85" y2=".9"><stop offset="0" stopColor="#FF5A45" /><stop offset=".48" stopColor="#E8456B" /><stop offset="1" stopColor="#2FC2A8" /></linearGradient>
        <radialGradient id="bcd-shine" cx=".3" cy=".2" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".12" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <clipPath id="bcd-disc"><circle cx="256" cy="256" r="192" /></clipPath>
        <filter id="bcd-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>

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
    </svg>
  );
}
