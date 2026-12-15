#!/usr/bin/env python3
"""
第3段 原価・調達（ADR-047・2026-10-01 十文字さん決定）。

- **マスタは持たない。**外注先・仕入先・原材料の一覧は seisan が正。
  ここは**案件ごとの検討中のもの**（相見積の候補・試算原価の版）だけ
- 試算原価は**ゼロから積む**（「まずは」。似ている商品から始める形は seisan に口ができてから）
- **為替は持たない。円・税抜で入れる**（外貨で見積もったら、換算レートを備考へ）
- **分からない値は未確定（NULL）。0 で埋めない**（FR-91）。合計にも「未確定を含む」と出す
- 粗利＝販売価格 − 直接費（材料費＋外注費）。**工数費は別列で、粗利から引かない**
  （seisan の管理会計方針・F-7-3・FR-94）
- **前の版は書き換えない。**直すときは新しい版を作る（FR-92）
- **版はバリエーションごとに持てる**（variant。NULL は案件全体・2026-12-15 石原さん・ADR-178）。版の番号は案件で通し
- **企画スプシから作った版は下書き。**「確認する」を押すまで、ゲート・LP依頼書などの「いまの版」（current）に使わない
"""
from __future__ import annotations

import datetime as _dt

from app import store

KINDS = ("資材", "外注")
PARTS_MATERIAL = ("本体", "付属品", "専用資材", "その他")
PARTS = PARTS_MATERIAL + ("外注", "工数")
CONFIDENCE = ("高", "中", "低")

TAX_DEFAULT = 10.0   # 現行の消費税率（F-7-2）。設定 `cost_tax_rate` で変えられる


# ── 小道具 ───────────────────────────────────────────────
def _num(v, label: str, *, positive=False, integer=False):
    """空欄は None（未確定）。数字でなければ断る。**0 を勝手に置かない。**"""
    if v in (None, ""):
        return None
    try:
        x = float(str(v).replace(",", "").strip())
    except ValueError:
        raise ValueError(f"{label}は数字で入れてください") from None
    if x < 0 or (positive and x == 0):
        raise ValueError(f"{label}は{'0より大きい' if positive else '0以上の'}数で入れてください")
    return int(x) if integer else x


def _txt(v, n=500):
    s = str(v or "").strip()
    return s[:n] if s else None


def _project(pid: str) -> dict:
    p = store.one("SELECT * FROM project WHERE id=?", (pid,))
    if p is None:
        raise LookupError("案件がありません")
    return dict(p)


def _editable(pid: str) -> dict:
    p = _project(pid)
    if p["source_of_truth"] != "app":
        raise PermissionError("Drive 側が正本の案件はアプリで編集できません")
    return p


def tax_rate() -> float:
    from app import idea
    v = idea.setting("cost_tax_rate")
    try:
        return float(v) if v not in (None, "") else TAX_DEFAULT
    except ValueError:
        return TAX_DEFAULT


# ── 相見積の候補（FR-98・FR-96）────────────────────────────
CAND_FIELDS = ("kind", "part", "supplier", "shape_size", "url", "unit_price", "min_lot",
               "lead_days", "min_designs", "sample_ok", "stability", "features", "note")


def _cand_values(f: dict) -> dict:
    kind = (f.get("kind") or "").strip()
    if kind not in KINDS:
        raise ValueError("種類は 資材／外注 から選んでください")
    sup = _txt(f.get("supplier"), 120)
    if not sup:
        raise ValueError("仕入先・外注先の名前を入れてください")
    part = (f.get("part") or "").strip() or None
    if kind == "資材" and part not in PARTS_MATERIAL:
        raise ValueError("資材の区分は 本体／付属品／専用資材／その他 から選んでください")
    if kind == "外注":
        part = None
    url = _txt(f.get("url"), 500)
    if url and not url.lower().startswith(("http://", "https://")):
        # 画面でリンクにするので、javascript: などを入れさせない
        raise ValueError("URL は http:// か https:// で始まるものを入れてください")
    so = f.get("sample_ok")
    return {
        "kind": kind, "part": part, "supplier": sup,
        "shape_size": _txt(f.get("shape_size"), 120), "url": url,
        "unit_price": _num(f.get("unit_price"), "単価"),
        "min_lot": _num(f.get("min_lot"), "最低ロット", positive=True),
        "lead_days": _num(f.get("lead_days"), "リードタイム（日）"),
        "min_designs": _num(f.get("min_designs"), "最低デザイン数", positive=True, integer=True),
        "sample_ok": None if so in (None, "") else (1 if str(so) in ("1", "true", "on", "可") else 0),
        "stability": _txt(f.get("stability"), 200), "features": _txt(f.get("features")),
        "note": _txt(f.get("note")),
    }


