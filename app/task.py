#!/usr/bin/env python3
"""
タスク（§4-5・F-5・画面設計 3-10）。

**一覧は1画面＋期間フィルタ。**「今日のタスク」〜「6日後のタスク」の
7枚の複製をやめる（B-2）。

**既定は「期限切れ＋今日」。**「今日」だけにすると、期限切れ（実運用台帳で
未着手256件）が永久に見えない。

**「期限なし」は常設ボタン。**隠すと、期限を入れない運用が固定する（88件・22%）。

**工数は発売月ではなくタスク実施月に積む**（F-3-6）。積む月は due_on の月、
無ければ start_on の月。どちらも無い行は月に積まず「期限なし」として数える。
"""
from __future__ import annotations

import datetime as _dt

from . import store
from . import assign
from . import plan as _plan

STATUSES = ["未着手", "着手", "完了", "保留", "対象外"]
OPEN = ("未着手", "着手", "保留")        # 完了・対象外は「詰まっているもの」ではない

TABS = {"project": "案件タスク", "work": "案件外の仕事", "request": "他部署への依頼"}

WHENS = ["overdue", "today", "+1", "+2", "+3", "+4", "+5", "+6",
         "week", "none", "all"]
DEFAULT_WHEN = "overdue+today"


def _bounds(when: str, t: _dt.date, pfx: str = ""):
    """期間フィルタを SQL の条件にする。**境界はここだけで決める。**

    `pfx` は列の前置き（`t.` / `w.`）。JOIN したときに曖昧にならないよう、
    **文字列置換で後から直さない。**ここで組み立てる。
    戻り値は (SQL断片, パラメータ)。
    """
    d = t.isoformat()
    due, st = pfx + "due_on", pfx + "status"
    if when == "overdue":
        # **完了・対象外は除く。**済んだものは詰まっていない
        return (f"{due} IS NOT NULL AND {due} < ? AND "
                f"{st} IN ('未着手','着手','保留')", [d])
    if when == "today":
        return (f"{due} = ?", [d])
    if when == DEFAULT_WHEN or not when:
        # 既定。期限切れ（未完のみ）＋今日（状態を問わない）
        return (f"({due} IS NOT NULL AND {due} <= ? AND "
                f"({due} = ? OR {st} IN ('未着手','着手','保留')))", [d, d])
    if when.startswith("+") and when[1:].isdigit():
        n = int(when[1:])
        if n > 6:
            raise ValueError("期間フィルタは +6 まで")
        return (f"{due} = ?", [(t + _dt.timedelta(days=n)).isoformat()])
    if when == "week":
        return (f"{due} >= ? AND {due} <= ?",
                [d, (t + _dt.timedelta(days=6)).isoformat()])
    if when == "next7":
        # 期限切れ（未完）＋7日先まで（未完）。ダッシュボードの「自分のやること」と同じ範囲（2026-10-09）
        return (f"{due} IS NOT NULL AND {due} <= ? AND {st} NOT IN ('完了','対象外')",
                [(t + _dt.timedelta(days=7)).isoformat()])
    if when == "none":
        # 期限なしは**まだ済んでいないもの**だけ（点検 L-6: 完了・対象外まで数え、「入れるべき期限」が多く見えていた）
        return (f"{due} IS NULL AND {st} IN ('未着手','着手','保留')", [])
    if when == "all":
        return ("1=1", [])
    raise ValueError(f"知らない期間フィルタ {when!r}")


# タスク画面に出すのは「未着手」と「着手」だけ（2026-11-27 石原さんの修正依頼 ①・FR-336）。
# 完了・対象外・保留（進捗）は出さない。**保留中の案件のタスクも出さない**（十文字さん 11/27。止めた案件の
# 未着手が期限切れとして並び続けていた）。中身は案件の画面で見る。期間の境界（_bounds）はダッシュボードも使うので変えない
SHOWN = ("未着手", "着手")


def _shown(pfx: str = "", project: bool = True) -> str:
    st = pfx + "status"
    sql = f" AND {st} IN ('未着手','着手')"
    if project:
        sql += (f" AND ({pfx}project_id IS NULL OR {pfx}project_id NOT IN "
                "(SELECT id FROM project WHERE stage='保留'))")
    return sql


def held_count() -> int:
    """保留中の案件にある未着手・着手のタスクの数（画面から外した分。一行で知らせる）。"""
    return store.val("SELECT COUNT(*) FROM task WHERE status IN ('未着手','着手') AND "
                     "project_id IN (SELECT id FROM project WHERE stage='保留')", (), 0)


def counts() -> dict:
    """ボタンに出す件数。**数字を押せない画面にしない。**一覧と同じ絞り（_shown）で数える"""
    t = store.today()
    out = {}
    for w in ["overdue", "today", "+1", "+2", "+3", "+4", "+5", "+6",
              "week", "next7", "none", "all", DEFAULT_WHEN]:
        sql, pr = _bounds(w, t)
        n = store.val(f"SELECT COUNT(*) FROM task WHERE {sql}{_shown()}", pr, 0)
        n += store.val(f"SELECT COUNT(*) FROM work_item WHERE {sql}{_shown(project=False)}", pr, 0)
        out[w] = n
    return out


def _mine_cond(user_id: str, roles, pfx: str = ""):
    """自分の＝ 担当者が自分 ＋ **担当の空いている**自分の業務ロールのもの。

    担当が入ったタスクは、その人だけのもの（2026-10-18 通しの点検。ロールで数えると、
    佐藤さんに割り振ったメンバーのタスクが鈴木さんの「自分のやること」にも残り続けた）。
    """
    roles = sorted(set(roles))
    cond, prm = [f"{pfx}assignee=?"], [user_id]
    if roles:
        cond.append(f"(({pfx}assignee IS NULL OR {pfx}assignee='') AND {pfx}role IN ({','.join('?' * len(roles))}))")
        prm += roles
    return "(" + " OR ".join(cond) + ")", prm


def _mine(user_id: str, pfx: str):
    """「自分の分だけ」（ダッシュボードの「自分のやること」と同じ数え方）。"""
    from . import gate
    sql, prm = _mine_cond(user_id, gate.task_roles_of(user_id), pfx)
    return " AND " + sql, prm


