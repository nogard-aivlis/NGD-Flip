// SSFlip ゲームロジック（画面に依存しない純粋な処理）
// カード: { r: 2..14 (11=J,12=Q,13=K,14=A), s: 0..3 (0=♠ 1=♥ 2=♦ 3=♣) }

export const SEATS = 9;
export const PHASES = ['init', 'preflop', 'flop', 'turn', 'river'];

/* ---------- 乱数・デッキ ---------- */

// 偏りのない 0..n-1 の乱数（rejection sampling）
function randInt(n, rng) {
  if (rng) return Math.floor(rng() * n);
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let x;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % n;
}

export function newDeck() {
  const d = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
  return d;
}

export function shuffle(deck, rng) {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- 役の判定 ---------- */

// 役カテゴリ
export const HAND_NAMES = [
  'ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート',
  'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ',
];

const BASE = 15;

// 5枚の強さを1つの数値にする（大きいほど強い）
export function eval5(cards) {
  const ranks = cards.map((c) => c.r).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.s === cards[0].s);

  // ストレート判定（A-2-3-4-5 のホイールも含む）
  let straightHigh = 0;
  const uniq = [...new Set(ranks)];
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5;
  }

  // 同じランクの枚数でグループ化（枚数→ランクの降順）
  const counts = new Map();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const tb = groups.map((g) => g[0]); // タイブレーク用

  let cat;
  let tiebreak = tb;
  if (straightHigh && isFlush) { cat = 8; tiebreak = [straightHigh]; }
  else if (shape === '41') cat = 7;
  else if (shape === '32') cat = 6;
  else if (isFlush) cat = 5;
  else if (straightHigh) { cat = 4; tiebreak = [straightHigh]; }
  else if (shape === '311') cat = 3;
  else if (shape === '221') cat = 2;
  else if (shape === '2111') cat = 1;
  else cat = 0;

  let score = cat;
  for (let i = 0; i < 5; i++) score = score * BASE + (tiebreak[i] || 0);
  return score;
}

export function categoryOf(score) {
  return Math.floor(score / Math.pow(BASE, 5));
}

// 7枚（ホール2枚＋ボード5枚）から最強の5枚を選んだ時の強さ
export function evaluate7(cards) {
  let best = -1;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const v = eval5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (v > best) best = v;
          }
  return best;
}

// 勝者（同点は全員）の席番号を返す
export function findWinners(players, hands, board) {
  let best = -1;
  let winners = [];
  for (const seat of players) {
    const v = evaluate7([...hands[seat], ...board]);
    if (v > best) { best = v; winners = [seat]; }
    else if (v === best) winners.push(seat);
  }
  return winners;
}

/* ---------- ゲーム状態 ---------- */

export function initialState() {
  return {
    phase: 'init',
    names: [],                      // 名前一覧（保存される）
    seats: Array(SEATS).fill(null), // 着席中の名前 or null
    hands: Array(SEATS).fill(null), // [card, card] or null
    board: [],                      // 5枚（開示は phase で決まる）
    players: [],                    // 今のゲームの参加席
    winners: [],                    // WIN表示中の席
  };
}

// limit: 画面に出ている席数（折りたたみ時は4）。それより後ろの席は参加扱いにしない
export function seatedIndexes(state, limit = SEATS) {
  return state.seats.map((n, i) => (n && i < limit ? i : -1)).filter((i) => i >= 0);
}

export function visibleBoardCount(phase) {
  return { init: 0, preflop: 0, flop: 3, turn: 4, river: 5 }[phase];
}

// 進行ボタンの種類。null の時はボタンを出さない
export function buttonKind(state, limit = SEATS) {
  switch (state.phase) {
    case 'init': return seatedIndexes(state, limit).length >= 2 ? 'START' : null;
    case 'preflop':
    case 'flop':
    case 'turn': return 'NEXT';
    case 'river': return state.winners.length >= 2 ? 'PLAYOFF' : 'RESET';
  }
}

