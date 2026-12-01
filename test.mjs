// 実行: node test.mjs
import assert from 'node:assert/strict';
import {
  newDeck, shuffle, evaluate7, eval5, categoryOf, findWinners, initialState,
  advance, buttonKind, visibleBoardCount, darkSeats, clampName, clearWin, toInit,
  seatPlayer, unseat, unseatAll, removeName, allNames, selectableNames, addName,
} from './logic.js';

// "As Kh 7d 7c 2s" のような文字列からカードを作る（S=0 H=1 D=2 C=3）
const SUIT = { s: 0, h: 1, d: 2, c: 3 };
const RANK = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
const cards = (str) => str.trim().split(/\s+/).map((t) => ({
  r: RANK[t[0]] || Number(t[0]), s: SUIT[t[1]],
}));
const cat7 = (str) => categoryOf(evaluate7(cards(str)));
let passed = 0;
const ok = (name, fn) => { fn(); passed++; };

// --- 役のカテゴリ ---
ok('ストレートフラッシュ', () => assert.equal(cat7('9h 8h 7h 6h 5h Ad 2c'), 8));
ok('ロイヤル', () => assert.equal(cat7('Ah Kh Qh Jh Th 2d 3c'), 8));
ok('フォーカード', () => assert.equal(cat7('9h 9s 9d 9c 5h Ad 2c'), 7));
ok('フルハウス', () => assert.equal(cat7('9h 9s 9d 5c 5h Ad 2c'), 6));
ok('フルハウス(スリーカード2組)', () => assert.equal(cat7('9h 9s 9d 5c 5h 5d 2c'), 6));
ok('フラッシュ', () => assert.equal(cat7('Ah 9h 7h 6h 2h Kd Qc'), 5));
ok('ストレート', () => assert.equal(cat7('9h 8s 7d 6c 5h Ad 2c'), 4));
ok('ホイール(A-5)', () => assert.equal(cat7('Ah 2s 3d 4c 5h 9d Kc'), 4));
ok('スリーカード', () => assert.equal(cat7('9h 9s 9d 6c 5h Ad 2c'), 3));
ok('ツーペア', () => assert.equal(cat7('9h 9s 6d 6c 5h Ad 2c'), 2));
ok('ツーペア(3組)', () => assert.equal(cat7('9h 9s 6d 6c 2h 2d Ac'), 2));
ok('ワンペア', () => assert.equal(cat7('9h 9s 7d 6c 4h Ad 2c'), 1));
ok('ハイカード', () => assert.equal(cat7('9h 8s 6d 4c 3h Ad 2c'), 0));
ok('A-2-3-4 + K はストレートではない', () => assert.equal(cat7('Ah 2s 3d 4c Kh 9d Jc'), 0));
ok('K-A-2-3-4 は回り込まない', () => assert.equal(cat7('Kh Ah 2s 3d 4c 9d Jc'), 0));
ok('フラッシュは5枚以上でも成立', () => assert.equal(cat7('Ah 9h 7h 6h 2h 3h Qc'), 5));

// --- 強さの比較 ---
const v = (s) => evaluate7(cards(s));
ok('ホイールは6ハイ未満', () => assert.ok(v('Ah 2s 3d 4c 5h 9d Kc') < v('2h 3s 4d 5c 6h 9d Kc')));
ok('ストレートはロイヤルより弱い', () => assert.ok(v('9h 8s 7d 6c 5h Ad 2c') < v('Ah Kh Qh Jh Th 2d 3c')));
ok('キッカー比較', () => assert.ok(v('Ah Ks 7d 7c 2s 3d 4c') > v('Ah Qs 7d 7c 2s 3d 4c')));
ok('ツーペアは上のペア優先', () => assert.ok(v('Kh Ks 2d 2c 9s 4d 6c') > v('Qh Qs Jd Jc Ts 4d 6c')));
ok('フルハウスはスリーカード優先', () => assert.ok(v('8h 8s 8d 2c 2h Ad Kc') > v('7h 7s 7d Ac Ah 3d 4c')));
ok('同じ役・同じ数字は同点(スートは無関係)', () =>
  assert.equal(v('Ah Ks 7d 7c 2s 3d 4c'), v('Ad Kc 7h 7s 2d 3h 4s')));
ok('ボードの役が最強なら同点', () => {
  // 両者ともボードのロイヤルが最強役
  const board = cards('Ah Kh Qh Jh Th');
  const hands = [cards('2c 3c'), cards('2d 3d')];
  assert.deepEqual(findWinners([0, 1], hands, board), [0, 1]);
});
ok('勝者の判定', () => {
  const board = cards('2h 7d 9c Jh 3s');
  const hands = [cards('Ac As'), cards('Kc Kd'), cards('7h 7c')]; // 2番目の席だけ空ける
  assert.deepEqual(findWinners([0, 1, 2], hands, board), [2]);
});
ok('eval5 は 5枚のみ', () => assert.equal(categoryOf(eval5(cards('2h 2s 2d 2c 3h'))), 7));