def save_candidate(pid: str, f: dict, user_id: str) -> dict:
    _editable(pid)
    vals = _cand_values(f)
    now = store.now_s()
    cid = f.get("id")
    with store.tx() as c:
        if cid:
            r = c.execute("SELECT id FROM sourcing_candidate WHERE id=? AND project_id=?",
                          (int(cid), pid)).fetchone()
            if r is None:
                raise LookupError("その候補はこの案件にありません")
            c.execute(f"UPDATE sourcing_candidate SET {','.join(k + '=?' for k in vals)},"
                      "updated_by=?,updated_at=? WHERE id=?",
                      (*vals.values(), user_id, now, int(cid)))
        else:
            cur = c.execute(
                f"INSERT INTO sourcing_candidate (project_id,{','.join(vals)},created_by,"
                f"created_at,updated_by,updated_at) VALUES (?,{','.join('?' * len(vals))},?,?,?,?)",
                (pid, *vals.values(), user_id, now, user_id, now))
            cid = cur.lastrowid
    return {"ok": True, "id": int(cid)}


def adopt(pid: str, cid, adopted: bool, reason: str, user_id: str) -> dict:
    """採用／不採用。**不採用には理由が要る**（F-8-4。後で同じ候補を探し直さないため）。"""
    _editable(pid)
    reason = _txt(reason)
    if not adopted and not reason:
        raise ValueError("採用しなかった理由を入れてください（後で同じ候補を探し直さないため）")
    with store.tx() as c:
        n = c.execute("UPDATE sourcing_candidate SET adopted=?,not_adopted_reason=?,updated_by=?,"
                      "updated_at=? WHERE id=? AND project_id=?",
                      (1 if adopted else 0, None if adopted else reason, user_id, store.now_s(),
                       int(cid), pid)).rowcount
    if not n:
        raise LookupError("その候補はこの案件にありません")
    return {"ok": True}


def candidates(pid: str) -> list[dict]:
    return store.rows(store.q("SELECT * FROM sourcing_candidate WHERE project_id=? "
                              "ORDER BY kind, part, adopted DESC, id", (pid,)))


# ── 採用した候補を seisan に登録（FR-184）──────────────────────
# **マスタは seisan。**seisan の規則で seisan が判定する（押した人が CIP の管理者でなければ断る）。
# ここに残すのは「どこに入れたか」だけ。

def seisan_vocab() -> dict:
    """登録フォームの選択肢（原材料の種別・分類、外注先）。**開いたときだけ読む。**"""
    from app import seisan
    ok, why = seisan.configured()
    if not ok:
        return {"configured": False, "why": why}
    try:
        m = seisan.materials(q="\u0000")          # 分類と種別だけ欲しい（一覧は要らない）
        return {"configured": True, "kinds": m["kinds"], "categories": m["categories"],
                "outsourcers": [o for o in seisan.outsourcers() if o.get("active", 1)],
                "target_kinds": ["分類", "商品", "工程"]}
    except (seisan.NotConfigured, seisan.Refused) as e:
        return {"configured": False, "why": str(e)}