def listing(when: str = DEFAULT_WHEN, tab: str = "project",
            role: str = "", assignee: str = "", mine: str = "") -> dict:
    from app import routine
    routine.ensure()                              # 繰り返しの仕事の、時期が近づいた回を起こす（ADR-108）
    t = store.today()
    ep: list = []
    if tab == "project":
        sql, pr = _bounds(when or DEFAULT_WHEN, t, "t.")
        extra = ""
        if role:
            extra += " AND t.role=?"; ep.append(role)
        if assignee:
            extra += " AND t.assignee=?"; ep.append(assignee)
        if mine:
            x, xp = _mine(mine, "t."); extra += x; ep += xp
        rs = store.q(
            "SELECT t.*, r.label AS role_label, r.external AS role_external, "
            "p.cat1,p.cat2,p.cat3,p.size,p.launch_date,p.internal_name "
            "FROM task t LEFT JOIN role r ON r.code=t.role "
            "LEFT JOIN project p ON p.id=t.project_id "
            f"WHERE {sql}{_shown('t.')}{extra} "
            # 案件ごとにまとめ、発売日の近い案件から（2026-12-11 石原さんの依頼 ①・FR-345）。
            # 発売日の無い案件・案件に紐づかないタスクは最後。案件の中は期限の近い順で、**期限なしは案件の中の最後**
            "ORDER BY (p.launch_date IS NULL), p.launch_date, (t.project_id IS NULL), t.project_id, "
            "(t.due_on IS NULL), t.due_on, r.sort, t.seq",
            pr + ep)
        from . import project as _p
        rows = [{
            "id": r["id"], "kind": "task", "status": r["status"],
            "due_on": r["due_on"], "start_on": r["start_on"],
            "project_id": r["project_id"],
            "project": _p.display_name(dict(r)), "launch_date": r["launch_date"],
            "title": r["title"], "role": r["role"],
            "role_label": r["role_label"] or "—",
            "role_external": bool(r["role_external"]),
            "assignee": r["assignee"],
            "hours": r["hours"], "ai_used": bool(r["ai_used"]),
            "ai_reduction_rate": r["ai_reduction_rate"], "date_locked": bool(r["date_locked"]),
        } for r in rs]
    else:
        sql, pr = _bounds(when or DEFAULT_WHEN, t, "w.")
        extra = ""
        if role:
            extra += " AND w.role=?"; ep.append(role)
        if assignee:
            extra += " AND w.assignee=?"; ep.append(assignee)
        if mine:
            x, xp = _mine(mine, "w."); extra += x; ep += xp
        kind = "案件外" if tab == "work" else "他部署依頼"
        rs = store.q(
            "SELECT w.*, r.label AS role_label, r.external AS role_external "
            "FROM work_item w LEFT JOIN role r ON r.code=w.role "
            f"WHERE {sql}{_shown('w.', project=False)} AND w.kind=?{extra} "
            "ORDER BY (w.due_on IS NULL), w.due_on, r.sort",
            pr + [kind] + ep)
        rows = [{
            "id": r["id"], "kind": "work_item", "status": r["status"],
            "due_on": r["due_on"], "start_on": r["start_on"],
            "project_id": None, "project": "—",
            # 発売後の仕事は元の案件を持つ（ADR-128）。project_id は「案件のタスクか」の印なので別の名前で返す
            "origin_project_id": r["project_id"], "origin": r["origin"],
            "title": r["title"], "role": r["role"],
            "role_label": r["role_label"] or "—",
            "role_external": bool(r["role_external"]),
            "assignee": r["assignee"], "hours": r["hours"],
            "dept": r["dept"], "accepted_at": r["accepted_at"], "category": r["category"],
            "created_at": r["created_at"], "received_at": r["received_at"],
            "days": handoff_days(dict(r)) if r["kind"] == "他部署依頼" else None,
            "ai_used": False, "ai_reduction_rate": None,
        } for r in rs]

    # 並行運用の間は、前回の同期の後にアプリで変わった行に印（点検 H-1・ADR-119）。11/9 からはアプリが正なので出さない
    from app import cutover, sheetsync
    if cutover.phase() == "parallel":
        diff = {"task": sheetsync.diff_ids("task"), "work_item": sheetsync.diff_ids("work_item")}
        for r in rows:
            r["sheet_diff"] = r["id"] in diff[r["kind"]]
    c = counts()
    return {
        "when": when or DEFAULT_WHEN, "tab": tab, "today": t.isoformat(), "mine": bool(mine),
        "rows": rows, "counts": c, "held": held_count(),
        "no_due_total": c["none"],
        "overdue_total": c["overdue"],
        "load": load_by_month_role(),
        "template_totals": template_totals(),
        "notes": [
            "既定は「期限切れ＋今日」です。今日だけにすると期限切れが見えません。",
            ("案件ごとにまとめ、発売日の近い案件から並べています。案件の中は期限の近い順で、期限なしは案件の中の最後です。"
             "発売日の決まっていない案件と、案件に紐づいていないタスクは一番下です。") if tab == "project"
            else "期限なしは最後にまとめています。期限のある行と混ぜません。",
            "工数は発売月ではなくタスク実施月に積みます（期限の月、無ければ開始の月）。",
            "出しているのは進捗が「未着手」「着手」のタスクだけです。完了・対象外・保留は案件の画面で見られます。",
        ],
    }


def table_of(kind: str) -> str:
    """URL の種類から表を決める。**知らない種類は断る**（2026-12-17 石原さん: カルテの表がタスクの
    種類「実作業」を送り、`else` で work_item に落ちて0行の更新のまま「保存しました」と出ていた）。"""
    if kind == "task":
        return "task"
    if kind in ("work", "work_item"):
        return "work_item"
    raise ValueError(f"知らないタスクの種類 {kind!r} です（task ／ work）")


def set_status(kind: str, task_id: int, status: str, user_id: str,
               ai_used: str | None = None):
    if status not in STATUSES:
        raise ValueError(f"知らない進捗 {status!r}")
    table = table_of(kind)
    if table == "work_item" and status == "完了":
        r = store.one("SELECT kind, accepted_at FROM work_item WHERE id=?", (task_id,))
        if r is not None and r["kind"] == "他部署依頼" and not r["accepted_at"]:
            # **受け側の完了をもって完了**（F-11-3・FR-48）。送った側の操作だけで閉じない
            raise ValueError("他部署への依頼は、受け側の完了を記録して閉じます（「受け側が完了」）")
    done = store.now_s() if status == "完了" else None
    prev = store.one(f"SELECT status{', project_id, title' if table == 'task' else ''} FROM {table} WHERE id=?", (task_id,))
    if prev is None:
        raise LookupError("そのタスクがありません（保存していません）")
    with store.tx() as c:
        # 案件のタスクの進捗の変更は、カルテの「履歴」に残す（点検 M-3: 誰がいつ完了にしたかが出なかった）
        if table == "task" and prev is not None and prev["status"] != status:
            c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what,detail) VALUES (?,?,?,?,?)",
                      (prev["project_id"], store.now_s(), user_id, "タスクの進捗",
                       f"{prev['title']}: {prev['status']} → {status}"))
        if table == "task" and ai_used is not None:
            c.execute("UPDATE task SET status=?, done_at=?, ai_used=? WHERE id=?",
                      (status, done, 1 if ai_used in ("1", "true", "on") else 0,
                       task_id))
        else:
            c.execute(f"UPDATE {table} SET status=?, done_at=? WHERE id=?",
                      (status, done, task_id))


