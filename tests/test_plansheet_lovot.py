#!/usr/bin/env python3
"""
LOVOT の新商品追加準備シート → カルテ（2026-12-03 石原さん・ADR-172・転記マップ 27 項目）。
スプシは読まず、読んだ結果（タブ→行）を渡して確かめる。

- タブ名に番号が無い型を見分け、マップどおりの欄へ写す（ベネフィットは C.needs の末尾・差別化は1行1点）
- 販売価格の表は列の並びが違っても見出しで読む。原価はメモ（D.cost）、売価・原価率・粗利は D.price
- テンプレートの記入例・#DIV/0!・¥0 は写さない。資材は 13 行目まで。コンセプト・競合は写さない
- カルテで直した欄は上書きせず、スプシの値を残して「スプシと違う」と知らせる
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


def grid(n, w):
    return [[""] * w for _ in range(n)]


def lovot(diff="・差別化その1\n・差別化その2\n・差別化その3", price_cols="ref"):
    needs = grid(14, 3)
    needs[1][1] = "ターゲット（LOVOTオーナーの中でもどんな人か）"; needs[2][1] = "オフ会に行くオーナー"
    needs[3][1] = " 困りごと・ニーズ"; needs[4][1] = "・名前を見える形にしたい"
    needs[6][1] = "ベネフィット（お客様の感動）"; needs[7][1] = "・会話のきっかけになる"
    needs[9][1] = "公式商品と差別化できるポイント"; needs[10][1] = diff
    needs[12][1] = "購入を妨げる不安要素"; needs[13][1] = "・外れないか"
    mat = grid(16, 18)
    mat[3][1] = "原材料コード"; mat[3][2] = "資材名（社内）"; mat[3][3] = "仕入業者・サイト名"
    mat[4][2] = "アクリル板 3mm"; mat[4][3] = "A社"
    mat[4][12] = "送料　○○円\n5,000円以上無料"; mat[4][13] = "クレジット（AMEX）"       # テンプレートの記入例
    mat[14][2] = "ログイン用"; mat[14][3] = "パスワード: secret"                    # 14行目以降は読まない
    pr = grid(18, 22)
    pr[1][0] = "決定売価"; pr[1][19] = "送料無料ライン"; pr[1][20] = "¥6,600"
    pr[3][1] = "商品の仕様"; pr[3][2] = "原価\n（税込）"
    pr[4][2] = "原材料費\n（税込）"; pr[4][3] = "人件費"; pr[4][4] = "製造原価\n（税込）"
    if price_cols == "ref":     # db01 の並び（参考商品の列あり）
        heads = ["参考商品（当店の類似商品）", "参考商品価格", "販売価格(本店)\n（税抜）", "販売価格(本店)\n（税込）", "原価率"]
        vals = ["既存ネームプレート", "¥1,020", "¥1,800", "¥1,980", "5%"]
    else:                       # caef の並び（参考商品の列なし）
        heads = ["販売価格(本店)\n（税抜）", "販売価格(本店)\n（税込）", "原価率"]
        vals = ["¥1,800", "¥1,980", "#DIV/0!"]
    for i, (h, v) in enumerate(zip(heads, vals)):
        pr[3][5 + i] = h; pr[5][5 + i] = v
    pr[5][1] = "アクリル板＋樹脂ピン"; pr[5][2] = "¥100"; pr[5][3] = "¥150"; pr[5][4] = "¥250"
    pr[6][4] = "¥0"; pr[6][8] = "#DIV/0!"                                             # 空の行
    pr[9][0] = "※思いがけないコストが発生する可能性を洗い出す"
    pr[11][1] = "失敗しやすい・お客様への確認に時間を費やす"; pr[11][3] = "解決策・対応策メモ"
    pr[12][1] = "ピンが折れる"; pr[12][3] = "予備を同梱"; pr[12][5] = "FALSE"
    q = grid(60, 6)
    q[0][0] = "重さ"; q[1][1] = "12"; q[1][2] = "グラム"
    q[35][0] = "梱包方法の手順（商品自体の梱包）"; q[36][0] = "手順1"; q[36][1] = "OPP袋に入れる"; q[37][0] = "手順2"
    q[50][0] = "保証について"; q[51][1] = "初期不良は交換"
    name = grid(6, 3)
    name[1][0] = "④決定した商品名（先に下の①～③を進める）"; name[2][0] = "LOVOT｜テスト名札"
    name[4][0] = "伝票分けの部門："; name[4][1] = "Web deco"
    lp = grid(30, 8)
    lp[1][1] = "商品"; lp[4][1] = "商品タイプ"; lp[5][1] = "Web deco"
    lp[7][1] = "ページの希望納期"; lp[7][3] = "発売事前の伝票出し有無"
    lp[8][1] = "1/22"; lp[8][3] = "有（pdf伝票必要）"
    lp[11][1] = "バリエーション名"; lp[11][2] = "正式な商品名"; lp[11][4] = "本店販売価格(税込)"
    lp[11][5] = "セット割引率"; lp[11][6] = "発送"; lp[11][7] = "ネコポス"
    lp[12][1] = "長方形"; lp[12][4] = "¥1,980"; lp[12][5] = "小/大/なし"; lp[12][6] = "翌営/3営"; lp[12][7] = "○/×"
    lp[13][4] = "¥0"
    chk = grid(4, 4)
    tabs = {"チェックリスト・スケジュール": chk, "ニーズまとめ": needs, "資材の検討・決定": mat, "商品名": name,
            "販売価格": pr, "目標設定": grid(3, 3), "品質について": q, "【LP依頼用】商品内容": lp}
    return ("【2027.01 LOVOT｜テスト】●新商品追加準備シート", tabs, {})


class Lovot(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        os.environ["NEWPRODUCT_TODAY"] = "2026-12-03"
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project, plansheet_sync
        seed.run()
        self.store, self.project, self.m = store, project, plansheet_sync
        self.pid = project.create("u", expand=False, internal_name="LOVOT｜テスト", launch_date="2027-01-22")["id"]
        project.update_header(self.pid, {"plan_sheet_url": "https://docs.google.com/spreadsheets/d/" + "y" * 30}, "", "u")

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def sec(self, key):
        return self.store.val("SELECT body FROM project_section WHERE project_id=? AND section_key=?", (self.pid, key)) or ""

    def test_map_fields(self):
        r = self.m.sync(self.pid, "u", data=lovot())
        self.assertTrue(r["ok"], r)
        self.assertEqual(self.sec("C.target"), "オフ会に行くオーナー")
        self.assertEqual(self.sec("C.needs"), "・名前を見える形にしたい\n\n【ベネフィット】\n・会話のきっかけになる")
        self.assertEqual(self.sec("C.diff"), "差別化その1\n差別化その2\n差別化その3")   # 1行1点（頭の・は外す）
        self.assertNotIn("外れないか", self.sec("C.needs"))                             # 不安要素はマップに無い
        self.assertIn("アクリル板 3mm", self.sec("D.material"))
        self.assertNotIn("AMEX", self.sec("D.material"))
        self.assertNotIn("ログイン用", self.sec("D.material"))
        self.assertIn("原材料費（税込）: ¥100", self.sec("D.cost"))
        self.assertIn("製造原価（税込）: ¥250", self.sec("D.cost"))
        self.assertNotIn("¥100", self.sec("D.price"))
        self.assertIn("販売価格(本店)（税込）: ¥1,980", self.sec("D.price"))
        self.assertIn("参考商品（当店の類似商品）: 既存ネームプレート", self.sec("D.price"))
        self.assertIn("ピンが折れる", self.sec("E.risk"))
        self.assertIn("予備を同梱", self.sec("E.risk"))
        self.assertIn("手順1: OPP袋に入れる", self.sec("E.method"))
        self.assertNotIn("手順2", self.sec("E.method"))
        self.assertIn("12", self.sec("E.quality"))
        self.assertIn("初期不良は交換", self.sec("E.quality"))
        self.assertNotIn("OPP袋", self.sec("E.quality"))
        self.assertIn("決定した商品名: LOVOT｜テスト名札", self.sec("F.name"))
        lp = self.sec("F.lp")
        self.assertIn("商品タイプ: Web deco", lp)
        self.assertIn("ページの希望納期: 1/22", lp)
        self.assertIn("発売事前の伝票出し有無: 有（pdf伝票必要）", lp)
        self.assertIn("・長方形 ｜ 本店販売価格(税込): ¥1,980", lp)
        self.assertNotIn("小/大/なし", lp)
        self.assertIn("テスト注文", self.sec("F.testorder"))
        for k in ("C.concept", "C.competitor", "D.goal", "F.code"):                      # 見本に欄が無い・テンプレートだけ
            self.assertEqual(self.sec(k), "", k)

    def test_price_columns_by_heading(self):
        self.m.sync(self.pid, "u", data=lovot(price_cols="noref"))
        p = self.sec("D.price")
        self.assertIn("販売価格(本店)（税抜）: ¥1,800", p)
        self.assertNotIn("#DIV/0!", p)
        self.assertNotIn("参考商品", p)

    def test_v2_layout_untouched(self):
        t = lovot()[1]
        t["③ニーズまとめ"] = []                                                          # 番号つきのタブがあれば V2 として読む
        self.assertFalse(self.m.is_lovot(t))
        self.assertTrue(self.m.is_lovot(lovot()[1]))

    def test_edited_field_is_kept_and_reported(self):
        self.m.sync(self.pid, "u", data=lovot())
        self.project.save_section(self.pid, "C.target", "カルテで書き直したターゲット", "u")
        r = self.m.sync(self.pid, "u", data=lovot())
        self.assertIn("section:C.target", r["kept"])
        self.assertEqual(self.sec("C.target"), "カルテで書き直したターゲット")
        last = self.m.last_run(self.pid)
        d = [x for x in last["differs"] if x["sheet"] == "オフ会に行くオーナー"]
        self.assertEqual(len(d), 1, last["differs"])
        self.assertTrue(d[0]["field"].startswith("ターゲット"))
        # 同じ値に戻したら「違う」には出ない
        self.store.ex("UPDATE project_section SET body='オフ会に行くオーナー' WHERE project_id=? AND section_key='C.target'", (self.pid,))
        self.store.conn().commit()
        self.m.sync(self.pid, "u", data=lovot())
        self.assertEqual([x for x in self.m.last_run(self.pid)["differs"] if x["field"].startswith("ターゲット")], [])


if __name__ == "__main__":
    unittest.main()