def register_candidate(pid: str, cid, f: dict, user_id: str) -> dict:
    from app import seisan
    _editable(pid)
    if not seisan.can_register(user_id):
        raise PermissionError("CIP への登録は、G5（発売可）を判定できる業務ロールの人だけができます")
    c = store.one("SELECT * FROM sourcing_candidate WHERE id=? AND project_id=?", (int(cid), pid))
    if c is None:
        raise LookupError("その候補はこの案件にありません")
    c = dict(c)
    if not c["adopted"]:
        raise ValueError("採用した候補だけを CIP に登録します")
    if c["seisan_ref"]:
        raise ValueError(f"登録済みです（{c['seisan_ref']}）。直すときは CIP の画面で")
    ref = f"newproduct:{pid}/候補{c['id']}"
    done, note = None, None
    try:
        if c["kind"] == "資材":
            code = (f.get("code") or "").strip()
            kind = (f.get("material_kind") or "").strip()
            if f.get("existing") in ("1", "true", "on"):
                if not code or not kind:
                    raise ValueError("既存の材料コードと種別を入れてください")
            else:
                seisan.material_create(code, {
                    "kind": kind, "category": (f.get("category") or "").strip(),
                    "name": (f.get("name") or "").strip(),
                    "unit_price": c["unit_price"] if f.get("unit_price") in (None, "") else f.get("unit_price"),
                    "note": f"NEW PRODUCT 案件 {pid} の相見積から"}, user_id, ref)
            done = f"material:{code}/{kind}"
            # 仕入条件。**分からない値は送らない**（seisan は空欄を未設定として扱う）
            seisan.material_order_params(code, kind, {
                "supplier": c["supplier"],
                "lead_days": "" if c["lead_days"] is None else c["lead_days"],
                "lot_size": "" if c["min_lot"] is None else c["min_lot"],
                "unit": (f.get("unit") or "").strip()}, user_id, ref)
        else:
            oid = f.get("outsourcer_id") or None
            if not oid:
                r = seisan.outsourcer_save({"name": c["supplier"],
                                            "capabilities": (f.get("capabilities") or "").strip(),
                                            "order_method": (f.get("order_method") or "").strip(),
                                            "note": f"NEW PRODUCT 案件 {pid} の相見積から"}, user_id, ref)
                oid = r.get("id")
            done = f"outsourcer:{oid}"
            tk, key = (f.get("target_kind") or "").strip(), (f.get("target_key") or "").strip()
            if tk and key:
                seisan.outsource_price_save({
                    "outsourcer_id": oid, "target_kind": tk, "target_key": key,
                    "unit_price": "" if c["unit_price"] is None else c["unit_price"],
                    "min_lot": "" if c["min_lot"] is None else c["min_lot"],
                    "lead_days": "" if c["lead_days"] is None else c["lead_days"],
                    "unit": (f.get("unit") or "").strip()}, user_id, ref)
                done += f"+単価({tk}:{key})"
            else:
                note = "外注単価は未登録（品目を選ばなかったため）"
    except seisan.Refused as e:
        if done is None:
            raise ValueError("CIP が断りました: " + str(e)) from None
        note = "途中まで登録: " + str(e)      # 材料・外注先はできたが、条件・単価で断られた
    with store.tx() as cx:
        cx.execute("UPDATE sourcing_candidate SET seisan_ref=?,seisan_registered_by=?,"
                   "seisan_registered_at=?,seisan_note=? WHERE id=?",
                   (done, user_id, store.now_s(), note, c["id"]))
    return {"ok": True, "seisan_ref": done, "note": note}


# ── 発注の締切（FR-101）────────────────────────────────────
def deadline(p: dict, cands: list[dict], today: _dt.date | None = None) -> dict:
    """発売日 − 採用した候補の最長リードタイム ＝ 本番発注の締切。

    **リードタイムが分からない採用候補が1つでもあれば「未確定」。**
    余裕日数は持たない（決まっていない値を発明しない）。"""
    today = today or store.today()
    adopted = [c for c in cands if c["adopted"]]
    if not p.get("launch_date"):
        return {"state": "未確定", "why": "発売予定日がありません"}
    if not adopted:
        return {"state": "未確定", "why": "採用した候補がまだありません"}
    unknown = [c["supplier"] for c in adopted if c["lead_days"] is None]
    if unknown:
        return {"state": "未確定", "why": "リードタイムが未確定の採用候補: " + "、".join(unknown)}
    worst = max(adopted, key=lambda c: c["lead_days"])
    launch = _dt.date.fromisoformat(p["launch_date"])
    due = launch - _dt.timedelta(days=int(round(worst["lead_days"])))
    left = (due - today).days
    return {"state": "間に合う" if left >= 0 else "間に合わない",
            "due": due.isoformat(), "days_left": left, "launch_date": p["launch_date"],
            "lead_days": worst["lead_days"], "by": worst["supplier"],
            "why": None if left >= 0 else
            f"発注の締切 {due.isoformat()} を {-left} 日過ぎています（{worst['supplier']} のリードタイム {worst['lead_days']:g}日）"}