def check_user(assignee) -> str:
    """担当に入れる人を確かめる。**知らない利用者は入れない**（綴り違いで誰の一覧にも出ない仕事になる。
    2026-10-20 の点検 H-5: 案件外の仕事・繰り返しの仕事の担当は自由入力で、`no_such_user` が通っていた）。空は空のまま。"""
    import auth
    a = (assignee or "").strip()
    if a and a not in {u.get("user_id") for u in auth.users()}:
        raise ValueError(f"利用者 {a!r} はこのアプリの利用者台帳にいません")
    return a


def set_assignee(kind: str, task_id: int, assignee: str, user_id: str) -> dict:
    """担当を入れる・外す（FR-121 の前提。担当が無いタスクはカレンダーへ送れない）。
    **知らない利用者は入れない**（綴り違いで誰の一覧にも出ないタスクになる）。空は「担当なし」。"""
    table = table_of(kind)
    a = check_user(assignee)
    if store.one(f"SELECT 1 FROM {table} WHERE id=?", (task_id,)) is None:
        raise LookupError("そのタスクがありません")
    with store.tx() as c:
        c.execute(f"UPDATE {table} SET assignee=? WHERE id=?", (a or None, task_id))
    return {"ok": True, "assignee": a or None}


# ── 担当のまとめ割り振り（2026-10-18・ADR-106）────────────────────────
# 移行の準備週に、担当が空の未完了タスク（本番で約180件）を1件ずつ選ぶと終わらない。
# **案件 × ロール**の単位で「このロールの、まだ担当のいないタスクを○○さんに」とまとめて入れる。
# 入れるのは担当が空の行だけ（**誰かが入れた担当は変えない**）。完了・対象外は触らない。
OPEN = ("未着手", "着手", "保留")
ASSIGNERS = ("devdept", "admin", "president")


def can_assign(user_id: str) -> bool:
    """まとめての割り振りは**ログインできる人なら誰でも**（2026-10-21 十文字さん判断・点検 L-10）。
    1行ずつの担当は誰でも変えられ、シートも誰でも書けた。変えた記録は監査に残る。"""
    return bool(user_id)


def unassigned_summary() -> dict:
    """担当が空の未完了タスクを、案件 × ロールで数える（中止・保留の案件は外す）。案件外の仕事はロールで。"""
    marks = ",".join("?" * len(OPEN))
    rows = store.rows(store.q(
        f"SELECT t.project_id, p.internal_name, p.stage, p.launch_date, t.role, r.label AS role_label, COUNT(*) AS n, "
        f"MIN(t.due_on) AS first_due FROM task t JOIN project p ON p.id=t.project_id LEFT JOIN role r ON r.code=t.role "
        f"WHERE t.status IN ({marks}) AND (t.assignee IS NULL OR t.assignee='') AND p.stage NOT IN ('中止','保留') "
        f"GROUP BY t.project_id, t.role ORDER BY (p.launch_date IS NULL), p.launch_date, p.internal_name, r.sort", OPEN))
    work = store.rows(store.q(
        f"SELECT w.role, r.label AS role_label, COUNT(*) AS n, MIN(w.due_on) AS first_due FROM work_item w "
        f"LEFT JOIN role r ON r.code=w.role WHERE w.status IN ({marks}) AND (w.assignee IS NULL OR w.assignee='') "
        f"GROUP BY w.role ORDER BY r.sort", OPEN))
    members = {}
    for m in store.q("SELECT role_code, user_id FROM role_member ORDER BY user_id"):
        members.setdefault(m["role_code"], []).append(m["user_id"])
    return {"rows": rows, "work": work, "members": members,
            "total": sum(r["n"] for r in rows) + sum(w["n"] for w in work)}


def assign_bulk(kind: str, project_id: str | None, role: str | None, assignee: str, user_id: str) -> dict:
    """担当が空の未完了タスクに、まとめて担当を入れる。**入っている担当は変えない。**"""
    import auth
    if not can_assign(user_id):
        raise PermissionError("ログインしてから割り振ってください")
    a = (assignee or "").strip()
    if not a or a not in {u.get("user_id") for u in auth.users()}:
        raise ValueError("割り振る人を選んでください（このアプリの利用者だけ）")
    role = (role or "").strip() or None
    marks = ",".join("?" * len(OPEN))
    rcond = "role=?" if role else "(role IS NULL OR role='')"
    rprm = [role] if role else []
    with store.tx() as c:
        if kind == "task":
            if not project_id or c.execute("SELECT 1 FROM project WHERE id=?", (project_id,)).fetchone() is None:
                raise LookupError("その案件がありません")
            n = c.execute(f"UPDATE task SET assignee=? WHERE project_id=? AND {rcond} AND status IN ({marks}) "
                          f"AND (assignee IS NULL OR assignee='')", (a, project_id, *rprm, *OPEN)).rowcount
            if n:
                c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what) VALUES (?,?,?,?)",
                          (project_id, store.now_s(), user_id, f"担当をまとめて割り振り（ロール {role or 'なし'} の {n} 件 → {a}）"))
        elif kind == "work":
            n = c.execute(f"UPDATE work_item SET assignee=? WHERE {rcond} AND status IN ({marks}) "
                          f"AND (assignee IS NULL OR assignee='')", (a, *rprm, *OPEN)).rowcount
        else:
            raise ValueError("task か work を選んでください")
    return {"ok": True, "assigned": n, "assignee": a}