// --- 役の出現頻度（7枚）が理論値に近いこと ---
ok('役の出現確率(理論値との比較)', () => {
  const N = 60000;
  const cnt = Array(9).fill(0);
  // 再現性のある疑似乱数
  let seed = 12345;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < N; i++) cnt[categoryOf(evaluate7(shuffle(newDeck(), rng).slice(0, 7)))]++;
  const expected = [0.1741, 0.4382, 0.2355, 0.0483, 0.0462, 0.0303, 0.0260, 0.00168, 0.00031];
  for (let c = 0; c <= 6; c++) {
    const p = cnt[c] / N;
    const tol = 4 * Math.sqrt(expected[c] * (1 - expected[c]) / N); // 4σ
    assert.ok(Math.abs(p - expected[c]) < tol, `cat ${c}: got ${p.toFixed(4)} exp ${expected[c]}`);
  }
});

// --- デッキ ---
ok('デッキは52枚で重複なし', () => {
  const d = shuffle(newDeck());
  assert.equal(d.length, 52);
  assert.equal(new Set(d.map((c) => c.r * 10 + c.s)).size, 52);
});

// --- ゲーム進行 ---
const seatUp = (n) => {
  const s = initialState();
  for (let i = 0; i < n; i++) s.seats[i] = 'P' + i;
  return s;
};
ok('1人以下ではSTARTが出ない', () => {
  assert.equal(buttonKind(seatUp(0)), null);
  assert.equal(buttonKind(seatUp(1)), null);
  assert.equal(buttonKind(seatUp(2)), 'START');
});
ok('進行: START→FLOP→TURN→RIVER', () => {
  let s = seatUp(3);
  s = advance(s);
  assert.equal(s.phase, 'preflop');
  assert.equal(visibleBoardCount(s.phase), 0);
  assert.equal(s.hands.filter(Boolean).length, 3);
  assert.equal(s.board.length, 5);
  s = advance(s); assert.equal(visibleBoardCount(s.phase), 3);
  s = advance(s); assert.equal(visibleBoardCount(s.phase), 4);
  s = advance(s); assert.equal(s.phase, 'river'); assert.equal(visibleBoardCount(s.phase), 5);
  assert.ok(s.winners.length >= 1);
});
ok('配られたカードは全て別', () => {
  const s = advance(seatUp(9));
  const all = [...s.hands.flat().filter(Boolean), ...s.board];
  assert.equal(all.length, 23);
  assert.equal(new Set(all.map((c) => c.r * 10 + c.s)).size, 23);
});
ok('勝者1人→RESET→初期状態(WIN保持)', () => {
  let s = seatUp(2);
  // 勝者が1人になる状態を作る
  for (;;) {
    s = advance(seatUp(2));
    while (s.phase !== 'river') s = advance(s);
    if (s.winners.length === 1) break;
  }
  assert.equal(buttonKind(s), 'RESET');
  const w = s.winners.slice();
  s = advance(s);
  assert.equal(s.phase, 'init');
  assert.deepEqual(s.winners, w);
  assert.deepEqual(s.board, []);
  // 着席変更でWIN消去
  s = clearWin(s);
  assert.deepEqual(s.winners, []);
  assert.ok(s.hands.every((h) => h === null));
});
ok('引き分け→PLAY OFF→勝者のみで再開・敗者は暗転', () => {
  // 全員が同点になる状況を決め打ちで作る
  const s0 = seatUp(3);
  const tied = {
    ...s0, phase: 'river', players: [0, 1, 2],
    board: cards('Ah Kh Qh Jh Th'),
    hands: [cards('2c 3c'), cards('2d 3d'), cards('9c 9d'), ...Array(6).fill(null)],
  };
  tied.winners = findWinners(tied.players, tied.hands, tied.board);
  assert.deepEqual(tied.winners, [0, 1, 2]);
  assert.equal(buttonKind(tied), 'PLAYOFF');

  // 3人中2人が勝者のケース
  const two = { ...tied, board: cards('2h 2s 5d 8c Jh'), hands: [cards('2c 3c'), cards('2d 3d'), cards('7c 9d'), ...Array(6).fill(null)] };
  two.winners = findWinners(two.players, two.hands, two.board);
  assert.deepEqual(two.winners, [0, 1]);
  const p = advance(two);
  assert.equal(p.phase, 'preflop');
  assert.deepEqual(p.players, [0, 1]);
  assert.deepEqual(p.winners, []);
  assert.deepEqual(darkSeats(p), [2]);
  assert.equal(p.hands[2], null);
  assert.equal(p.hands[0].length, 2);
  // 決定戦中も席の名前は残る
  assert.equal(p.seats[2], 'P2');
  // 決定戦の最後でRESETしたら暗転は消える
  let q = p;
  while (q.phase !== 'river') q = advance(q);
  while (buttonKind(q) === 'PLAYOFF') { q = advance(q); while (q.phase !== 'river') q = advance(q); }
  q = advance(q);
  assert.equal(q.phase, 'init');
  assert.deepEqual(darkSeats(q), []);
  assert.equal(q.winners.length, 1);
});
ok('ゲームを止める→初期状態', () => {
  let s = advance(seatUp(4));
  s = toInit(s);
  assert.equal(s.phase, 'init');
  assert.deepEqual(s.winners, []);
  assert.equal(buttonKind(s), 'START');
});

