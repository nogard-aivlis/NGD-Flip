import {
  SEATS, initialState, advance, buttonKind, visibleBoardCount, darkSeats,
  clampName, allNames, selectableNames, seatPlayer, unseat, unseatAll, removeName, toInit,
} from './logic.js';
import { cardSVG, backSVG, emptyCardSVG } from './cards.js';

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

let state = load();
function setState(next) { state = next; save(); render(); }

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

function renderSeat(i) {
  const name = state.seats[i];
  if (!name) return `<div class="seat empty" data-seat="${i}"><span class="join">参加</span></div>`;

  const inGame = state.phase !== 'init';
  const isWin = state.winners.includes(i);
  const dark = darkSeats(state).includes(i);
  const hand = state.hands[i];
  const showHand = hand && (inGame ? state.players.includes(i) : isWin);

  let inner = `<div class="name">${esc(name)}</div>`;
  if (!inGame && !showHand) {
    inner += `<div class="body-init"><button class="remove" data-remove="${i}" aria-label="削除">×</button></div>`;
  } else {
    inner += `<div class="hand">${
      showHand ? hand.map((c) => cardSVG(c)).join('') : emptyCardSVG() + emptyCardSVG()
    }${isWin ? '<div class="win-badge">WIN</div>' : ''}</div>`;
  }
  return `<div class="seat${isWin ? ' win' : ''}${dark ? ' dark' : ''}" data-seat="${i}">${inner}</div>`;
}

function render() {
  const shown = visibleSeats();
  $app.classList.toggle('narrow', shown === NARROW_SEATS);
  $seats.innerHTML = Array.from({ length: shown }, (_, i) => renderSeat(i)).join('');

  const open = visibleBoardCount(state.phase);
  $board.innerHTML = Array.from({ length: 5 }, (_, k) =>
    (k < open && state.board[k]) ? cardSVG(state.board[k]) : backSVG()).join('');

  const kind = buttonKind(state, shown);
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
                  placeholder="名前（全角4文字／半角8文字）" value="${esc(view.value || '')}">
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
         </div>`);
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

// 名前入力: 全角4文字／半角8文字を超える分は入力できない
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

$btn.addEventListener('click', () => {
  const shown = visibleSeats();
  if (!buttonKind(state, shown)) return;
  setState(advance(state, undefined, shown));
});

$seats.addEventListener('click', (e) => {
  if (state.phase !== 'init') return;
  const rm = e.target.closest('[data-remove]');
  if (rm) return setState(unseat(state, Number(rm.dataset.remove))); // 確認なし
  const empty = e.target.closest('.seat.empty');
  if (empty) openModal({ kind: 'select', seat: Number(empty.dataset.seat) });
});

wideMq.addEventListener('change', render); // 折りたたみ／展開で切り替え
render();