# ── ロール別の負荷（F-5-5）───────────────────────────────
def load_by_month_role() -> dict:
    """月 × ロール。**管理者を先頭に。**他部署は別列（自部署と混ぜない）。

    月は **タスク実施月**（F-3-6）。発売月ではない。
    現行は発売月に全工数を計上しているため、2027年発売分のコンセプト工数が
    2026年秋に発生しているのに月次負荷に載っていない。
    """
    rs = store.q(
        "SELECT substr(COALESCE(t.due_on, t.start_on),1,7) AS m, "
        "t.role AS role, r.label AS role_label, r.external AS ext, r.sort AS sort, "
        "SUM(COALESCE(t.hours,0)) AS h, COUNT(*) AS n, SUM(t.hours IS NULL) AS hu, "
        # **実作業と予備を1つの数にしない**（F-5-7 ／ 2026-09-23）
        "SUM(CASE WHEN t.kind='予備' THEN COALESCE(t.hours,0) ELSE 0 END) AS rh "
        "FROM task t LEFT JOIN role r ON r.code=t.role "
        "WHERE COALESCE(t.due_on, t.start_on) IS NOT NULL "
        "AND t.status NOT IN ('完了','対象外') "
        "GROUP BY m, t.role ORDER BY m, r.sort")
    rs2 = store.q(
        "SELECT substr(COALESCE(w.due_on, w.start_on),1,7) AS m, "
        "w.role AS role, r.label AS role_label, r.external AS ext, r.sort AS sort, "
        "SUM(COALESCE(w.hours,0)) AS h, COUNT(*) AS n, SUM(w.hours IS NULL) AS hu, 0 AS rh "
        "FROM work_item w LEFT JOIN role r ON r.code=w.role "
        "WHERE COALESCE(w.due_on, w.start_on) IS NOT NULL "
        "AND w.status NOT IN ('完了','対象外') "
        "GROUP BY m, w.role ORDER BY m, r.sort")
    months: dict[str, dict] = {}
    for r in list(rs) + list(rs2):
        m = months.setdefault(r["m"], {"month": r["m"], "own": [], "external": []})
        bucket = "external" if r["ext"] else "own"
        row = next((x for x in m[bucket] if x["role"] == r["role"]), None)
        if row is None:
            row = {"role": r["role"], "role_label": r["role_label"] or "—",
                   "hours": 0.0, "reserve_hours": 0.0, "n": 0, "hours_unknown_n": 0,
                   "sort": r["sort"] or 99}
            m[bucket].append(row)
        row["hours"] += float(r["h"] or 0)
        row["reserve_hours"] += float(r["rh"] or 0)
        row["n"] += int(r["n"] or 0)
        # **時間の空いた行は 0h として合計に入っている。**何件あるかを別に持ち、画面で「合計に入っていない」と出す
        # （2026-10-09 app-ui 点検 1-3。案件外の仕事 2026-06〜08 は全行が空なのに「0h」と出ていた）
        row["hours_unknown_n"] += int(r["hu"] or 0)
    for m in months.values():
        for b in ("own", "external"):
            m[b].sort(key=lambda x: x["sort"])
            for x in m[b]:
                # hours は合計。**実作業は引き算ではなく、両方を並べて出す**
                x["reserve_hours"] = round(x["reserve_hours"], 3)
                x["work_hours"] = round(x["hours"] - x["reserve_hours"], 3)
                x["hours"] = round(x["hours"], 3)
    no_due = (store.val("SELECT COUNT(*) FROM task WHERE due_on IS NULL "
                        "AND start_on IS NULL", (), 0)
              + store.val("SELECT COUNT(*) FROM work_item WHERE due_on IS NULL "
                          "AND start_on IS NULL", (), 0))
    return {
        "months": [months[k] for k in sorted(months)],
        "no_month": no_due,
        "limit": None,          # 月間工数ポイントの上限は第1段（年間プラン）で入る
        "limit_label": "—（未設定）",
        "caption": "工数はタスク実施月に積んでいます（発売月ではありません）。",
        "reserve_caption":
            "実作業と予備時間を分けて出しています（2026-09-23 十文字さんの決定）。"
            "予備時間は旧テンプレートの半分・1人分（名入れ 8.000h など）で、"
            "AI削減の試算には入れません（元の試算が予備を除外して作られているため）。",
        "external_caption": "他部署（試算対象外）。0h は「実際に0時間」ではなく、"
                            "商品開発部の削減試算から意図的に除外した値です。",
        "no_month_caption": f"期限も開始日も無い行 {no_due} 件は、どの月にも積んでいません。",
    }


def template_totals() -> dict:
    """テンプレートの標準工数。

    **「43.25h／27.28h」を出すときは必ず「6フロー合算（1本あたりではない）」を添える。**
    要件定義書自身が一度これを取り違えて訂正を入れている（§5-6）。
    """
    rs = store.q(
        "SELECT t.role, r.label AS role_label, r.sort, r.external AS ext, "
        "COUNT(*) AS n, SUM(COALESCE(t.standard_hours,0)) AS h, "
        "SUM(COALESCE(t.ai_reduction_hours,0)) AS ai, "
        "SUM(CASE WHEN t.kind='予備' THEN COALESCE(t.standard_hours,0) ELSE 0 END) AS rh, "
        "SUM(t.standard_hours IS NULL) AS unknown "
        "FROM task_template t LEFT JOIN role r ON r.code=t.role "
        "JOIN flow_type fv ON fv.code=t.flow_type AND t.template_version=fv.active_template_version "
        "GROUP BY t.role ORDER BY r.sort")
    # **各開発タイプの使用中の版**で数える（ADR-061）。時間が空欄の行は 0 にせず「未定 n 行」と数える
    per_flow = store.q(
        "SELECT t.flow_type, f.label, COUNT(*) AS n, f.active_template_version AS v, "
        "SUM(COALESCE(t.standard_hours,0)) AS h, SUM(t.standard_hours IS NULL) AS unknown, "
        "SUM(CASE WHEN t.kind='予備' THEN COALESCE(t.standard_hours,0) ELSE 0 END) AS rh "
        "FROM task_template t JOIN flow_type f ON f.code=t.flow_type "
        "AND t.template_version=f.active_template_version GROUP BY t.flow_type ORDER BY f.seq")
    pf = [{"flow_type": r["flow_type"], "label": r["label"], "n": r["n"], "version": r["v"],
           "unknown_rows": r["unknown"] or 0,
           "hours": round(float(r["h"] or 0), 3),
           "reserve_hours": round(float(r["rh"] or 0), 3),
           "work_hours": round(float(r["h"] or 0) - float(r["rh"] or 0), 3)}
          for r in per_flow]
    # **1本あたりの幅は実作業で出す。**予備を混ぜると幅が倍近くに見える
    hs = [x["work_hours"] for x in pf] or [0]
    return {
        "by_role": [{"role": r["role"], "role_label": r["role_label"],
                     "n": r["n"], "hours": round(float(r["h"] or 0), 3),
                     "reserve_hours": round(float(r["rh"] or 0), 3),
                     "work_hours": round(float(r["h"] or 0)
                                         - float(r["rh"] or 0), 3),
                     "ai_hours": round(float(r["ai"] or 0), 2),
                     "external": bool(r["ext"])} for r in rs],
        "by_flow": pf,
        # **ここを間違えると意味が反転する。**見出しに必ず付ける
        "caption": "6フロー合算（1本あたりではない）",
        "per_project_caption":
            f"1本あたり 実作業 {min(hs):.2f}〜{max(hs):.2f}h（フローにより幅）。"
            "単一の代表値は出しません。予備時間は別に数えています。",
        "reserve_caption":
            "予備時間は旧テンプレートの半分・1人分（2026-09-23 十文字さんの決定）。"
            "AI削減の試算には入れません（元の試算が予備を除外して作られているため）。",
        "template_version": "開発タイプごとの使用中の版",
    }