// 指定した席を参加者として、新しくハンドとボードを配る
function deal(state, players, rng) {
  const deck = shuffle(newDeck(), rng);
  const hands = Array(SEATS).fill(null);
  let k = 0;
  for (const seat of players) hands[seat] = [deck[k++], deck[k++]];
  const board = deck.slice(k, k + 5);
  return { ...state, phase: 'preflop', hands, board, players: players.slice(), winners: [] };
}

// 進行ボタンを押した時の状態遷移
export function advance(state, rng, limit = SEATS) {
  switch (buttonKind(state, limit)) {
    case 'START':
      return deal(state, seatedIndexes(state, limit), rng);
    case 'NEXT': {
      const phase = PHASES[PHASES.indexOf(state.phase) + 1];
      const next = { ...state, phase };
      if (phase === 'river') next.winners = findWinners(state.players, state.hands, state.board);
      return next;
    }
    case 'PLAYOFF':
      // 勝者だけで新しいゲーム（負けた人は players から外れ、画面で暗転）
      return deal(state, state.winners, rng);
    case 'RESET':
      // 初期状態へ。WIN表示とハンドも消し、全員着席した直後と同じ状態にする（着席は残す）
      return toInit(state);
    default:
      return state;
  }
}

// 勝者表示を消す（プレイヤー削除・変更・次のゲーム開始時）
export function clearWin(state) {
  if (state.phase !== 'init') return state; // ゲーム中は着席変更できない
  return { ...state, winners: [], hands: Array(SEATS).fill(null) };
}

// 初期状態へ戻す（ゲームを止める・全員未着席など）
export function toInit(state) {
  return { ...state, phase: 'init', hands: Array(SEATS).fill(null), board: [], players: [], winners: [] };
}

// 暗転する席（プレイヤー決定戦で外れた人）
export function darkSeats(state) {
  if (state.phase === 'init') return [];
  return seatedIndexes(state).filter((i) => !state.players.includes(i));
}

/* ---------- 役の解析（役名・役を作っているカード・最強判定） ---------- */

