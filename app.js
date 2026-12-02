import {
  SEATS, initialState, advance, buttonKind, visibleBoardCount, darkSeats,
  clampName, nameEm, isPremium, drawChances, hasFlushOrSFDraw, hasLockedLeader, analyze, strongestSeats, allNames, selectableNames, seatPlayer, unseat, unseatAll, removeName, toInit,
} from './logic.js';
import { VERSION } from './version.js';
import { cardSVG, backSVG, emptyCardSVG, CROWN_SVG, DEFS_SVG } from './cards.js';

const NARROW_SEATS = 4;
const STORE_KEY = 'ngdflip.state.v1';

/* ---------- 状態の保存・復帰 ---------- */
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.seats) && s.seats.length === SEATS
      && ['init', 'preflop', 'flop', 'turn', 'river'].includes(s.phase)) {
      const base = initialState();
      const st = { ...base, ...s };
      if (!Array.isArray(st.names)) st.names = [];
      // 着席中の名前は名前一覧にも入れておく
      for (const n of st.seats) if (n && !st.names.includes(n)) st.names.push(n);
      return st;
    }
  } catch (e) { /* 保存データなし or 破損 */ }
  return initialState();
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* 保存できなくても動かす */ }
}

document.body.insertAdjacentHTML('afterbegin', DEFS_SVG); // カードのグラデーション定義

// 勝者席の演出: 放射状の光（ゆっくり回転）＋キラキラ
const CORNERS = ['tl','tr','bl','br'].map(k => `<i class="fx fx-corner c-${k}"></i>`).join('');
const WIN_FX = CORNERS + '<i class="fx fx-rays"></i>' + ['k1','k2','k3','k4','k5'].map(k => `<i class="fx fx-spark ${k}"></i>`).join('');

const CHANCE_FX = '<i class="fx fx-rays"></i>';

let state = load();
let confettiShown = state.winners.length > 0; // 保存済みの勝者表示（再読み込み）では紙吹雪を出さない
// めくり演出の状態（保存しない）
let pendingReveal = null; // 今回の描画でめくり演出を付ける street ('flop' | 'turn' | 'river')
let revealFast = false; // まくられない役が完成済み → TURN/RIVERは斜めめくりで1.5倍速
let revealFromTop = false; // RIVERを上からめくる(フラッシュ系ドローがいる時)。通常は下から
let holding = false;      // めくり演出中。開き切るまで、新しいカードを役の判定や勝者表示に使わない
let holdCount = 0;        // 演出中に数えない(まだ開き切っていない)ボードのカード枚数
let holdTimer = null;
// 演出の長さ(ms)。FLOP=左から1枚ずつ襖のように計2秒 / TURN=斜め / RIVER=斜めの半分の速さ(2倍の時間)
const REVEAL_MS = { flop: 2050, turn: 3700, river: 6000 };
const FAST_MS = 1600;
const HOLD_COUNT = { flop: 3, turn: 1, river: 1 };

function setState(next, opts = {}) {
  clearTimeout(holdTimer);
  holding = false;
  pendingReveal = opts.reveal ?? null;
  revealFromTop = !!opts.fromTop;
  revealFast = !!opts.fast;
  holdCount = 0;
  if (pendingReveal) {
    // 先に結果を見せない：カードが開き切ってから役・王冠・勝者を切り替える
    holding = true;
    holdCount = HOLD_COUNT[pendingReveal];
    holdTimer = setTimeout(() => { holding = false; holdCount = 0; render(); }, opts.fast && pendingReveal !== 'flop' ? FAST_MS : REVEAL_MS[pendingReveal]);
  }
  state = next; save(); render();
  pendingReveal = null; // 以降の再描画（折りたたみ切替など）では演出を繰り返さない
}

/* ---------- 描画 ---------- */
const $app = document.getElementById('app');
const $seats = document.getElementById('seats');
const $board = document.getElementById('board');
const $btn = document.getElementById('main-btn');
const $gear = document.getElementById('gear');
const $modal = document.getElementById('modal');

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 縦長（折りたたみ時）の画面かどうか
const wideMq = window.matchMedia('(min-aspect-ratio: 3/4)');
const isNarrow = () => !wideMq.matches;
// 画面に出す席数。折りたたみ時は4席。ただしゲーム中に5席目以降の参加者が居る場合は全席表示する
function visibleSeats() {
  if (!isNarrow()) return SEATS;
  const hiddenPlayer = state.phase !== 'init' && state.players.some((i) => i >= NARROW_SEATS);
  return hiddenPlayer ? SEATS : NARROW_SEATS;
}

const BTN_LABEL = { START: 'START', NEXT: 'NEXT →', RESET: 'RESET', PLAYOFF: 'PLAY OFF →' };