# ── ダッシュボード（§10-2 ①）────────────────────────────
def _pipeline(waiting_all=None, launched_no_gate: int = 0) -> dict:
    """アイデア → 年間プランの枠 → 案件 → 発売。**割合は出さない**（つながりが記録されていないため・点検 §4）。"""
    from . import gate, idea as _idea, plan as _plan, project as _p, simulate
    ideas = {r[0]: r[1] for r in store.q("SELECT stage, COUNT(*) FROM idea GROUP BY stage")}
    fy = simulate.current_fy()
    v = _plan.current(fy)
    slots_n = store.val("SELECT COUNT(*) FROM plan_slot WHERE version_id=?", (v["id"],), 0) if v else None
    conv = store.val("SELECT COUNT(*) FROM plan_slot WHERE version_id=? AND project_id IS NOT NULL", (v["id"],), 0) if v else None
    by_stage = {r[0]: r[1] for r in store.q("SELECT stage, COUNT(*) FROM project GROUP BY stage")}
    gates: dict[str, dict] = {}
    for g in gate.defs():
        gates[g["gate"]] = {"gate": g["gate"], "name": g["name"], "n": 0}
    for r in store.q("SELECT * FROM project WHERE stage NOT IN ('中止','評価完了','発売済','追跡中','保留')"):
        g = gate.next_gate(dict(r))
        if g and g["gate"] in gates:
            gates[g["gate"]]["n"] += 1
    launched = sum(by_stage.get(k, 0) for k in ("発売済", "追跡中", "評価完了"))
    active = sum(n for k, n in by_stage.items() if k not in ("発売済", "追跡中", "評価完了", "中止"))
    return {
        "ideas": {"total": sum(ideas.values()), "by_stage": {k: ideas.get(k, 0) for k in _idea.STAGES}},
        "slots": {"fy": fy, "version": v["label"] if v else None, "state": v["state"] if v else None,
                  "n": slots_n, "converted": conv},
        "projects": {"total": sum(by_stage.values()), "active": active, "launched": launched,
                     "by_stage": by_stage, "by_next_gate": list(gates.values()), "launched_no_gate": launched_no_gate},
        "links": {"from_idea": store.val("SELECT COUNT(*) FROM project WHERE idea_id IS NOT NULL", (), 0),
                  "projects": sum(by_stage.values()), "slot_converted": conv, "slots": slots_n},
    }


def _launch_outlook() -> dict:
    """発売の見通し: 年度の12か月の枠（発売本数に数えるもの・数えないもの・案件化）と、案件の発売予定日の入り具合。"""
    from . import idea as _idea, plan as _plan, simulate
    fy = simulate.current_fy()
    v = _plan.current(fy)
    det = _plan.detail(v["id"]) if v else None
    by = {m["month"]: m for m in (det["months"] if det else [])}
    months = []
    for k in range(12):
        y, mo = fy + (4 + k) // 12, (4 + k) % 12 + 1
        ym = f"{y:04d}-{mo:02d}"
        m = by.get(ym)
        months.append({"month": ym, "launch_n": m["launch_n"] if m else 0, "other_n": (m["n"] - m["launch_n"]) if m else 0,
                       "converted_n": m["converted_n"] if m else 0, "slots": m["n"] if m else 0,
                       "effort": m["effort"] if m else None})
    # 目標の本数は、その版を判定する値にそろえる（承認済みなら承認時の値・ADR-069）。年間プランの画面と食い違わないように
    tgt, basis = None, "今の設定"
    if v is not None:
        b = _plan._basis(v["id"])
        if b.get("snapshot") and b["snapshot"].get("plan.monthly_launch_slots") not in (None, ""):
            tgt, basis = float(b["snapshot"]["plan.monthly_launch_slots"]), "承認時点"
    cur = _plan._num("plan.monthly_launch_slots")
    if tgt is None:
        tgt = cur
    # 承認時点の値と今の設定が違うときは両方を出す（2026-11-09 修正依頼書 R03。どちらかを誤りとは決めない）
    dated = store.val("SELECT COUNT(*) FROM project WHERE launch_date IS NOT NULL AND stage NOT IN ('中止')", (), 0)
    undated = store.val("SELECT COUNT(*) FROM project WHERE launch_date IS NULL AND stage NOT IN ('中止')", (), 0)
    return {"fy": fy, "months": months, "target_per_month": tgt, "target_basis": basis, "target_current": cur,
            "version": v["label"] if v else None, "state": v["state"] if v else None,
            "projects_dated": dated, "projects_undated": undated,
            "concept_stock": _idea.concept_stock(), "today_month": store.today().strftime("%Y-%m"),
            "source": f"年間プラン {fy}年度（{v['label'] if v else '版なし'}・{v['state'] if v else '—'}）"}


def _newproduct_sales() -> dict:
    """新商品（発売から12か月以内）の月別売上と発売本数。**HUB に送る値と同じ関数から**（hubmetrics.series）。"""
    from . import hubmetrics
    sr = hubmetrics.series()
    end = sr["data_end"]
    last = hubmetrics._add(sr["this_month"], -1)
    out = []
    if end:
        for ym in hubmetrics._months(hubmetrics.REVENUE_FROM, max(end, last)):
            ok = ym <= end
            out.append({"month": ym, "revenue": round(sr["rev"].get(ym, 0.0)) if ok else None,
                        "launches": sr["launches"].get(ym, 0) if ok else None})
    app_counted = store.val("SELECT COUNT(*) FROM project WHERE revenue_counted=1", (), 0)
    return {"months": out, "data_end": end, "tax": "税込",
            "source": "「新商品売上状況」の表（発売から12か月以内の新商品・税込の商品代）",
            "app_counted": app_counted}


def priority_key(o: dict) -> tuple:
    """やる順（FR-347）。タスクの画面と同じ: 発売日の近い案件から → 案件に紐づかないもの → 案件外の仕事。
    案件の中は期限の近い順（同じ日はタスクの順番）。"""
    return (o.get("launch_date") is None, o.get("launch_date") or "", o.get("kind") != "task",
            o.get("project_id") is None, o.get("project_id") or "",
            o.get("due_on") is None, o.get("due_on") or "", o.get("seq") or 0, o.get("id") or o.get("work_id") or 0)


def next_business_day(t: _dt.date, span: int = 14) -> str:
    """t の翌日から数えて最初の営業日。**会社の営業日カレンダー（calfc）だけで決める。**土日を自分で足さない。
    登録の外の日に当たったら calfc.NotConnected（分からない日を営業日と見なさない・schedule.business_days と同じ約束）。"""
    from . import calfc
    fr, to = t + _dt.timedelta(days=1), t + _dt.timedelta(days=span)
    doc = calfc.fetch(fr.isoformat(), to.isoformat())
    closed = set(doc.get("closed") or [])
    covered = list(doc.get("covered") or [])
    d = fr
    while d <= to:
        s = d.isoformat()
        if not any(c.get("from", "") <= s <= c.get("to", "") for c in covered):
            raise calfc.NotConnected(f"{s} がカレンダーアプリに登録されていないため、次の営業日が分かりません")
        if s not in closed:
            return s
        d += _dt.timedelta(days=1)
    raise calfc.NotConnected(f"{fr}〜{to} がすべて休みになっています。カレンダーアプリの登録を確かめてください")


