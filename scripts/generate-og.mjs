#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const output = fileURLToPath(new URL('../public/og-image.png', import.meta.url))

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#103F31"/>
      <stop offset="1" stop-color="#061F17"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.8" cy="0.2" r="0.75">
      <stop stop-color="#E1A84A" stop-opacity=".22"/>
      <stop offset="1" stop-color="#E1A84A" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0.1" cy="0.95" r="0.6">
      <stop stop-color="#4FB894" stop-opacity=".25"/>
      <stop offset="1" stop-color="#4FB894" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect width="1200" height="630" fill="url(#glow2)"/>
  <g opacity=".15" stroke="#D6E8DD" stroke-width="1">
    <path d="M0 96H1200M0 192H1200M0 288H1200M0 384H1200M0 480H1200M0 576H1200"/>
    <path d="M96 0V630M192 0V630M288 0V630M384 0V630M480 0V630M576 0V630M672 0V630M768 0V630M864 0V630M960 0V630M1056 0V630M1152 0V630"/>
  </g>
  <g transform="translate(81 64)">
    <rect width="58" height="58" rx="15" fill="#F1E9D6"/>
    <ellipse cx="26.5" cy="19" rx="14" ry="4.5" fill="#0E4B3B"/>
    <path d="M12.5 26.3c0 2.5 6.3 4.5 14 4.5s14-2 14-4.5" fill="none" stroke="#0E4B3B" stroke-width="3.8" stroke-linecap="round" opacity=".7"/>
    <path d="M12.5 33.6c0 2.5 6.3 4.5 14 4.5s14-2 14-4.5" fill="none" stroke="#0E4B3B" stroke-width="3.8" stroke-linecap="round" opacity=".4"/>
    <circle cx="42" cy="40" r="9.5" fill="#DFA547"/>
    <path d="m37.6 40.2 2.9 2.9 5.6-5.9" fill="none" stroke="#0B2C22" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <text x="158" y="105" fill="#F4EEDF" font-family="Liberation Sans, Arial, sans-serif" font-size="42" font-weight="700" letter-spacing="8">SAVR</text>
  <text x="160" y="130" fill="#9CB8AB" font-family="Liberation Sans, Arial, sans-serif" font-size="13" letter-spacing="3">STORE  ·  VERIFY  ·  RESTORE</text>
  <g transform="translate(81 185)">
    <rect width="238" height="34" rx="17" fill="#FFFFFF" fill-opacity=".07" stroke="#FFFFFF" stroke-opacity=".12"/>
    <circle cx="18" cy="17" r="4" fill="#E0B05B"/>
    <text x="31" y="22" fill="#CFE1D7" font-family="Liberation Sans, Arial, sans-serif" font-size="12" letter-spacing="2">LOCAL-FIRST BACKUP</text>
  </g>
  <text x="81" y="312" fill="#F7F2E6" font-family="Liberation Sans, Arial, sans-serif" font-size="78" font-weight="700" letter-spacing="-3">Backups that</text>
  <text x="81" y="392" fill="#F7F2E6" font-family="Liberation Sans, Arial, sans-serif" font-size="78" font-weight="700" letter-spacing="-3"><tspan fill="#E6B458">prove</tspan> they work.</text>
  <text x="84" y="451" fill="#B7CCC0" font-family="Liberation Sans, Arial, sans-serif" font-size="22">Store encrypted snapshots. Verify every byte. Restore what matters.</text>
  <g transform="translate(82 509)">
    <rect width="160" height="46" rx="14" fill="#79DFBE"/>
    <text x="80" y="29" text-anchor="middle" fill="#07241B" font-family="Liberation Sans, Arial, sans-serif" font-size="16" font-weight="700">Encrypted locally</text>
    <rect x="176" width="160" height="46" rx="14" fill="#FFFFFF" fill-opacity=".07" stroke="#FFFFFF" stroke-opacity=".16"/>
    <text x="256" y="29" text-anchor="middle" fill="#D7E5DC" font-family="Liberation Sans, Arial, sans-serif" font-size="16">No accounts</text>
    <rect x="352" width="160" height="46" rx="14" fill="#FFFFFF" fill-opacity=".07" stroke="#FFFFFF" stroke-opacity=".16"/>
    <text x="432" y="29" text-anchor="middle" fill="#D7E5DC" font-family="Liberation Sans, Arial, sans-serif" font-size="16">Works offline</text>
  </g>
  <text x="84" y="601" fill="#87A79A" font-family="Liberation Sans, Arial, sans-serif" font-size="14" letter-spacing="1">balnaimi.github.io/SAVR</text>
  <g transform="translate(873 180) scale(4.9)" opacity=".95">
    <ellipse cx="29" cy="21" rx="15.5" ry="5" fill="#F5EDDB"/>
    <path d="M13.5 29.2c0 2.8 6.9 5 15.5 5s15.5-2.2 15.5-5" fill="none" stroke="#F5EDDB" stroke-width="4.2" stroke-linecap="round" opacity=".55"/>
    <path d="M13.5 37.2c0 2.8 6.9 5 15.5 5s15.5-2.2 15.5-5" fill="none" stroke="#F5EDDB" stroke-width="4.2" stroke-linecap="round" opacity=".3"/>
    <circle cx="46.5" cy="44.5" r="10.5" fill="#E6AD4D"/>
    <path d="m41.6 44.7 3.2 3.2 6.2-6.5" fill="none" stroke="#0A3529" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>
`

await sharp(Buffer.from(svg)).png().toFile(output)
console.log(`Generated ${output}`)
