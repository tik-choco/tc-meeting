# 公開と巻き戻し

## 公開の流れ

- 公開は main への push、または手動実行 (workflow_dispatch) だけで始まる。毎日の自動公開はない。
- 依存は package-lock.json の固定版 (`npm ci`) だけを使う。最新の mistlib を入れ直さない。
- 順番は `npm ci` → `npm test` → `npm run build` → 公開。テストかビルドが失敗したら公開せず、今公開中の版が残る。
- 成果物の `version.json` に commit SHA と mistlib / mistlib-web / mistai の実際の版が入る。公開中の版は `<公開 URL>/version.json` で確認できる。

## 開発版の確認

`Dev check (latest mistlib)` が最新の mistlib と mistlib-web を入れて型チェック・ビルド・テストを動かす (毎日と手動)。公開はしない。通ったら package.json と lock の版を上げる変更を main に入れる。

## 直前の安定版に戻す

1. 公開中の `version.json` か、直前に成功した公開の実行から、戻したい commit SHA を控える。
2. Actions の `Deploy to GitHub Pages` で `Run workflow` を開き、`ref` にその SHA を入れて実行する。
3. その commit の lock のまま `npm ci` → テスト → ビルド → 公開をやり直す。完了後、`version.json` の `commit` が入力した SHA と同じことを確認する。

`version.json` を出力するようになった後の commit が対象。それより前の commit は `version.json` なしで公開される。