def dashboard(user_id: str) -> dict:
    """**1段目は「いま詰まっているもの」。**

    毎朝開く人が最初に要るのは「何をすればいいか」。
    コンセプト在庫月数は捨てずに2段目へ置く（経営の問いとして残す）。
    """
    from app import routine
    routine.ensure()                              # 繰り返しの仕事の、時期が近づいた回を起こす（ADR-108）
    from . import gate, idea as _idea, project as _p
    t = store.today()
    c = counts()

    mine_sql = " AND assignee=?" if user_id else ""
    mine = [user_id] if user_id else []
    od, odp = _bounds("overdue", t)
    td, tdp = _bounds("today", t)

    # 自分のゲート待ち。**人ごとに出さないと「誰かがやる」になる**（画面設計 3-1）
    my_roles = set(gate.roles_of(user_id)) if user_id else set()          # ゲートの判定待ちは承認の資格で
    my_task_roles = set(gate.task_roles_of(user_id)) if user_id else set()  # 自分のやることは担当区分で（ADR-123）
    waiting, by_role = [], {}
    launched_no_gate = []
    for r in store.q("SELECT * FROM project WHERE stage NOT IN ('中止','評価完了')"):
        p = dict(r)
        # 発売済・追跡中・保留は判定待ちに数えない（2026-10-09 点検 1-4・2026-10-20 点検 M-1: 記録が途中の発売済6件・保留1件が生産部の番に見えていた）
        if gate.out_of_turn(p):
            if p["stage"] != "保留":
                launched_no_gate.append(p["id"])
            continue
        g = gate.next_gate(p)
        if not g or g["state"] not in ("判定待ち", "差戻し"):
            continue
        for rc in g["approver_role"]:
            by_role[rc] = by_role.get(rc, 0) + 1
        if my_roles & set(g["approver_role"]):
            waiting.append({"project_id": p["id"], "product": _p.display_name(p),
                            "gate": g["gate"], "name": g["name"],
                            "state": g["state"], "missing_n": len(g["missing"])})
    role_label = {x["code"]: x["label"] for x in store.rows(
        store.q("SELECT code,label FROM role"))}

    # ── 0段目: 自分のやること（2026-10-06 十文字さん選択「ダッシュボードを自分のやること中心に」）──
    # **タスクは人ではなく業務ロールに付いている**（移行した 310 件はすべて担当者が空）ので、
    # 「自分の」＝ 自分が担当者のもの ＋ 担当の空いている自分の業務ロールのもの（_mine_cond）。期限切れ（未完）と、7日先まで
    # 2026-10-18: 案件外の仕事（繰り返しの仕事から起きたものを含む）も入れる。入れないと 11/9 から毎朝ここだけ見る人が落とす
    # 2026-12-14 石原さんの依頼（FR-347）: 「今日やること」（期限切れの未完を含む）と「次の営業日にやること」を、
    # 5件で切らずに全件・順位つきで。**絞り込みはタスクの画面と同じ**（_shown: 未着手・着手だけ・保留中の案件は出さない）。
    # 並びはタスクの画面と同じ（発売日の近い案件から、案件の中は期限の近い順）
    my_today, my_next, next_day, next_why = [], [], None, ""
    my_counts = {"overdue": None, "today": None, "next7": None, "none": None}
    if user_id:
        mc, cp = _mine_cond(user_id, my_task_roles)
        tmc, _ = _mine_cond(user_id, my_task_roles, "t.")
        until = (t + _dt.timedelta(days=7)).isoformat()
        try:
            next_day = next_business_day(t)
        except Exception as e:                       # calfc.NotConnected など。**分からない日を営業日と見なさない**
            next_day, next_why = None, str(e)

        def _rows(cond: str, prm: list) -> list:
            out = []
            for r in store.q(f"SELECT t.*, p.cat1, p.cat2, p.cat3, p.size, p.internal_name, p.launch_date FROM task t "
                             f"LEFT JOIN project p ON p.id=t.project_id WHERE {cond.replace('due_on', 't.due_on')}"
                             f"{_shown('t.')} AND {tmc}", prm + cp):
                out.append({"project_id": r["project_id"], "product": _p.display_name(dict(r)) if r["project_id"] else "—",
                            "launch_date": r["launch_date"], "kind": "task", "id": r["id"], "seq": r["seq"],
                            "title": r["title"], "due_on": r["due_on"], "status": r["status"],
                            "role": r["role"], "assignee": r["assignee"]})
            for r in store.q(f"SELECT * FROM work_item WHERE {cond}{_shown(project=False)} AND {mc}", prm + cp):
                out.append({"project_id": None, "product": "案件外の仕事", "launch_date": None, "kind": "work",
                            "work_id": r["id"], "seq": None, "title": r["title"], "due_on": r["due_on"],
                            "status": r["status"], "role": r["role"], "assignee": r["assignee"]})
            out.sort(key=priority_key)
            for i, o in enumerate(out, 1):
                o.update({"rank": i, "overdue": bool(o["due_on"] and o["due_on"] < t.isoformat()),
                          "role_label": role_label.get(o["role"], o["role"] or "—"),
                          "by": "担当" if o["assignee"] == user_id else "ロール"})
            return out

        my_today = _rows("due_on IS NOT NULL AND due_on <= ?", [t.isoformat()])
        if next_day:
            my_next = _rows("due_on = ?", [next_day])

        # 件数は下に小さく残す。**一覧と同じ絞り込み**で数える（保留中の案件・保留の進捗は数えない）
        def _n(extra, prm):
            return (store.val(f"SELECT COUNT(*) FROM task WHERE {extra}{_shown()} AND {mc}", prm + cp, 0)
                    + store.val(f"SELECT COUNT(*) FROM work_item WHERE {extra}{_shown(project=False)} AND {mc}", prm + cp, 0))
        my_counts = {"overdue": _n("due_on < ?", [t.isoformat()]),
                     "today": _n("due_on = ?", [t.isoformat()]),
                     "next7": _n("due_on > ? AND due_on <= ?", [t.isoformat(), until]),
                     # 期限の無い自分の分（点検 M-2: 「自分のやること」は期限のあるものだけなので、ここに出さないと誰にも見えない）
                     "none": _n("due_on IS NULL", [])}
    return {
        "today": t.isoformat(),
        "counts": c,
        "pipeline": _pipeline(waiting_all=None, launched_no_gate=len(launched_no_gate)),
        "launch_outlook": _launch_outlook(),
        "newproduct_sales": _newproduct_sales(),
        "my": {"today": my_today, "next": my_next, "next_day": next_day, "next_why": next_why,
               "gates": waiting[:10], "gates_n": len(waiting),
               "counts": my_counts, "roles": [role_label.get(x, x) for x in sorted(my_task_roles)]},
        # ── 1段目: いま詰まっているもの ──
        "stuck": {
            "overdue": {
                "n": c["overdue"], "mine": store.val(
                    f"SELECT COUNT(*) FROM task WHERE {od}{mine_sql}",
                    odp + mine, 0) if user_id else None,
                "link": "#/tasks?when=overdue"},
            "gate_waiting": {
                "mine": len(waiting), "rows": waiting[:10],
                "by_role": [{"role": k, "label": role_label.get(k, k), "n": v}
                            for k, v in sorted(by_role.items())],
                "link": "#/gates"},
            "today": {
                "n": c["today"], "mine": store.val(
                    f"SELECT COUNT(*) FROM task WHERE {td}{mine_sql}",
                    tdp + mine, 0) if user_id else None,
                "link": "#/tasks?when=today"},
        },
        # ── 2段目: 経営の問い ──
        # コンセプト在庫月数は第1段で実装した（F-1-14）。残り2つは第1段の枠と
        # 第4段が未実装なので **「未計測」と出す**。
        # **未計測と0を区別する**（§5-9 の7）。0 と書くと「積み上がっていない」と読まれる
        "monthly": [
            # F-1-14。**定義＝ G3（コンセプト承認）通過・未発売 ÷ 月間発売目標本数。**
            # 月間目標本数が未確定なら「未計測」のまま理由を出す（N-10）
            _idea.concept_stock(),
            # FR-63。**承認済み版の今月の枠のうち、案件化した数**（F-3）。
            # 策定中の版は数えない（下書きを分母にすると枠を足すほど達成率が下がる）
            _plan.slot_consumption(),
            post_launch_pending(),
        ],
        "upcoming": _p.upcoming(4),
        "attention": {
            "tasks_total": store.val("SELECT COUNT(*) FROM task", (), 0),
            # 「タスクの期限」の割合は未完了だけで（点検 L-6）
            "open_total": sum(store.val(f"SELECT COUNT(*) FROM {tb} WHERE status IN ('未着手','着手','保留')", (), 0)
                              for tb in ("task", "work_item")),
            "projects_total": store.val("SELECT COUNT(*) FROM project WHERE stage != '中止'", (), 0),
            "no_due": c["none"],
            "no_hours": store.val(
                "SELECT COUNT(*) FROM task WHERE hours IS NULL", (), 0),
            "pagerenew_no_template": store.val(
                "SELECT COUNT(*) FROM project WHERE flow_type='pagerenew'", (), 0),
            "effort_unknown": store.val(
                "SELECT COUNT(*) FROM project WHERE effort_point IS NULL", (), 0),
        },
        "my_roles": sorted(my_roles),
    }


