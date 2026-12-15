"""企画スプシ → カルテの写し（FR-332 段階2・ADR-169）。

石原さん 11/30 の回答:
- 対応表の案（docs/plan_sheet/対応表_案_2026-11-20.md）の「写す／写さない」のとおり
- E. 生産方法・生産の流れ ← 「マニュアル」で始まるタブ（発売前から作る運用に変える）
- E. 主要リスクと対策 ← 「⑨販売価格」の「②思いがけないコストが発生する可能性」の表（問題点と解決策・対応策メモ）
- 発売済になるまで毎朝1回（tools/plansheet_sync.py・timer）＋カルテの「スプシから取り込む」ボタン（いつでも）

守ること:
- **企画スプシが常に正（石原さん 12/15・ADR-176）。**スプシに記載がある欄は、カルテで手で直していても上書きする。
  上書きする前の値が人の書いたもの（前回こちらが写した値の指紋 plan_sheet_field と違う）なら plan_sheet_prev に残し、
  カルテの画面で「以前のカルテ」として見られるようにする。12/03 の「手で直した欄は上書きしない・違えば知らせる」はやめた
- **スプシが空の欄でカルテを消さない。**空なら何もしない（スプシにその欄自体が無い古いシートも同じ）
- 開発タイプ（頭の欄）だけは従来どおり空のときだけ入れる（ゲートと工数の分かれ目になるため・ADR-176）
- **④資材は 13 行目までしか読まない。**その下に仕入れサイトのログイン ID とパスワードが平文である（テンプレート由来・11/20）
- **AI への指示文（プロンプト）のセルは写さない。**写すとカルテを読む NP の AI に指示として渡る
- 発売日・商品名・進捗のチェックは写さない（発売日は違えば「スプシと違う」と出すだけ）
- テンプレートにもともと書いてある文字（plansheet_template.json）は「中身」と見なさない

LOVOT の新商品追加準備シート（2026-12-03 石原さん・ADR-172）:
- タブ名に番号が無い別の型（ニーズまとめ・資材の検討・決定・商品名・販売価格・目標設定・品質について…）。
  「ニーズまとめ」があって「③ニーズまとめ」が無ければこの型として読む
- 転記マップ（docs/plan_sheet/LOVOT見本→NPカルテ転記マップ_2026-12-03.md）の27項目のとおり。
  コンセプト・競合は見本に欄が無いので写さない。チェックリスト・改訂履歴・商品タイプ定義は写さない
- 上の「守ること」はそのまま（12/15 からはスプシに記載がある欄は上書きし、以前のカルテの値を残す）
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from app import gsheet, store

TEMPLATE = json.loads((Path(__file__).with_name("plansheet_template.json")).read_text(encoding="utf-8"))["tabs"]
STOP_STAGES = ("発売済", "追跡中", "中止", "保留")   # 毎朝の写しはここで止める（ボタンはいつでも）
# 10/09 に準備シートから一度だけ移した節（tools/import_prep_sheets.py）。人が書いたものではないので、写して上書きしてよい
MIGRATED_BY = ("移行（準備シート）",)
RAN_BY_DAILY = "daily"
USER = "企画スプシ"                              # 履歴に出る名前
KEPT_MAX = 4000                                  # 写さなかった欄のスプシの値は、画面で見せるためにこの長さまで残す

# 読む範囲。**④資材は 13 行目まで**（14行目「①仕入れ候補リストの作成」から下にログイン情報が来る）
RANGES = [
    ("チェックリスト・スケジュール", "A1:H40"),
    ("①競合調査", "A1:J60"),
    ("②ターゲット選定", "A1:Z20"),
    ("③ニーズまとめ", "A1:G40"),
    ("④資材の検討・決定", "A1:X13"),
    ("⑤差別化", "A1:H40"),
    ("⑥差別化", "A1:H40"),                     # 古い版は ⑥
    ("⑤商品名", "A1:B6"),
    ("⑧原価算出", "A1:P70"),
    ("⑨販売価格", "A1:Z300"),
    ("⑩目標設定", "A1:N25"),
    ("⑪コンセプトまとめ", "A1:F30"),
    ("⑫品質について", "A1:H80"),
    ("⑬サンプル検討", "A1:H30"),
    ("【LP依頼用】商品内容", "A1:H35"),
    # テンプレート V2 を作り直した版（2026-12-15 石原さん・ADR-177）。作成済みのスプシは上の旧い名前のまま
    ("④差別化", "A1:H40"),
    ("⑤原材料・使用資材", "A1:J50"),            # **「参照用の一覧」「ここから下は検討段階」から下は捨てる**（_cut_v2_material）
    ("⑥販売価格", "A1:Z300"),
    ("⑦目標設定", "A1:N60"),
    ("⑧コンセプトまとめ", "A1:F30"),
    ("⑨商品名", "A1:D8"),
    ("⑩品質について", "A1:H80"),
    ("⑪サンプル検討", "A1:H30"),
]
# 役割 → 読むタブ（V2 の新しい名前を先に。作成済みのスプシは旧い名前のまま・ADR-177）
TABS = {
    "diff": ("④差別化", "⑤差別化", "⑥差別化"),
    "material": ("⑤原材料・使用資材", "④資材の検討・決定"),
    "price": ("⑥販売価格", "⑨販売価格"),
    "goal": ("⑦目標設定", "⑩目標設定"),
    "concept": ("⑧コンセプトまとめ", "⑪コンセプトまとめ"),
    "name": ("⑨商品名", "⑤商品名"),
    "quality": ("⑩品質について", "⑫品質について"),
    "sample": ("⑪サンプル検討", "⑬サンプル検討"),
}
V2_MATERIAL = "⑤原材料・使用資材"
V2_MATERIAL_STOP = ("参照用の一覧", "ここから下は検討段階")


def _pick(t: dict, role: str) -> str:
    """そのスプシにあるタブ名（新しい名前を先に探す）。どちらも無ければ旧い名前（空として読む）。"""
    for name in TABS[role]:
        if name in t:
            return name
    return TABS[role][-1]


def _cut_v2_material(rows: list) -> list:
    """⑤原材料・使用資材は「参照用の一覧」「ここから下は検討段階」の手前まで。その下は読まない（仕入れの情報が来るため）。"""
    for i, row in enumerate(rows):
        if any(str(c or "").strip().startswith(V2_MATERIAL_STOP) for c in row):
            return rows[:i]
    return rows
# LOVOT の新商品追加準備シート（ADR-172）。**資材は 13 行目まで**（V2 の④と同じ作り）
LOVOT_RANGES = [
    ("チェックリスト・スケジュール", "A1:H40"),
    ("ニーズまとめ", "A1:G40"),
    ("資材の検討・決定", "A1:X13"),
    ("商品名", "A1:D6"),
    ("販売価格", "A1:Z300"),
    ("目標設定", "A1:N25"),
    ("品質について", "A1:H80"),
    ("【LP依頼用】商品内容", "A1:H60"),
]
# LOVOT のタブ → 同じ作りの V2 のタブ（テンプレートの文字を引き継ぐ）
LOVOT_ALIAS = {"ニーズまとめ": "③ニーズまとめ", "資材の検討・決定": "④資材の検討・決定", "商品名": "⑤商品名",
               "販売価格": "⑨販売価格", "目標設定": "⑩目標設定", "品質について": "⑫品質について"}
for _lt, _v2 in LOVOT_ALIAS.items():
    TEMPLATE[_lt] = list(TEMPLATE.get(_v2, [])) + list(TEMPLATE.get(_lt, []))
MANUAL_PREFIX = "マニュアル"
MANUAL_RANGE = "A1:C200"

PROMPT = re.compile(r"(claude\s+--|あなたには|あなたは|プロンプト|Power ?shell|【AIにまとめさせます】|AIに.*指示|コピペして)", re.I)
PLACEHOLDER = re.compile(r"^((?:【[A-Z0-9_]+】\s*)+|(?:・[ \u3000]*\n?)+|差別化\d*を記入|商品名を入力|なぜその日に発売するかを記入|☜.*|↓.*|↑.*|#N/A|#DIV/0!|¥0|0|0%|FALSE|TRUE)$")
# 認証情報らしいセルは写さない（④資材の下以外にも書かれているかもしれないため・念のため）
CRED = re.compile(r"(パスワード|ﾊﾟｽﾜｰﾄﾞ|password|passwd|\bPW\s*[:：]|ログインID|ログイン\s*ID|\bID\s*[:：]\s*\S+@|暗証)", re.I)
FLOW = {"Web deco": "webdeco", "Webdeco": "webdeco", "名入れ": "meire", "フリーカット": "freecut"}


def _sid(url: str | None) -> str | None:
    m = re.search(r"/spreadsheets/d/([A-Za-z0-9_-]{20,})", url or "")
    return m.group(1) if m else None


def _digest(v: str | None) -> str:
    return hashlib.sha256((v or "").strip().encode()).hexdigest()[:16]


def _clean(v) -> str:
    return str(v if v is not None else "").replace("\r", "").strip()


def _is_content(tab: str, v: str) -> bool:
    """テンプレートの文字・入力の指示・プロンプトでない、人が書いた中身か。"""
    v = _clean(v)
    if not v or PLACEHOLDER.match(v):
        return False
    if v in TEMPLATE.get(tab, ()):
        return False
    if PROMPT.search(v) or CRED.search(v):
        return False
    return True


def _cell(rows, r, c) -> str:
    try:
        return _clean(rows[r][c])
    except IndexError:
        return ""


def _find(rows, pred, start_row=0):
    for r in range(start_row, len(rows)):
        for c, v in enumerate(rows[r]):
            if pred(_clean(v)):
                return r, c
    return None


def _below(tab, rows, r, c, n=3) -> str:
    """ラベルの下（同じ列か右の列）に最初に出てくる中身。"""
    for rr in range(r + 1, min(r + 1 + n, len(rows))):
        for cc in range(c, min(c + 3, len(rows[rr]) if rr < len(rows) else 0)):
            v = _cell(rows, rr, cc)
            if _is_content(tab, v):
                return v
    return ""


def _right(tab, rows, r, c, n=4) -> str:
    vals = [_cell(rows, r, cc) for cc in range(c + 1, c + 1 + n)]
    vals = [v for v in vals if _is_content(tab, v)]
    return " ｜ ".join(vals)


def _block_text(tab, rows, start=0, end=None, cols=None, headings=True, only_content=False) -> str:
    """行をそのまま文に。テンプレートの見出しは、すぐ下に中身があるときだけ残す。"""
    end = len(rows) if end is None else min(end, len(rows))
    lines = []                        # (is_content, text)
    for r in range(start, end):
        row = rows[r]
        idx = range(len(row)) if cols is None else [c for c in cols if c < len(row)]
        cells = [_clean(row[c]) for c in idx]
        cells = [v for v in cells if v and v not in ("TRUE", "FALSE") and not PROMPT.search(v) and not CRED.search(v)]
        if not cells:
            continue
        content = any(_is_content(tab, v) for v in cells)
        if content and only_content:                  # 同じ行にあるテンプレートの記入例（資材の送料・支払方法など）は落とす
            cells = [v for v in cells if _is_content(tab, v)]
        lines.append((content, " ｜ ".join(cells)))
    out = []
    for i, (content, text) in enumerate(lines):
        if content:
            out.append(text)
        elif headings and i + 1 < len(lines) and lines[i + 1][0]:
            out.append("■ " + text)   # 見出し（すぐ下に中身がある）
    return "\n".join(out).strip()


# ── 項目ごとの取り出し ───────────────────────────────────────────

def ex_header(t: dict) -> dict:
    tab = "チェックリスト・スケジュール"
    rows = t.get(tab) or []
    out = {}
    for key, label in (("summary", "★商品の概要"), ("occasion", "★機会"), ("flow_raw", "★商品タイプ"), ("launch_raw", "★発売日")):
        f = _find(rows, lambda v, lb=label: v.startswith(lb))
        if f:
            v = _below(tab, rows, f[0], 0, n=2) if key != "launch_raw" else _cell(rows, f[0] + 1, 1)
            if v:
                out[key] = v
    return out


def ex_competitor(t: dict) -> str:
    tab = "①競合調査"
    rows = t.get(tab) or []
    lines = []
    h = _find(rows, lambda v: v == "競合商品名")
    if h:
        r0, c0 = h
        head = [_cell(rows, r0, c) for c in range(c0, c0 + 7)]
        for r in range(r0 + 1, min(r0 + 20, len(rows))):
            vals = [_cell(rows, r, c) for c in range(c0, c0 + 7)]
            if not _is_content(tab, vals[0]):
                if lines:
                    break
                continue
            parts = [vals[0]] + [f"{head[i]}: {vals[i]}" for i in range(2, 7) if vals[i] and head[i] and not CRED.search(vals[i])]
            if vals[1] and not CRED.search(vals[1]):
                parts.append(vals[1])
            lines.append("・" + " ｜ ".join(parts))
    for label in ("当店の差別化ポイント", "競合商品の仕様や特徴"):
        f = _find(rows, lambda v, lb=label: v == lb)
        if f:
            v = _below(tab, rows, f[0], f[1], n=4)
            if v:
                lines.append(f"\n■ {label}\n{v}")
    return "\n".join(lines).strip()


def ex_target(t: dict) -> str:
    tab = "②ターゲット選定"
    rows = t.get(tab) or []
    shop_col = {}
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            if _clean(v) in ("オリジナルグッズ本店", "うちわ本店"):
                shop_col[c] = _clean(v)
    out = []
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            if _clean(v) in ("メイン", "サブ"):
                val = _cell(rows, r, c + 1)
                if _is_content(tab, val):
                    shop = shop_col[max([k for k in shop_col if k <= c], default=min(shop_col) if shop_col else 0)] if shop_col else ""
                    out.append(f"■ {shop} {_clean(v)}\n{val}")
    return "\n\n".join(out).strip()


def ex_needs(t: dict) -> str:
    tab = "③ニーズまとめ"
    rows = t.get(tab) or []
    shops = {}
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            v = _clean(v)
            m = re.match(r"^ターゲット（(.+)）$", v)
            if m:
                shops[c] = m.group(1)
    blocks = {}
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            v = _clean(v)
            if re.match(r"^[①-⑦] ", v):
                body = _below(tab, rows, r, c, n=2)
                if body and _clean(rows[r + 1][c] if r + 1 < len(rows) and c < len(rows[r + 1]) else "") == body:
                    blocks.setdefault(c, []).append(f"{v}\n{body}")
    out = []
    for c in sorted(blocks):
        shop = shops.get(c) or ""
        out.append((f"【{shop}】\n" if shop else "") + "\n\n".join(blocks[c]))
    return "\n\n".join(out).strip()


def ex_diff(t: dict) -> str:
    tab = _pick(t, "diff")
    if tab == "⑤差別化" and not t.get("⑤差別化") and t.get("⑥差別化"):
        tab = "⑥差別化"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("⑤差別化ポイントを3つ程度"))
    if not f:
        return ""
    r0, c0 = f
    pts = []
    n = 4 if tab == "④差別化" else 11            # V2 は直下の4つの枠だけ（左の「差別化1→」は別の列なので読まない）
    for r in range(r0 + 1, min(r0 + 1 + n, len(rows))):
        v = _cell(rows, r, c0)
        if _is_content(tab, v):
            pts.append(v.replace("\n", " "))
    return "\n".join(pts)


def ex_concept(t: dict) -> str:
    tab = _pick(t, "concept")
    rows = t.get(tab) or []
    out, cur = [], None
    for r in range(len(rows)):
        a = _cell(rows, r, 0)
        if a.startswith("↓") or a.startswith("【ワイヤーフレーム"):
            break
        rest = [_cell(rows, r, c) for c in range(1, 6)]
        rest = [v for v in rest if _is_content(tab, v)]
        if a and a.endswith("："):
            cur = a
            if rest:
                out.append(f"■ {a}\n" + " ｜ ".join(rest))
        elif rest and cur:
            out.append(" ｜ ".join(rest))
    return "\n".join(out).strip()


def _v2_rows(t: dict) -> list:
    return _cut_v2_material(t.get(V2_MATERIAL) or [])


def _v2_value(v: str) -> bool:
    """⑤原材料・使用資材の B〜I 列の値。数字もテンプレートの例と同じことがあるので、テンプレートの文字では落とさない。"""
    v = _clean(v)
    return bool(v) and not PLACEHOLDER.match(v) and not PROMPT.search(v) and not CRED.search(v)


def _v2_table(t: dict):
    """(バリエーション名の列 → 名前, [(行の見出し, {列: 値})]) 。B〜I 列が1列1バリエーション。"""
    rows = _v2_rows(t)
    h = _find(rows, lambda v: v == "バリエーション名")
    if not h:
        return {}, []
    names = {c: _cell(rows, h[0], c) for c in range(1, 9) if _is_content(V2_MATERIAL, _cell(rows, h[0], c))}
    body = []
    for r in range(h[0] + 1, len(rows)):
        label = _cell(rows, r, 0).replace("\n", "")
        vals = {c: _cell(rows, r, c) for c in range(1, 9) if _v2_value(_cell(rows, r, c))}
        body.append((label, vals))
    return names, body


_V2_COST = ("原材料費合計", "人件費", "合計")


def ex_variants(t: dict) -> list[str]:
    """⑤原材料・使用資材の「バリエーション名」の行で空でない列（12-15 石原さん 2-2）。"""
    names, _ = _v2_table(t)
    return [names[c] for c in sorted(names)]


def ex_material_v2(t: dict) -> str:
    names, body = _v2_table(t)
    out, head = [], None
    for label, vals in body:
        if label.startswith(_V2_COST):
            continue
        if label and not vals:
            head = label                              # 「本体」「共通資材…」「梱包材」などの小見出し
            continue
        if not vals:
            continue
        if head:
            out.append(f"■ {head.split('（')[0]}")
            head = None
        cols = " ｜ ".join((f"{names[c]}: " if c in names and len(names) > 1 else "") + v for c, v in sorted(vals.items()))
        out.append(f"{label or '（見出しなし）'}: {cols}")
    return "\n".join(out).strip()


def ex_cost_v2(t: dict) -> str:
    """バリエーションごとの原材料費合計・人件費・合計（メモ。実数は「原価・調達」）。"""
    names, body = _v2_table(t)
    per = {}
    for label, vals in body:
        key = next((k for k in _V2_COST if label.startswith(k)), None)
        if key:
            for c, v in vals.items():
                per.setdefault(c, []).append(f"{label}: {v}")
    return "\n".join(f"{names.get(c, '（バリエーション名なし）')} ｜ " + " ｜ ".join(per[c]) for c in sorted(per))


def ex_cost_rows(t: dict) -> list[dict]:
    """バリエーションごとの原材料費合計（税込）・人件費（⑤）と販売価格(本店)（税抜）（⑥）。試算原価の下書きの元（ADR-178）。"""
    names, body = _v2_table(t)
    if not names:
        return []
    per = {c: {"variant": n} for c, n in names.items()}
    for label, vals in body:
        key = "material_in_tax" if label.startswith("原材料費合計") else "labor" if label.startswith("人件費") else None
        if key:
            for c, v in vals.items():
                if c in per:
                    per[c][key] = v
    tab = _pick(t, "price")
    rows = t.get(tab) or []
    h = _find(rows, lambda v: v.startswith("商品バリエーション"))
    if h:
        pc = next((c for c in range(h[1] + 1, h[1] + 10) if _cell(rows, h[0], c).replace("\n", "").startswith("販売価格(本店)（税抜）")), None)
        if pc is not None:
            by_name = {}
            for r in range(h[0] + 1, min(h[0] + 15, len(rows))):
                n = _cell(rows, r, h[1])
                if n and _v2_value(_cell(rows, r, pc)):
                    by_name[n] = _cell(rows, r, pc)
            for d in per.values():
                if d["variant"] in by_name:
                    d["price_ex_tax"] = by_name[d["variant"]]
    return [per[c] for c in sorted(per)]


def ex_material(t: dict, tab: str = "④資材の検討・決定") -> str:
    """④決定した資材。**13 行目まで**を行のまま写す（見出しと中身の列がずれているスプシがあるため、列名は付け替えない）。
    V2（⑤原材料・使用資材）があればそちらを読む（ADR-177）。"""
    if tab == "④資材の検討・決定" and V2_MATERIAL in t:
        return ex_material_v2(t)
    rows = (t.get(tab) or [])[:13]                  # **13 行目まで**（念のためここでも切る）
    h = _find(rows, lambda v: v == "資材名（社内）")
    if not h:
        return ""
    body = _block_text(tab, rows, h[0] + 1, 13, cols=list(range(1, 17)), headings=False, only_content=True)   # 記入例は行ごと・セルごとに落とす
    if not body:
        return ""
    head = " ｜ ".join(v for v in (_cell(rows, h[0], c) for c in range(1, 17)) if v)
    return "■ " + head.replace("\n", "") + "\n" + body


def ex_cost(t: dict) -> str:
    if V2_MATERIAL in t:                            # V2 は⑧原価算出を消して⑤に統合した（ADR-177）
        return ex_cost_v2(t)
    tab = "⑧原価算出"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("【7.原価合計】"))
    if not f:
        return ""
    return _block_text(tab, rows, f[0] + 1, f[0] + 9)


def ex_price(t: dict) -> str:
    tab = _pick(t, "price")
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("④決定売価"))
    if not f:
        return ""
    end = _find(rows, lambda v: v.startswith("↑"), f[0] + 1)
    return _block_text(tab, rows, f[0] + 2, (end[0] if end else f[0] + 10), cols=list(range(1, 15)))


def ex_risk(t: dict, tab: str | None = None) -> str:
    """「思いがけないコスト」の表。1行を「問題点 → 対策（解決済み／未解決）」に。問題点が空の行は飛ばす（12-15 石原さん 2-1）。"""
    tab = tab or _pick(t, "price")
    rows = t.get(tab) or []
    f = _find(rows, lambda v: "思いがけないコスト" in v)
    if not f:
        return ""
    h = _find(rows, lambda v: v.startswith("解決策"), f[0])
    if not h:
        return ""
    sol_c = h[1]
    done_c = next((c for c in range(sol_c + 1, sol_c + 5) if _cell(rows, h[0], c).startswith("解決できたら")), None)
    end = _find(rows, lambda v: re.match(r"^③", v) is not None, h[0] + 1)
    sol_end = done_c if done_c is not None else sol_c + 2
    out = []
    for r in range(h[0] + 1, end[0] if end else min(h[0] + 30, len(rows))):
        prob = " ".join(v for v in (_cell(rows, r, c) for c in range(1, sol_c)) if _is_content(tab, v))
        if not prob:
            continue
        sol = " ".join(v for v in (_cell(rows, r, c) for c in range(sol_c, sol_end)) if _is_content(tab, v))
        st = ""
        if done_c is not None:
            st = "（解決済み）" if _cell(rows, r, done_c).upper() == "TRUE" else "（未解決）"
        out.append(f"・{prob} → {sol or '（対策の記入なし）'}{st}")
    return "\n".join(out)


def ex_goal(t: dict, tab: str | None = None) -> str:
    tab = tab or _pick(t, "goal")
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v == "目標売上\n（年間）" or v.startswith("目標売上"))
    if not f:
        return ""
    out = []
    for r in range(f[0], min(f[0] + 8, len(rows))):
        k, v, u = _cell(rows, r, 1).replace("\n", ""), _cell(rows, r, 2), _cell(rows, r, 5)
        if k and _is_content(tab, v):
            out.append(f"{k}: {v}{u}")
    return "\n".join(out)


def ex_quality(t: dict) -> str:
    tab = _pick(t, "quality")
    return _block_text(tab, t.get(tab) or [])


def ex_sample(t: dict) -> str:
    tab = _pick(t, "sample")
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("【AI出力"))
    if not f:
        return ""
    end = _find(rows, lambda v: v.startswith("【著作権"), f[0])
    return _block_text(tab, rows, f[0] + 1, end[0] if end else f[0] + 8)


def ex_name(t: dict, tab: str | None = None) -> str:
    tab = tab or _pick(t, "name")
    rows = t.get(tab) or []
    out = []
    f = _find(rows, lambda v: v.startswith("④決定した商品名"))
    if f:
        v = _below(tab, rows, f[0], 0, n=1)
        if v:
            out.append(f"決定した商品名: {v}")
    f = _find(rows, lambda v: v.startswith("伝票分けの部門"))
    if f:
        v = _cell(rows, f[0], f[1] + 1)
        if _is_content(tab, v):
            out.append(f"伝票分けの部門: {v}")
    return "\n".join(out)


def ex_lp(t: dict) -> str:
    tab = "【LP依頼用】商品内容"
    rows = t.get(tab) or []
    out = []
    for label in ("出品店舗", "導線"):
        f = _find(rows, lambda v, lb=label: v == lb)
        if not f:
            continue
        picked = []
        for r in range(f[0] + 2, min(f[0] + 9, len(rows))):
            name, on, memo = _cell(rows, r, 1), _cell(rows, r, 2), _cell(rows, r, 3)
            if not name or name in ("内容", "入口"):
                continue
            if on == "TRUE":
                picked.append(name + (f"（{memo}）" if memo else ""))
        if picked:
            out.append(f"{label}: " + "・".join(picked))
    f = _find(rows, lambda v: v == "ページの希望納期")
    if f:
        v = _cell(rows, f[0] + 1, f[1])
        if _is_content(tab, v):
            out.append(f"ページの希望納期: {v}")
    return "\n".join(out)


def ex_method(manual_tabs: dict) -> str:
    out = []
    for tab, rows in manual_tabs.items():
        lines = []
        for row in rows:
            a, b = _clean(row[0] if row else ""), _clean(row[1] if len(row) > 1 else "")
            if PROMPT.search(a + b) or CRED.search(a + b):
                continue
            if a and not b and not re.match(r"^\d+$", a):
                lines.append(f"■ {a}")
            elif b:
                lines.append((f"{a}. " if re.match(r"^\d+$", a) else "") + b)
        if lines:
            out.append(f"【{tab}】\n" + "\n".join(lines))
    return "\n\n".join(out)


SECTIONS = [
    ("C.competitor", ex_competitor), ("C.target", ex_target), ("C.needs", ex_needs),
    ("C.diff", ex_diff), ("C.concept", ex_concept),
    ("D.material", ex_material), ("D.cost", ex_cost), ("D.price", ex_price), ("D.goal", ex_goal),
    ("E.quality", ex_quality), ("E.sample", ex_sample), ("E.risk", ex_risk),
    ("F.name", ex_name), ("F.lp", ex_lp),
]


# ── LOVOT の新商品追加準備シート（ADR-172・転記マップ 27 項目） ─────────────────
LOVOT_MARK = "ニーズまとめ"


def is_lovot(tabs: dict) -> bool:
    return LOVOT_MARK in tabs and "③ニーズまとめ" not in tabs


def _labelled(tab, rows, head: str, n=2) -> str:
    """見出し（前後の空白を除いて head で始まるセル）のすぐ下の中身。"""
    f = _find(rows, lambda v, h=head: v.startswith(h))
    return _below(tab, rows, f[0], f[1], n=n) if f else ""


def exl_target(t: dict) -> str:                       # マップ 1
    tab = "ニーズまとめ"
    return _labelled(tab, t.get(tab) or [], "ターゲット")


def exl_needs(t: dict) -> str:                        # マップ 2・3（ベネフィットは小見出しで末尾に）
    tab = "ニーズまとめ"
    rows = t.get(tab) or []
    needs, ben = _labelled(tab, rows, "困りごと・ニーズ"), _labelled(tab, rows, "ベネフィット")
    out = needs
    if ben:
        out = (out + "\n\n" if out else "") + "【ベネフィット】\n" + ben
    return out.strip()


def exl_diff(t: dict) -> str:                         # マップ 4。**1行1点**に分ける（3点に満たなくても写す。G3 の検査が見る）
    tab = "ニーズまとめ"
    v = _labelled(tab, t.get(tab) or [], "公式商品と差別化できるポイント")
    pts = []
    for line in v.split("\n"):
        line = re.sub(r"^[\s・･\-‐−•*＊●○◆◇■□]+", "", line).strip()
        if line:
            pts.append(line)
    return "\n".join(pts)


def _price_table(t: dict):
    """「販売価格」の表（見出し2段）。列の並びはスプシごとに違うので見出しの文字で読む。→ (列名の一覧, 行の一覧)"""
    tab = "販売価格"
    rows = t.get(tab) or []
    h = _find(rows, lambda v: v == "商品の仕様")
    if not h:
        return tab, [], []
    r0, cspec = h
    width = max(len(rows[r0]), len(rows[r0 + 1]) if r0 + 1 < len(rows) else 0)
    names = []
    for c in range(width):
        t1 = _cell(rows, r0, c).replace("\n", "")
        t2 = _cell(rows, r0 + 1, c).replace("\n", "") if r0 + 1 < len(rows) else ""
        names.append(t2 or t1 or "")
    body = []
    for r in range(r0 + 2, min(r0 + 12, len(rows))):
        spec = _cell(rows, r, cspec)
        if _cell(rows, r, 0).startswith("※"):
            break
        if not _is_content(tab, spec):
            continue
        body.append((spec, {names[c]: _cell(rows, r, c) for c in range(cspec + 1, width)
                            if names[c] and _is_content(tab, _cell(rows, r, c))}))
    return tab, names, body


_COST = re.compile(r"^(原材料費|人件費|製造原価)")


def exl_cost(t: dict) -> str:                         # マップ 8（メモ。実数は「原価・調達」）
    _, _, body = _price_table(t)
    out = []
    for spec, cells in body:
        parts = [f"{k}: {v}" for k, v in cells.items() if _COST.match(k) and "率" not in k]
        if parts:
            out.append(f"・{spec.replace(chr(10), ' ')}\n　" + " ｜ ".join(parts))
    return "\n".join(out)


def exl_price(t: dict) -> str:                        # マップ 9（決定売価・原価率・粗利・割引。メモ）
    tab, _, body = _price_table(t)
    out = []
    for spec, cells in body:
        parts = [f"{k}: {v}" for k, v in cells.items() if not (_COST.match(k) and "率" not in k)]
        if parts:
            out.append(f"・{spec.replace(chr(10), ' ')}\n　" + " ｜ ".join(parts))
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("※割引率が決定したら"))
    if f:
        picked = []
        for rr in (f[0] + 1, f[0] + 2):
            for c in range(f[1], f[1] + 6):
                if _cell(rows, rr, c) == "TRUE":
                    lab = next((x for x in (_cell(rows, rr - 1, c), _cell(rows, rr + 1, c), _cell(rows, rr, c + 1))
                                if x and x not in ("TRUE", "FALSE") and not x.startswith("※")), "")
                    picked.append(lab or f"{chr(65 + c)}列")
        if picked:
            out.append("割引率: " + "・".join(picked))
    return "\n".join(out)


def _quality_parts(t: dict):
    tab = "品質について"
    rows = t.get(tab) or []
    start = _find(rows, lambda v: v.startswith("梱包方法の手順"))
    stop = _find(rows, lambda v: v.startswith("保証について"))
    s0 = start[0] if start else len(rows)
    s1 = stop[0] if stop else len(rows)
    return tab, rows, s0, s1


def exl_quality(t: dict) -> str:                      # マップ 13（重さ・作成時の注意事項など。梱包の手順は生産方法へ）
    tab, rows, s0, s1 = _quality_parts(t)
    a = _block_text(tab, rows, 0, s0)
    b = _block_text(tab, rows, s1, len(rows))
    return "\n".join(x for x in (a, b) if x).strip()


def exl_method(t: dict) -> str:                       # マップ 11（工程・手順）
    tab, rows, s0, s1 = _quality_parts(t)
    out = []
    for r in range(s0, s1):
        a = _cell(rows, r, 0)
        rest = [v for v in (_cell(rows, r, c) for c in range(1, 8)) if _is_content(tab, v)]
        if a.startswith("梱包方法の手順"):
            out.append(("■ ", a))
        elif rest:
            out.append(("", (f"{a}: " if a else "") + " ｜ ".join(rest)))
    lines = []
    for i, (mark, text) in enumerate(out):
        if mark:
            if i + 1 < len(out) and not out[i + 1][0]:
                lines.append(mark + text)
        else:
            lines.append(text)
    return "\n".join(lines).strip()


def _lp_pairs(t: dict, labels, exact: bool = True) -> list[str]:
    """LP 依頼用タブで、見出しの下か右にある値を「見出し: 値」で集める。"""
    tab = "【LP依頼用】商品内容"
    rows = t.get(tab) or []
    out = []
    for lab in labels:
        f = _find(rows, lambda v, lb=lab: v.rstrip("：:") == lb or (not exact and v.startswith(lb)))
        if not f:
            continue
        v = _cell(rows, f[0] + 1, f[1])
        if not _is_content(tab, v):
            v = _cell(rows, f[0], f[1] + 1)
        if _is_content(tab, v) and not v.startswith("※"):
            out.append(f"{_cell(rows, f[0], f[1]).rstrip('：:')}: {v}")
    return out


def exl_lp(t: dict) -> str:                           # マップ 18（1枠にまとめる）
    tab = "【LP依頼用】商品内容"
    rows = t.get(tab) or []
    out = _lp_pairs(t, ("商品", "商品タイプ", "ページの希望納期"))
    f = _find(rows, lambda v: v == "発売事前の伝票出し有無")
    if f and _cell(rows, f[0] + 1, f[1]) and not PLACEHOLDER.match(_cell(rows, f[0] + 1, f[1])):
        out.append(f"発売事前の伝票出し有無: {_cell(rows, f[0] + 1, f[1])}")   # 選択肢の値（テンプレートの既定と同じ文字でも選んだ値）
    h = _find(rows, lambda v: v == "バリエーション名")
    if h:
        r0, c0 = h
        head = [_cell(rows, r0, c) for c in range(c0, c0 + 8)]
        for r in range(r0 + 1, min(r0 + 12, len(rows))):
            name = _cell(rows, r, c0)
            if name.startswith("↑") or name.startswith("ターゲット"):
                break
            vals = [(head[i], _cell(rows, r, c0 + i)) for i in range(1, 8)]
            vals = [(k, v) for k, v in vals if k and _is_content(tab, v)]
            if _is_content(tab, name) or vals:
                out.append("・" + (name.replace("\n", " ") if _is_content(tab, name) else "（バリエーション名なし）")
                           + "".join(f" ｜ {k}: {v}" for k, v in vals))
    out += _lp_pairs(t, ("クーポン", "シミュレーションURL", "ホワイト背景ID", "アイテムID"))
    return "\n".join(out)


def exl_channel(t: dict) -> str:                      # マップ 19（本店・モール別の記述があれば）
    v = ex_lp(t)                                      # V2 と同じ「出品店舗」「導線」の表があれば使う
    return "\n".join(x for x in v.split("\n") if x.startswith("出品店舗") or x.startswith("導線"))


def exl_testorder(t: dict) -> str:                    # マップ 20
    tab = "【LP依頼用】商品内容"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v == "発売事前の伝票出し有無")
    if not f:
        return ""
    v = _cell(rows, f[0] + 1, f[1])
    if not v.startswith("有"):
        return ""
    return (f"発売事前の伝票出し: {v}\n"
            "・商品登録したら、受注さんにテスト注文を依頼する\n・pdf 伝票が要るか要らないかも受注さんに伝える")


def exl_data(t: dict) -> str:                         # マップ 14
    return "\n".join(_lp_pairs(t, ("推奨解像度", "最低mm", "最低px", "最低解像度"), exact=False))


def exl_sample(t: dict) -> str:                       # マップ 12（該当の記述から拾う）
    out = []
    for tab in ("資材の検討・決定", "品質について", "【LP依頼用】商品内容"):
        for row in t.get(tab) or []:
            for v in row:
                v = _clean(v)
                if re.search(r"サンプル|試作", v) and _is_content(tab, v) and v not in out:
                    out.append(v)
    return "\n".join("・" + v.replace("\n", " ") for v in out)


LOVOT_SECTIONS = [
    ("C.target", exl_target), ("C.needs", exl_needs), ("C.diff", exl_diff),
    ("D.material", lambda t: ex_material(t, "資材の検討・決定")), ("D.cost", exl_cost), ("D.price", exl_price),
    ("D.goal", lambda t: ex_goal(t, "目標設定")),
    ("E.method", exl_method), ("E.sample", exl_sample), ("E.quality", exl_quality),
    ("E.data", exl_data), ("E.risk", lambda t: ex_risk(t, "販売価格")),
    ("F.name", lambda t: ex_name(t, "商品名")), ("F.lp", exl_lp), ("F.channel", exl_channel), ("F.testorder", exl_testorder),
]


def extract(tabs: dict, manual_tabs: dict) -> dict:
    """読んだタブ → {欄: 値}。値が空の欄は入れない（カルテを消さない）。"""
    out = {}
    h = ex_header(tabs)
    if h.get("summary"):
        out["project:summary"] = h["summary"]
    if h.get("occasion"):
        out["project:occasion"] = h["occasion"]
    if h.get("flow_raw") in FLOW:
        out["project:flow_type"] = FLOW[h["flow_raw"]]
    lovot = is_lovot(tabs)
    for key, fn in (LOVOT_SECTIONS if lovot else SECTIONS):
        v = fn(tabs)
        if v:
            out["section:" + key] = v
    m = ex_method(manual_tabs)
    if m:                                             # 「マニュアル」のタブがあれば、そちらを生産方法の正とする
        out["section:E.method"] = m
    out["_launch_raw"] = h.get("launch_raw") or ""
    out["_variants"] = [] if lovot else ex_variants(tabs)      # V2 の⑤原材料・使用資材（ADR-177）
    out["_cost_rows"] = [] if lovot else ex_cost_rows(tabs)    # 試算原価の下書き（ADR-178）
    return out


def read(sid: str) -> tuple[str, dict, dict]:
    """スプシを1回で読む（タブ名の取得＋値の一括取得の2回の呼び出し）。"""
    titles = gsheet.sheet_titles(sid)
    lovot = LOVOT_MARK in titles and "③ニーズまとめ" not in titles
    want = [(tab, rg) for tab, rg in (LOVOT_RANGES if lovot else RANGES) if tab in titles]
    manual = [t for t in titles if t.strip().startswith(MANUAL_PREFIX)]
    if "チェックリスト・スケジュール" not in titles:
        raise ValueError("企画スプシのテンプレート（チェックリスト・スケジュールのタブ）ではないため、写していません")
    ranges = [f"'{tab}'!{rg}" for tab, rg in want] + [f"'{t}'!{MANUAL_RANGE}" for t in manual]
    vals = gsheet.values(sid, ranges)
    tabs = {tab: vals.get(f"'{tab}'!{rg}", []) for tab, rg in want}
    if V2_MATERIAL in tabs:                       # 「参照用の一覧」から下は、読んだ直後に捨てる（ADR-177）
        tabs[V2_MATERIAL] = _cut_v2_material(tabs[V2_MATERIAL])
    mt = {t: vals.get(f"'{t}'!{MANUAL_RANGE}", []) for t in manual}
    return gsheet.title(sid), tabs, mt


# ── カルテへ書く ─────────────────────────────────────────────────

def _current(pid: str, field: str):
    kind, _, key = field.partition(":")
    if kind == "project":
        return store.val(f"SELECT {key} FROM project WHERE id=?", (pid,))
    return store.val("SELECT body FROM project_section WHERE project_id=? AND section_key=?", (pid, key))


def _written_by(pid: str, field: str):
    kind, _, key = field.partition(":")
    if kind == "project":
        return store.val("SELECT updated_by FROM project WHERE id=?", (pid,))
    return store.val("SELECT updated_by FROM project_section WHERE project_id=? AND section_key=?", (pid, key))


def _migrated(pid: str, field: str) -> bool:
    """10/09 の一度きりの移行のまま、誰も直していない節か。"""
    kind, _, key = field.partition(":")
    if kind != "section":
        return False
    by = store.val("SELECT updated_by FROM project_section WHERE project_id=? AND section_key=?", (pid, key))
    return by in MIGRATED_BY


def _launch_norm(s: str) -> str | None:
    m = re.match(r"^(\d{4})[/-](\d{1,2})[/-](\d{1,2})", s or "")
    return f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}" if m else None


def sync(pid: str, ran_by: str, apply: bool = True, data: tuple | None = None) -> dict:
    """1案件を写す。data は (title, tabs, manual_tabs)（テスト用。省けばスプシを読む）。"""
    p = store.one("SELECT id, plan_sheet_url, launch_date, flow_type FROM project WHERE id=?", (pid,))
    if p is None:
        raise LookupError("案件がありません")
    sid = _sid(p["plan_sheet_url"])
    now = store.now_s()
    res = {"project_id": pid, "ok": False, "written": [], "kept": [], "same": [], "notes": [], "kept_values": {},
           "replaced": [], "variants_added": [], "cost_drafts": []}
    try:
        if not sid:
            raise ValueError("企画スプシの URL が入っていません")
        title, tabs, mt = data if data is not None else read(sid)
        res["title"] = title
        got = extract(tabs, mt)
    except (gsheet.NotConnected, ValueError) as e:
        res["message"] = str(e)
        if apply:
            _log(pid, ran_by, now, res)
        return res
    variants = got.pop("_variants", [])
    cost_rows = got.pop("_cost_rows", [])
    sl = _launch_norm(got.pop("_launch_raw", ""))
    if sl and p["launch_date"] and sl != p["launch_date"] and sl != "2027-01-01":
        res["notes"].append(f"発売日がスプシ（{sl}）と NP（{p['launch_date']}）で違います。発売日は写しません")
    prev = {r["field"]: r["digest"] for r in store.q("SELECT field, digest FROM plan_sheet_field WHERE project_id=?", (pid,))}
    writes, backups = [], []
    for field, new in got.items():
        cur = _current(pid, field)
        if _digest(cur) == _digest(new):
            res["same"].append(field)
            continue
        if field == "project:flow_type":
            if cur:                                     # 開発タイプは空のときだけ
                res["kept"].append(field)
                res["kept_values"][field] = new[:KEPT_MAX]
                continue
        elif (cur or "").strip() and prev.get(field) != _digest(cur) and not _migrated(pid, field):
            res["replaced"].append(field)               # NP で手で直した（または写す前から入っていた）欄も上書きする（石原さん 12/15）
            backups.append((field, cur, _written_by(pid, field)))
        writes.append((field, new))
    res["written"] = [f for f, _ in writes]
    # バリエーション: スプシにあって案件に無い名前だけ足す。案件にだけあるものは消さない（CIP の登録が結び付いているため）
    have = {r["label"] for r in store.q("SELECT label FROM project_variant WHERE project_id=?", (pid,))}
    res["variants_added"] = [v for v in dict.fromkeys(variants) if v not in have]
    res["ok"] = True
    if apply:
        with store.tx() as c:
            for field, old, by in backups:              # 上書きする前の値を残す（以前のカルテ・ADR-176）
                c.execute("INSERT INTO plan_sheet_prev (project_id,field,body,written_by,replaced_at,ran_by) VALUES (?,?,?,?,?,?)",
                          (pid, field, old, by, now, ran_by))
            for field, new in writes:
                kind, _, key = field.partition(":")
                if kind == "project":
                    c.execute(f"UPDATE project SET {key}=?, updated_at=?, updated_by=? WHERE id=?", (new, now, USER, pid))
                else:
                    c.execute("INSERT INTO project_section (project_id,section_key,body,updated_by,updated_at) VALUES (?,?,?,?,?) "
                              "ON CONFLICT(project_id,section_key) DO UPDATE SET body=excluded.body,"
                              "updated_by=excluded.updated_by,updated_at=excluded.updated_at", (pid, key, new, USER, now))
                c.execute("INSERT INTO plan_sheet_field (project_id,field,digest,synced_at) VALUES (?,?,?,?) "
                          "ON CONFLICT(project_id,field) DO UPDATE SET digest=excluded.digest, synced_at=excluded.synced_at",
                          (pid, field, _digest(new), now))
            for v in res["variants_added"]:
                c.execute("INSERT OR IGNORE INTO project_variant (project_id,label) VALUES (?,?)", (pid, v))
            if res["variants_added"]:
                c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                          (pid, now, USER, "企画スプシからバリエーションを足した", "・".join(res["variants_added"])))
            from app import cost
            res["cost_drafts"] = cost.draft_from_sheet(c, pid, cost_rows, now)
            if res["cost_drafts"]:
                c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                          (pid, now, USER, "企画スプシから試算原価の下書きを作った（確認待ち）", "・".join(res["cost_drafts"])))
            if writes:
                c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                          (pid, now, USER, "企画スプシから写した",
                           "・".join(label(f) for f in res["written"]) + f"（{'毎朝' if ran_by == RAN_BY_DAILY else ran_by + ' がボタンで'}）"
                           + (f"。カルテで直してあった欄も上書き: {'・'.join(label(f) for f in res['replaced'])}（以前の値は取り込みの欄で見られます）"
                              if res["replaced"] else "")))
        _log(pid, ran_by, now, res)
    return res


def _log(pid, ran_by, now, res):
    with store.tx() as c:
        c.execute("INSERT INTO plan_sheet_run (project_id,ran_at,ran_by,ok,title,message,detail) VALUES (?,?,?,?,?,?,?)",
                  (pid, now, ran_by, 1 if res.get("ok") else 0, res.get("title"), res.get("message"),
                   json.dumps({k: res[k] for k in ("written", "kept", "same", "notes", "kept_values", "replaced", "variants_added", "cost_drafts")}, ensure_ascii=False)))


def label(field: str) -> str:
    from app import project
    kind, _, key = field.partition(":")
    if kind == "project":
        return {"summary": "概要・仕様", "occasion": "機会", "flow_type": "開発タイプ"}.get(key, key)
    for s in project.SECTIONS:
        for k, lab in s["fields"]:
            if k == key:
                return lab.split("（")[0]
    return key


def last_run(pid: str) -> dict | None:
    r = store.one("SELECT * FROM plan_sheet_run WHERE project_id=? ORDER BY id DESC LIMIT 1", (pid,))
    if r is None:
        return None
    d = dict(r)
    det = json.loads(d.pop("detail") or "{}")
    d.update({k: [label(f) if ":" in f else f for f in det.get(k, [])] for k in ("written", "kept", "same")})
    d["notes"] = det.get("notes", [])
    # カルテで直してあって写さなかった欄 = スプシと違う欄（石原さん 12/3）。スプシの値も出す
    d["differs"] = [{"field": label(f), "sheet": (det.get("kept_values") or {}).get(f)} for f in det.get("kept", [])]
    d["replaced"] = [label(f) for f in det.get("replaced", [])]
    d["variants_added"] = det.get("variants_added", [])
    d["cost_drafts"] = det.get("cost_drafts", [])
    d["previous"] = previous(pid)
    return d


def previous(pid: str) -> list[dict]:
    """上書きする前のカルテの値（新しい順・石原さん 12/15 の ③）。表が無い古い DB では空。"""
    try:
        rows = store.q("SELECT field, body, written_by, replaced_at, ran_by FROM plan_sheet_prev "
                       "WHERE project_id=? ORDER BY id DESC LIMIT 200", (pid,))
    except Exception:  # noqa: BLE001 移行前の DB
        return []
    return [{"field": label(r["field"]), "body": r["body"], "written_by": r["written_by"],
             "replaced_at": r["replaced_at"], "ran_by": r["ran_by"]} for r in rows]


def targets() -> list[str]:
    """毎朝の写しの対象: URL があり、発売済・追跡中・中止でない案件。"""
    return [r["id"] for r in store.q(
        "SELECT id FROM project WHERE plan_sheet_url IS NOT NULL AND plan_sheet_url<>'' "
        f"AND stage NOT IN ({','.join('?' * len(STOP_STAGES))}) ORDER BY id", STOP_STAGES)]


def daily(apply: bool = True) -> list[dict]:
    return [sync(pid, RAN_BY_DAILY, apply=apply) for pid in targets()]
