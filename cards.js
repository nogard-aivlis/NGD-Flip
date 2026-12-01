// カードのSVG（自作）。viewBox は 100x140
const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// スート形状（100x100の枠内）0=♠ 1=♥ 2=♦ 3=♣
const SUIT_SHAPES = [
  '<path d="M50 6C86 38 94 60 78 74C66 84 54 78 50 68C52 80 56 88 64 94H36C44 88 48 80 50 68C46 78 34 84 22 74C6 60 14 38 50 6Z"/>',
  '<path d="M50 92C8 58 4 34 20 20C33 9 46 16 50 28C54 16 67 9 80 20C96 34 92 58 50 92Z"/>',
  '<path d="M50 4L88 50L50 96L12 50Z"/>',
  '<g><circle cx="50" cy="28" r="22"/><circle cx="27" cy="62" r="22"/><circle cx="73" cy="62" r="22"/><path d="M50 50L38 94H62Z"/></g>',
];
// 4色デッキ: ♠黒 ♥赤 ♦青 ♣緑
const SUIT_COLOR = ['#1a1a1a', '#d4262c', '#1f5fd0', '#1e8a3c'];

export function rankLabel(r) {
  return RANK_LABEL[r] || String(r);
}

export function cardSVG(card, extraClass = '') {
  const color = SUIT_COLOR[card.s];
  return `<svg class="card ${extraClass}" viewBox="0 0 100 140" aria-label="${rankLabel(card.r)}">
<rect x="1.5" y="1.5" width="97" height="137" rx="10" fill="#fff" stroke="#555" stroke-width="3"/>
<text x="50" y="56" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="${card.r === 10 ? 54 : 60}" fill="${color}">${rankLabel(card.r)}</text>
<g transform="translate(26 70) scale(.48)" fill="${color}">${SUIT_SHAPES[card.s]}</g>
</svg>`;
}

export function backSVG(extraClass = '') {
  return `<svg class="card ${extraClass}" viewBox="0 0 100 140" aria-label="裏">
<rect x="1.5" y="1.5" width="97" height="137" rx="10" fill="#fff" stroke="#555" stroke-width="3"/>
<rect x="9" y="9" width="82" height="122" rx="5" fill="#c9302c"/>
<rect x="9" y="9" width="82" height="122" rx="5" fill="url(#bkp)"/>
<rect x="9" y="9" width="82" height="122" rx="5" fill="none" stroke="#fff" stroke-width="2" opacity=".8"/>
</svg>`;
}

export function emptyCardSVG(extraClass = '') {
  return `<svg class="card ${extraClass}" viewBox="0 0 100 140" aria-hidden="true">
<rect x="3" y="3" width="94" height="134" rx="10" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="7 6" opacity=".35"/>
</svg>`;
}