# ── 試算原価（FR-88・89・90・91・92）────────────────────────────
_ANY = object()
DRAFT_SQL = "(draft_source IS NOT NULL AND confirmed_at IS NULL)"


def _latest(pid: str, variant=_ANY):
    """最新の版。variant を渡せばそのバリエーションの中で（None = 案件全体の版）。"""
    if variant is _ANY:
        return store.one("SELECT * FROM cost_version WHERE project_id=? ORDER BY version DESC LIMIT 1", (pid,))
    return store.one("SELECT * FROM cost_version WHERE project_id=? AND variant IS ? ORDER BY version DESC LIMIT 1",
                     (pid, variant))


def current(pid: str):
    """いまの版＝確認していない下書きを除いた最新の版（ゲート・LP依頼書・モール依頼・発売後の突き合わせが使う）。"""
    return store.one(f"SELECT * FROM cost_version WHERE project_id=? AND NOT {DRAFT_SQL} ORDER BY version DESC LIMIT 1",
                     (pid,))


def is_draft(v) -> bool:
    return bool(v["draft_source"]) and not v["confirmed_at"]


def confirm(pid: str, vid, user_id: str) -> dict:
    """企画スプシから作った下書きを確認する（人は押すだけ・ADR-178）。"""
    _editable(pid)
    v = store.one("SELECT * FROM cost_version WHERE id=? AND project_id=?", (int(vid), pid))
    if v is None:
        raise LookupError("その版はこの案件にありません")
    if not is_draft(v):
        return {"ok": True, "already": True}
    now = store.now_s()
    with store.tx() as c:
        c.execute("UPDATE cost_version SET confirmed_by=?, confirmed_at=? WHERE id=?", (user_id, now, int(vid)))
        c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what) VALUES (?,?,?,?)",
                  (pid, now, user_id, f"試算原価 v{v['version']}" + (f"（{v['variant']}）" if v["variant"] else "") + " の下書きを確認した"))
    return {"ok": True}


def new_version(pid: str, f: dict, user_id: str) -> dict:
    """新しい版。**同じバリエーションの前の版の行をそのまま写す**（前の版は残る・書き換えない）。"""
    _editable(pid)
    conf = (f.get("confidence") or "").strip() or None
    if conf is not None and conf not in CONFIDENCE:
        raise ValueError("確度は 高／中／低 から選んでください")
    variant = (f.get("variant") or "").strip() or None
    if variant and store.one("SELECT 1 FROM project_variant WHERE project_id=? AND label=?", (pid, variant)) is None:
        raise ValueError(f"バリエーション「{variant}」はこの案件にありません")
    prev = _latest(pid, variant)
    top = _latest(pid)
    ver = (top["version"] + 1) if top else 1
    now = store.now_s()
    price = _num(f.get("price_ex_tax"), "販売価格") if "price_ex_tax" in f else (
        prev["price_ex_tax"] if prev else None)
    with store.tx() as c:
        cur = c.execute(
            "INSERT INTO cost_version (project_id,version,confidence,price_ex_tax,tax_rate,note,"
            "created_by,created_at,updated_by,updated_at,variant) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (pid, ver, conf or (prev["confidence"] if prev else None), price, tax_rate(),
             _txt(f.get("note")), user_id, now, user_id, now, variant))
        vid = cur.lastrowid
        if prev:
            c.execute("INSERT INTO cost_line (version_id,seq,part,name,qty,unit,unit_price,"
                      "candidate_id,note) SELECT ?,seq,part,name,qty,unit,unit_price,"
                      "candidate_id,note FROM cost_line WHERE version_id=?", (vid, prev["id"]))
    return {"ok": True, "version": ver, "id": vid}


