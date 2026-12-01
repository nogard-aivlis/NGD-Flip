# NGD-Flip

テキサスホールデムのルールで遊ぶ、フリップ（運ゲー）用のスマホアプリ。PWA。

- 展開時（横に広い画面）は9席、折りたたみ時（縦長）は4席
- 状態は端末内（localStorage）に保存。オフライン動作可
- ロジックのテスト: `node test.mjs`

## 公開（GitHub Pages）
1. このフォルダの中身をリポジトリ直下に置く
2. Settings → Pages → Branch: `main` / `/ (root)` で保存
3. `https://<ユーザー名>.github.io/NGD-Flip/` を端末のChromeで開き、メニューの「ホーム画面に追加」

## 更新
ファイルを差し替えて push するだけ。端末側は次回起動時に新しい版へ切り替わる
（古い版が出る時は一度閉じて開き直す）。

## フォント
カードの数字・ボタン文字・WIN は Abril Fatface（SIL Open Font License 1.1）を `fonts/` に同梱しています（オフラインでも同じ見た目）。ライセンス全文は `fonts/LICENSE-AbrilFatface.txt`。