// 5枚未満（PRE FLOP のハンド2枚だけ）の強さ。ストレート・フラッシュは無い
function partialScore(cards) {
  const counts = new Map();
  for (const c of cards) counts.set(c.r, (counts.get(c.r) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const top = groups[0][1];
  const pairs = groups.filter((g) => g[1] === 2).length;
  const cat = top === 4 ? 7 : top === 3 ? 3 : pairs >= 2 ? 2 : pairs === 1 ? 1 : 0;
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * BASE + (groups[i] ? groups[i][0] : 0);
  return score;
}

// cards の先頭 holeCount 枚がハンド、残りがボード。
// 返り値: { score, cat, name, madeHole: [bool, bool] }
//   madeHole … そのハンドのカードが「役そのもの」を作っているか（キッカーは含まない）
export function analyze(cards, holeCount = 2) {
  const n = cards.length;
  let best = { score: -1, idx: null, holeUsed: -1 };
  if (n >= 5) {
    for (let a = 0; a < n - 4; a++)
      for (let b = a + 1; b < n - 3; b++)
        for (let c = b + 1; c < n - 2; c++)
          for (let d = c + 1; d < n - 1; d++)
            for (let e = d + 1; e < n; e++) {
              const idx = [a, b, c, d, e];
              const score = eval5(idx.map((i) => cards[i]));
              const holeUsed = idx.filter((i) => i < holeCount).length;
              // 同じ強さなら、ハンドのカードを多く使う組み方を採用する
              if (score > best.score || (score === best.score && holeUsed > best.holeUsed)) {
                best = { score, idx, holeUsed };
              }
            }
  } else {
    best = { score: partialScore(cards), idx: cards.map((_, i) => i), holeUsed: holeCount };
  }

  const cat = categoryOf(best.score);
  const combo = best.idx.map((i) => cards[i]);
  const rankCount = new Map();
  for (const c of combo) rankCount.set(c.r, (rankCount.get(c.r) || 0) + 1);

  let made;
  if (cat === 0) made = [];                                   // ハイカード: 強調なし
  else if (cat === 4 || cat === 5 || cat === 6 || cat === 8) made = best.idx; // 5枚全部
  else made = best.idx.filter((i) => rankCount.get(cards[i].r) >= 2);        // ペア・スリー・フォー

  return {
    score: best.score,
    cat,
    name: HAND_NAMES[cat],
    madeHole: [made.includes(0), made.includes(1)],
  };
}

// 一番強い人（同じ強さなら全員）。infos は { 席番号: analyze の結果 }
export function strongestSeats(infos) {
  const seats = Object.keys(infos).map(Number);
  if (!seats.length) return [];
  const best = Math.max(...seats.map((s) => infos[s].score));
  return seats.filter((s) => infos[s].score === best);
}

/* ---------- ドローのチャンス（FLOP/TURN） ---------- */

export const DRAW_LABELS = {
  FD: 'FDチャンス！',
  OESD: 'OESDチャンス！',
  GSSD: 'GSSDチャンス！',
  DBB: 'ダブルベリーチャンス！',
  MONSTER: 'モンスタードロー！', // FDとストレートドローが重なっている
  SFD: 'ストフラドロー！', // ストレートフラッシュ(ロイヤル含む)でしか勝てない
  LOWSD: '下SDチャンス！', // ダブルベリー／OESDだが、上側のストレートは他の人に潰されていて、下側でしか勝てない
};

// 次の1枚でストレートが完成するランク（A=1/14）。すでにストレートがある時は null
function straightOuts(cards) {
  const has = new Set(cards.map((c) => c.r));
  if (has.has(14)) has.add(1);
  const outs = new Set();
  for (let low = 1; low <= 10; low++) {
    const missing = [];
    for (let r = low; r < low + 5; r++) if (!has.has(r)) missing.push(r);
    if (missing.length === 0) return null;
    if (missing.length === 1) outs.add(missing[0]);
  }
  return { has, outs };
}

// ストレートドローの種類と完成するランク。ドローがなければ null（すでにストレート／完成札なし／3種類以上は対象外）
export function straightDrawInfo(cards) {
  const st = straightOuts(cards);
  if (!st || st.outs.size === 0) return null;
  const type = straightDrawType(st.has, st.outs);
  if (!type) return null;
  return { type, outs: [...st.outs].map((r) => (r === 1 ? 14 : r)).sort((a, b) => a - b) };
}

// 4連続の両端が完成札ならオープンエンド、そうでなければダブルベリー（完成札が2種類のとき）
function straightDrawType(has, outs) {
  if (outs.size === 1) return 'GSSD';
  if (outs.size !== 2) return null;
  for (let low = 1; low <= 11; low++) {
    if ([0, 1, 2, 3].every((k) => has.has(low + k)) && outs.has(low - 1) && outs.has(low + 4)) return 'OESD';
  }
  return 'DBB';
}

// 現在負けている人が、特定のドローを引いたら単独で勝てるか。
// hands: { 席: [c,c] }, players: 席の配列, board: 見えているボード(3枚=FLOP / 4枚=TURN)
// 返り値: { 席: { type, label, outs(勝てる札の枚数) } }（FDとストレートドローが重なれば MONSTER、ストレートフラッシュでしか勝てなければ SFD）（チャンスのある席だけ）
export function drawChances(hands, players, board) {
  const result = {};
  if (board.length !== 3 && board.length !== 4) return result;
  if (players.length < 2) return result;

  const current = {};
  for (const p of players) current[p] = evaluate7([...hands[p], ...board]);
  const top = Math.max(...players.map((p) => current[p]));

  const dead = new Set();
  const key = (c) => c.r * 4 + c.s;
  for (const p of players) for (const c of hands[p]) dead.add(key(c));
  for (const c of board) dead.add(key(c));
  const deck = newDeck().filter((c) => !dead.has(key(c)));

  const wins = (p, extra) => {
    const mine = evaluate7([...hands[p], ...board, extra]);
    return players.every((q) => q === p || evaluate7([...hands[q], ...board, extra]) < mine);
  };

  for (const p of players) {
    if (current[p] === top) continue; // 今トップなら対象外
    const all = [...hands[p], ...board];
    // フラッシュドロー: 同じスートがちょうど4枚で、ハンドのカードを1枚以上使っている
    let fdSuit = -1;
    let fdWin = [];
    for (let s = 0; s < 4; s++) {
      const same = all.filter((c) => c.s === s);
      if (same.length === 4 && hands[p].some((c) => c.s === s)) {
        fdSuit = s;
        fdWin = deck.filter((c) => c.s === s && wins(p, c));
      }
    }
    // ストレートドロー
    let stType = null;
    let stWin = [];
    let isStOut = () => false;
    const st = straightOuts(all);
    if (st && st.outs.size > 0) {
      stType = straightDrawType(st.has, st.outs);
      if (stType) {
        isStOut = (c) => st.outs.has(c.r) || (c.r === 14 && st.outs.has(1));
        stWin = deck.filter((c) => isStOut(c) && wins(p, c));
      }
    }
    if (!fdWin.length && !stWin.length) continue;

    // 勝てる札がすべてストレートフラッシュ(ロイヤル含む)になる札だけ → 特殊演出
    const isSF = (c) => categoryOf(evaluate7([...hands[p], ...board, c])) === 8;
    const sfOnly = [...fdWin, ...stWin].every(isSF);

    let type;
    if (sfOnly) {
      type = 'SFD';
    } else if (fdWin.length && stWin.length) {
      // 両方のドローで勝てる札がある。ただしフラッシュのスートの札は、ストレート側の札でもある(ストレートフラッシュ目)。
      // 片方の「専用の札」(もう片方を完成させない札)で勝てないドローは、判定に使わない
      const fdOnly = fdWin.filter((c) => !isStOut(c));
      const stOnly = stWin.filter((c) => c.s !== fdSuit);
      if (fdOnly.length && stOnly.length) type = 'MONSTER';
      else if (fdOnly.length) type = 'FD';
      else if (stOnly.length) type = stType;
      else type = 'MONSTER'; // 勝てるのが両方を同時に完成させる札だけ
    } else {
      type = fdWin.length ? 'FD' : stType;
    }
    // ダブルベリー／OESDで、勝てるのが下側の完成札(ランクの小さい方)だけ → 上側は他の人に潰されている
    if ((type === 'DBB' || type === 'OESD') && stWin.length) {
      const rankOf = (c) => (st.outs.has(c.r) ? c.r : 1); // A は 14 か 1
      // 上側がフラッシュ側の札で勝てる場合は「潰されている」とは言えないので、フラッシュの勝ち札も含めて見る
      const wonRanks = new Set([...stWin, ...fdWin].filter(isStOut).map(rankOf));
      if (wonRanks.size === 1 && [...wonRanks][0] === Math.min(...st.outs)) type = 'LOWSD';
    }
    // 勝てる札は重複なしで数える
    const outs = new Set([...fdWin, ...stWin].map(key)).size;
    result[p] = { type, label: DRAW_LABELS[type], outs };
  }
  return result;
}

/* ---------- フラッシュ系のドローがいるか（RIVERのめくり方を変えるため） ---------- */

// 誰か1人でも、フラッシュドロー（同スート4枚）か、ストレートフラッシュドロー（同スートの4枚が5連続の枠に収まる。
// フラッシュ完成済みでストフラ目がある場合を含む）を持っているか。ハンドのカードを1枚以上使っている場合だけ数える。
// 勝てるかどうかは関係なく、「リバーのスート次第で結果が変わる人がいるか」を見る。
export function hasFlushOrSFDraw(hands, players, board) {
  for (const p of players) {
    const hand = hands[p];
    if (!hand) continue;
    const all = [...hand, ...board];
    for (let s = 0; s < 4; s++) {
      if (!hand.some((c) => c.s === s)) continue;
      const suited = all.filter((c) => c.s === s);
      if (suited.length === 4) return true;
      if (suited.length >= 5) {
        const st = straightOuts(suited);
        if (st && st.outs.size > 0) return true;
      }
    }
  }
  return false;
}

/* ---------- まくられない役が完成しているか（めくり演出を速くするため） ---------- */

// 誰か1人が、残りの札がどう出ても（見えていない札ぜんぶを考慮して）他の誰にも負けない状態か。
// 引き分けまでは負けとしない。board は見えているボード（3枚=FLOP / 4枚=TURN）。
export function hasLockedLeader(hands, players, board) {
  if (players.length < 2 || (board.length !== 3 && board.length !== 4)) return false;
  const key = (c) => c.r * 4 + c.s;
  const dead = new Set();
  for (const p of players) for (const c of hands[p]) dead.add(key(c));
  for (const c of board) dead.add(key(c));
  const deck = newDeck().filter((c) => !dead.has(key(c)));
  const need = 5 - board.length;
  // 現在の最高が候補（最高が複数なら全員を調べる）
  const now = {};
  for (const p of players) now[p] = evaluate7([...hands[p], ...board]);
  const top = Math.max(...players.map((p) => now[p]));
  const alive = new Set(players.filter((p) => now[p] === top));
  // 残りの札の全組み合わせで、候補が誰かに負けたら脱落させる
  const check = (extra) => {
    const full = [...board, ...extra];
    const val = {};
    for (const p of players) val[p] = evaluate7([...hands[p], ...full]);
    const best = Math.max(...players.map((p) => val[p]));
    for (const p of [...alive]) if (val[p] < best) alive.delete(p);
  };
  if (need === 1) {
    for (const c of deck) { check([c]); if (!alive.size) return false; }
  } else {
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) { check([deck[i], deck[j]]); if (!alive.size) return false; }
  }
  return alive.size > 0;
}

/* ---------- 豪華ハンド（AK・AQ・TT以上のペア） ---------- */

export function isPremium(hand) {
  if (!hand) return false;
  const [a, b] = [hand[0].r, hand[1].r].sort((x, y) => y - x);
  if (a === b) return a >= 10;                 // TT, JJ, QQ, KK, AA
  return a === 14 && (b === 13 || b === 12);   // AK, AQ（スートは問わない）
}

/* ---------- 名前の幅制限（全角7文字／半角14文字） ---------- */

export const NAME_MAX_WIDTH = 14;

function charWidth(ch) {
  const c = ch.codePointAt(0);
  // 半角: ASCII・半角カナ
  if (c <= 0x7e || (c >= 0xff61 && c <= 0xff9f)) return 1;
  return 2;
}

// 表示に必要な幅（em）。席の幅に合わせて文字サイズを縮めるのに使う
export function nameEm(name) {
  let em = 0;
  for (const ch of name) em += charWidth(ch) === 1 ? 0.62 : 1.02;
  return Math.max(em, 1);
}

// 幅が超えた部分は切り捨てる（入力中は trim=false で前後の空白を残す）
export function clampName(name, trim = true) {
  let w = 0;
  let out = '';
  for (const ch of trim ? name.trim() : name) {
    const cw = charWidth(ch);
    if (w + cw > NAME_MAX_WIDTH) break;
    w += cw;
    out += ch;
  }
  return out;
}

/* ---------- 名前一覧 ---------- */

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortNames = (names) => names.slice().sort((a, b) => a.localeCompare(b, 'ja') || byName(a, b));

// 全ての名前（昇順）
export function allNames(state) {
  return sortNames(state.names);
}

// 着席していない名前だけ（昇順）
export function selectableNames(state) {
  const seated = new Set(state.seats.filter(Boolean));
  return sortNames(state.names.filter((n) => !seated.has(n)));
}

// 名前を一覧に追加（同名は追加しない）
export function addName(names, name) {
  return names.includes(name) ? names : [...names, name];
}

// 席に座らせる。座れない時は null を返す（同名がすでに着席中）
export function seatPlayer(state, seat, name) {
  if (state.seats.includes(name)) return null;
  const seats = state.seats.slice();
  seats[seat] = name;
  return { ...clearWin(state), seats, names: addName(state.names, name) };
}

// 席を空ける
export function unseat(state, seat) {
  const seats = state.seats.slice();
  seats[seat] = null;
  return { ...clearWin(state), seats };
}

// 全シートを未着席に（ゲーム中なら初期状態へ）
export function unseatAll(state) {
  return { ...toInit(state), seats: Array(SEATS).fill(null) };
}

// 名前を一覧から消す（着席中の席はそのまま）
export function removeName(state, name) {
  return { ...state, names: state.names.filter((n) => n !== name) };
}