def _guard_latest(pid: str, vid) -> dict:
    _editable(pid)
    v = store.one("SELECT * FROM cost_version WHERE id=? AND project_id=?", (int(vid), pid))
    if v is None:
        raise LookupError("その版はこの案件にありません")
    lt = _latest(pid, v["variant"])
    if lt["id"] != v["id"]:
        raise ValueError(f"v{v['version']} は前の版です。直すときは新しい版を作ってください（前の版は残します）")
    return dict(v)


def update_version(pid: str, vid, f: dict, user_id: str) -> dict:
    _guard_latest(pid, vid)
    conf = (f.get("confidence") or "").strip() or None
    if conf is not None and conf not in CONFIDENCE:
        raise ValueError("確度は 高／中／低 から選んでください")
    price = _num(f.get("price_ex_tax"), "販売価格")
    with store.tx() as c:
        c.execute("UPDATE cost_version SET confidence=?,price_ex_tax=?,note=?,updated_by=?,"
                  "updated_at=? WHERE id=?",
                  (conf, price, _txt(f.get("note")), user_id, store.now_s(), int(vid)))
    return {"ok": True}


def save_line(pid: str, vid, f: dict, user_id: str) -> dict:
    _guard_latest(pid, vid)
    part = (f.get("part") or "").strip()
    if part not in PARTS:
        raise ValueError("区分は " + "／".join(PARTS) + " から選んでください")
    name = _txt(f.get("name"), 200)
    if not name:
        raise ValueError("何の費用かを入れてください")
    cand = f.get("candidate_id") or None
    vals = {"part": part, "name": name, "qty": _num(f.get("qty"), "使用量"),
            "unit": _txt(f.get("unit"), 20), "unit_price": _num(f.get("unit_price"), "単価"),
            "candidate_id": int(cand) if cand else None, "note": _txt(f.get("note"))}
    if cand:
        r = store.one("SELECT unit_price FROM sourcing_candidate WHERE id=? AND project_id=?",
                      (int(cand), pid))
        if r is None:
            raise LookupError("その候補はこの案件にありません")
        if f.get("unit_price") in (None, ""):
            vals["unit_price"] = r["unit_price"]       # **写す**（後で候補を直しても変わらない）
    lid = f.get("id")
    with store.tx() as c:
        if lid:
            n = c.execute(f"UPDATE cost_line SET {','.join(k + '=?' for k in vals)} "
                          "WHERE id=? AND version_id=?", (*vals.values(), int(lid), int(vid))).rowcount
            if not n:
                raise LookupError("その行はこの版にありません")
        else:
            seq = c.execute("SELECT COALESCE(MAX(seq),0)+1 FROM cost_line WHERE version_id=?",
                            (int(vid),)).fetchone()[0]
            lid = c.execute(f"INSERT INTO cost_line (version_id,seq,{','.join(vals)}) "
                            f"VALUES (?,?,{','.join('?' * len(vals))})",
                            (int(vid), seq, *vals.values())).lastrowid
        c.execute("UPDATE cost_version SET updated_by=?,updated_at=? WHERE id=?",
                  (user_id, store.now_s(), int(vid)))
    return {"ok": True, "id": int(lid)}


def delete_line(pid: str, vid, lid, user_id: str) -> dict:
    _guard_latest(pid, vid)
    with store.tx() as c:
        n = c.execute("DELETE FROM cost_line WHERE id=? AND version_id=?",
                      (int(lid), int(vid))).rowcount
    if not n:
        raise LookupError("その行はこの版にありません")
    return {"ok": True}