// 今見えているカードでの役。めくり演出中は、まだ開いていない最後の1枚を数えない
let analysis = { infos: {}, leaders: [], chances: {} };
function computeAnalysis() {
  const infos = {};
  let chances = {};
  if (state.phase !== 'init') {
    const open = visibleBoardCount(state.phase) - (holding ? holdCount : 0);
    const board = state.board.slice(0, Math.max(0, open));
    for (const i of state.players) {
      if (state.hands[i]) infos[i] = analyze([...state.hands[i], ...board]);
    }
    // ドローのチャンス（FLOP/TURN）。見えているカードだけで判定する（まだ出ていない札は使わない）
    const playing = state.players.filter((i) => state.hands[i]);
    chances = drawChances(state.hands, playing, board);
  }
  analysis = { infos, leaders: strongestSeats(infos), chances };
}

function renderSeat(i) {
  const name = state.seats[i];
  if (!name) return `<div class="seat empty" data-seat="${i}"><span class="join">参加</span></div>`;

  const inGame = state.phase !== 'init';
  const isWin = !holding && state.winners.includes(i);
  const dark = darkSeats(state).includes(i);
  const hand = state.hands[i];
  // 緑の背景＋角飾り: PRE FLOP（フロップが開き切るまで）はプレミアハンドの人、
  // フロップが開いて役が決まってからTURNまでは、今いちばん強い人（王冠の人）。RIVERはめくり終わるまでTURNの表示を保ち、確定後に消えて勝者がWINになる
  const chance = inGame && !dark && !isWin ? analysis.chances[i] : null;
  const preflopView = state.phase === 'preflop' || (holding && state.phase === 'flop');
  const greenOk = !chance && inGame && !dark && state.players.includes(i) && hand;
  const premium = greenOk && (preflopView ? isPremium(hand) : (state.phase === 'flop' || state.phase === 'turn' || (holding && state.phase === 'river')) && analysis.leaders.includes(i));
  const showHand = hand && (inGame ? state.players.includes(i) : isWin);

  const info = inGame && !dark && hand ? analysis.infos[i] : null;
  const crown = info && analysis.leaders.includes(i);
  let inner = `<div class="name" style="--em:${nameEm(name).toFixed(2)}"><span>${esc(name)}</span></div>${crown ? CROWN_SVG : ''}`;
  if (!inGame && !showHand) {
    inner += `<div class="body-init"><button class="remove" data-remove="${i}" aria-label="削除">×</button></div>`;
  } else {
    inner += `<div class="hand">${
      showHand ? hand.map((c, k) => cardSVG(c, '', !!(info && info.madeHole[k]))).join('') : emptyCardSVG() + emptyCardSVG()
    }${isWin ? '<div class="win-badge">WIN</div>' : ''}</div>`;
    if (info) inner += `<div class="hand-name">${esc(info.name)}</div>`;
    if (chance) inner += `<div class="chance-label">${esc(chance.label)}</div>`;
  }
  if (isWin) inner = WIN_FX + inner;
  else if (chance) inner = CHANCE_FX + inner;
  else if (premium) inner = CORNERS + inner;
  return `<div class="seat${isWin ? ' win' : ''}${chance ? ' chance' : ''}${chance && chance.type === 'MONSTER' ? ' monster' : ''}${chance && chance.type === 'SFD' ? ' sfd' : ''}${premium ? ' premium' : ''}${dark ? ' dark' : ''}" data-seat="${i}">${inner}</div>`;
}

// 勝者が決まった瞬間に金の粒を1回だけ降らせる
function playConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.getElementById('confetti')?.remove();
  const el = document.createElement('div');
  el.id = 'confetti';
  el.innerHTML = '<i></i><i></i>';
  el.lastChild.addEventListener('animationend', () => el.remove());
  document.body.appendChild(el);
}