# ── 案件外の仕事・他部署への依頼の起票（FR-47・FR-48）────────────────────
WORK_KINDS = ("案件外", "他部署依頼")


# ── タスクを足す・直す（2026-10-18・ADR-107）──────────────────────────
# シートでは行を足したり期限・名前・時間を書き換えたりしていた。アプリにそれが無いと 11/9 の切り替え後に回らない。
# **消す代わりに「対象外」**（進捗の選択肢）。直した値は同期（ADR-105）で上書きされない（衝突として出る）。
EDIT_FIELDS = ("title", "role", "start_on", "due_on", "hours")


def _clean_fields(f: dict, partial: bool) -> dict:
    out = {}
    if "title" in f or not partial:
        t = (f.get("title") or "").strip()[:200]
        if not t:
            raise ValueError("タスク名を入れてください")
        out["title"] = t
    if "role" in f:
        r = (f.get("role") or "").strip() or None
        if r and store.one("SELECT 1 FROM role WHERE code=?", (r,)) is None:
            raise ValueError("知らないロールです")
        out["role"] = r
    for k, lab in (("start_on", "開始"), ("due_on", "期限")):
        if k in f:
            v = (f.get(k) or "").strip() or None
            if v:
                try:
                    _dt.date.fromisoformat(v)
                except ValueError:
                    raise ValueError(f"{lab}は YYYY-MM-DD で入れてください") from None
            out[k] = v
    if "hours" in f:
        h = (str(f.get("hours")) if f.get("hours") is not None else "").strip()
        try:
            out["hours"] = float(h) if h else None
        except ValueError:
            raise ValueError("時間は数字で入れてください") from None
        if out["hours"] is not None and out["hours"] < 0:
            raise ValueError("時間は0以上で入れてください")
    return out


def _check_order(start, due):
    if start and due and start > due:
        raise ValueError("開始が期限より後になっています")


def add_task(project_id: str, f: dict, user_id: str) -> dict:
    """案件にタスクを1行足す。`after_seq` があればその次に差し込む（後ろの行の番号を1つずつずらす）。"""
    p = store.one("SELECT source_of_truth FROM project WHERE id=?", (project_id,))
    if p is None:
        raise LookupError("案件がありません")
    if p["source_of_truth"] != "app":
        raise PermissionError("Drive 側が正本の案件はアプリで編集できません")
    v = _clean_fields(f, partial=False)
    _check_order(v.get("start_on"), v.get("due_on"))
    after = str(f.get("after_seq") or "").strip()
    with store.tx() as c:
        if after.isdigit():
            seq = int(after) + 1
            # 予備時間（998・999）の番号は動かさない
            c.execute("UPDATE task SET seq=seq+1 WHERE project_id=? AND seq>=? AND seq<900", (project_id, seq))
        else:
            seq = c.execute("SELECT COALESCE(MAX(seq),0)+1 FROM task WHERE project_id=? AND seq<900", (project_id,)).fetchone()[0]
        tid = c.execute("INSERT INTO task (project_id,seq,title,role,assignee,start_on,due_on,hours,status,created_at,kind) "
                        "VALUES (?,?,?,?,?,?,?,?,'未着手',?,'実作業')",
                        (project_id, seq, v["title"], v.get("role"), assign.for_role(v.get("role"), f.get("assignee")),
                         v.get("start_on"), v.get("due_on"), v.get("hours"), store.now_s())).lastrowid
        c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what) VALUES (?,?,?,?)",
                  (project_id, store.now_s(), user_id, f"タスクを足した: {seq} {v['title']}"))
    return {"ok": True, "id": tid, "seq": seq}