def totals(v: dict, lines: list[dict]) -> dict:
    """材料費・外注費・工数費と粗利。**未確定の行は合計に入れず、入っていないと言う。**"""
    def amt(l):
        return None if l["qty"] is None or l["unit_price"] is None else l["qty"] * l["unit_price"]
    out = {}
    for key, parts in (("material", PARTS_MATERIAL), ("outsource", ("外注",)), ("labor", ("工数",))):
        ls = [l for l in lines if l["part"] in parts]
        known = [amt(l) for l in ls if amt(l) is not None]
        out[key] = {"yen": round(sum(known), 2) if known else (0.0 if not ls else None),
                    "lines": len(ls), "unknown": len(ls) - len(known)}
    direct_unknown = out["material"]["unknown"] + out["outsource"]["unknown"]
    known_direct = [out[k]["yen"] for k in ("material", "outsource") if out[k]["yen"] is not None]
    direct = round(sum(known_direct), 2) if known_direct else None
    price = v.get("price_ex_tax")
    rate = v.get("tax_rate") if v.get("tax_rate") is not None else TAX_DEFAULT
    gross = (round(price - direct, 2) if price is not None and direct is not None else None)
    no_lines = not [l for l in lines if l["part"] != "工数"]
    return {**out, "direct": {"yen": direct, "unknown": direct_unknown, "empty": no_lines},
            "price_ex_tax": price, "price_in_tax": round(price * (1 + rate / 100)) if price is not None else None,
            "tax_rate": rate,
            "gross": {"yen": gross, "rate": round(gross / price * 100, 1) if gross is not None and price else None,
                      # 直接費に未確定の行があると、粗利は実際より大きく出る
                      "overstated": direct_unknown > 0},
            }


def overview(pid: str, user_id: str | None = None) -> dict:
    p = _project(pid)
    cands = candidates(pid)
    vs = store.rows(store.q("SELECT * FROM cost_version WHERE project_id=? ORDER BY version DESC",
                            (pid,)))
    versions, seen = [], set()
    for v in vs:
        lines = store.rows(store.q("SELECT * FROM cost_line WHERE version_id=? ORDER BY seq, id",
                                   (v["id"],)))
        versions.append({**v, "lines": lines, "totals": totals(v, lines),
                         "latest": v["variant"] not in seen, "draft": is_draft(v)})
        seen.add(v["variant"])                     # バリエーションごとの最新（None は案件全体）
    from app import seisan
    return {"can_register": bool(user_id) and seisan.can_register(user_id),
            "kinds": KINDS, "parts_material": PARTS_MATERIAL, "parts": PARTS,
            "confidence": CONFIDENCE, "tax_rate": tax_rate(),
            "editable": p["source_of_truth"] == "app",
            "candidates": cands, "deadline": deadline(p, cands), "versions": versions,
            "variants": [r["label"] for r in store.q("SELECT label FROM project_variant WHERE project_id=? ORDER BY id", (pid,))]}


# ── 案件をまたいだ一覧（#/cost）──────────────────────────────
DONE_STAGES = ("発売済", "追跡中", "評価完了", "中止")
_ORDER = {"間に合わない": 0, "間に合う": 1, "未確定": 2}


def board() -> list[dict]:
    """発売前の案件の、締切・候補・試算の状態。**締切に間に合わない案件を一番上に。**"""
    from app import project as project_m
    out = []
    for p in store.q("SELECT * FROM project WHERE stage NOT IN (%s) ORDER BY launch_date"
                     % ",".join("?" * len(DONE_STAGES)), DONE_STAGES):
        p = dict(p)
        cands = candidates(p["id"])
        d = deadline(p, cands)
        v = current(p["id"])
        t = None
        if v is not None:
            lines = store.rows(store.q("SELECT * FROM cost_line WHERE version_id=?", (v["id"],)))
            t = totals(dict(v), lines)
        out.append({"id": p["id"], "product": project_m.display_name(p),
                    "internal_name": p["internal_name"], "stage": p["stage"],
                    "launch_date": p["launch_date"], "deadline": d,
                    "candidates": len(cands), "adopted": sum(1 for c in cands if c["adopted"]),
                    "undecided": sum(1 for c in cands if not c["adopted"] and not c["not_adopted_reason"]),
                    "unregistered": sum(1 for c in cands if c["adopted"] and not c["seisan_ref"]),
                    "version": v["version"] if v else None,
                    "direct": t["direct"] if t else None, "gross": t["gross"] if t else None,
                    "price_ex_tax": t["price_ex_tax"] if t else None})
    out.sort(key=lambda r: (_ORDER.get(r["deadline"]["state"], 9),
                            r["deadline"].get("due") or "9999", r["launch_date"] or "9999"))
    return out


