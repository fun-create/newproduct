#!/usr/bin/env python3
"""
企画スプシ テンプレート V2 を作り直した版（2026-12-15 石原さん・ADR-177・FR-350）。

- 新しいタブ名（④差別化・⑤原材料・使用資材・⑥販売価格・⑨商品名・⑩品質について…）で読む。旧い名前も読める（test_plansheet_sync）
- ④差別化は「⑤差別化ポイントを3つ程度にまとめる」の直下の4枠だけ
- ⑥販売価格の「思いがけないコスト」は「問題点 → 対策（解決済み／未解決）」。問題点が空の行は飛ばす
- ⑤原材料・使用資材のバリエーション名 → 案件のバリエーション（足すだけ・消さない）。「参照用の一覧」から下は読まない
- 【英大文字と_】の目印・「・」と改行だけの欄は空として扱う
- ゲート: 起票経路・採点・重複・調査の自動判定、生産方法と工数比率の確認と G5 の年間目標を外す、G3 にバリエーション、G4 に品質
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


def grid(nr, nc):
    return [[""] * nc for _ in range(nr)]


def v2(diffs=("1個から作れる", "写真から切り抜き", "名入れ無料", "国内工場", "5つ目は写さない"),
       variants=("小", "大"), placeholder_target=False):
    chk = grid(22, 4)
    chk[8][0] = "★商品タイプ"; chk[9][1] = "フリーカット"
    chk[11][0] = "★商品の概要（初期設定）"; chk[12][1] = "写真から作るアクスタ"
    chk[19][0] = "★機会"; chk[20][1] = "【MAIN_ORIGINAL_TARGET】" if placeholder_target else "成長記録"
    dif = grid(30, 7)
    dif[20][5] = "⑤差別化ポイントを3つ程度にまとめる"
    for i in range(4):
        dif[21 + i][4] = f"差別化{i + 1}→"                     # 灰色の注記（読まない）
    for i, d in enumerate(diffs):
        dif[21 + i][5] = d
    mat = grid(45, 10)
    mat[3][0] = "バリエーション名"
    for i, v in enumerate(variants):
        mat[3][1 + i] = v
    mat[4][0] = "1回の作成数"; mat[4][1] = "10"; mat[4][2] = "6"
    mat[6][0] = "本体"
    mat[7][0] = "資材名"; mat[7][1] = "アクリル板 3mm"; mat[7][2] = "アクリル板 5mm"
    mat[8][0] = "単価（税込）"; mat[8][1] = "120"; mat[8][2] = "22"           # テンプレートの数字（分給 22）と同じでも写す
    mat[19][0] = "原材料費合計（税込）"; mat[19][1] = "150"; mat[19][2] = "210"
    mat[20][0] = "人件費"; mat[20][1] = "200"; mat[20][2] = "260"
    mat[21][0] = "合計"; mat[21][1] = "350"; mat[21][2] = "470"
    mat[32][0] = "参照用の一覧（仕入れ・在庫価格一覧表から自動で読み込む。書き換えない）"
    mat[34][1] = "仕入れサイトA"; mat[34][2] = "読まない値"
    price = grid(95, 8)
    price[1][0] = "④決定売価（先に下の①～③を進める）"
    price[78][0] = "②思いがけないコストが発生する可能性を洗い出す"
    price[80][1] = "失敗しやすい・お客様への確認に時間を費やす…問題点"; price[80][3] = "解決策・対応策メモ"; price[80][5] = "解決できたら\n✓"
    price[81][1] = "写真が暗い"; price[81][3] = "補正して確認を送る"; price[81][5] = "TRUE"
    price[82][1] = "サイズ違いの注文"; price[82][5] = "FALSE"
    price[83][3] = "問題点が空の行の対策"; price[83][5] = "FALSE"       # 問題点が空の行は飛ばす
    price[87][0] = "③販売価格を決める（このシート上部の④に記入）"
    name = grid(8, 4)
    name[1][0] = "④決定した商品名（先に下の①～③を進める）"; name[2][0] = "うちの子アクスタ"
    name[4][0] = "伝票分けの部門："; name[4][1] = "グッズ"
    qual = grid(12, 4)
    qual[0][0] = "重さ"; qual[1][1] = "グラム"; qual[1][0] = "35"
    qual[8][0] = "作成時の注意事項"; qual[9][0] = "角を丸く削る"
    concept = grid(16, 4)
    concept[6][0] = "メインターゲット（オリジナルグッズ本店）："; concept[6][1] = "【MAIN_ORIGINAL_TARGET】\n【SUB_ORIGINAL_TARGET】"
    concept[10][0] = "見せ方・シーン提案（オリジナルグッズ本店）："; concept[10][1] = "・\n・\n・"
    tabs = {"チェックリスト・スケジュール": chk, "④差別化": dif, "⑤原材料・使用資材": mat, "⑥販売価格": price,
            "⑧コンセプトまとめ": concept, "⑨商品名": name, "⑩品質について": qual}
    return ("【2027.03 V2】●新商品追加準備シート", tabs, {})


class _Base(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        os.environ["NEWPRODUCT_TODAY"] = "2026-12-15"
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project, plansheet_sync, gate
        seed.run()
        self.store, self.project, self.m, self.gate = store, project, plansheet_sync, gate
        self.pid = project.create("u", expand=False, internal_name="V2 の案件", launch_date="2027-03-05")["id"]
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


class V2Sheet(_Base):
    def test_new_tab_names(self):
        r = self.m.sync(self.pid, "u", data=v2())
        self.assertTrue(r["ok"], r)
        self.assertEqual(self.sec("C.diff"), "1個から作れる\n写真から切り抜き\n名入れ無料\n国内工場")   # 4枠まで・注記は読まない
        self.assertIn("決定した商品名: うちの子アクスタ", self.sec("F.name"))
        self.assertIn("伝票分けの部門: グッズ", self.sec("F.name"))
        self.assertIn("角を丸く削る", self.sec("E.quality"))

    def test_risk_format(self):
        self.m.sync(self.pid, "u", data=v2())
        self.assertEqual(self.sec("E.risk"),
                         "・写真が暗い → 補正して確認を送る（解決済み）\n・サイズ違いの注文 → （対策の記入なし）（未解決）")

    def test_material_variants_and_cost(self):
        r = self.m.sync(self.pid, "u", data=v2())
        self.assertEqual(r["variants_added"], ["小", "大"])
        self.assertEqual([x["label"] for x in self.store.q(
            "SELECT label FROM project_variant WHERE project_id=? ORDER BY id", (self.pid,))], ["小", "大"])
        mat = self.sec("D.material")
        self.assertIn("アクリル板 3mm", mat)
        self.assertIn("大: 22", mat)                                       # テンプレートと同じ数字でも写す
        self.assertNotIn("読まない値", mat)                                 # 「参照用の一覧」から下は読まない
        self.assertNotIn("仕入れサイトA", mat)
        cost = self.sec("D.cost")
        self.assertIn("小 ｜ 原材料費合計（税込）: 150 ｜ 人件費: 200 ｜ 合計: 350", cost)
        self.assertIn("大 ｜ 原材料費合計（税込）: 210", cost)

    def test_variants_are_added_not_removed(self):
        self.m.sync(self.pid, "u", data=v2())
        self.store.ex("INSERT INTO project_variant (project_id,label) VALUES (?,?)", (self.pid, "NP で足した"))
        self.store.conn().commit()
        r = self.m.sync(self.pid, "u", data=v2(variants=("小", "中")))
        self.assertEqual(r["variants_added"], ["中"])
        labels = {x["label"] for x in self.store.q("SELECT label FROM project_variant WHERE project_id=?", (self.pid,))}
        self.assertEqual(labels, {"小", "大", "中", "NP で足した"})

    def test_markers_only_are_empty(self):
        self.project.update_header(self.pid, {"occasion": "NP で書いた機会"}, "", "u")
        self.m.sync(self.pid, "u", data=v2(placeholder_target=True))
        self.assertEqual(self.store.val("SELECT occasion FROM project WHERE id=?", (self.pid,)), "NP で書いた機会")
        self.assertFalse(self.m._is_content("⑧コンセプトまとめ", "【MAIN_ORIGINAL_TARGET】\n【SUB_ORIGINAL_TARGET】"))
        self.assertFalse(self.m._is_content("⑧コンセプトまとめ", "・\n・\n・"))
        self.assertTrue(self.m._is_content("⑧コンセプトまとめ", "・飼い主\n・"))


class Gates(_Base):
    def keys(self, g):
        return [m["key"] for m in self.gate.missing(self.pid, g)]

    def item_keys(self, g):
        return [i["key"] for i in next(x for x in self.gate.defs() if x["gate"] == g)["required_items"]]

    def test_items_moved(self):
        self.assertNotIn("feasibility", self.item_keys("G1"))
        self.assertNotIn("plan_check", self.item_keys("G2"))
        self.assertIn("variants", self.item_keys("G3"))
        self.assertIn("goal", self.item_keys("G3"))
        self.assertIn("quality", self.item_keys("G4"))
        self.assertNotIn("goal_entered", self.item_keys("G5"))
        self.assertNotIn("E.compat", self.project.SECTION_KEYS)

    def test_origin_from_plan_slot(self):
        from app import plan
        self.assertIn("origin", self.keys("G0"))
        vid = plan.create_version("u", 2026)["id"]
        sid = plan.create_slot("u", version_id=vid, launch_month="2027-03", product="枠の商品", flow_type="freecut")["id"]
        pid = plan.convert(sid, "u")["project_id"]                          # 年間プランの枠から作った案件
        m = [x for x in self.gate.missing(pid, "G0") if x["key"] == "origin"]
        self.assertEqual(m, [])

    def test_g1_auto(self):
        from app import idea
        i = idea.create("u", title="まったく似ていない独自の案 ZQX", origin="internal")
        self.store.ex("UPDATE project SET idea_id=? WHERE id=?", (i["id"], self.pid))
        self.store.conn().commit()
        self.assertIn("scored", self.keys("G1"))
        self.assertIn("research", self.keys("G1"))
        self.assertNotIn("dedup", self.keys("G1"))                       # 似たアイデアが無い
        self.assertNotIn("origin", self.keys("G0"))                      # アイデアの起票経路
        self.project.save_section(self.pid, "C.competitor", "・競合A", "u")
        self.assertNotIn("research", self.keys("G1"))
        self.project.save_check(self.pid, "scored", True, "", "u")      # 自動で判定できなくても、人の確認で埋まる
        self.assertNotIn("scored", self.keys("G1"))

    def test_dedup_needs_check_when_similar(self):
        from app import idea
        a = idea.create("u", title="うちの子 足形 アクスタスタンプ", origin="internal")
        idea.create("u", title="うちの子 足形 アクスタスタンプ 改", origin="internal")
        self.store.ex("UPDATE project SET idea_id=? WHERE id=?", (a["id"], self.pid))
        self.store.conn().commit()
        m = [x for x in self.gate.missing(self.pid, "G1") if x["key"] == "dedup"]
        self.assertEqual(len(m), 1)
        self.assertIn("似たアイデアが", m[0]["why"])


if __name__ == "__main__":
    unittest.main()
