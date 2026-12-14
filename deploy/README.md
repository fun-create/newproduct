# 設置・更新・戻し方（NEW PRODUCT）

共通の作法は HUB `rules/apps-common.md` が正本。**ここにはこのアプリ固有のことだけ**を書く。

## 更新する

```bash
# 手元（~/Desktop/Claudcode/newproduct）で直す → テスト → commit → push
ssh masateru@162.43.43.186 sudo newproduct-update
```

`--check` を付けると、取り込む変更と変わるファイルを見るだけで止まる。
**サーバー上で直接編集しない。**次の更新で黙って消える。

更新コマンド自体の正本は **`deploy/newproduct-update`**。更新の最後に
`/usr/local/bin/newproduct-update` へ入れ替わる（実行中に自分を書き換えないため最後）。
**2026-09-22 まで正本が `/usr/local/bin` にしか無く**、毎回
`install: ... を stat できません` が出ていた（更新自体は成功していた）。

マイグレーションは **`server.py` の起動時に `seed.run()` が流す**ので、更新手順に
別の操作は要らない。`migrations/*.sql` を名前順に流し、どこまで進んだかを
`schema_migration` に残す。**前に進む方向しか無い**（戻したいときはバックアップ）。

## 画面の資産（共通意匠）

`ui/assets/` に `app-shell.css` と素材21点。**正本は Auto GROWTH セッション**
（`docs/app-identity/app-shell.css`）。アプリ側で色コードを手打ちしない。

- 帯は `.fca-bar`。**calfc の `<header class="hd">` を写さない**（あちらは独自ヘッダー）
- ロゴは `title-logo.svg` を `.fca-logo` で。**高さで揃え、幅は素材の比に従わせる。切り取らない**
  （2026-09-21 まで8アプリ全部で絵が切れていた。`--fca-logo-w` は廃止済み）
- `#FACC15` は白地で 1.53:1。**白い地にアプリ名や色線を置かない**（帯の上なら 8.5〜9.0）
- 現在地は色だけで示さず `aria-current="page"`

## `/assets/` の Content-Type

**拡張子の許可リスト方式**（`server.py` の `ASSET_TYPES`）。リストに無い拡張子は 404。

> `.css` を `application/octet-stream` で返すと、`nosniff` でブラウザがスタイルシートの
> 適用を拒む。**HTTP は 200 のままなので curl では気づけない。**
> 2026-09-20 に Auto GROWTH と LPSCOPE の両方で起き、ヘッダーが素の文字になった。

`selfcheck.py` が**実際に HTTP で取得して型を検査**する。状態コードだけを見ない。

## 画面を足したら、**本番のURLで1回叩く**

`selfcheck.py` も `tests/e2e_http.py` も **127.0.0.1 しか見ない。**
Caddy の段で落ちているものは、どちらにも出ない。

```bash
curl -sS -o /dev/null -w "%{http_code}\n" https://newproduct.fun-create.co.jp/api/<新しい経路>
#   401 = 正常（未ログインなので断られた＝経路は通っている）
#   404 = Caddy が落としている（`@svc` の matcher を見る）
```

2026-09-22、`@svc path /api/*` になっていたため **ログイン後の画面が全部
「表示できませんでした」**になっていた。ループバックは 200 を返すので、
selfcheck 118件も e2e も全部通っていた。`deploy/Caddyfile.fragment` の
matcher は selfcheck が見るようにしたが、**/etc の正本は見られない**
（読めないユーザーで動いているため）。**外から叩く1回が要る。**

## 設置し直す（更地から）

1. `useradd --system --home-dir /opt/newproduct --shell /usr/sbin/nologin --user-group newproduct`
   **`-G funcreate-auth` を忘れない。**外すとログイン失敗回数が共有されず、
   20回/30秒の制限がアプリごと独立になる（**エラーは出ない**）
2. `git clone git@github.com:fun-create/newproduct.git /opt/newproduct`
3. `cp deploy/newproduct.service /etc/systemd/system/` → `systemctl enable --now newproduct`
   **`ReadWritePaths` から `config` と `/opt/accounts/state` を外さない**（同上・エラーが出ない）
