#!/usr/bin/env python3
"""
LP依頼書（F-11・FR-118）。2026-10-02 十文字さん「案件カルテの項目から作る」。

- **カルテにあることだけ**を並べる。無いものは「（未記入）」と書き、冒頭に「埋まっていない項目」を出す
  （空欄のまま渡すと、受け手が「書くことが無い」のか「まだ決まっていない」のか分からない）
- 生成はするが**送らない**。文面を見て、人が貼り付けて渡す
- **2026-12-15 から「WEB チームへ依頼を出す」**（石原さん・ADR-179）: 宛先（設定 lp_request_to・長島さん・石嶺さん）に
  タスクを1本ずつ作る。タスクには本文の欄が無いので、依頼の中身と企画スプシの【LP依頼用】商品内容タブ・ワイヤーフレームの
  リンクは lp_request に残し、カルテの LP依頼書に出す
- お客さまの情報は扱わない（カルテに無い）
"""
from __future__ import annotations

import json
import re

from app import store

PENDING = "（未記入）"
# (見出し, 節キー) — カルテの節をそのまま使う
SECTIONS = [
    ("コンセプト", "C.concept"), ("ターゲット・使用シーン", "C.target"), ("ニーズ", "C.needs"),
    ("差別化", "C.diff"), ("競合", "C.competitor"), ("商品名の検討", "F.name"),
    ("販路別の掲載", "F.channel"), ("LP依頼の補足", "F.lp"),
]


def build(pid: str) -> dict:
    from app import project as project_m
    p = store.one("SELECT p.*, f.label AS flow_label FROM project p LEFT JOIN flow_type f ON f.code=p.flow_type "
                  "WHERE p.id=?", (pid,))
    if p is None:
        raise LookupError("案件がありません")
    p = dict(p)
    secs = {r["section_key"]: (r["body"] or "").strip() for r in store.q(
        "SELECT section_key, body FROM project_section WHERE project_id=?", (pid,))}
    missing, lines = [], []

    def val(label, v):
        v = (str(v).strip() if v is not None else "")
        if not v:
            missing.append(label)
            return PENDING
        return v

    lines.append(f"■ LP依頼書（NEW PRODUCT 案件 {pid}・{store.today_s()} 作成）")
    lines.append("")
    lines.append("【基本】")
    lines.append(f"・社内呼称: {val('社内呼称', p['internal_name'])}")
    lines.append(f"・分類: {project_m.product_label(p)}")
    lines.append(f"・開発タイプ: {val('開発タイプ', p['flow_label'])}")
    lines.append(f"・発売予定日: {val('発売予定日', p['launch_date'])}")
    lines.append(f"・機会（なぜその日か）: {val('機会', p['occasion'])}")
    lines.append(f"・担当: {val('担当', p['owner'])}")
    lines.append(f"・概要・仕様: {val('概要・仕様', p['summary'])}")
    for title, key in SECTIONS:
        lines.append("")
        lines.append(f"【{title}】")
        body = secs.get(key, "")
        if key == "C.diff" and body:
            lines += ["・" + ln.strip() for ln in body.splitlines() if ln.strip()]
        else:
            lines.append(val(title, body))
    # 価格（試算原価の最新の版に販売価格があれば、それを正とする）
    lines.append("")
    lines.append("【販売価格】")
    prices = _prices(pid)
    if prices:
        lines += prices
    else:
        lines.append(val("販売価格", secs.get("D.price", "")))
    # バリエーション
    vs = store.q("SELECT label, spec, state, launch_date FROM project_variant WHERE project_id=? "
                 "AND state != '見送り' ORDER BY label", (pid,))
    lines.append("")
    lines.append("【バリエーション】")
    lines += [f"・{r['label']}" + (f"（{r['spec']}）" if r["spec"] else "") + (f" 発売 {r['launch_date']}" if r["launch_date"] else "")
              for r in vs] or ["なし"]
    # 対応確認（E.compat）は全商品で不要になった（2026-12-15 石原さん・ADR-177）
    # seisan
    codes = [r["product_code"] for r in store.q(
        "SELECT product_code FROM seisan_registration WHERE project_id=? AND state='登録済'", (pid,))]
    lines.append("")
    lines.append("【CIP 商品コード】")
    lines.append("、".join(codes) if codes else "未登録（発売可 G5 の前に登録）")
    links = _links(p, secs)
    lines.append("")
    lines.append("【リンク】")
    lines.append(f"・企画スプシの【LP依頼用】商品内容: {links['sheet_link'] or val('企画スプシの URL', '')}")
    lines.append(f"・ワイヤーフレーム: {links['wireframe_url'] or val('ワイヤーフレームの URL', '')}")
    head = (["※ 埋まっていない項目: " + "、".join(missing), ""] if missing else [])
    text = "\n".join([lines[0], ""] + head + lines[2:])
    return {"project_id": pid, "text": text, "missing": missing, **links, "requests": requests(pid),
            "recipients": recipients()}



LP_TAB = "【LP依頼用】商品内容"
ORIGIN = "lpreq"
DUE_RULE = "L+3"            # 依頼した日より後の3営業日目（会社の営業日）


