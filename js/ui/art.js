// Własne, proste grafiki SVG (bez oficjalnych herbów i logotypów).

export const HOUSE_COLORS = {
  gryffindor: '#c8343a',
  slytherin: '#2a9a63',
  hufflepuff: '#e6b83f',
  ravenclaw: '#3f74d1',
};

/** Prosta tarcza w kolorze domu z inicjałem. */
export function crest(house) {
  const c = HOUSE_COLORS[house] || '#d9b45f';
  const letter = (house || '?')[0].toUpperCase();
  return `<svg class="crest" viewBox="0 0 52 60" aria-hidden="true">
    <path d="M26 2 L49 9 V28 C49 44 38 53 26 58 C14 53 3 44 3 28 V9 Z" fill="${c}" stroke="#d9b45f" stroke-width="2.5"/>
    <path d="M26 8 L43 13 V28 C43 40 35 47 26 51" fill="none" stroke="#fff3" stroke-width="2"/>
    <text x="26" y="37" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="22" fill="#fff">${letter}</text>
  </svg>`;
}

/** Sylwetka zamku nocą z księżycem. */
export function castle() {
  return `<svg class="castle" viewBox="0 0 320 170" aria-hidden="true">
    <circle cx="252" cy="40" r="22" fill="#f3e6bd"/>
    <circle cx="261" cy="34" r="20" fill="#0c1328"/>
    <g fill="#060914">
      <rect x="0" y="150" width="320" height="20"/>
      <path d="M20 150 V105 h10 v-8 h6 v8 h8 v-8 h6 v8 h10 V150 Z"/>
      <path d="M70 150 V80 L85 48 L100 80 V150 Z"/>
      <path d="M100 150 V95 h60 V150 Z"/>
      <path d="M150 150 V60 L170 18 L190 60 V150 Z"/>
      <path d="M190 150 V100 h50 V150 Z"/>
      <path d="M228 150 V75 L243 46 L258 75 V150 Z"/>
      <path d="M258 150 V112 h10 v-7 h6 v7 h8 v-7 h6 v7 h12 V150 Z"/>
    </g>
    <g fill="#e9c46a">
      <rect x="82" y="92" width="5" height="9" rx="2"/>
      <rect x="166" y="72" width="7" height="12" rx="3"/>
      <rect x="166" y="100" width="7" height="12" rx="3"/>
      <rect x="120" y="112" width="5" height="9" rx="2" opacity=".7"/>
      <rect x="240" y="88" width="5" height="9" rx="2"/>
      <rect x="208" y="118" width="5" height="9" rx="2" opacity=".6"/>
    </g>
    <path d="M170 18 L172 6 L178 9 Z" fill="#d9b45f"/>
  </svg>`;
}

/**
 * Klepsydra domu: dolna bańka wypełniona proporcjonalnie do punktów (ratio 0..1),
 * jak klepsydry z kamieniami w Wielkiej Sali – w naszej, prostej wersji.
 */
export function hourglass(house, ratio) {
  const c = HOUSE_COLORS[house] || '#d9b45f';
  const r = Math.max(0, Math.min(1, ratio || 0));
  const id = 'hg-' + house;
  // dolna bańka: y od 112 (szyjka) do 196 (dno); wypełnienie od dołu
  const fillTop = 196 - r * 84;
  const topSand = (1 - r) * 60; // ile „piasku” zostało na górze
  return `<svg class="hourglass" viewBox="0 0 100 210" aria-hidden="true">
    <defs>
      <clipPath id="${id}-b"><path d="M22 196 C22 150 46 128 48 112 H52 C54 128 78 150 78 196 Z"/></clipPath>
      <clipPath id="${id}-t"><path d="M22 14 C22 60 46 82 48 98 H52 C54 82 78 60 78 14 Z"/></clipPath>
    </defs>
    <rect x="10" y="4" width="80" height="10" rx="3" fill="#d9b45f"/>
    <rect x="10" y="196" width="80" height="10" rx="3" fill="#d9b45f"/>
    <rect x="14" y="14" width="4" height="182" fill="#b8954a"/>
    <rect x="82" y="14" width="4" height="182" fill="#b8954a"/>
    <path d="M22 14 C22 60 46 82 48 98 V112 C46 128 22 150 22 196 H78 C78 150 54 128 52 112 V98 C54 82 78 60 78 14 Z" fill="#ffffff10" stroke="#e8dcc0" stroke-opacity=".55" stroke-width="1.5"/>
    <rect clip-path="url(#${id}-t)" x="0" y="${(98 - topSand).toFixed(1)}" width="100" height="${topSand.toFixed(1)}" fill="${c}" opacity=".55"/>
    <rect clip-path="url(#${id}-b)" x="0" y="${fillTop.toFixed(1)}" width="100" height="${(196 - fillTop).toFixed(1)}" fill="${c}"/>
    ${r > 0 && r < 1 ? `<rect x="49" y="98" width="2" height="${(fillTop - 98).toFixed(1)}" fill="${c}" opacity=".8"/>` : ''}
  </svg>`;
}

export const icons = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l2.6 6.9L22 9.3l-5.7 4.6L18.2 21 12 17l-6.2 4 1.9-7.1L2 9.3l7.4-.4z"/></svg>',
};