function render() {
  const shown = visibleSeats();
  if (state.winners.length === 0) confettiShown = false;
  else if (!holding && !confettiShown) { confettiShown = true; playConfetti(); }
  computeAnalysis();
  $app.classList.toggle('narrow', shown === NARROW_SEATS);
  $seats.innerHTML = Array.from({ length: shown }, (_, i) => renderSeat(i)).join('');

  const open = visibleBoardCount(state.phase);
  $board.innerHTML = Array.from({ length: 5 }, (_, k) => {
    if (!(k < open && state.board[k])) return backSVG();
    if (pendingReveal === 'flop' && k < 3) { // 左から1枚ずつ、襖のように裏が右へ開いて表が見えてくる
      return `<div class="fusuma" style="--d:${(k * 2 / 3).toFixed(3)}s">${cardSVG(state.board[k], 'face')}${backSVG('cover')}</div>`;
    }
    if ((pendingReveal === 'turn' && k === 3) || (pendingReveal === 'river' && k === 4 && revealFast)) { // 裏向きの上に表を重ね、角から斜めに表を出す（まくられない時は1.5倍速）
      return `<div class="squeeze${revealFast ? ' fast' : ''}">${backSVG()}${cardSVG(state.board[k], 'face')}</div>`;
    }
    if (pendingReveal === 'river' && k === 4) { // 下から。フラッシュ系ドローがいる時は上から＋灰色
      return `<div class="squeeze river ${revealFromTop ? 'from-top gray' : 'from-bottom'}">${backSVG()}${cardSVG(state.board[k], 'face')}</div>`;
    }
    return cardSVG(state.board[k]);
  }).join('');

  // めくり演出中は勝者が1人か引き分けかが分かってしまうので、ボタンも待たせる
  const kind = holding && state.phase === 'river' ? null : buttonKind(state, shown);
  $btn.hidden = !kind;
  $btn.textContent = kind ? BTN_LABEL[kind] : '';
  $btn.dataset.kind = kind || '';
}

/* ---------- ダイアログ ---------- */
// view: { kind: 'select'|'newname'|'menu'|'delete'|'confirmDelete'|'confirmStop', ... }
let view = null;

function openModal(v) { view = v; renderModal(); }
function closeModal() { view = null; $modal.hidden = true; $modal.innerHTML = ''; }

const panel = (title, body) => `
  <div class="panel" role="dialog" aria-label="${esc(title)}">
    <div class="panel-head"><span>${esc(title)}</span><button class="close" data-act="close" aria-label="閉じる">×</button></div>
    ${body}
  </div>`;
const item = (act, label, extra = '', cls = '') =>
  `<button class="item ${cls}" data-act="${act}" ${extra}>${esc(label)}</button>`;

