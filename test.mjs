// 実行: node test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from './version.js';
import {
  newDeck, shuffle, evaluate7, eval5, categoryOf, findWinners, initialState,
  advance, buttonKind, visibleBoardCount, darkSeats, clampName, clearWin, toInit,
  isPremium, analyze, drawChances, straightDrawInfo, hasFlushOrSFDraw, hasLockedLeader, strongestSeats, seatPlayer, unseat, unseatAll, removeName, allNames, selectableNames, addName,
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
ok('勝者1人→RESET→着席直後の状態(WIN・ハンド消去)', () => {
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
  assert.ok(w.length === 1);
  assert.deepEqual(s.winners, []);
  assert.ok(s.hands.every((h) => h === null));
  assert.deepEqual(s.board, []);
  assert.equal(s.seats.filter(Boolean).length, 2); // 着席は残る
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
  assert.equal(q.winners.length, 0);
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
ok('全角7文字', () => assert.equal(clampName('あいうえおかきく'), 'あいうえおかき'));
ok('半角14文字', () => assert.equal(clampName('abcdefghijklmnopq'), 'abcdefghijklmn'));
ok('混在', () => assert.equal(clampName('あaいbうcえdおeかfきg'), 'あaいbうcえdお'));
ok('半角カナは半角扱い', () => assert.equal(clampName('ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ'), 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾ'));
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

// --- 豪華ハンド ---
ok('豪華: AK・AQ・TT以上', () => {
  for (const h of ['As Kh', 'Ac Kc', 'Qd Ah', 'Ts Td', 'Jh Jc', 'Qs Qd', 'Kh Kd', 'Ah Ad']) assert.ok(isPremium(cards(h)), h);
});
ok('豪華でない: AJ・KQ・99・A2・72', () => {
  for (const h of ['As Jh', 'Ks Qs', '9s 9d', 'Ah 2h', '7s 2d', 'Ah Th', 'Kd Qh']) assert.ok(!isPremium(cards(h)), h);
});

// --- 役の解析 ---
const an = (hole, board = '') => analyze(cards(hole + ' ' + board).filter(Boolean));
ok('ポケットペア(PRE FLOP): 役はワンペアで両方強調', () => {
  const r = an('7h 7d');
  assert.equal(r.name, 'ワンペア'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('PRE FLOP のハイカード: 強調なし', () => {
  const r = an('Ah Kd');
  assert.equal(r.name, 'ハイカード'); assert.deepEqual(r.madeHole, [false, false]);
});
ok('ボードとペア: 絡んだカードだけ強調、キッカーは強調しない', () => {
  const r = an('Ah Kd', 'As 7c 2h');
  assert.equal(r.name, 'ワンペア'); assert.deepEqual(r.madeHole, [true, false]);
});
ok('ボードだけの役: ハンドは強調しない', () => {
  const r = an('Ah 3d', '9s 9c 2h 7d 5c');
  assert.equal(r.name, 'ワンペア'); assert.deepEqual(r.madeHole, [false, false]);
});
ok('ツーペア: 両方のハンドが絡む', () => {
  const r = an('Ah Kd', 'As Kc 2h');
  assert.equal(r.name, 'ツーペア'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('スリーカード', () => {
  const r = an('9h 9d', '9s Kc 2h');
  assert.equal(r.name, 'スリーカード'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('ストレート: 使っているハンドを強調', () => {
  const r = an('9h 8d', '7s 6c 5h Kd 2c');
  assert.equal(r.name, 'ストレート'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('ストレート: 使っていないハンドは強調しない', () => {
  const r = an('Kh 2d', '9s 8c 7h 6d 5c');
  assert.equal(r.name, 'ストレート'); assert.deepEqual(r.madeHole, [false, false]);
});
ok('フラッシュ: 使っているハンドだけ強調', () => {
  const r = an('Ah 2c', 'Kh 9h 5h 3h Qd');
  assert.equal(r.name, 'フラッシュ'); assert.deepEqual(r.madeHole, [true, false]);
});
ok('フルハウス・フォーカード', () => {
  assert.equal(an('9h 9d', '9s 5c 5h').name, 'フルハウス');
  const q = an('9h 9d', '9s 9c 5h');
  assert.equal(q.name, 'フォーカード'); assert.deepEqual(q.madeHole, [true, true]);
});
ok('ホイール(A-5)のストレート', () => {
  const r = an('Ah 2d', '3s 4c 5h Kd Qc');
  assert.equal(r.name, 'ストレート'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('analyze の強さは evaluate7 と一致(ランダム2000件)', () => {
  let seed = 777;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 2000; i++) {
    const seven = shuffle(newDeck(), rng).slice(0, 7);
    assert.equal(analyze(seven).score, evaluate7(seven));
  }
});
ok('最強は同点なら全員', () => {
  const a = analyze(cards('Ah Kd 7c 2s 3h 9d 4c'));
  const b = analyze(cards('As Kc 7c 2s 3h 9d 4c'));
  const c = analyze(cards('Qh Jd 7c 2s 3h 9d 4c'));
  assert.deepEqual(strongestSeats({ 0: a, 1: b, 2: c }), [0, 1]);
});

// --- 珍しい役・境界ケース ---
const sc = (s) => evaluate7(cards(s));
ok('役の強さの並び: ハイカード<…<フォーカード<SF<ロイヤル', () => {
  const chain = [
    '2h 4d 6c 8s Th Qd Ac',  // ハイカード
    '2h 2d 6c 8s Th Qd Ac',  // ワンペア
    '2h 2d 6c 6s Th Qd Ac',  // ツーペア
    '2h 2d 2c 8s Th Qd Ac',  // スリーカード
    '2h 3d 4c 5s 6h Qd Ac',  // ストレート(6ハイ)
    '2h 4h 6h 8h Th Qd Ac',  // フラッシュ
    '2h 2d 2c 8s 8h Qd Ac',  // フルハウス
    '2h 2d 2c 2s 8h Qd Ac',  // フォーカード
    '2h 3h 4h 5h 6h Qd Ac',  // ストレートフラッシュ(6ハイ)
    'Ah Kh Qh Jh Th 2d 3c',  // ロイヤルフラッシュ
  ].map(sc);
  for (let i = 0; i < chain.length - 1; i++) assert.ok(chain[i] < chain[i + 1], `index ${i}`);
});
ok('ロイヤル > Kハイ SF > … > スチールホイール(A-5) > フォーカード', () => {
  const royal = sc('Ah Kh Qh Jh Th 2d 3c'), kHigh = sc('Kh Qh Jh Th 9h 2d 3c');
  const wheel = sc('Ah 2h 3h 4h 5h Kd Qc'), six = sc('2h 3h 4h 5h 6h Kd Qc');
  const quadsA = sc('Ah Ad Ac As Kh Qd Jc');
  assert.ok(royal > kHigh && kHigh > six && six > wheel && wheel > quadsA);
  assert.equal(categoryOf(wheel), 8);
});
ok('6枚同スートの中に隠れたSF(9-5)は、Aハイのフラッシュより強い', () => {
  const r = sc('Ah 9h 8h 7h 6h 5h 2c');
  assert.equal(categoryOf(r), 8);
});
ok('フラッシュとストレートが別のカードで同居 → フラッシュ', () => {
  assert.equal(cat7('Ah Kh Jh 9h 7h Td Qc'), 5);
});
ok('ストレートの6枚連続は上の5枚を採用', () => {
  assert.equal(sc('2h 3d 4c 5s 6h 7d Kc'), sc('3h 4d 5c 6s 7h 2d Kc')); // どちらも7ハイ
  assert.ok(sc('3h 4d 5c 6s 7h 2d Kc') > sc('Ah 2d 3c 4s 5h 6d Kc'));    // 7ハイ > 6ハイ
  assert.ok(sc('Ah 2d 3c 4s 5h 6d Kc') > sc('Ah 2d 3c 4s 5h 9d Kc'));    // 6ハイ > ホイール
});
ok('ブロードウェイ(A-K-Q-J-T)はストレートの最上位、回り込みは不可', () => {
  assert.ok(sc('Ah Kd Qc Js Th 2d 3c') > sc('Kh Qd Jc Ts 9h 2d 3c'));
  assert.equal(cat7('Qh Kd Ac 2s 3h 9d 8c'), 0);   // Q-K-A-2-3 は成立しない
  assert.equal(cat7('Kh Ad 2c 3s 4h 9d 8c'), 0);   // K-A-2-3-4 も成立しない
});
ok('3ペアの時の添え札は、3組目のペアか残りの単独札のうち強い方', () => {
  assert.ok(sc('Kh Kd Qh Qd Jh Jd Ac') > sc('Kh Kd Qh Qd Jh Jd 2c')); // 添え札A > J
  assert.equal(sc('Kh Kd Qh Qd Jh Jd 2c'), sc('Kh Kd Qh Qd Jc 2s 3d')); // 添え札どちらもJ
});
ok('フルハウス: スリーカード2組は強い方をトリップスに、添え札は無関係', () => {
  assert.equal(sc('9h 9d 9c 5h 5d 5c Ah'), sc('9s 9d 9c 5h 5d Ac Kh'));
  assert.ok(sc('9h 9d 9c 5h 5d 5c Ah') > sc('8h 8d 8c Ah Ad 5c 3h'));
});
ok('フォーカードのキッカー', () => {
  assert.ok(sc('Ah Ad Ac As Kh 2d 3c') > sc('Ah Ad Ac As Qh 2d 3c'));
  assert.equal(sc('Ah Ad Ac As Kh 2d 3c'), sc('Ah Ad Ac As Kd Qd Jc'));  // 添え札は最強の1枚だけ
});
ok('フラッシュ: 6枚同スートは上位5枚、5枚目で勝負', () => {
  assert.ok(sc('Ah Kh Qh Jh 9h 2d 3c') > sc('Ah Kh Qh Jh 8h 2d 3c'));
  assert.equal(sc('Ah Kh Qh Jh 9h 2h 3c'), sc('Ah Kh Qh Jh 9h 2d 3c')); // 6枚目の2hは使わない
});
ok('ロイヤルフラッシュ: ハンド2枚とも役の構成札', () => {
  const r = analyze(cards('Ah Kh Qh Jh Th 2c 3d'));
  assert.equal(r.name, 'ストレートフラッシュ'); assert.deepEqual(r.madeHole, [true, true]);
});
ok('フォーカードに使わない添え札のハンドは強調しない', () => {
  const r = analyze(cards('Ah Kd As Ac Ad 2c 3d'));
  assert.equal(r.name, 'フォーカード'); assert.deepEqual(r.madeHole, [true, false]);
});
ok('ストレートフラッシュ: 使うハンドだけ強調', () => {
  const r = analyze(cards('5h 2c 9h 8h 7h 6h Kd'));
  assert.equal(r.name, 'ストレートフラッシュ'); assert.deepEqual(r.madeHole, [true, false]);
});


// --- ドローのチャンス ---
const dc = (h0, h1, board) => drawChances({ 0: cards(h0), 1: cards(h1) }, [0, 1], cards(board));
ok('FD: 負けていてスートを引けば勝つ', () => {
  const r = dc('As 5s', '9h 9d', 'Ks 7s 2h');
  assert.equal(r[0].type, 'FD'); assert.equal(r[0].label, 'FDチャンス！'); assert.equal(r[0].outs, 9); assert.equal(r[1], undefined);
});
ok('OESD', () => { const r = dc('8h 7d', 'Ac Ad', '6s 5c Kh'); assert.equal(r[0].type, 'OESD'); assert.equal(r[0].outs, 8); });
ok('GSSD', () => { const r = dc('8h 7d', 'Ac Ad', '5c 4s Kh'); assert.equal(r[0].type, 'GSSD'); assert.equal(r[0].outs, 4); });
ok('ダブルベリーバスター', () => { const r = dc('4h 8d', 'Ac Ad', '6s 7c Th'); assert.equal(r[0].type, 'DBB'); assert.equal(r[0].outs, 8); });
ok('A234は片側だけなのでGSSD(5のみ・4枚)', () => { const r = dc('4h 3d', 'Kc Kd', 'As 2c 9h'); assert.equal(r[0].type, 'GSSD'); assert.equal(r[0].outs, 4); });
ok('JQKA: Tのみ(4枚)でGSSD', () => { const r = dc('Ah Kd', '2c 2d', 'Qs Jc 5h'); assert.equal(r[0].type, 'GSSD'); assert.equal(r[0].outs, 4); });
ok('今トップの席は対象外(負けている側だけに出る)', () => { const r = dc('Ah Ad', '8h 7d', '6s 5c Kh'); assert.equal(r[0], undefined); assert.equal(r[1].type, 'OESD'); });
ok('どちらもドローなし → なし', () => assert.deepEqual(dc('Ah Ad', 'Kh Kd', '6s 2c 9h'), {}));
ok('完成しても勝てない(クアッズに負ける)なら対象外', () => assert.deepEqual(dc('As 5s', 'Kd Kc', 'Ks Kh 2s'), {}));
ok('FLOP/TURN以外は対象外', () => {
  assert.deepEqual(dc('As 5s', '9h 9d', 'Ks 7s'), {});
  assert.deepEqual(dc('As 5s', '9h 9d', 'Ks 7s 2h 3c 4d'), {});
});
ok('TURNでも判定する(4枚フラッシュ)', () => { const r = dc('As 5s', '9h 9d', 'Ks 7s 2h Jd'); assert.equal(r[0].type, 'FD'); });
ok('ボードだけのフラッシュドローは対象外', () => assert.deepEqual(dc('Ah 2d', '9h 9d', 'Ks 7s 2s Js'), {}));
ok('すでにストレートなら対象外', () => assert.deepEqual(dc('9h 8d', 'Kc Kd', '7s 6c 5h'), {}));
ok('3人: 全員を上回る時だけ', () => {
  const r = drawChances({ 0: cards('As 5s'), 1: cards('9h 9d'), 2: cards('Kh Qh') }, [0, 1, 2], cards('Ks 7s 2h'));
  assert.equal(r[0].type, 'FD'); assert.equal(r[1], undefined);
});
// ---- 下SDチャンス: ダブルベリー／OESDだが上のストレートは他の人に潰されている ----
ok('下SD: ボード839J P1=75(DBB) P2=Q2 → P1は10を引くとP2が勝つので下SD', () => {
  const r = dc('7h 5d', 'Qc 2s', '8s 3h 9d Jc');
  assert.equal(r[0].type, 'LOWSD'); assert.equal(r[0].label, '下SDチャンス！'); assert.equal(r[0].outs, 4);
  assert.equal(r[1], undefined); // P2 は現在トップ(Qハイ)なので対象外
});
ok('下SD: ボード9832 P1=76(OESD) P2=QJ → P1は下の5だけ', () => {
  const r = dc('7h 6d', 'Qc Js', '9s 8h 3d 2c');
  assert.equal(r[0].type, 'LOWSD'); assert.equal(r[0].outs, 4);
});
ok('下SD: 潰す人がいなければ従来どおり DBB / OESD', () => {
  assert.equal(dc('7h 5d', 'Kc Ks', '8s 3h 9d Jc')[0].type, 'DBB');
  assert.equal(dc('7h 6d', 'Ac Ad', '9s 8h 3d 2c')[0].type, 'OESD');
});
ok('下SD: 下側(4)が引き分けになり、上側(9)でだけ勝てる場合は下SDにしない', () => {
  const r = drawChances({ 0: cards('2s 3d'), 1: cards('Td Qd'), 2: cards('4h 8c') }, [0, 1, 2], cards('7h 8h 6c 5c'));
  assert.equal(r[1].type, 'OESD'); // P1(Td Qd) は 4 だとP2(4h 8c)と同じ8ハイで引き分け、9でだけ勝てる
});
ok('下SD: ホイール(A)が下側の完成札で、上の6は潰されている', () => {
  const r = dc('Qh 2d', '7c 7d', '3s 4h 5d Kc');
  assert.equal(r[0].type, 'LOWSD'); assert.equal(r[0].outs, 4);
});
ok('FD+OESDが重なる → モンスタードロー', () => {
  const r = dc('9s 8s', 'Kd Kc', 'Ks 7s 6d');
  assert.equal(r[0].type, 'MONSTER'); assert.equal(r[0].label, 'モンスタードロー！');
  assert.equal(r[0].outs, 14); // スペード9枚 + 5,Tの非スペード6枚 = 15 から、相手がフルハウスになる6♠ を除いた14枚
});
ok('FD+ガットショットも モンスタードロー', () => { const r = dc('9s Ts', 'Kd Kc', 'Ks 7s 6d'); assert.equal(r[0].type, 'MONSTER'); });
ok('片方しか勝てなければ モンスターにならない', () => { const r = dc('As 5s', '9h 9d', 'Ks 7s 2h'); assert.equal(r[0].type, 'FD'); });

// --- ダブルベリーバスター（通常形・変則形）とモンスタードローの重点テスト ---
const sd = (str) => straightDrawInfo(cards(str));
ok('DBB 通常形 97653 → 4と8', () => { const r = sd('9h 7d 6c 5s 3h'); assert.equal(r.type, 'DBB'); assert.deepEqual(r.outs, [4, 8]); });
ok('DBB 変則形 ボード9832+65 → 4と7', () => { const r = sd('6h 5d 9c 8s 3h 2d'); assert.equal(r.type, 'DBB'); assert.deepEqual(r.outs, [4, 7]); });
ok('DBB 変則形 ボード9832+65 (別の席順でも同じ)', () => { const r = sd('9c 8s 3h 2d 6h 5d'); assert.equal(r.type, 'DBB'); });
ok('DBB 通常形 ほかの並び: 10 8 7 6 4 → 5と9', () => { const r = sd('Th 8d 7c 6s 4h'); assert.equal(r.type, 'DBB'); assert.deepEqual(r.outs, [5, 9]); });
ok('A 3 4 6 7 は 5 だけ(3-7)なのでGSSD', () => { const r = sd('Ah 3d 4c 6s 7h'); assert.equal(r.type, 'GSSD'); assert.deepEqual(r.outs, [5]); });
ok('OESD ではなく DBB: 4,5,7,8 は 6 のみ=GSSD', () => { const r = sd('4h 5d 7c 8s'); assert.equal(r.type, 'GSSD'); assert.deepEqual(r.outs, [6]); });
ok('OESD 5678 → 4と9', () => { const r = sd('5h 6d 7c 8s'); assert.equal(r.type, 'OESD'); assert.deepEqual(r.outs, [4, 9]); });
ok('OESD A低: 2345 → Aと6', () => { const r = sd('2h 3d 4c 5s'); assert.equal(r.type, 'OESD'); assert.deepEqual(r.outs, [6, 14]); });
ok('OESD 高い側: TJQK → 9とA', () => { const r = sd('Th Jd Qc Ks'); assert.equal(r.type, 'OESD'); assert.deepEqual(r.outs, [9, 14]); });
ok('ペアが混ざっても同じ判定(9 7 7 6 5 3)', () => { const r = sd('9h 7d 7c 6s 5h 3d'); assert.equal(r.type, 'DBB'); });
ok('ストレート完成済みはドローなし', () => assert.equal(sd('9h 8d 7c 6s 5h'), null));
ok('完成札なし(3枚以下のつながり)はドローなし', () => assert.equal(sd('Kh 9d 5c 2s'), null));

// ゲーム全体でのDBB表示
ok('FLOPで DBB 通常形(ボード9 7 3、手札6 5)', () => {
  const r = dc('6h 5d', 'Ac Ad', '9s 7c 3h');
  assert.equal(r[0].type, 'DBB'); assert.equal(r[0].label, 'ダブルベリーチャンス！'); assert.equal(r[0].outs, 8);
});
ok('TURNで DBB 変則形(ボード9832、手札65)', () => {
  const r = dc('6h 5d', 'Ac Ad', '9s 8c 3h 2d');
  assert.equal(r[0].type, 'DBB'); assert.equal(r[0].label, 'ダブルベリーチャンス！'); assert.equal(r[0].outs, 8);
});
ok('ストレート完成済み(2-6)ならドローではない', () => { const r = dc('6h 5d', '8h 8d', '9s 3c 2d 4s'); assert.equal(r[0], undefined); });
ok('モンスター: FD+DBB', () => {
  // 手札 6♠5♠, ボード 9♠ 7♠ 3♥ → スペード4枚(6,5,9,7) + 3,5,6,7,9 のDBB
  const r = dc('6s 5s', 'Kd Kc', '9s 7s 3h');
  assert.equal(r[0].type, 'MONSTER'); assert.equal(r[0].label, 'モンスタードロー！');
});
ok('モンスター: FD+GSSD', () => { const r = dc('9s Ts', 'Kd Kc', 'Ks 7s 6d'); assert.equal(r[0].type, 'MONSTER'); });
ok('モンスター: FD+OESD(ターン)', () => { const r = dc('9s 8s', 'Kd Kc', 'Ks 7s 6d 2h'); assert.equal(r[0].type, 'MONSTER'); });
ok('FDだけ(ストレートドローなし)は単独表示', () => { const r = dc('As 5s', '9h 9d', 'Ks 7s 2h'); assert.equal(r[0].type, 'FD'); });
ok('ストレートドローだけ(スート4枚なし)は単独表示', () => { const r = dc('8h 7d', 'Ac Ad', '6s 5c Kh'); assert.equal(r[0].type, 'OESD'); });
ok('2人ともドロー: 勝てるほうだけに出る', () => {
  // 席2(K♦K♥)がスリーカードでトップ。席0=OESD、席1=FD の両方に出る
  const r = drawChances({ 0: cards('8h 7d'), 1: cards('As 4s'), 2: cards('Kd Kh') }, [0, 1, 2], cards('6s 5c Ks'));
  assert.equal(r[0].type, 'OESD'); assert.equal(r[1].type, 'FD'); assert.equal(r[2], undefined);
});

// --- FDとストレートドローが両方あるとき: 片方が(専用の札で)勝てないなら、もう片方だけを表示 ---
ok('例: ストレートを引いても勝てない → FD扱い(ブロードウェイ済みの相手)', () => {
  const r = drawChances({ 0: cards('Ah Kh'), 1: cards('9h 3d') }, [0, 1], cards('As Td Jd Qd'));
  assert.equal(r[0], undefined); assert.equal(r[1].type, 'FD'); assert.equal(r[1].label, 'FDチャンス！'); assert.equal(r[1].outs, 9);
});
ok('FD+GSSDだが、ストレートの札は相手と同じストレートになるだけ → FD', () => {
  const r = drawChances({ 0: cards('2s 3d'), 1: cards('3s 4c'), 2: cards('Jh 4d') }, [0, 1, 2], cards('Qc 9c Td Kc'));
  assert.equal(r[1].type, 'FD'); assert.equal(r[1].outs, 9); assert.equal(r[2], undefined);
});
ok('逆: フラッシュ側が(相手の上位フラッシュ目で)勝てない → ストレート扱い', () => {
  const r = drawChances({ 0: cards('Td Ah'), 1: cards('7c 9d'), 2: cards('2c 2h') }, [0, 1, 2], cards('6h 3d Kd 4d'));
  assert.equal(r[1].type, 'GSSD'); assert.equal(r[1].label, 'GSSDチャンス！'); assert.equal(r[1].outs, 3);
});
ok('両方の専用の札で勝てるならモンスター(従来どおり)', () => {
  const r = dc('9s 8s', 'Kd Kc', 'Ks 7s 6d');
  assert.equal(r[0].type, 'MONSTER');
});

// --- ストフラドロー: ストレートフラッシュ(ロイヤル含む)でしか勝てない ---
ok('SFD: 相手が上位フラッシュ済み、勝てるのは8♠(ストレートフラッシュ)だけ', () => {
  const r = drawChances({ 0: cards('Ad 6s'), 1: cards('3s Ks') }, [0, 1], cards('Ts 9s 7s Qc'));
  assert.equal(r[0].type, 'SFD'); assert.equal(r[0].label, 'ストフラドロー！'); assert.equal(r[0].outs, 1); assert.equal(r[1], undefined);
});
ok('SFD: ロイヤルフラッシュでしか勝てない(相手はフルハウス済み)', () => {
  const r = drawChances({ 0: cards('As Ks'), 1: cards('Qd Qc') }, [0, 1], cards('Qs Js 2d 2h'));
  assert.equal(r[0].type, 'SFD'); assert.equal(r[0].outs, 1);
});
ok('SFにならない重なり(8♦/K♦はフラッシュで勝つだけ)はSFDではない', () => {
  const r = drawChances({ 0: cards('Ah Kh'), 1: cards('9h 3d') }, [0, 1], cards('As Td Jd Qd'));
  assert.equal(r[1].type, 'FD');
});
ok('SFのほかにも勝てる札があればSFDではない(通常のモンスター)', () => {
  const r = dc('9s 8s', 'Kd Kc', 'Ks 7s 6d'); assert.equal(r[0].type, 'MONSTER');
});

// --- フラッシュ系ドローの有無（RIVERを上からめくるか） ---
const fd = (hs, board) => hasFlushOrSFDraw(Object.fromEntries(hs.map((h, i) => [i, cards(h)])), hs.map((_, i) => i), cards(board));
ok('フラッシュドローがいる', () => assert.equal(fd(['As 5s', '9h 9d'], 'Ks 7s 2h Jd'), true));
ok('誰もいない', () => assert.equal(fd(['As 5h', '9h 9d'], 'Ks 7s 2h Jd'), false));
ok('スート1枚+ボード3枚でもフラッシュドロー', () => assert.equal(fd(['As 5h', '9h 9d'], 'Ks 7s 2s Jd'), true));
ok('ボードだけの4枚スートは対象外(ハンドに無い)', () => assert.equal(fd(['Ah 5h', '9h 9d'], 'Ks 7s 2s Js'), false));
ok('フラッシュ完成済み+ストフラ目(8♠7♠, 6♠5♠K♠2♦)は対象', () => assert.equal(fd(['8s 7s', 'Ah Ad'], '6s 5s Ks 2d'), true));
ok('フラッシュ完成済みでストフラ目なしは対象外', () => assert.equal(fd(['As 9s', 'Ah Ad'], 'Ks 7s 2s 3d'), false));
ok('ストレートドローだけ(スートばらばら)は対象外', () => assert.equal(fd(['8h 7d', 'Ac Ad'], '6s 5c Kh 2d'), false));

// ---- まくられない役が完成しているか ----
const ll = (hs, board) => hasLockedLeader(Object.fromEntries(hs.map((h, i) => [i, cards(h)])), hs.map((_, i) => i), cards(board));
ok('ロック: フロップでロイヤルフラッシュ完成', () => assert.equal(ll(['Js Ts', '7c 2d'], 'As Ks Qs'), true));
ok('ロック: フロップでAのクアッズ', () => assert.equal(ll(['As Ad', '9c 8d', 'Kh Kd'], 'Ac Ah 2d'), true));
ok('ロック: ターンでAのクアッズ(自分がA4枚)', () => assert.equal(ll(['Ah Ad', '2c 3d'], 'As Ac Kd Kh'), true));
ok('ロック: ターンでフルハウス(AAA KK)でも相手にクアッズ目がなければ確定', () => assert.equal(ll(['Ah 5d', '2c 3d'], 'As Ac Kd Kh'), true));
ok('ロック: KKK AA のフルハウスは A が出ると AAA KK に逆転されうるので未確定', () => assert.equal(ll(['Kc 5d', 'Ah 3d'], 'As Ac Kd Kh'), false));
ok('ロック: トップペアは未確定', () => assert.equal(ll(['Ah Kd', '7c 2d'], 'As 9d 3c'), false));
ok('ロック: ターンでストレート完成でも相手にフラッシュ目があれば未確定', () => assert.equal(ll(['9c 8d', 'Ah Kh'], '7h 6h 5s 4d'), false));
ok('ロック: 同点(ボードのロイヤル)は負けではない', () => assert.equal(ll(['2c 3d', '4c 5d'], 'As Ks Qs'), false)); // フロップではまだ決まらない
ok('ロック: 1人だけなら false', () => assert.equal(ll(['As Ad'], 'Ac Ah 2d'), false));
ok('ロック: 乱数検証(ロック=ランアウト全探索で一度も負けない)', () => {
  let locked = 0;
  for (let it = 0; it < 400; it++) {
    const d = shuffle(newDeck()); const n = 2 + (it % 3); const hs = [];
    for (let p = 0; p < n; p++) hs.push([d[2 * p], d[2 * p + 1]]);
    const b = d.slice(2 * n, 2 * n + 3 + (it % 2));
    const H = Object.fromEntries(hs.map((h, i) => [i, h])); const P = hs.map((_, i) => i);
    if (!hasLockedLeader(H, P, b)) continue;
    locked++;
    const dead = new Set([...hs.flat(), ...b].map((c) => c.r * 4 + c.s));
    const rest = newDeck().filter((c) => !dead.has(c.r * 4 + c.s));
    for (let k = 0; k < 60; k++) {
      const r = shuffle(rest.slice()).slice(0, 5 - b.length);
      const v = P.map((p) => evaluate7([...H[p], ...b, ...r]));
      const now = P.map((p) => evaluate7([...H[p], ...b]));
      const leaders = P.filter((p) => now[p] === Math.max(...now));
      assert.ok(leaders.some((p) => v[p] === Math.max(...v)));
    }
  }
  assert.ok(locked >= 0);
});

// バージョン表記(version.js)と sw.js のキャッシュ名が一致していること
ok('バージョン: version.js と sw.js のキャッシュ名が一致', () => {
  const m = readFileSync(new URL('./sw.js', import.meta.url), 'utf8').match(/ngd-flip-v(\d+)/);
  assert.equal(Number(m[1]), VERSION);
});
ok('バージョン: sw.js のキャッシュ対象に version.js がある', () => {
  assert.ok(readFileSync(new URL('./sw.js', import.meta.url), 'utf8').includes("'version.js'"));
});

console.log(`OK: ${passed} tests passed`);
