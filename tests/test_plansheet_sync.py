#!/usr/bin/env python3
"""
企画スプシ → カルテの写し（FR-332 段階2・ADR-169）。スプシは読まず、読んだ結果（タブ→行）を渡して確かめる。

- 空の欄は写す。スプシに記載がある欄は NP で手で直していても上書きし、以前の値を残す（石原さん 12/15・ADR-176）。
  前回写した値のままなら、スプシが変われば写し直す（以前の値は残さない）
- スプシが空ならカルテを消さない。テンプレートの文字・プロンプト・認証情報らしいセルは写さない
- ④資材は 13 行目まで。開発タイプは空のときだけ。発売日は写さず、違えば知らせる
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


def sheet(summary="写真から作るアクスタスタンプ", target="ペットオーナー（20〜40代）", diff=("差別化A", "差別化B"),
          launch="2027/03/05", extra4=None, manual=None):
    chk = [[""] * 4 for _ in range(22)]
    chk[8][0] = "★商品タイプ"; chk[9][1] = "フリーカット"
    chk[11][0] = "★商品の概要（初期設定）"; chk[12][1] = summary
    chk[16][0] = "★発売日"; chk[17][1] = launch
    chk[19][0] = "★機会"; chk[20][1] = "成長記録"
    tgt = [[""] * 22 for _ in range(12)]
    tgt[3][0] = "オリジナルグッズ本店"; tgt[3][13] = "うちわ本店"
    tgt[8][6] = "メイン"; tgt[8][7] = target
    tgt[8][19] = "メイン"; tgt[8][20] = "【MAIN_UCHIWA_TARGET】"
    dif = [[""] * 7 for _ in range(30)]
    dif[20][5] = "⑤差別化ポイントを3つ程度にまとめる"
    for i, d in enumerate(diff):
        dif[21 + i][5] = d
    dif[21 + len(diff)][5] = "あなたはプロのマーケターです。次の指示に従って"     # プロンプトは写さない
    mat = [[""] * 16 for _ in range(16)]
    mat[3][1] = "原材料コード"; mat[3][2] = "資材名（社内）"; mat[3][3] = "仕入業者・サイト名"
    mat[4][2] = "アクリル板 3mm"; mat[4][3] = "A社"
    mat[5][12] = "送料\u3000○○円\n5,000円以上無料"; mat[5][13] = "クレジット（AMEX）"           # テンプレートの記入例
    mat[14][2] = "ログイン用"; mat[14][3] = "パスワード: secret"                   # 14行目以降は読まない
    if extra4:
        mat[4][3] = extra4
    tabs = {"チェックリスト・スケジュール": chk, "②ターゲット選定": tgt, "⑤差別化": dif, "④資材の検討・決定": mat}
    return ("【2027.03 テスト】●新商品追加準備シート", tabs, manual or {})


class PlanSheetSync(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        os.environ["NEWPRODUCT_TODAY"] = "2026-11-30"
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project, plansheet_sync
        seed.run()
        self.store, self.project, self.m = store, project, plansheet_sync
        self.pid = project.create("u", expand=False, internal_name="テスト案件", launch_date="2027-03-05")["id"]
        project.update_header(self.pid, {"plan_sheet_url": "https://docs.google.com/spreadsheets/d/" + "x" * 30}, "", "u")

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def sec(self, key):
        return self.store.val("SELECT body FROM project_section WHERE project_id=? AND section_key=?", (self.pid, key))

    def test_fills_empty_fields(self):
        r = self.m.sync(self.pid, "u", data=sheet())
        self.assertTrue(r["ok"])
        p = self.store.one("SELECT summary, occasion, flow_type FROM project WHERE id=?", (self.pid,))
        self.assertEqual((p["summary"], p["occasion"], p["flow_type"]), ("写真から作るアクスタスタンプ", "成長記録", "freecut"))
        self.assertIn("ペットオーナー", self.sec("C.target"))
        self.assertNotIn("MAIN_UCHIWA", self.sec("C.target"))             # テンプレートの差し込み記号は写さない
        self.assertEqual(self.sec("C.diff"), "差別化A\n差別化B")              # プロンプトの行は入らない
        self.assertIn("アクリル板 3mm", self.sec("D.material"))
        self.assertNotIn("AMEX", self.sec("D.material"))                    # テンプレートの記入例は写さない
        self.assertNotIn("secret", self.sec("D.material"))                  # 14行目以降（ログイン情報）は読まない
        self.assertNotIn("ログイン用", self.sec("D.material"))               # 守りの語に当たらない行も、14行目以降は入れない
        self.assertIn("'④資材の検討・決定'!A1:X13", [f"'{t}'!{rg}" for t, rg in self.m.RANGES])   # スプシから読む範囲も13行目まで
        self.assertIn("企画スプシから写した", self.store.val("SELECT what FROM project_revision WHERE project_id=? ORDER BY id DESC LIMIT 1", (self.pid,)))

    def test_manual_edit_is_overwritten_and_previous_kept(self):
        # 12/15 石原さん: スプシが常に正。手で直した欄も上書きし、以前のカルテの値を見られるようにする
        self.m.sync(self.pid, "u", data=sheet())
        self.project.save_section(self.pid, "C.diff", "NP で書き直した差別化", "chieko")
        r = self.m.sync(self.pid, "u", data=sheet(diff=("差別化C",)))
        self.assertIn("section:C.diff", r["written"])
        self.assertIn("section:C.diff", r["replaced"])
        self.assertNotIn("section:C.diff", r["kept"])
        self.assertEqual(self.sec("C.diff"), "差別化C")
        last = self.m.last_run(self.pid)
        self.assertEqual(last["differs"], [])                               # 「違えば知らせる」は不要になった
        pv = [x for x in last["previous"] if x["body"] == "NP で書き直した差別化"]
        self.assertEqual(len(pv), 1, last["previous"])
        self.assertEqual(pv[0]["written_by"], "chieko")
        self.assertIn("カルテで直してあった欄も上書き", self.store.val(
            "SELECT detail FROM project_revision WHERE project_id=? ORDER BY id DESC LIMIT 1", (self.pid,)))

    def test_empty_sheet_keeps_manual_edit(self):
        # スプシが空の欄は、カルテの記載を残す（12/15 の ②）
        self.m.sync(self.pid, "u", data=sheet())
        self.project.save_section(self.pid, "C.diff", "NP で書き直した差別化", "chieko")
        r = self.m.sync(self.pid, "u", data=sheet(diff=()))
        self.assertEqual(self.sec("C.diff"), "NP で書き直した差別化")
        self.assertNotIn("section:C.diff", r["replaced"])
        self.assertEqual(self.m.last_run(self.pid)["previous"], [])

    def test_resync_follows_sheet_when_untouched(self):
        self.m.sync(self.pid, "u", data=sheet())
        r = self.m.sync(self.pid, "daily", data=sheet(diff=("差別化C", "差別化D")))
        self.assertIn("section:C.diff", r["written"])
        self.assertEqual(self.sec("C.diff"), "差別化C\n差別化D")
        r2 = self.m.sync(self.pid, "daily", data=sheet(diff=("差別化C", "差別化D")))
        self.assertEqual(r2["written"], [])                                  # 変わっていなければ何もしない
        self.assertEqual(self.m.last_run(self.pid)["previous"], [])          # こちらが写した値は「以前の値」に残さない

    def test_existing_value_before_first_sync_is_overwritten(self):
        self.project.update_header(self.pid, {"summary": "G0 で入れた概要"}, "", "u")
        r = self.m.sync(self.pid, "u", data=sheet())
        self.assertIn("project:summary", r["replaced"])
        self.assertNotEqual(self.store.val("SELECT summary FROM project WHERE id=?", (self.pid,)), "G0 で入れた概要")
        self.assertIn("G0 で入れた概要", [x["body"] for x in self.m.last_run(self.pid)["previous"]])

    def test_one_time_migration_is_overwritten(self):
        # 10/09 に準備シートから一度だけ移した節は人の手ではないので写す。人が直した節は守る
        with self.store.tx() as c:
            c.execute("INSERT INTO project_section (project_id,section_key,body,updated_by,updated_at) VALUES (?,?,?,?,?)",
                      (self.pid, "C.diff", "移行のときの古い差別化", "移行（準備シート）", "2026-10-09 16:38:46"))
            c.execute("INSERT INTO project_section (project_id,section_key,body,updated_by,updated_at) VALUES (?,?,?,?,?)",
                      (self.pid, "C.target", "石原さんが書いたターゲット", "chieko", "2026-11-20 10:00:00"))
        r = self.m.sync(self.pid, "u", data=sheet())
        self.assertEqual(self.sec("C.diff"), "差別化A\n差別化B")
        self.assertIn("section:C.target", r["replaced"])                    # 人が書いた節も上書き（以前の値は残す・12/15）
        self.assertNotIn("section:C.diff", r["replaced"])                   # 一度きりの移行分は以前の値に残さない
        self.assertIn("石原さんが書いたターゲット", [x["body"] for x in self.m.last_run(self.pid)["previous"]])

    def test_template_only_material_is_not_written(self):
        t = sheet()
        mat = t[1]["④資材の検討・決定"]
        mat[4][2] = ""; mat[4][3] = ""
        r = self.m.sync(self.pid, "u", data=t)
        self.assertNotIn("section:D.material", r["written"])

    def test_held_project_is_not_daily_target(self):
        with self.store.tx() as c:
            c.execute("UPDATE project SET stage='保留' WHERE id=?", (self.pid,))
        self.assertNotIn(self.pid, self.m.targets())

    def test_empty_sheet_does_not_clear(self):
        self.m.sync(self.pid, "u", data=sheet())
        self.m.sync(self.pid, "u", data=sheet(diff=()))
        self.assertEqual(self.sec("C.diff"), "差別化A\n差別化B")

    def test_flow_type_only_when_empty(self):
        self.project.update_header(self.pid, {"flow_type": "webdeco"}, "", "u")
        r = self.m.sync(self.pid, "u", data=sheet())
        self.assertEqual(self.store.val("SELECT flow_type FROM project WHERE id=?", (self.pid,)), "webdeco")
        self.assertIn("project:flow_type", r["kept"])

    def test_launch_date_is_not_copied_but_noted(self):
        r = self.m.sync(self.pid, "u", data=sheet(launch="2027/02/19"))
        self.assertEqual(self.store.val("SELECT launch_date FROM project WHERE id=?", (self.pid,)), "2027-03-05")
        self.assertTrue(any("発売日" in n for n in r["notes"]))

    def test_credential_like_cell_is_not_copied(self):
        self.m.sync(self.pid, "u", data=sheet(extra4="ログインID: abc パスワード: xyz"))
        self.assertNotIn("xyz", self.sec("D.material"))

    def test_manual_tab_and_risk(self):
        manual = {"マニュアル（アクスタ）": [["製造工程マニュアル"], ["1", "伝票を確認する"], ["2", "切り抜く"]]}
        t = sheet(manual=manual)
        risk = [[""] * 6 for _ in range(10)]
        risk[0][0] = "②思いがけないコストが発生する可能性を洗い出す"
        risk[2][1] = "失敗しやすい・お客様への確認に時間を費やす…"; risk[2][3] = "解決策・対応策メモ"
        risk[3][1] = "写真が暗いと足形が取れない"; risk[3][3] = "撮り方の見本をページに載せる"
        risk[5][0] = "③販売価格を決める"
        t[1]["⑨販売価格"] = risk
        self.m.sync(self.pid, "u", data=t)
        self.assertIn("1. 伝票を確認する", self.sec("E.method"))
        self.assertIn("写真が暗いと足形が取れない", self.sec("E.risk"))
        self.assertIn("撮り方の見本", self.sec("E.risk"))

    def test_daily_targets_skip_launched(self):
        self.assertIn(self.pid, self.m.targets())
        with self.store.tx() as c:
            c.execute("UPDATE project SET stage='発売済' WHERE id=?", (self.pid,))
        self.assertNotIn(self.pid, self.m.targets())

    def test_unreadable_is_logged(self):
        from app import gsheet
        orig = self.m.read
        try:
            def boom(sid):
                raise gsheet.NotConnected("このスプシを読めません（403）")
            self.m.read = boom
            r = self.m.sync(self.pid, "daily")
        finally:
            self.m.read = orig
        self.assertFalse(r["ok"])
        last = self.m.last_run(self.pid)
        self.assertEqual((last["ok"], last["ran_by"]), (0, "daily"))
        self.assertIn("403", last["message"])


if __name__ == "__main__":
    unittest.main()