ok('折りたたみ時(4席)は後ろの席を参加扱いにしない', () => {
  const s = seatUp(0);
  s.seats[0] = 'A'; s.seats[5] = 'B'; s.seats[7] = 'C';
  assert.equal(buttonKind(s, 4), null);      // 見えている席は1人だけ
  assert.equal(buttonKind(s, 9), 'START');
  s.seats[2] = 'D';
  const g = advance(s, undefined, 4);
  assert.deepEqual(g.players, [0, 2]);
  assert.equal(g.hands[5], null);
});

// --- 名前の幅 ---
ok('全角4文字', () => assert.equal(clampName('あいうえお'), 'あいうえ'));
ok('半角8文字', () => assert.equal(clampName('abcdefghij'), 'abcdefgh'));
ok('混在', () => assert.equal(clampName('あaいbうcえd'), 'あaいbう'));
ok('半角カナは半角扱い', () => assert.equal(clampName('ｱｲｳｴｵｶｷｸｹ'), 'ｱｲｳｴｵｶｷｸ'));
ok('前後の空白は除去', () => assert.equal(clampName('  ab '), 'ab'));

// --- 名前一覧 ---
ok('着席すると一覧に追加され、着席中は選択肢から消える', () => {
  let s = initialState();
  s = seatPlayer(s, 0, 'ばりー');
  s = seatPlayer(s, 1, 'Zed');
  s = seatPlayer(s, 2, 'あきら');
  s = unseat(s, 0);
  assert.deepEqual(allNames(s).length, 3);
  assert.deepEqual(selectableNames(s), ['ばりー']);
  assert.equal(s.seats[0], null);
});
ok('同名は一覧に重複追加されない', () => {
  assert.deepEqual(addName(['a', 'b'], 'a'), ['a', 'b']);
  let s = seatPlayer(initialState(), 0, 'abc');
  s = unseat(s, 0);
  s = seatPlayer(s, 3, 'abc');
  assert.deepEqual(s.names, ['abc']);
});
ok('着席中の同名は座れない', () => {
  const s = seatPlayer(initialState(), 0, 'abc');
  assert.equal(seatPlayer(s, 1, 'abc'), null);
});
ok('昇順(五十音)', () => {
  let s = initialState();
  s = { ...s, names: ['う', 'あ', 'い', 'B', 'a'] };
  const names = allNames(s);
  assert.deepEqual(names.slice(names.indexOf('あ')), ['あ', 'い', 'う']);
});
ok('名前削除: 一覧から消えるが着席はそのまま', () => {
  let s = seatPlayer(initialState(), 0, 'abc');
  s = removeName(s, 'abc');
  assert.deepEqual(s.names, []);
  assert.equal(s.seats[0], 'abc');
});
ok('全員未着席: ゲーム中でも初期状態に戻る', () => {
  let s = initialState();
  for (let i = 0; i < 3; i++) s = seatPlayer(s, i, 'P' + i);
  s = advance(s);
  s = unseatAll(s);
  assert.equal(s.phase, 'init');
  assert.ok(s.seats.every((n) => n === null));
  assert.equal(s.names.length, 3); // 名前一覧は残る
});
ok('着席変更でWIN表示が消える', () => {
  let s = initialState();
  s = seatPlayer(s, 0, 'a'); s = seatPlayer(s, 1, 'b');
  s = { ...s, winners: [0], hands: [cards('As Ah'), ...Array(8).fill(null)] };
  s = unseat(s, 1);
  assert.deepEqual(s.winners, []);
});
ok('入力中の幅制限は空白を保持', () => assert.equal(clampName('a ', false), 'a '));

console.log(`OK: ${passed} tests passed`);
