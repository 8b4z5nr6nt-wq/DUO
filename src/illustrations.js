// Small, self-contained scenes stay available in the offline bundle.
const scenes = {
  sync: `
    <path fill="#5ba8fc" d="M24 53a16 16 0 0 1-1-32 24 24 0 0 1 46 3 15 15 0 0 1 1 30Z"/>
    <path fill="none" stroke="#fff" stroke-width="4" d="M33 31h26l-7-7m11 17H37l7 7"/>
    <rect fill="#24599c" x="6" y="36" width="19" height="30" rx="4"/>
    <path stroke="#d8efff" stroke-width="3" d="M14 61h2"/>
    <rect fill="#207e79" x="55" y="42" width="33" height="21" rx="3"/>
    <path stroke="#51c5ad" stroke-width="5" d="M53 64h37"/>`,
  en: `
    <g transform="rotate(-9 43 40)">
      <rect x="13" y="10" width="57" height="52" rx="9" fill="#2755c2"/>
      <path fill="#fff" d="M20 14h44v40H22q-7 0-7 5V20q0-6 5-6Z"/>
      <path fill="#558cff" d="M22 16h44v38H22z"/>
      <path stroke="#fff" stroke-width="4" d="M33 45l9-21 9 21m-15-7h12"/>
      <path fill="#ffab41" d="M49 53h10v14l-5-4-5 4z"/>
    </g>
    <path fill="#ff963e" d="M62 9h20q8 0 8 8v9q0 7-8 7h-9l-9 7v-7q-9 0-9-8v-8q0-8 7-8Z"/>
    <path stroke="white" stroke-width="4" d="M65 21h.1m7 0h.1m7 0h.1"/>`,
  geography: `
    <path stroke="#184668" stroke-width="5" d="M44 50v16m-14 0h28M28 6a30 30 0 1 0 36 48" fill="none"/>
    <circle cx="46" cy="30" r="24" fill="#4c93ef"/>
    <path fill="#71d69d" d="M23 23q5-15 21-17l7 7-5 7-10 2-3 7 5 4-2 5-7-6zm43-6q8 12 0 26l-7-3-3-9-9-1-3-5 8-6zM40 37l10 1 5 6-9 10-4-7Z"/>
    <path fill="#ff8b36" d="M73 46q-13-14-13-21a13 13 0 1 1 26 0q0 7-13 21Z"/>
    <circle fill="#fff" cx="73" cy="24" r="5"/>`,
  history: `
    <circle cx="68" cy="23" r="18" fill="#ffb644"/>
    <path fill="#ce6937" d="M16 29h64v29H16z"/>
    <path stroke="#fff3d4" stroke-width="9" d="M23 32v23m17-23v23m16-23v23m17-23v23"/>
    <path fill="#ffb064" d="M11 24 48 6l37 18v8H11zM14 55h68v6H14z"/>
    <path fill="#954a35" d="M21 24 48 11l27 13z"/>
    <path stroke="#254774" stroke-width="6" d="M11 64h74M12 29h72"/>
    <circle cx="48" cy="20" r="3" fill="#ffeabc"/>`,
  ja: `
    <path fill="#7452be" d="M9 18q20-3 39 6 22-10 39-6v44q-19-4-39 4-22-8-39-4Z"/>
    <path fill="#fffdf4" d="M13 12q22-2 35 9 16-11 35-9v44q-18-2-35 6-17-8-35-6Z"/>
    <path fill="#dcd4fe" d="M48 21q16-11 35-9v44q-18-2-35 6Z"/>
    <path stroke="#aa8bdd" stroke-width="3" d="M22 22v25m8-22v17m8-14v22m19-24v17m8-21v24"/>
    <g transform="rotate(30 72 29)">
      <rect x="67" y="2" width="11" height="40" rx="3" fill="#254675"/>
      <path fill="#ffa54e" d="M67 31h11v10H67z"/>
      <path fill="#192f55" d="M67 41h11q4 12-9 17 4-6-2-10z"/>
    </g>`,
  historyChart: `
    <path stroke="#8bb9ff" stroke-width="12" d="M18 59V44m19 15V33"/>
    <path stroke="#2459c5" stroke-width="12" d="M56 59V40m19 19V23"/>
    <path fill="none" stroke="#ff8b35" stroke-width="5" d="m11 32 24-16 20 8L78 7M65 7h13v11"/>`,
  data: `
    <path fill="#2355c9" d="M9 16q0-6 6-6h25l8 9h30q6 0 6 6v35H9Z"/>
    <path fill="#b3d6ff" d="M19 24 67 5l12 32-51 15Z"/>
    <path fill="#fff" d="M21 22h52v29H21z"/>
    <path stroke="#6089df" stroke-width="3" d="M28 28h25m-25 6h39"/>
    <path fill="#ffac43" d="M8 31h32l6 6h43l-6 24q-1 4-6 4H18q-6 0-6-5Z"/>`,
  settings: `
    <path stroke="#638ee3" stroke-width="8" d="M15 16h66M15 36h66M15 56h66"/>
    <circle fill="#204ebc" cx="34" cy="16" r="10"/>
    <circle fill="#ff943b" cx="64" cy="36" r="10"/>
    <circle fill="#279879" cx="43" cy="56" r="10"/>`,
};

export function illustration(name) {
  if (!Object.hasOwn(scenes, name)) return "";
  return `<svg class="scene" aria-hidden="true" viewBox="0 0 96 74" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="48" cy="67" rx="36" ry="4" fill="#264174" opacity=".12"/>
    ${scenes[name]}
  </svg>`;
}