function renderModal() {
  if (!view) return closeModal();
  let html = '';
  switch (view.kind) {
    case 'select': {
      const names = selectableNames(state);
      view.items = names;
      html = panel('プレイヤー選択',
        `<div class="list">${item('new', '＋ 新規追加', '', 'accent')}${
          names.map((n, k) => item('pick', n, `data-k="${k}"`)).join('')}</div>`);
      break;
    }
    case 'newname':
      html = panel('新規追加',
        `<div class="form">
           <input id="name-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
                  placeholder="名前（全角7文字／半角14文字）" value="${esc(view.value || '')}">
           <div class="error">${esc(view.error || '')}</div>
           <div class="row"><button class="item" data-act="back-select">戻る</button>
                            <button class="item accent" data-act="submit-name">決定</button></div>
         </div>`);
      break;
    case 'menu':
      html = panel('オプション',
        `<div class="list">
           ${item('unseat-all', '全シートを未着席にする')}
           ${item('open-delete', '名前一覧からの名前削除')}
           ${item('open-stop', 'ゲーム中の途中終了', state.phase === 'init' ? 'disabled' : '')}
         </div>
         <div class="ver">NGD-Flip v${VERSION}</div>`);
      break;
    case 'delete': {
      const names = allNames(state);
      view.items = names;
      html = panel('名前の削除',
        `<div class="list">${
          names.length ? names.map((n, k) => item('del-pick', n, `data-k="${k}"`)).join('')
            : '<div class="empty-note">名前一覧は空です</div>'}</div>`);
      break;
    }
    case 'confirmDelete':
      html = panel('名前の削除',
        `<div class="confirm"><p>「${esc(view.name)}」を一覧から消しますか？</p>
           <div class="row"><button class="item danger" data-act="del-yes">消す</button>
                            <button class="item" data-act="del-no">残しておく</button></div></div>`);
      break;
    case 'confirmStop':
      html = panel('ゲーム中の途中終了',
        `<div class="confirm"><p>現在のゲームを止めますか？</p>
           <div class="row"><button class="item danger" data-act="stop-yes">止める</button>
                            <button class="item" data-act="stop-no">続ける</button></div></div>`);
      break;
  }
  $modal.innerHTML = html;
  $modal.hidden = false;
  if (view.kind === 'newname') {
    const input = document.getElementById('name-input');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
}

function submitName() {
  const input = document.getElementById('name-input');
  const name = clampName(input.value);
  if (!name) { view.error = '名前を入力してください'; view.value = input.value; return renderModal(); }
  const next = seatPlayer(state, view.seat, name);
  if (!next) { view.error = '同じ名前のプレイヤーがすでに参加しています'; view.value = input.value; return renderModal(); }
  closeModal();
  setState(next);
}

$modal.addEventListener('click', (e) => {
  if (e.target === $modal) return closeModal(); // 一覧外を押したらキャンセル
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const k = Number(b.dataset.k);
  switch (b.dataset.act) {
    case 'close': return closeModal();
    case 'new': return openModal({ kind: 'newname', seat: view.seat });
    case 'back-select': return openModal({ kind: 'select', seat: view.seat });
    case 'submit-name': return submitName();
    case 'pick': {
      const next = seatPlayer(state, view.seat, view.items[k]);
      closeModal();
      if (next) setState(next);
      return;
    }
    case 'unseat-all': closeModal(); return setState(unseatAll(state)); // 確認なしで即反映
    case 'open-delete': return openModal({ kind: 'delete' });
    case 'open-stop': return openModal({ kind: 'confirmStop' });
    case 'del-pick': return openModal({ kind: 'confirmDelete', name: view.items[k] });
    case 'del-yes': { const n = view.name; setState(removeName(state, n)); return openModal({ kind: 'delete' }); }
    case 'del-no': return openModal({ kind: 'delete' });
    case 'stop-yes': closeModal(); return setState(toInit(state));
    case 'stop-no': return closeModal();
  }
});

// 名前入力: 全角7文字／半角14文字を超える分は入力できない
$modal.addEventListener('input', (e) => {
  if (e.target.id !== 'name-input' || e.isComposing) return;
  const clamped = clampName(e.target.value, false);
  if (clamped !== e.target.value) e.target.value = clamped;
});
$modal.addEventListener('compositionend', (e) => {
  if (e.target.id !== 'name-input') return;
  const clamped = clampName(e.target.value, false);
  if (clamped !== e.target.value) e.target.value = clamped;
});
$modal.addEventListener('keydown', (e) => {
  if (e.target.id === 'name-input' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitName(); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && view) closeModal(); });

/* ---------- 操作 ---------- */
$gear.addEventListener('click', () => openModal({ kind: 'menu' }));

// RESET だけは長押しで実行（誤タップ防止）。他のボタンは通常のタップ
const RESET_HOLD_MS = 700;
let resetTimer = null;
let suppressClick = false; // 長押しで実行した直後の指離しで click が発火し、次の START が走るのを防ぐ
function cancelResetHold() { clearTimeout(resetTimer); resetTimer = null; $btn.classList.remove('pressing'); }
$btn.addEventListener('pointerdown', () => {
  suppressClick = false;
  if ($btn.dataset.kind !== 'RESET' || holding) return;
  $btn.classList.add('pressing');
  resetTimer = setTimeout(() => { cancelResetHold(); suppressClick = true; doAdvance(); }, RESET_HOLD_MS);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $btn.addEventListener(ev, cancelResetHold));
$btn.addEventListener('contextmenu', (e) => e.preventDefault());
$btn.addEventListener('click', () => {
  if (suppressClick) { suppressClick = false; return; }
  if ($btn.dataset.kind !== 'RESET') doAdvance();
});

function doAdvance() {
  const shown = visibleSeats();
  if ((holding && state.phase === 'river') || !buttonKind(state, shown)) return;
  const prev = state.phase;
  const next = advance(state, undefined, shown);
  const reveal = next.phase === 'flop' && prev === 'preflop' ? 'flop'
    : next.phase === 'turn' && prev === 'flop' ? 'turn'
    : next.phase === 'river' && prev === 'turn' ? 'river' : null;
  // RIVER: 見えている4枚の時点でフラッシュ／ストフラのドローがいれば、スートが分かる色を隠して上からめくる
  const playing = next.players.filter((i) => next.hands[i]);
  // TURN/RIVERをめくる前の時点（3枚/4枚）で、他の誰にもまくられない役がすでに完成していたら、じらさず速く斜めにめくる
  const fast = (reveal === 'turn' && hasLockedLeader(next.hands, playing, next.board.slice(0, 3)))
    || (reveal === 'river' && hasLockedLeader(next.hands, playing, next.board.slice(0, 4)));
  const fromTop = reveal === 'river' && !fast && hasFlushOrSFDraw(next.hands, playing, next.board.slice(0, 4));
  setState(next, { reveal, fromTop, fast });
}

$seats.addEventListener('click', (e) => {
  if (state.phase !== 'init') return;
  const rm = e.target.closest('[data-remove]');
  if (rm) return setState(unseat(state, Number(rm.dataset.remove))); // 確認なし
  const empty = e.target.closest('.seat.empty');
  if (empty) openModal({ kind: 'select', seat: Number(empty.dataset.seat) });
});

wideMq.addEventListener('change', render); // 折りたたみ／展開で切り替え
render();