def update_task(kind: str, task_id: int, f: dict, user_id: str) -> dict:
    """タスク（案件タスク・案件外の仕事）の名前・ロール・開始・期限・時間を直す。送られてきた欄だけ直す。"""
    table = table_of(kind)
    cur = store.one(f"SELECT * FROM {table} WHERE id=?", (task_id,))
    if cur is None:
        raise LookupError("そのタスクがありません")
    if table == "task":
        p = store.one("SELECT source_of_truth FROM project WHERE id=?", (cur["project_id"],))
        if p is not None and p["source_of_truth"] != "app":
            raise PermissionError("Drive 側が正本の案件はアプリで編集できません")
    v = _clean_fields({k: f[k] for k in EDIT_FIELDS if k in f}, partial=True)
    if table == "work_item" and "category" in f:          # 案件外の仕事の「区分」も直せる（点検 L-9）
        v["category"] = (f.get("category") or "").strip()[:60] or None
    if not v:
        return {"ok": True, "changed": []}
    _check_order(v.get("start_on", cur["start_on"]), v.get("due_on", cur["due_on"]))
    changed = [k for k in v if (cur[k] if k in cur.keys() else None) != v[k]]
    if not changed:
        return {"ok": True, "changed": []}
    with store.tx() as c:
        c.execute(f"UPDATE {table} SET {','.join(k + '=?' for k in changed)} WHERE id=?", (*[v[k] for k in changed], task_id))
        if table == "task":
            what = "・".join(f"{k} {cur[k] if cur[k] is not None else '空'}→{v[k] if v[k] is not None else '空'}" for k in changed)
            c.execute("INSERT INTO project_revision (project_id,changed_at,changed_by,what) VALUES (?,?,?,?)",
                      (cur["project_id"], store.now_s(), user_id, f"タスク {cur['seq']} を直した: {what}"[:400]))
    return {"ok": True, "changed": changed}


def create_work_item(f: dict, user_id: str) -> dict:
    kind = (f.get("kind") or "案件外").strip()
    if kind not in WORK_KINDS:
        raise ValueError("種類は 案件外／他部署依頼 から選んでください")
    title = (f.get("title") or "").strip()[:200]
    if not title:
        raise ValueError("何をするかを入れてください")
    dept = (f.get("dept") or "").strip()[:60] or None
    if kind == "他部署依頼" and not dept:
        raise ValueError("依頼先の部署を入れてください")
    role = (f.get("role") or "").strip() or None
    if role and store.one("SELECT 1 FROM role WHERE code=?", (role,)) is None:
        raise ValueError("知らないロールです")
    assignee = check_user(f.get("assignee"))
    if kind == "案件外" and not role and not assignee:      # 他部署依頼は受け側の部署が持つ
        raise ValueError("担当かロールのどちらかを選んでください（どちらも空だと、誰の「自分のやること」にも出ません）")
    due = (f.get("due_on") or "").strip() or None
    if due:
        try:
            _dt.date.fromisoformat(due)
        except ValueError:
            raise ValueError("期限は YYYY-MM-DD で入れてください") from None
    hours = (f.get("hours") or "").strip()
    try:
        hours = float(hours) if hours else None
    except ValueError:
        raise ValueError("時間は数字で入れてください") from None
    if hours is not None and hours < 0:
        raise ValueError("時間は0以上で入れてください")
    with store.tx() as c:
        wid = c.execute("INSERT INTO work_item (kind,title,category,dept,role,assignee,due_on,hours,"
                        "status,created_at) VALUES (?,?,?,?,?,?,?,?,'未着手',?)",
                        (kind, title, (f.get("category") or "").strip()[:60] or None, dept, role,
                         assign.for_role(role, assignee), due, hours,
                         store.now_s())).lastrowid
    return {"ok": True, "id": wid}


def receive_work_item(wid: int, user_id: str) -> dict:
    """他部署への依頼を、**受け側が受け取った**と記録する（FR-117・ADR-079）。完了とは別。二度押しても最初の日時のまま。"""
    r = store.one("SELECT kind, received_at FROM work_item WHERE id=?", (wid,))
    if r is None:
        raise LookupError("その仕事はありません")
    if r["kind"] != "他部署依頼":
        raise ValueError("他部署への依頼だけに使います")
    if r["received_at"]:
        return {"ok": True, "received_at": r["received_at"]}
    now = store.now_s()
    with store.tx() as c:
        c.execute("UPDATE work_item SET received_at=?, received_by=? WHERE id=?", (now, user_id, wid))
    return {"ok": True, "received_at": now}


def handoff_days(r: dict) -> dict:
    """依頼から受領まで・受領から完了までの日数。まだなら今日までの日数（「n日たっても受け取られていない」を見せる）。"""
    import datetime as _d
    def day(s):
        return _d.date.fromisoformat(s[:10]) if s else None
    c, rv, a = day(r.get("created_at")), day(r.get("received_at")), day(r.get("accepted_at"))
    t = store.today()
    return {"to_receive": ((rv or t) - c).days if c else None, "received": bool(rv),
            "to_finish": ((a or t) - (rv or c)).days if (rv or c) else None, "finished": bool(a)}


def accept_work_item(wid: int, user_id: str) -> dict:
    """他部署への依頼を、**受け側が完了した**と記録して閉じる（FR-48）。"""
    r = store.one("SELECT kind FROM work_item WHERE id=?", (wid,))
    if r is None:
        raise LookupError("その仕事はありません")
    if r["kind"] != "他部署依頼":
        raise ValueError("他部署への依頼だけに使います")
    now = store.now_s()
    with store.tx() as c:
        # 受領を押さずに完了したときは、完了日を受領日にも入れる（受け取らずに終わることは無いため）
        c.execute("UPDATE work_item SET accepted_at=?, status='完了', done_at=?, "
                  "received_at=COALESCE(received_at, ?), received_by=COALESCE(received_by, ?) WHERE id=?",
                  (now, now, now, user_id, wid))
    return {"ok": True}


def post_launch_pending() -> dict:
    """FR-63「発売後チェックの未処理」。G5 を通したときに作った発売後の仕事（案件外・app/followup.py・ADR-128）のうち、
    **期限が来たのに完了していない**もの。

    まだ1件も作っていないなら「対象なし」（0 とは書かない。数える相手がいない）。"""
    base = {"label": "発売後チェックの未処理", "link": "#/tasks?when=overdue&tab=work"}
    total = store.val("SELECT COUNT(*) FROM work_item WHERE origin IS NOT NULL", (), 0)
    if not total:
        return {**base, "value": None, "state": "対象なし",
                "why": "G5（発売可）を通すと、発売後の生産確認・モール出品などが案件外の仕事として作られ、ここで数えます"}
    today = store.today_s()
    n = store.val("SELECT COUNT(*) FROM work_item WHERE origin IS NOT NULL AND status NOT IN ('完了','対象外') "
                  "AND due_on IS NOT NULL AND due_on <= ?", (today,), 0)
    return {**base, "value": f"{n} 件", "count": n, "state": "未処理あり" if n else "なし",
            "why": f"発売後の仕事（案件外）{total} 件のうち、期限が来て完了していないもの"}