def _prices(pid: str) -> list[str]:
    """バリエーションごとの「いまの版」の販売価格（確認前の下書きは使わない・ADR-178）。"""
    from app import cost
    out = []
    rows = store.q(f"SELECT * FROM cost_version WHERE project_id=? AND NOT {cost.DRAFT_SQL} ORDER BY version DESC", (pid,))
    seen = set()
    for v in rows:
        if v["variant"] in seen:
            continue
        seen.add(v["variant"])
        if v["price_ex_tax"] is None:
            continue
        rate = v["tax_rate"] if v["tax_rate"] is not None else cost.TAX_DEFAULT
        out.append(f"・{(v['variant'] + ': ') if v['variant'] else ''}{v['price_ex_tax']:,.0f}円（税抜）／"
                   f"{round(v['price_ex_tax'] * (1 + rate / 100)):,}円（税込）　※試算原価 v{v['version']} の販売価格")
    return out


def _links(p: dict, secs: dict) -> dict:
    """企画スプシの【LP依頼用】商品内容タブへのリンク（タブが読めなければスプシの URL）とワイヤーフレームの URL。"""
    url = (p.get("plan_sheet_url") or "").strip() or None
    sheet_link = url
    if url:
        try:
            from app import gsheet, plansheet_sync
            gid = gsheet.sheet_ids(plansheet_sync._sid(url)).get(LP_TAB)
            if gid is not None:
                sheet_link = f"{url}/edit#gid={gid}"
        except Exception:  # noqa: BLE001 読めなくてもスプシの URL は渡す
            pass
    wf = (secs.get("F.wireframe") or "").strip()
    m = re.search(r"https?://\S+", wf)
    return {"sheet_link": sheet_link, "wireframe_url": m.group(0) if m else (wf or None)}


def recipients() -> list[dict]:
    import auth
    from app import idea
    ids = [x.strip() for x in (idea.setting("lp_request_to") or "").split(",") if x.strip()]
    names = {u.get("user_id"): u.get("name") or u.get("user_id") for u in auth.users()}
    return [{"user_id": i, "name": names.get(i, i), "known": i in names} for i in ids]


def requests(pid: str) -> list[dict]:
    try:
        rows = store.q("SELECT * FROM lp_request WHERE project_id=? ORDER BY id DESC", (pid,))
    except Exception:  # noqa: BLE001 移行前の DB
        return []
    out = []
    for r in rows:
        d = dict(r)
        d["recipients"] = json.loads(d["recipients"] or "[]")
        d["task_ids"] = json.loads(d["task_ids"] or "[]")
        d["done"] = [t["assignee"] for t in store.q(
            f"SELECT assignee FROM task WHERE id IN ({','.join('?' * len(d['task_ids'])) or 'NULL'}) AND status='完了'",
            tuple(d["task_ids"]))]
        out.append(d)
    return out


def send(pid: str, user_id: str) -> dict:
    """WEB チームへ LP 依頼を出す（ADR-179）。宛先1人に1本ずつタスクを作り、依頼の中身とリンクを残す。"""
    from app import followup
    p = store.one("SELECT * FROM project WHERE id=?", (pid,))
    if p is None:
        raise LookupError("案件がありません")
    if p["source_of_truth"] != "app":
        raise PermissionError("Drive 側が正本の案件はアプリで編集できません")
    to = recipients()
    if not to:
        raise ValueError("LP依頼の宛先が設定されていません（設定 lp_request_to）")
    bad = [r["user_id"] for r in to if not r["known"]]
    if bad:
        raise ValueError(f"LP依頼の宛先 {', '.join(bad)} がこのアプリの利用者台帳にいません")
    b = build(pid)
    today = store.today_s()
    due, _ = followup.due_for(DUE_RULE, today)
    from app import project as project_m
    title = f"LP依頼: {project_m.display_name(dict(p))}（企画スプシとワイヤーフレームのリンクはカルテの「LP依頼書」）"[:200]
    now = store.now_s()
    with store.tx() as c:
        rid = c.execute("INSERT INTO lp_request (project_id,requested_by,requested_at,sheet_link,wireframe_url,recipients,body) "
                        "VALUES (?,?,?,?,?,?,?)",
                        (pid, user_id, now, b["sheet_link"], b["wireframe_url"],
                         json.dumps([r["user_id"] for r in to]), b["text"])).lastrowid
        tids = []
        for r in to:            # origin は案件の中で一意（idx_task_origin）。依頼ごと・宛先ごとに分ける
            seq = c.execute("SELECT COALESCE(MAX(seq),0)+1 FROM task WHERE project_id=? AND seq<900", (pid,)).fetchone()[0]
            c.execute("INSERT INTO task (project_id,seq,title,assignee,due_on,status,created_at,kind,origin) "
                      "VALUES (?,?,?,?,?,'未着手',?,'実作業',?)",
                      (pid, seq, title, r["user_id"], due, now, f"{ORIGIN}:{rid}:{r['user_id']}"))
            tids.append(c.execute("SELECT id FROM task WHERE project_id=? AND origin=?",       # upsert 後の lastrowid は使わない
                                  (pid, f"{ORIGIN}:{rid}:{r['user_id']}")).fetchone()[0])
        c.execute("UPDATE lp_request SET task_ids=? WHERE id=?", (json.dumps(tids), rid))
        c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                  (pid, now, user_id, "WEB チームへ LP 依頼を出した",
                   f"宛先 {'・'.join(r['name'] for r in to)}・期限 {due}"))
    return {"ok": True, "id": rid, "task_ids": tids, "due_on": due, "to": [r["name"] for r in to],
            "missing": b["missing"]}