# ── ゲート（G3「試算原価 v1」）──────────────────────────────
def gate_state(pid: str) -> tuple[bool, str]:
    v = current(pid)
    if v is None:
        if _latest(pid) is not None:
            return False, "企画スプシから作った下書きがあります。「原価・調達」で確認すると埋まります"
        return False, "試算原価の版がありません"
    lines = store.rows(store.q("SELECT * FROM cost_line WHERE version_id=?", (v["id"],)))
    t = totals(dict(v), lines)
    if t["direct"]["empty"]:
        return False, f"v{v['version']} に材料・外注の行がありません"
    why = f"v{v['version']}（直接費 {t['direct']['yen'] if t['direct']['yen'] is not None else '未確定'}円"
    if t["direct"]["unknown"]:
        why += f"・未確定 {t['direct']['unknown']} 行を含む"
    return True, why + "）" + (f"・{v['variant']}" if v["variant"] else "")


# ── 企画スプシからの下書き（ADR-178）──────────────────────────
SHEET = "企画スプシ"


def _yen(v) -> float | None:
    t = str(v or "").replace("¥", "").replace("￥", "").replace(",", "").replace("円", "").strip()
    try:
        return float(t)
    except ValueError:
        return None


def draft_from_sheet(c, pid: str, rows: list[dict], now: str) -> list[str]:
    """rows = [{variant, material_in_tax, labor, price_ex_tax}]。バリエーションごとに、値が変わっていれば下書きを作る。
    確認していない企画スプシの下書きは作り直す（積み上げない）。人が作った版・確認済みの版は書き換えない。
    c はトランザクション。作った・直したバリエーション名を返す。"""
    rate = tax_rate()
    done = []
    for r in rows:
        mat = _yen(r.get("material_in_tax"))
        lab = _yen(r.get("labor"))
        price = _yen(r.get("price_ex_tax"))
        if mat is None and lab is None:
            continue
        mat_ex = round(mat / (1 + rate / 100), 2) if mat is not None else None
        lines = []
        if mat is not None:
            lines.append(("本体", f"原材料費合計（企画スプシ⑤・税込 {mat:,.0f}円を税抜に）", mat_ex))
        if lab is not None:
            lines.append(("工数", "人件費（企画スプシ⑤）", lab))
        want = sorted((p, round(u, 2)) for p, _, u in lines)
        lt = c.execute("SELECT * FROM cost_version WHERE project_id=? AND variant IS ? ORDER BY version DESC LIMIT 1",
                       (pid, r["variant"])).fetchone()
        if lt is not None:
            have = sorted((x["part"], round((x["qty"] or 0) * (x["unit_price"] or 0), 2))
                          for x in c.execute("SELECT part, qty, unit_price FROM cost_line WHERE version_id=?", (lt["id"],)).fetchall())
            if have == want and (lt["price_ex_tax"] == price or price is None):
                continue                                    # 変わっていない
        if lt is not None and lt["draft_source"] == SHEET and not lt["confirmed_at"]:
            vid = lt["id"]                                  # 確認前の下書きは作り直す
            c.execute("DELETE FROM cost_line WHERE version_id=?", (vid,))
            c.execute("UPDATE cost_version SET price_ex_tax=COALESCE(?,price_ex_tax), tax_rate=?, updated_by=?, updated_at=? WHERE id=?",
                      (price, rate, SHEET, now, vid))
        else:
            ver = (c.execute("SELECT COALESCE(MAX(version),0) FROM cost_version WHERE project_id=?", (pid,)).fetchone()[0]) + 1
            vid = c.execute("INSERT INTO cost_version (project_id,version,price_ex_tax,tax_rate,note,created_by,created_at,"
                            "updated_by,updated_at,variant,draft_source) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                            (pid, ver, price if price is not None else (lt["price_ex_tax"] if lt is not None else None), rate,
                             "企画スプシの⑤原材料・使用資材と⑥販売価格から作った下書き", SHEET, now, SHEET, now, r["variant"], SHEET)).lastrowid
        for i, (part, name, unit) in enumerate(lines, 1):
            c.execute("INSERT INTO cost_line (version_id,seq,part,name,qty,unit,unit_price) VALUES (?,?,?,?,1,'個',?)",
                      (vid, i, part, name, unit))
        done.append(r["variant"])
    return done
