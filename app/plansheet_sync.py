"""企画スプシ → カルテの写し（FR-332 段階2・ADR-169）。

石原さん 11/30 の回答:
- 対応表の案（docs/plan_sheet/対応表_案_2026-11-20.md）の「写す／写さない」のとおり
- E. 生産方法・生産の流れ ← 「マニュアル」で始まるタブ（発売前から作る運用に変える）
- E. 主要リスクと対策 ← 「⑨販売価格」の「②思いがけないコストが発生する可能性」の表（問題点と解決策・対応策メモ）
- 発売済になるまで毎朝1回（tools/plansheet_sync.py・timer）＋カルテの「スプシから取り込む」ボタン（いつでも）

守ること:
- **NP で手で直した欄は上書きしない。**前回こちらが写した値の指紋（plan_sheet_field）と、いまのカルテの値が違えば写さない
- **スプシが空の欄でカルテを消さない。**空なら何もしない
- **④資材は 13 行目までしか読まない。**その下に仕入れサイトのログイン ID とパスワードが平文である（テンプレート由来・11/20）
- **AI への指示文（プロンプト）のセルは写さない。**写すとカルテを読む NP の AI に指示として渡る
- 発売日・商品名・進捗のチェックは写さない（発売日は違えば「スプシと違う」と出すだけ）
- テンプレートにもともと書いてある文字（plansheet_template.json）は「中身」と見なさない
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
]
MANUAL_PREFIX = "マニュアル"
MANUAL_RANGE = "A1:C200"

PROMPT = re.compile(r"(claude\s+--|あなたには|あなたは|プロンプト|Power ?shell|【AIにまとめさせます】|AIに.*指示|コピペして)", re.I)
PLACEHOLDER = re.compile(r"^(【[A-Z_]+】|・(\n・)*|差別化\d*を記入|商品名を入力|なぜその日に発売するかを記入|☜.*|↓.*|↑.*|#N/A|¥0|0|FALSE|TRUE)$")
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


def _block_text(tab, rows, start=0, end=None, cols=None, headings=True) -> str:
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
    tab = "⑤差別化" if t.get("⑤差別化") else "⑥差別化"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("⑤差別化ポイントを3つ程度"))
    if not f:
        return ""
    r0, c0 = f
    pts = []
    for r in range(r0 + 1, min(r0 + 12, len(rows))):
        v = _cell(rows, r, c0)
        if _is_content(tab, v):
            pts.append(v.replace("\n", " "))
    return "\n".join(pts)


def ex_concept(t: dict) -> str:
    tab = "⑪コンセプトまとめ"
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


def ex_material(t: dict) -> str:
    """④決定した資材。**13 行目まで**を行のまま写す（見出しと中身の列がずれているスプシがあるため、列名は付け替えない）。"""
    tab = "④資材の検討・決定"
    rows = (t.get(tab) or [])[:13]                  # **13 行目まで**（念のためここでも切る）
    h = _find(rows, lambda v: v == "資材名（社内）")
    if not h:
        return ""
    body = _block_text(tab, rows, h[0] + 1, 13, cols=list(range(1, 17)), headings=False)   # 記入例の行は見出しにも残さない
    if not body:
        return ""
    head = " ｜ ".join(v for v in (_cell(rows, h[0], c) for c in range(1, 17)) if v)
    return "■ " + head.replace("\n", "") + "\n" + body


def ex_cost(t: dict) -> str:
    tab = "⑧原価算出"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("【7.原価合計】"))
    if not f:
        return ""
    return _block_text(tab, rows, f[0] + 1, f[0] + 9)


def ex_price(t: dict) -> str:
    tab = "⑨販売価格"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("④決定売価"))
    if not f:
        return ""
    end = _find(rows, lambda v: v.startswith("↑"), f[0] + 1)
    return _block_text(tab, rows, f[0] + 2, (end[0] if end else f[0] + 10), cols=list(range(1, 15)))


def ex_risk(t: dict) -> str:
    tab = "⑨販売価格"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: "思いがけないコスト" in v)
    if not f:
        return ""
    h = _find(rows, lambda v: v.startswith("解決策"), f[0])
    if not h:
        return ""
    sol_c = h[1]
    end = _find(rows, lambda v: re.match(r"^③", v) is not None, h[0] + 1)
    out = []
    for r in range(h[0] + 1, end[0] if end else min(h[0] + 30, len(rows))):
        prob = " ".join(v for v in (_cell(rows, r, c) for c in range(1, sol_c)) if _is_content(tab, v))
        sol = " ".join(v for v in (_cell(rows, r, c) for c in range(sol_c, sol_c + 2)) if _is_content(tab, v))
        if prob or sol:
            out.append(f"・{prob or '（問題点の記入なし）'}" + (f"\n　→ {sol}" if sol else ""))
    return "\n".join(out)


def ex_goal(t: dict) -> str:
    tab = "⑩目標設定"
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
    tab = "⑫品質について"
    return _block_text(tab, t.get(tab) or [])


def ex_sample(t: dict) -> str:
    tab = "⑬サンプル検討"
    rows = t.get(tab) or []
    f = _find(rows, lambda v: v.startswith("【AI出力"))
    if not f:
        return ""
    end = _find(rows, lambda v: v.startswith("【著作権"), f[0])
    return _block_text(tab, rows, f[0] + 1, end[0] if end else f[0] + 8)


def ex_name(t: dict) -> str:
    tab = "⑤商品名"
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
    for key, fn in SECTIONS:
        v = fn(tabs)
        if v:
            out["section:" + key] = v
    m = ex_method(manual_tabs)
    if m:
        out["section:E.method"] = m
    out["_launch_raw"] = h.get("launch_raw") or ""
    return out


def read(sid: str) -> tuple[str, dict, dict]:
    """スプシを1回で読む（タブ名の取得＋値の一括取得の2回の呼び出し）。"""
    titles = gsheet.sheet_titles(sid)
    want = [(tab, rg) for tab, rg in RANGES if tab in titles]
    manual = [t for t in titles if t.strip().startswith(MANUAL_PREFIX)]
    if "チェックリスト・スケジュール" not in titles:
        raise ValueError("企画スプシのテンプレート（チェックリスト・スケジュールのタブ）ではないため、写していません")
    ranges = [f"'{tab}'!{rg}" for tab, rg in want] + [f"'{t}'!{MANUAL_RANGE}" for t in manual]
    vals = gsheet.values(sid, ranges)
    tabs = {tab: vals.get(f"'{tab}'!{rg}", []) for tab, rg in want}
    mt = {t: vals.get(f"'{t}'!{MANUAL_RANGE}", []) for t in manual}
    return gsheet.title(sid), tabs, mt


# ── カルテへ書く ─────────────────────────────────────────────────

def _current(pid: str, field: str):
    kind, _, key = field.partition(":")
    if kind == "project":
        return store.val(f"SELECT {key} FROM project WHERE id=?", (pid,))
    return store.val("SELECT body FROM project_section WHERE project_id=? AND section_key=?", (pid, key))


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
    res = {"project_id": pid, "ok": False, "written": [], "kept": [], "same": [], "notes": []}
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
    sl = _launch_norm(got.pop("_launch_raw", ""))
    if sl and p["launch_date"] and sl != p["launch_date"] and sl != "2027-01-01":
        res["notes"].append(f"発売日がスプシ（{sl}）と NP（{p['launch_date']}）で違います。発売日は写しません")
    prev = {r["field"]: r["digest"] for r in store.q("SELECT field, digest FROM plan_sheet_field WHERE project_id=?", (pid,))}
    writes = []
    for field, new in got.items():
        cur = _current(pid, field)
        if _digest(cur) == _digest(new):
            res["same"].append(field)
            continue
        if field == "project:flow_type":
            if cur:                                     # 開発タイプは空のときだけ
                res["kept"].append(field)
                continue
        elif (cur or "").strip() and prev.get(field) != _digest(cur) and not _migrated(pid, field):
            res["kept"].append(field)                   # NP で手で直した（または写す前から入っていた）
            continue
        writes.append((field, new))
    res["written"] = [f for f, _ in writes]
    res["ok"] = True
    if apply:
        with store.tx() as c:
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
            if writes:
                c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                          (pid, now, USER, "企画スプシから写した",
                           "・".join(label(f) for f in res["written"]) + f"（{'毎朝' if ran_by == RAN_BY_DAILY else ran_by + ' がボタンで'}）"))
        _log(pid, ran_by, now, res)
    return res


def _log(pid, ran_by, now, res):
    with store.tx() as c:
        c.execute("INSERT INTO plan_sheet_run (project_id,ran_at,ran_by,ok,title,message,detail) VALUES (?,?,?,?,?,?,?)",
                  (pid, now, ran_by, 1 if res.get("ok") else 0, res.get("title"), res.get("message"),
                   json.dumps({k: res[k] for k in ("written", "kept", "same", "notes")}, ensure_ascii=False)))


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
    return d


def targets() -> list[str]:
    """毎朝の写しの対象: URL があり、発売済・追跡中・中止でない案件。"""
    return [r["id"] for r in store.q(
        "SELECT id FROM project WHERE plan_sheet_url IS NOT NULL AND plan_sheet_url<>'' "
        f"AND stage NOT IN ({','.join('?' * len(STOP_STAGES))}) ORDER BY id", STOP_STAGES)]


def daily(apply: bool = True) -> list[dict]:
    return [sync(pid, RAN_BY_DAILY, apply=apply) for pid in targets()]