4. Caddy に `deploy/Caddyfile.fragment` を追記 → `caddy validate` → `systemctl reload caddy`
   **validate を通してから reload する。**Caddyfile は7アプリの共有資産
5. `install -m 644 -o root -g root deploy/cron.d-newproduct-backup /etc/cron.d/newproduct-backup`（04:15・**実行者は newproduct**。2026-10-14 十文字さん判断）。置き場 `/var/backups/newproduct` とログ `/var/log/newproduct-backup.log` は `chown newproduct:newproduct`
   **`backup.sh` の置き場を 700 にしない。**755 でないと watchdog の glob から見えず、
   **警報も出ないまま監視から外れる**（2026-09-21 実測）
6. 利用者を足す。**2026-09-28 から、入れるか・admin/user かは共通台帳の利用許可
   `/opt/accounts/roles/newproduct.json` が決める**（十文字さん決定。`auth.py` に層を取り込み、
   Calendar が `roles_reconcile.py --enforce newproduct` で切り替え）。

   **足す・外す・権限を変えるのは、カレンダーの ☰ →「人とアプリ」。**
   `tools/add_user.py` は `--list` 以外を `auth.ROLES_MOVED` で断る
   （ここで足しても役割を変えても何も効かないため）。

   ```bash
   sudo -u newproduct python3 tools/add_user.py --list                # 共通台帳とこのアプリの写し
   ```

   - 許可を付けた人が初めてログインすると、このアプリの `config/users.json` に記録が自動で作られる
     （合言葉は持たない。照合は共通台帳）
   - **戻すとき**: VPS で `sudo python3 /opt/calfc/tools/roles_reconcile.py --unenforce newproduct`。
     印を外せば元の判定（`config/users.json`）に戻り、`add_user.py` もまた使える
   - `roles/newproduct.json` は消さない（切り替え後はこれが正）
   - 業務ロール（生産部など・ゲートの承認資格）は別軸: `tools/grant_role.py`

7. 月次レポートの timer（FR-116・2026-10-02）

   ```bash
   sudo cp /opt/newproduct/deploy/newproduct-monthly.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now newproduct-monthly.timer
   systemctl list-timers newproduct-monthly.timer      # 次は毎月2日 10:00
   sudo systemctl start newproduct-monthly.service     # 手で前月分を作る（画面の「作り直す」でも可）
   ```

   一部の節が作れないと**終了コード1**（`systemctl --failed` に出る）。レポート本文の末尾「作れなかった節」に理由がある

## 戻す

```bash
sudo -u newproduct git -C /opt/newproduct log --oneline -5
sudo -u newproduct git -C /opt/newproduct reset --hard <戻したいSHA>
sudo systemctl restart newproduct && sudo -u newproduct python3 /opt/newproduct/selfcheck.py
```

`data/` は git の外。**戻しても消えない。**バックアップは `/var/backups/newproduct/`（30世代）。

`config/calfc_callback_token`（newproduct 0600・git 管理外）は、Calendar からの完了・未完了（`POST /api/svc/task/done`）だけを通す鍵（FR-121）。
初回の呼び出しで無ければ作られる。Calendar 側に写すのは root で読める人（NEW PRODUCT からは書かない）。

## AI の長期トークンと毎朝の点検（ADR-175・2026-12-14）

```
# 1) 長期トークンを作る（十文字さん・ブラウザが要る。URL が選べないときは「ターミナル」で ⌘R）
sudo -u newproduct HOME=/opt/newproduct/data/aihome claude setup-token
# 2) 貼って保存（表示されない。発行日も書く）
sudo -u newproduct /opt/newproduct/deploy/set-claude-token.sh
# 3) 毎朝の点検
sudo cp /opt/newproduct/deploy/newproduct-ai-check.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now newproduct-ai-check.timer
sudo systemctl start newproduct-ai-check.service && journalctl -u newproduct-ai-check.service -n 5 --no-pager
```

期限は発行日の1年後。30日前から点検が失敗になり（見張りが拾う）、AI採点の画面にも出る。1)〜2) をやり直す。
