// Small icons share the same pen width. The larger tool illustrations are
// individual shapes, drawn at a nominal 64px, with a light source at top left.
const paths = {
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  play: '<path d="M6 4v16l13-8z" fill="currentColor"/>',
  moon: '<path d="M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12ZM17 4v5m-2.5-2.5h5"/>',
  cloud: '<path d="M7 16a5 5 0 0 1-.4-10 6 6 0 0 1 11 2A4 4 0 1 1 17 16H7Zm1 3-1 2m6-2-1 2m6-2-1 2"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h10a3 3 0 1 1-3 3"/>',
  studio: '<rect x="2" y="5" width="13" height="14" rx="3"/><path d="m15 10 7-4v12l-7-4"/>',
  overhead: '<path d="M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4"/><path d="m12 8 4 4-4 4-4-4z"/>',
  box: '<rect x="3" y="3" width="18" height="18" rx="3" stroke-dasharray="4 4"/><path d="M9 12h6m-3-3v6"/>',
  travel:
    '<path d="M12 2v20M2 12h20M8.8 5.3 12 2l3.2 3.3M8.8 18.7 12 22l3.2-3.3M5.3 8.8 2 12l3.3 3.2m13.4-6.4L22 12l-3.3 3.2"/>',
  atlas: '<path d="M2.5 5 9 2.8l6 2.2 6.5-2.2v16.1L15 21.2 9 19l-6.5 2.2ZM9 3v16m6-14v16"/>',
  undo: '<path d="M9 4 3 10l6 6M4 10h10a7 7 0 0 1 7 7v2"/>',
  redo: '<path d="m15 4 6 6-6 6m5-6H10a7 7 0 0 0-7 7v2"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/><path d="m16 10 5 5m0-5-5 5"/>',
  photo:
    '<path d="M4.5 6.8H7l2-3h6l2 3h2.5A2.5 2.5 0 0 1 22 9.3v8.2a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5V9.3a2.5 2.5 0 0 1 2.5-2.5Z"/><circle cx="12" cy="13" r="4"/>',
  settings:
    '<path d="m9.3 4 .5-2h4.4l.5 2 2.4 1.4 2-.5 2.2 3.8-1.5 1.6v3.3l1.5 1.7-2.2 3.8-2-.5-2.4 1.4-.5 2H9.8l-.5-2-2.4-1.4-2 .5-2.2-3.8 1.5-1.7v-3.3L2.7 8.7l2.2-3.8 2 .5Z"/><circle cx="12" cy="12" r="3.4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  help: '<path d="M6.8 7.4C7.4 1 17.4 1.6 17.4 7c0 4.3-5.4 4.2-5.4 8"/><circle cx="12" cy="20" r=".65" fill="currentColor"/>',
  home: '<circle cx="12" cy="12" r="7.7"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  rotate: '<path d="M19 3v6h-6M4 10a8 8 0 1 0 2-3l.4-.4A8.1 8.1 0 0 1 19 9"/>',
  wave: '<path d="M2 8q2.5 2.6 5 0t5 0 5 0 5 0M2 15q2.5 2.6 5 0t5 0 5 0 5 0"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  sunset: '<path d="M6 16a6 6 0 1 1 12 0M12 3v3M2 10l1 1m18 0 1-1M2 16h20m-17 4h14"/>',
}
export const icon = (name) =>
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`

const pictures = {
  water: `<path d="M30 7h4v38h-4z" fill="#995633"/>
    <path d="M32 7l14 2-14 6z" fill="#e45238"/>
    <path d="M29 11L8 39l21-2z" fill="#fd7656"/><path d="M29 11l-7 25 7 1" fill="#ffad76"/>
    <path d="M35 14Q48 20 55 39l-20-2z" fill="#ffeed0"/><path d="M35 21q10 4 17 13l-17-2z" fill="#ff7957"/>
    <path d="M4 40q32 7 56 0l-9 13H16z" fill="#c6773d"/>
    <path d="M5 40q29 6 54 0" stroke="#834d36" stroke-width="3.5"/>
    <path d="M5 51q7 5 14 0t14 0 14 0 12 0v6q-6 6-13 1t-14 0-14 0-13 0z" fill="#55cbe1"/>
    <path d="M7 56q7 4 13 0t13 0 13 0 11 0" stroke="#2089b1" stroke-width="3.6"/>`,
  sand: `<g transform="rotate(12 32 35)">
    <path fill="#d04239" d="M11 21h42l-5.3 30q-15 8-30.6 0z"/>
    <path fill="#ff6954" d="M12 22h36l-5.7 29q-11 4-25.2 0z"/>
    <path d="M17 26l3 17q1 2 4 1l-2-18" fill="#ff9f80"/>
    <ellipse cx="32" cy="22" rx="23" ry="8.5" fill="#b83b3b"/>
    <path d="M11 22q4-8 10-9 5-10 14-6 7 1 10 8 5 2 7 8-18 9-41-1" fill="#ffc36d"/>
    <path d="M13 21q4-8 11-8 4-11 13-5l5 5q-8-2-12 4-5-4-11 5" fill="#ffe49c"/>
    <path d="M9 21q22 10 46 0" stroke="#ff9076" stroke-width="5"/>
    <path d="M14 29C10 57 57 59 51 29" stroke="#ad4935" stroke-width="4" opacity=".65"/>
    <path d="M13 27C10 54 57 56 51 27" stroke="#ffda61" stroke-width="4"/>
    <circle cx="14" cy="27" r="3.5" fill="#ffefb7"/><circle cx="51" cy="27" r="3.5" fill="#ffe58a"/>
    </g>`,
  dig: `<g transform="rotate(39 32 32)">
    <rect x="28" y="14" width="8" height="30" rx="3" fill="#b77742"/>
    <rect x="28" y="16" width="5" height="25" fill="#ffcd83"/>
    <path d="M24 6h16v4q0 9-8 9t-8-9z" stroke="#137e87" stroke-width="6"/>
    <path d="M24 5h16v4q0 8-8 8t-8-8z" stroke="#39c6b9" stroke-width="5"/>
    <path d="M29 29h6l3 6h9v13q0 5-13 13-16-6-16-15V35h9z" fill="#16848f"/>
    <path d="M28 29h7l1 6 8-1v12q0 5-12 13-16-7-16-15V34l10 1z" fill="#41ccbe"/>
    <path d="M16 34h8v11q0 5 8 14-15-6-16-14" fill="#80ebcd"/>
    <path d="M32 35v10" stroke="#148b96" stroke-width="4"/></g>`,
  smooth: `<g transform="rotate(34 32 32)">
    <path d="M29 8a4 4 0 0 1 8 0v31h-8" fill="#ba6c36"/>
    <rect x="29" y="3" width="5.5" height="36" rx="3" fill="#f5bc6d"/>
    <rect x="27" y="2" width="10" height="15" rx="4" fill="#ee8050"/>
    <rect x="27" y="2" width="6" height="14" rx="3" fill="#ffac73"/>
    <path d="M13 35h38l5 12v6H8v-6z" fill="#b96331"/>
    <path d="M13 34h38l5 12H8z" fill="#ffd287"/>
    <path d="M17 38h30l3 5H14z" fill="#f3ae58"/>
    <rect x="8" y="46" width="48" height="5" rx="1.5" fill="#df8749"/>
    <path d="M25 37l4-9h7l4 9z" fill="#d77c40"/></g>`,
  tower: `<path d="M31 20V4" stroke="#955539" stroke-width="3"/><path d="M32 3q12-3 19 5l-19 5z" fill="#fd5f49"/>
    <path d="M18 23h28l5 30q-18 8-38 0z" fill="#d58a44"/>
    <path d="M18 25h20l1 30q-16 1-26-3z" fill="#ffc373"/>
    <path d="M19 24h6l-3 29-7-1" fill="#ffe2a0"/>
    <path d="M13 17l9 1v6h5v-6h10v6h6v-7l8-1v13q-18 7-38 0z" fill="#bf773c"/>
    <path d="M13 16l9 1v5h5v-5h10v5h6v-6l8-1v11q-19 7-38 0z" fill="#fbb969"/>
    <path d="M13 16l9 1v5h5v-5h10v12l-10 .3L13 26" fill="#ffdb91"/>
    <path d="M27 54V43a5 5 0 0 1 10 0v11" fill="#985732"/>
    <path d="M12 52q10 3 12 2m16 0 11-2" stroke="#f2a958" stroke-width="5"/>`,
  wall: `<path d="m8 25 37-12 11 4 3 25-40 14-14-6z" fill="#bf753d"/>
    <path d="m18 31 37-12 4 22-40 14" fill="#f5b260"/>
    <path d="m8 26 12 4-1 25-14-5" fill="#dd8846"/>
    <path d="m6 21 40-13 11 4v12L18 37 6 32" fill="#d8924f"/>
    <path d="m6 20 39-13 12 4-40 14" fill="#ffe49b"/>
    <path d="M17 25l9-3v5l6-2v-5l9-3v5l6-2v-5l10-4v11L17 35" fill="#ffcf7b"/>
    <path d="m6 20 11 5v10L6 31" fill="#eb9f50"/>
    <path d="m27 39 6-2m7 5 6-2" stroke="#dc8c42" stroke-width="3"/>`,
  gate: `<path d="m8 19 39-5 8 5 4 34H42V38a9 9 0 0 0-18 0v15H6z" fill="#b56b36"/>
    <path d="M11 17h40l5 35H41V38a10 10 0 0 0-20 0v14H6z" fill="#ffc16b"/>
    <path d="M9 12h9v6h7v-6h10v6h7v-6h10v13H9z" fill="#ffe091"/>
    <path d="M9 25h43M7 50h14m20 0h14" stroke="#e59b4d" stroke-width="4"/>
    <path d="M18 48V38a13 13 0 0 1 26 0v10" stroke="#ffdc90" stroke-width="5"/>
    <path d="m26 23 2 8h6l2-8" fill="#e79b47"/>`,
  decor: `<g transform="rotate(-25 32 32)">
    <path d="M24 48Q3 38 6 25q0-7 7-7 2-8 10-8 7-8 15-1 8 0 11 8 10-1 10 10Q55 41 40 48l2 7H22z" fill="#e66c50"/>
    <path d="M27 49Q5 35 6 24q0-6 7-6 2-8 10-8 7-8 15-1 8 0 11 8 9 0 9 9Q48 39 34 49" fill="#ff9d80"/>
    <path d="M31 47 23 10q7-8 15-1zm4-2 14-28q7 0 8 5zm-8-1L8 21q1-3 5-3z" fill="#ffd8bb"/>
    <path d="m30 46-9-36 5-2zm4 0 3-37 5 1z" fill="#ffc2a0"/>
    <path d="M25 51q7 2 14 0" stroke="#ffaf83" stroke-width="5"/></g>`,
  erase: `<g transform="rotate(39 32 32)">
    <rect x="14" y="7" width="36" height="50" rx="7" fill="#ad5458"/>
    <rect x="14" y="7" width="28" height="50" rx="6" fill="#fc8592"/>
    <path d="M18 54q-4-1-4-5V14q0-5 5-6" fill="#ffb0b0"/>
    <path d="M14 32h36v18a7 7 0 0 1-7 7H21q-7 0-7-7z" fill="#80a7bb"/>
    <path d="M14 32h28v18a7 7 0 0 1-7 7H21q-7 0-7-7z" fill="#d8eaf0"/>
    <path d="M14 32h28v6H14" fill="#fff"/></g>`,
  star: `<g transform="rotate(-12 32 32)">
    <path d="M27 9q5-10 10 0l5 12 13 1q10 2 3 10l-11 9 3 12q1 10-9 5l-10-7-11 6Q10 62 13 51l3-11L6 30q-7-8 4-9l12-1z" fill="#dd6329"/>
    <path d="M27 7q5-10 10 0l5 12 13 1q10 2 3 8L45 37l3 13q1 7-7 3l-10-7-12 7q-8 3-6-5l3-11L6 28q-7-8 4-9l12-1z" fill="#ffa342"/>
    <path d="m31 11 1 18m-20-5 17 6m21-5-15 6m5 14-8-11-11 12" stroke="#ffd77c" stroke-width="3.6" stroke-dasharray=".5 5"/>
    <circle cx="31" cy="30" r="4" fill="#ffedac"/></g>`,
  island: `<circle cx="32" cy="32" r="30" fill="#85dfed"/>
    <circle cx="44" cy="18" r="9" fill="#fff7ae"/>
    <path d="M3 36q16-8 31-3t26 1a29 29 0 0 1-57 2" fill="#27b9c8"/>
    <path d="M7 44q19-20 50 0-21 10-50 0" fill="#e69651"/>
    <path d="M7 42q19-20 50 0-21 10-50 0" fill="#ffdd87"/>
    <path d="M30 39q2-12-8-20 13 5 14 20" fill="#ac5a35"/>
    <path d="M30 36q2-10-8-17 9 3 12 17" fill="#d88a49"/>
    <path d="M24 19Q13 21 9 30q-1-11 12-14Q14 12 9 16q4-9 16-1 3-11 15-9l-12 9q13-5 18 6l-18-3q11 5 7 14-3-10-11-13" fill="#167f59"/>
    <path d="M25 17Q17 16 10 27q1-8 11-10-6-6-12-3 4-9 16-1Q29 2 40 5q-11 5-12 10 10-7 17 4-12-4-17-2 9 3 8 11z" fill="#60c955"/>
    <path d="M15 50h12m8 3h9" stroke="#bdf6e9" stroke-width="2.5"/>`,
}
export const art = (name) =>
  `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${pictures[name]}</svg>`
