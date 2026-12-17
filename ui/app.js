/* NEW PRODUCT — 画面の切り替え（hash routing）と第2段の画面。
 *
 * **なぜ hash を持たせるか**（全体設計書 §5-1）
 * Drive で唯一うまく機能しているのは「その商品のシートURLを貼る」こと。
 * **案件カルテのURLが貼れないと、人は Drive を使い続ける。**
 *
 * **規律**（§5-9・N-11）
 *  - 色に意味を持たせない。状態は必ず**列（語）**として出す
 *  - 現在地は色だけで示さず `aria-current` を出す
 *  - 未計測と0を区別する。無いときは「無い」と書く
 *  - **商品名を表示しない**（N-6-2）。分類とサイズで表す
 *  - 文字列は textContent で入れる。innerHTML にデータを混ぜない
 *
 * ビルドも依存も足さない（vanilla JS）。
 */
(function () {
  "use strict";

  var APP = "newproduct";

  // NAV の正本は index.html の <script type="application/json" id="fca-nav-data">。
  // **ここに二つ目の表を作らない。**帯と画面がずれる原因になる。
  var NAV = JSON.parse(document.getElementById("fca-nav-data").textContent);

  // NAV に出さない画面を、どの NAV の下に置くか（画面設計 2-2）。
  // ゲート盤・発売後評価は「案件」の下。機会カレンダーは「プラン」の下。
  // **帯は7つまで**（keiei の layout.py の上限。selfcheck が見張っている）。
  // 帯に出さない画面は、どの帯の下に置くかをここで決める（画面設計 2-2）。
  var ALIAS = { "#/gates": "#/projects",
                "#/cost": "#/sales", "#/abc": "#/sales", "#/trends": "#/ideas", "#/reports": "#/",
                "#/opportunities": "#/plan", "#/manual": "#/settings", "#/settings/events": "#/settings", "#/simulate": "#/plan", "#/ai-score": "#/ideas", "#/calibration": "#/ideas", "#/devices": "#/ideas", "#/skin-report": "#/ideas",
                "#/automation": "#/settings", "#/tasks/assign": "#/tasks", "#/routines": "#/tasks", "#/todo": "#/", "#/listings": "#/projects", "#/sellables": "#/projects", "#/sellables/candidates": "#/projects", "#/options": "#/projects", "#/options/defs": "#/projects", "#/exports": "#/projects" };

  var links = Array.prototype.slice.call(
    document.querySelectorAll(".fca-nav a[data-view]"));

  // ── 下ごしらえ ───────────────────────────────────────
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return n;
  }
  function txt(s) { return document.createTextNode(s === null || s === undefined ? "" : String(s)); }
  /** 導線はボタンにする（2026-10-06 十文字さん「テキストリンクがわかりにくい」・ADR-057）。
   *  kind: "back"（戻る・控えめ）／ "sm"（節の中の小さな導線）。行き先は語で書く */
  function navBtn(href, label, kind) {
    // 進む導線には「→」を付け、選択肢（設定の押しボタン）と見分けられるようにする（2026-10-06 点検）
    var t = kind ? label : label + " →";
    return el("a", { href: href, "class": "np-btn" + (kind ? " np-btn-" + kind : ""), text: t });
  }
  function btnRow(kids) { return el("p", { "class": "np-btnrow" }, kids); }
  /** 同じ画面の中の節へ移るボタン。**hash を変えない**（変えると振り分けが別の画面を出す・2026-10-06 点検）。
   *  たたんだ節は開き、見出しへ移ってフォーカスを置く */
  function secBtn(id, label) {
    var bt = el("button", { type: "button", "class": "np-btn np-btn-sm", text: label });
    bt.addEventListener("click", function () { goSection(id); });
    return bt;
  }
  function goSection(id) {
    var t = document.getElementById(id);
    if (!t) {                                   // **黙らない**（2026-10-06 再点検: 飛び先が無く何も起きなかった）
      window.alert("その節がこの画面に見つかりません（" + id.replace("np-sec-", "") + "）");
      return;
    }
    var det = t.closest("details");
    if (det) det.open = true;
    var h = (det && det.querySelector("summary")) || t;
    h.scrollIntoView({ behavior: "smooth", block: "start" });      // 題が上に隠れないよう、見出しへ移る
    if (!h.hasAttribute("tabindex") && h.tagName !== "SUMMARY") h.setAttribute("tabindex", "-1");
    h.focus({ preventScroll: true });
  }
  function dash(v) { return (v === null || v === undefined || v === "") ? "—" : String(v); }

  function hashPath() { return (location.hash || "#/").split("?")[0]; }
  function hashQuery() {
    var i = (location.hash || "").indexOf("?");
    return new URLSearchParams(i < 0 ? "" : location.hash.slice(i + 1));
  }

  // 設定は帯ではなく右端に置く（2026-11-09。帯は7つまで）。現在地とタイトルのために、ここでは帯の仲間として数える
  var NAV_ALL = NAV.concat([{ view: "settings", hash: "#/settings", label: "設定" }]);
  function match(path) {
    // 1件の画面（#/listings/123・#/sellables/abc）も帯は「案件」に（ALIAS は完全一致だけなので頭で見る）
    var p = ALIAS[path] || (/^#\/(listings|sellables|options|exports)\//.test(path) ? "#/projects" : path);
    var best = NAV_ALL[0], bestLen = -1;
    for (var i = 0; i < NAV_ALL.length; i++) {
      var h = NAV_ALL[i].hash;
      var hit = (p === h) || (h !== "#/" && p.indexOf(h + "/") === 0);
      if (hit && h.length > bestLen) { best = NAV_ALL[i]; bestLen = h.length; }
    }
    return best;
  }

  /** 現在地。**色だけで示さない。**aria-current を出す（§5-7・N-11）。 */
  function markCurrent(view) {
    links.forEach(function (a) {
      if (a.getAttribute("data-view") === view) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    var td = document.getElementById("np-todo");
    if (td) { if (location.hash.indexOf("#/todo") === 0) td.setAttribute("aria-current", "page"); else td.removeAttribute("aria-current"); }
    var sg = document.getElementById("np-settings");
    if (sg) { if (view === "settings") sg.setAttribute("aria-current", "page"); else sg.removeAttribute("aria-current"); }
  }

  function api(path) {
    return fetch(path, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw new Error(path + " が " + r.status + " を返しました");
      return r.json();
    });
  }
  function post(path, obj) {
    var b = new URLSearchParams();
    Object.keys(obj).forEach(function (k) { b.append(k, obj[k]); });
    return fetch(path, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: b.toString()
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j && j.error ? j.error : ("HTTP " + r.status));
        setTimeout(function () { refreshGuide(hashPath()); }, 300);     // 保存したら、やることを数え直す（ADR-133）
        return j;
      });
    });
  }

  var BOX = document.getElementById("view");
  var TITLE = document.getElementById("view-title");

  // 切り替えの段階（app/cutover.py・点検 H-1）。11/8 までは進捗管理シートが正
  var PHASE = document.documentElement.getAttribute("data-np-phase") || "app";
  var SHEET_UNTIL = document.documentElement.getAttribute("data-np-sheet-until") || "";
  function mdLabel(iso) { var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? (+m[1]) + "/" + (+m[2]) : iso; }
  (function () {
    var pb = document.getElementById("np-phase");
    if (PHASE !== "parallel" || !pb) return;
    pb.appendChild(el("strong", { text: "並行運用中（" + mdLabel(SHEET_UNTIL) + " まで）: " }));
    pb.appendChild(txt("進捗・期限・新しい案件とタスクは進捗管理シートに書きます。アプリで変えた行は、月曜の同期でシートの値が入らなくなります。"
      + "アプリで行うのは担当の割り振りと、見る練習です。"));
    pb.hidden = false;
  })();
  // 「正本」の語。シートから移した案件は、並行運用の間はシートが正
  function sotLabel(r) {
    if (r.source_of_truth !== "app") return "Drive（アプリでは編集不可）";
    return PHASE === "parallel" && r.from_sheet ? "進捗管理シート（" + mdLabel(SHEET_UNTIL) + " まで）" : "アプリ";
  }

  function setTitle(label, sub) {
    TITLE.textContent = label;
    // **タブを5枚開いて見比べるのが日常。**タイトルが全部同じだと選べない（§5-1）
    document.title = (sub ? label + " " + sub : label) + " ／ " + APP;
  }
  // 帯の下に「この中の画面」（点検 §3-3）。寄せた画面（ALIAS）がどこにあるか分かるように、親の画面の仲間を並べる。
  // 売上・原価は salesSubnav が持つのでここには入れない
  var SUBNAV = [
    [["#/", "ダッシュボード"], ["#/todo", "やること"], ["#/reports", "月次レポート"]],
    [["#/tasks", "タスク"], ["#/tasks/assign", "担当の割り振り"], ["#/routines", "繰り返しの仕事"]],
    [["#/projects", "案件の一覧"], ["#/gates", "ゲート盤"], ["#/listings", "店の出品の台帳"], ["#/sellables", "売るもの"], ["#/sellables/candidates", "束ねる候補"], ["#/options", "選択肢の整理"], ["#/options/defs", "選択肢の定義"], ["#/exports", "店への書き出し"]],
    [["#/plan", "年間プラン"], ["#/opportunities", "機会カレンダー"], ["#/simulate", "販売計画シミュレーション"]],
    [["#/ideas", "アイデアの一覧"], ["#/trends", "トレンド（FCTR）"], ["#/ai-score", "AI採点の案"], ["#/calibration", "採点の校正"], ["#/devices", "新機種調査"], ["#/skin-report", "スキンシール判断"]],
    [["#/settings", "設定"], ["#/automation", "自動化依頼"], ["#/manual", "操作マニュアル"]]
  ];
  function subnavFor(path) {
    var g = SUBNAV.filter(function (grp) { return grp.some(function (x) { return x[0] === path; }); })[0];
    if (!g) return null;
    var n = el("nav", { "class": "np-filters np-subnav", "aria-label": "この中の画面" });
    g.forEach(function (x) { n.appendChild(el("a", { href: x[0], text: x[1], "aria-current": x[0] === path ? "true" : null })); });
    return n;
  }
  /** 画面の先頭（「この中の画面」の帯があればその下） */
  function topOf(b) { var f = b.firstChild; return f && f.classList && f.classList.contains("np-subnav") ? f.nextSibling : f; }
  function clear() {
    BOX.innerHTML = "";
    var sn = subnavFor(hashPath());
    if (sn) BOX.appendChild(sn);
    return BOX;
  }
  function put(node) { BOX.appendChild(node); }
  function loading() { clear().appendChild(el("p", { "class": "fca-note", text: "読み込んでいます。" })); }
  function fail(e) {
    clear().appendChild(el("div", { "class": "np-err" }, [
      el("p", { text: "表示できませんでした。" }),
      el("p", { "class": "np-note", text: String(e && e.message || e) })
    ]));
  }

  function table(headers, rows) {
    var t = el("table", { "class": "np" });
    var h = el("tr");
    headers.forEach(function (x) { h.appendChild(el("th", { text: x })); });
    t.appendChild(el("thead", null, [h]));
    var tb = el("tbody");
    rows.forEach(function (r) { tb.appendChild(r); });
    t.appendChild(tb);
    // **スマホ幅で画面ごと横にずれないように**、表だけを横に流せる箱で包む（2026-10-06 点検・375px で4画面がはみ出した）
    return el("div", { "class": "np-tablewrap" }, [t]);
  }

  // ══════════════════════════════════════════════════════════════
  // グラフの部品（2026-10-09 十文字さん「グラフ等も入れて見やすく」・ADR-092・設計は docs/ui-review-2026-10-09.md §3）
  //   - 外部ライブラリを使わない。横棒・メーター・段・升目は HTML、月の棒・折れ線・幅・期間は SVG
  //   - **色だけで意味を持たせない**（N-11）: 系列は線の種類と印の形（●▲■）で分け、名前を線の端に直接書く。主な値は画面に文字で出す
  //   - **未計測は 0 として描かない**（N-10）: 斜線の帯と見える語「未計測」。線は途切れさせる。0 は高さ0の棒＋「0」
  //   - 途中の月は白抜き＋「途中」。目標・下限の線は本文色の破線＋語（金は意味を持つ線に使わない: ライトで 2.70:1）
  //   - SVG は置いた場所の幅で描く（最低幅なし）。たたんだ節を開いたときも描く（ResizeObserver）
  //   - どのグラフにも、たたんだ「数字で見る」の表を付ける。SVG に font-family を書かない
  // ══════════════════════════════════════════════════════════════
  var SVGNS = "http://www.w3.org/2000/svg";
  function sv(tag, attrs, kids) {
    var n = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function isNum(v) { return v !== null && v !== undefined && v !== "" && !isNaN(v); }
  function fmtNum(v, unit) {
    if (!isNum(v)) return "未計測";
    var s = Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("ja-JP") : String(Math.round(v * 10) / 10);
    return s + (unit || "");
  }
  function fmtShort(v, unit) {
    if (!isNum(v)) return "未計測";
    if (unit === "円") {
      if (Math.abs(v) >= 100000000) return (Math.round(v / 10000000) / 10) + "億円";
      if (Math.abs(v) >= 10000) return (Math.round(v / 1000) / 10) + "万円";
    }
    return fmtNum(v, unit);
  }
  var CHART_SEQ = 0;
  // 置いた場所の幅で描く。幅 0（たたまれている）のあいだは描かず、開いて幅ができたら描く
  function svgHost(draw, minH) {
    var host = el("div", { "class": "np-chart-svg" });
    if (minH) host.style.minHeight = minH + "px";
    var lastW = 0;
    function redraw(w) {
      w = Math.floor(w || 0);
      if (w < 1 || Math.abs(w - lastW) < 8) return;
      lastW = w;
      host.textContent = "";
      host.appendChild(draw(w));
    }
    if (window.ResizeObserver) new ResizeObserver(function (es) { redraw(es[0].contentRect.width); }).observe(host);
    // 最初の1回は待たずに描く（ResizeObserver が呼ばれない環境でも出るように）。幅 0（たたまれている）なら描かない
    requestAnimationFrame(function () { redraw(host.clientWidth); });
    setTimeout(function () { redraw(host.clientWidth); }, 300);
    return host;
  }
  function svgRoot(w, h, title, desc) {
    var id = "npc" + (++CHART_SEQ);
    var svg = sv("svg", { width: w, height: h, viewBox: "0 0 " + w + " " + h, role: "img",
      "aria-labelledby": id + "t " + id + "d", "class": "np-svg" },
      [sv("title", { id: id + "t", text: title }), sv("desc", { id: id + "d", text: desc || title })]);
    svg.hatchId = id + "h";
    svg.appendChild(sv("defs", null, [sv("pattern", { id: svg.hatchId, width: 6, height: 6, patternUnits: "userSpaceOnUse",
      patternTransform: "rotate(45)" }, [sv("line", { x1: 0, y1: 0, x2: 0, y2: 6, "class": "np-hatch" })])]));
    return svg;
  }
  function hatchRect(svg, x, y, w, h, label) {
    return sv("rect", { x: x, y: y, width: Math.max(1, w), height: Math.max(1, h), fill: "url(#" + svg.hatchId + ")",
      "class": "np-unmeasured-bg" }, [sv("title", { text: label })]);
  }
  // 出どころの札。**数字のすぐ下に置く**（表の下の注記にしない・FR-20）
  function srcTag(source, at, extra) {
    return el("p", { "class": "np-src", text: "出どころ: " + source + (at ? "（" + at + "）" : "") + (extra ? "・" + extra : "") });
  }
  // 見出し・出どころ・グラフ・凡例・注記・数字の表をひとまとまりにする
  function chartCard(title, body, opts) {
    opts = opts || {};
    var f = el("figure", { "class": "np-chart" });
    f.appendChild(el("figcaption", { "class": "np-chart-title", text: title }));
    if (opts.source) f.appendChild(srcTag(opts.source, opts.at));
    if (opts.sub) f.appendChild(el("p", { "class": "np-sub", text: opts.sub }));
    if (opts.lead) f.appendChild(el("p", { "class": "np-chart-lead", text: opts.lead }));
    f.appendChild(body);
    if (opts.legend && opts.legend.length) {
      f.appendChild(el("ul", { "class": "np-legend" }, opts.legend.map(function (l) {
        return el("li", null, [el("span", { "class": "np-legend-mark", "aria-hidden": "true", text: l.mark }), txt(" " + l.label)]);
      })));
    }
    if (opts.note) f.appendChild(el("p", { "class": "np-sub", text: opts.note }));
    if (opts.rows && opts.rows.length) {
      var d = el("details", { "class": "np-more" });
      d.appendChild(el("summary", { text: "数字で見る" }));
      d.appendChild(table(opts.headers, opts.rows.map(function (r) {
        return el("tr", null, r.map(function (c, i) { return el("td", { "class": i ? "np-num" : null, text: c }); }));
      })));
      f.appendChild(d);
    }
    return f;
  }

  // 横棒（HTML）。items: [{label, value, href?, note?, valueText?, alt?}]。value が null は「未計測」
  function hbars(items, opts) {
    opts = opts || {};
    var max = opts.max || Math.max.apply(null, items.map(function (x) { return isNum(x.value) ? x.value : 0; }).concat([0]));
    var w = el("div", { "class": "np-hbars", role: "list", "aria-label": opts.label || null });
    items.forEach(function (x) {
      var lab = x.href ? el("a", { href: x.href, text: x.label }) : el("span", { text: x.label });
      var bar = el("div", { "class": "np-hbar-track", "aria-hidden": "true" });
      if (!isNum(x.value)) {
        bar.appendChild(el("div", { "class": "np-hbar np-hbar-unmeasured" }));
      } else {
        var b = el("div", { "class": "np-hbar" + (x.alt ? " np-hbar-alt" : "") });
        b.style.width = (max > 0 ? Math.max(x.value > 0 ? 1.5 : 0, x.value / max * 100) : 0) + "%";
        bar.appendChild(b);
      }
      w.appendChild(el("div", { "class": "np-hbar-row", role: "listitem" }, [
        el("div", { "class": "np-hbar-label" }, [lab]), bar,
        el("div", { "class": "np-hbar-val" }, [txt((x.valueText || fmtNum(x.value, opts.unit)) + (x.note ? "　" + x.note : "")),
          x.tag ? txt(" ") : null, x.tag ? tag(x.tag.word, x.tag.tone, x.tag.tone === "alert" ? "！" : x.tag.tone === "ok" ? "✓" : null) : null])]));
    });
    return w;
  }

  // 達成度のメーター（HTML）。marks: [{at, label}]。max <= 0 や value が無ければ未計測
  function meter(value, max, opts) {
    opts = opts || {};
    var ok = isNum(value) && isNum(max) && max > 0;
    var w = el("div", { "class": "np-meter" });
    var track = el("div", { "class": "np-meter-track", role: "meter", "aria-label": opts.label || "",
      "aria-valuemin": "0", "aria-valuemax": ok ? String(max) : null, "aria-valuenow": ok ? String(value) : null,
      "aria-valuetext": opts.valueText || (ok ? fmtNum(value, opts.unit) : "未計測") });
    if (!ok) track.appendChild(el("div", { "class": "np-meter-unmeasured", text: "未計測" }));
    else {
      var f = el("div", { "class": "np-meter-fill" });
      f.style.width = Math.min(100, Math.max(0, value / max * 100)) + "%";
      track.appendChild(f);
    }
    var scale = el("div", { "class": "np-meter-scale", "aria-hidden": "true" });
    if (ok) (opts.marks || []).forEach(function (m) {
      var at = Math.min(100, Math.max(0, m.at / max * 100));
      var t = el("div", { "class": "np-meter-mark" });
      t.style.left = at + "%";
      track.appendChild(t);
      var s = el("span", { text: "▲" + m.label });
      if (at > 85) { s.style.right = (100 - at) + "%"; s.classList.add("np-r"); }
      else if (at < 15) { s.style.left = at + "%"; s.classList.add("np-l"); }
      else s.style.left = at + "%";
      scale.appendChild(s);
    });
    w.appendChild(track);
    w.appendChild(scale);
    return w;
  }

  // 月ごとの縦棒（SVG）。points: [{x, y|null, partial?, note?}]。opts: target {y,label}・band {min,max,label}・unit・title
  function columns(points, opts) {
    opts = opts || {};
    return svgHost(function (W) {
      var H = opts.height || 200, L = 4, R = 4, T = 22, B = 36;
      var ys = points.map(function (p) { return isNum(p.y) ? p.y + (isNum(p.y2) ? p.y2 : 0) : null; }).filter(isNum);
      var extra = [opts.target ? opts.target.y : 0, opts.band ? opts.band.max : 0].filter(isNum);
      var max = Math.max.apply(null, ys.concat(extra).concat([0])) || 1;
      var svg = svgRoot(W, H, opts.title || "", opts.desc);
      var n = points.length || 1, cw = (W - L - R) / n, bw = Math.max(3, Math.min(36, cw * 0.66));
      var py = function (v) { return T + (H - T - B) * (1 - v / max); };
      if (opts.band && isNum(opts.band.min) && isNum(opts.band.max)) {
        svg.appendChild(sv("rect", { x: L, y: py(opts.band.max), width: W - L - R, height: py(opts.band.min) - py(opts.band.max), "class": "np-band" }));
        svg.appendChild(sv("text", { x: W - R, y: py(opts.band.max) - 3, "text-anchor": "end", "class": "np-tick", text: opts.band.label }));
      }
      svg.appendChild(sv("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, "class": "np-axis" }));
      var every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((W - L - R) / 40))));
      points.forEach(function (p, i) {
        var cx = L + cw * i + cw / 2;
        if (!isNum(p.y)) {
          svg.appendChild(hatchRect(svg, L + cw * i + 1, T, cw - 2, H - B - T, p.x + " 未計測"));
          svg.appendChild(sv("text", { x: cx, y: H - B - 4, "text-anchor": "middle", "class": "np-tick", text: cw >= 30 ? "未計測" : "未" }));
        } else {
          var g = p.href ? sv("a", { href: p.href, "aria-label": p.x + " " + fmtNum(p.y, opts.unit) }) : svg;
          g.appendChild(sv("rect", { x: cx - bw / 2, y: py(p.y), width: bw, height: Math.max(0, H - B - py(p.y)),
            fill: p.alt ? "url(#" + svg.hatchId + ")" : null,
            "class": (p.partial ? "np-col np-col-partial" : (p.alt ? "np-col-alt" : "np-col")) + (p.current ? " np-col-current" : "") + (p.tone === "alert" ? " np-col-alert" : "") },
            [sv("title", { text: p.x + " " + fmtNum(p.y, opts.unit) + (p.partial ? "（途中）" : "") })]));
          var topY = py(p.y);
          if (isNum(p.y2) && p.y2 > 0) {        // 2段目（斜線）。例: 実作業の上に予備時間
            topY = py(p.y + p.y2);
            g.appendChild(sv("rect", { x: cx - bw / 2, y: topY, width: bw, height: Math.max(0, py(p.y) - topY),
              fill: "url(#" + svg.hatchId + ")", "class": "np-col-alt" },
              [sv("title", { text: p.x + " " + (opts.y2label || "2段目") + " " + fmtNum(p.y2, opts.unit) })]));
          }
          if (cw >= 22 || i === n - 1) g.appendChild(sv("text", { x: cx, y: topY - 4, "text-anchor": "middle", "class": "np-val" + (p.tone === "alert" ? " np-val-strong" : ""),
            text: (p.partial ? "途中 " : "") + fmtShort(p.y + (isNum(p.y2) ? p.y2 : 0), opts.unit) }));
          if (g !== svg) svg.appendChild(g);
        }
        if (p.note && cw >= 30) svg.appendChild(sv("text", { x: cx, y: H - B + 26, "text-anchor": "middle", "class": "np-tick", text: p.note }));
        else if (p.tone === "alert" && isNum(p.y) && p.y > 0) svg.appendChild(sv("text", { x: cx, y: H - B + 26, "text-anchor": "middle", "class": "np-tick np-tick-alert", text: "！要対応" }));
        if (i % every === 0 || i === n - 1 || isJan(p.x)) svg.appendChild(sv("text", { x: cx, y: H - B + 13, "text-anchor": "middle", "class": "np-tick" + (isJan(p.x) ? " np-strong" : "") + (p.tone === "alert" ? " np-tick-alert" : ""), text: (opts.xfmt || shortMonth)(p.x, i) }));
      });
      if (opts.target && isNum(opts.target.y)) {
        var ty = py(opts.target.y);
        svg.appendChild(sv("line", { x1: L, x2: W - R, y1: ty, y2: ty, "class": "np-target" }));
        svg.appendChild(sv("text", { x: L + 2, y: ty - 4, "class": "np-tick np-strong", text: opts.target.label }));
      }
      return svg;
    }, opts.height || 200);
  }
  // 年の変わり目（1月）は間引かずに出す。年が分からなくなるため
  function isJan(x) { return /^\d{4}-01$/.test(x || ""); }
  function shortMonth(x, i) {
    if (!/^\d{4}-\d{2}$/.test(x)) return x;
    var m = +x.slice(5, 7);
    return (m === 1 || i === 0 ? x.slice(2, 4) + "/" : "") + m + "月";
  }

  // 折れ線（SVG・2系列まで）。series: [{name, points:[{x, y|null, partial?}], mark: "●|▲|■", dash}]
  function lines(series, opts) {
    opts = opts || {};
    return svgHost(function (W) {
      var H = opts.height || 220, L = 4, R = 58, T = 18, B = 34;
      var xs = series[0] ? series[0].points.map(function (p) { return p.x; }) : [];
      var all = [];
      series.forEach(function (s) { s.points.forEach(function (p) { if (isNum(p.y)) all.push(p.y); }); });
      var max = opts.max || Math.max.apply(null, all.concat([0])) || 1;
      var svg = svgRoot(W, H, opts.title || "", opts.desc);
      var n = xs.length, px = function (i) { return L + 6 + (n <= 1 ? 0 : (W - L - R - 12) * i / (n - 1)); };
      var py = function (v) { return T + (H - T - B) * (1 - v / max); };
      svg.appendChild(sv("line", { x1: L, x2: W - R, y1: H - B, y2: H - B, "class": "np-axis" }));
      (opts.hlines || []).forEach(function (h) {      // 横の基準線（例: ABC の 70%・90%）。本文色の破線＋語
        svg.appendChild(sv("line", { x1: L, x2: W - R, y1: py(h.y), y2: py(h.y), "class": "np-target" }));
        svg.appendChild(sv("text", { x: W - R + 4, y: py(h.y) + 4, "class": "np-tick np-strong", text: h.label }));
      });
      svg.appendChild(sv("text", { x: L, y: T - 6, "class": "np-tick", text: "目盛りの上端 " + fmtShort(max, opts.unit) }));
      var every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((W - L - R) / 40))));
      xs.forEach(function (x, i) {
        if (i % every === 0 || i === n - 1 || isJan(x)) svg.appendChild(sv("text", { x: px(i), y: H - B + 14, "text-anchor": "middle", "class": "np-tick" + (isJan(x) ? " np-strong" : ""), text: (opts.xfmt || shortMonth)(x, i) }));
      });
      var ends = [];
      series.forEach(function (s) {
        var d = "", pen = false, last = null;
        s.points.forEach(function (p, i) {
          if (!isNum(p.y)) { pen = false; return; }
          d += (pen ? "L" : "M") + px(i).toFixed(1) + " " + py(p.y).toFixed(1) + " ";
          pen = true; last = { i: i, y: p.y };
        });
        svg.appendChild(sv("path", { d: d, "class": "np-line" + (s.dash ? " np-line-dash" : "") }));
        if (s.points.length <= 60) s.points.forEach(function (p, i) {
          if (!isNum(p.y)) {
            if (series.length > 1) svg.appendChild(sv("text", { x: px(i), y: H - B - 4, "text-anchor": "middle", "class": "np-tick", text: "未" }));
            return;
          }
          svg.appendChild(markShape(s.mark || "●", px(i), py(p.y), s.name + " " + p.x + " " + fmtNum(p.y, opts.unit) + (p.partial ? "（途中）" : ""), p.partial));
          if (p.partial) svg.appendChild(sv("text", { x: px(i), y: py(p.y) - 8, "text-anchor": "middle", "class": "np-tick", text: "途中" }));
        });
        if (last) ends.push({ y: py(last.y), x: px(last.i), text: (s.mark || "●") + s.name });
      });
      // 線の端の名前は重ならないように 14px 以上離す
      ends.sort(function (a, b) { return a.y - b.y; });
      for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
      ends.forEach(function (e) { svg.appendChild(sv("text", { x: e.x + 8, y: e.y + 4, "class": "np-tick np-strong", text: e.text })); });
      xs.forEach(function (x, i) {
        var none = series.every(function (s) { var p = s.points[i]; return !p || !isNum(p.y); });
        if (none) svg.appendChild(hatchRect(svg, px(i) - 4, T, 8, H - T - B, x + " 未計測"));
      });
      return svg;
    }, opts.height || 220);
  }
  function markShape(m, x, y, label, hollow) {
    var t = sv("title", { text: label }), c = "np-mark" + (hollow ? " np-mark-hollow" : "");
    if (m === "▲") return sv("path", { d: "M" + x + " " + (y - 5) + "L" + (x + 5) + " " + (y + 4) + "L" + (x - 5) + " " + (y + 4) + "Z", "class": c }, [t]);
    if (m === "■") return sv("rect", { x: x - 4, y: y - 4, width: 8, height: 8, "class": c }, [t]);
    return sv("circle", { cx: x, cy: y, r: 4, "class": c }, [t]);
  }

  // 幅の帯（SVG）。rows: [{label, lo, mid, hi, right?}]。opts.target {x, label}・unit
  function ranges(rows, opts) {
    opts = opts || {};
    return svgHost(function (W) {
      var Lw = Math.min(90, Math.floor(W * 0.22)), Rw = Math.min(110, Math.floor(W * 0.26)), rowH = 34, T = 20;
      var H = T + rowH * rows.length + 6;
      var vals = [];
      rows.forEach(function (r) { [r.lo, r.mid, r.hi].forEach(function (v) { if (isNum(v)) vals.push(v); }); });
      if (opts.target && isNum(opts.target.x)) vals.push(opts.target.x);
      var max = Math.max.apply(null, vals.concat([0])) || 1;
      var svg = svgRoot(W, H, opts.title || "", opts.desc);
      var px = function (v) { return Lw + (W - Lw - Rw) * v / max; };
      svg.appendChild(sv("text", { x: Lw, y: 12, "class": "np-tick", text: "0" }));
      svg.appendChild(sv("text", { x: W - Rw, y: 12, "text-anchor": "end", "class": "np-tick", text: fmtShort(max, opts.unit) }));
      rows.forEach(function (r, i) {
        var y = T + i * rowH;
        svg.appendChild(sv("text", { x: 0, y: y + 14, "class": "np-tick np-strong", text: r.label }));
        if (!isNum(r.lo) || !isNum(r.hi)) {
          svg.appendChild(hatchRect(svg, Lw, y + 4, W - Lw - Rw, 14, r.label + " 未計測"));
        } else {
          svg.appendChild(sv("rect", { x: px(r.lo), y: y + 4, width: Math.max(2, px(r.hi) - px(r.lo)), height: 14, "class": "np-range" },
            [sv("title", { text: r.label + " " + fmtNum(r.lo, opts.unit) + "〜" + fmtNum(r.hi, opts.unit) })]));
          if (isNum(r.mid)) svg.appendChild(sv("line", { x1: px(r.mid), x2: px(r.mid), y1: y + 1, y2: y + 21, "class": "np-range-mid" }));
          svg.appendChild(sv("text", { x: Lw, y: y + 31, "class": "np-tick",
            text: fmtShort(r.lo, opts.unit) + " ／ 真ん中 " + fmtShort(r.mid, opts.unit) + " ／ " + fmtShort(r.hi, opts.unit) }));
        }
        if (r.right) svg.appendChild(sv("text", { x: W - Rw + 6, y: y + 15, "class": "np-tick np-strong", text: r.right }));
      });
      if (opts.target && isNum(opts.target.x)) {
        svg.appendChild(sv("line", { x1: px(opts.target.x), x2: px(opts.target.x), y1: 14, y2: H - 4, "class": "np-target" }));
        svg.appendChild(sv("text", { x: px(opts.target.x) + 3, y: 12, "class": "np-tick np-strong", text: opts.target.label }));
      }
      return svg;
    }, 60);
  }

  // 期間の帯（ガント風・SVG）。rows: [{label, start, end, done?, plan?, note?}]（YYYY-MM-DD）。opts.today は必須（日本の日付）
  function timeline(rows, opts) {
    opts = opts || {};
    var dated = rows.filter(function (r) { return r.start && r.end; });
    if (!dated.length) return el("p", { "class": "np-note", text: opts.empty || "日付の入った行がありません。" });
    var day = 86400000;
    var t0 = Math.min.apply(null, dated.map(function (r) { return Date.parse(r.start); }));
    var t1 = Math.max.apply(null, dated.map(function (r) { return Date.parse(r.end) + day; }).concat([t0 + day]));
    var today = opts.today ? Date.parse(opts.today) : null;
    if (today !== null) { t0 = Math.min(t0, today); t1 = Math.max(t1, today + day); }
    var rowH = 22;
    return svgHost(function (W) {
      var Lw = Math.min(200, Math.floor(W * 0.36)), R = 6, T = 22, H = T + rowH * rows.length + 6;
      var svg = svgRoot(W, H, opts.title || "期間", opts.desc);
      var px = function (ms) { return Lw + (W - Lw - R) * (ms - t0) / (t1 - t0); };
      var md = function (ms) { var d = new Date(ms); return (d.getUTCMonth() + 1) + "/" + d.getUTCDate(); };
      svg.appendChild(sv("text", { x: Lw, y: 12, "class": "np-tick", text: md(t0) }));
      svg.appendChild(sv("text", { x: W - R, y: 12, "text-anchor": "end", "class": "np-tick", text: md(t1 - day) }));
      if (today !== null) {
        svg.appendChild(sv("line", { x1: px(today), x2: px(today), y1: T - 4, y2: H - 2, "class": "np-target" }));
        svg.appendChild(sv("text", { x: px(today) + 3, y: T - 8, "class": "np-tick np-strong", text: "今日" }));
      }
      var maxChars = Math.max(4, Math.floor(Lw / 12) - 1);
      rows.forEach(function (r, i) {
        var y = T + i * rowH;
        var lab = r.label.length > maxChars ? r.label.slice(0, maxChars - 1) + "…" : r.label;
        var tx = sv("text", { x: 0, y: y + 14, "class": "np-tick" });
        tx.appendChild(document.createTextNode(lab));
        tx.appendChild(sv("title", { text: r.label }));
        svg.appendChild(tx);
        if (!r.start || !r.end) {
          svg.appendChild(sv("text", { x: Lw, y: y + 14, "class": "np-tick", text: r.why || "日付なし" }));
          return;
        }
        var a = px(Date.parse(r.start)), b = px(Date.parse(r.end) + day);
        svg.appendChild(sv("rect", { x: a, y: y + 4, width: Math.max(3, b - a), height: rowH - 8, rx: 2,
          "class": r.plan ? "np-tl-plan" : (r.done ? "np-tl-done" : "np-col") },
          [sv("title", { text: r.label + " " + r.start + "〜" + r.end + (r.note ? "（" + r.note + "）" : "") })]));
        if (r.done && W - b > 30) svg.appendChild(sv("text", { x: b + 3, y: y + 14, "class": "np-tick", text: "完了" }));
      });
      return svg;
    }, 40);
  }

  // 積み上げの帯（HTML）。区分は4つまで（5つ目以降は「その他」）。**模様の上に文字を載せない**。凡例に値と割合
  function stackbar(parts, opts) {
    opts = opts || {};
    var ps = parts.slice(0, 3);
    if (parts.length > 4) ps.push({ label: "その他", value: parts.slice(3).reduce(function (a, p) { return a + (isNum(p.value) ? p.value : 0); }, 0) });
    else if (parts.length === 4) ps.push(parts[3]);
    var known = ps.filter(function (p) { return isNum(p.value); });
    var tot = known.reduce(function (a, p) { return a + p.value; }, 0);
    var w = el("div", { "class": "np-stack" });
    var bar = el("div", { "class": "np-stack-bar", role: "img", "aria-label": ps.map(function (p) { return p.label + " " + fmtNum(p.value, opts.unit); }).join("、") });
    ps.forEach(function (p, i) {
      if (!isNum(p.value) || !p.value) return;
      var s = el("div", { "class": "np-stack-seg np-seg" + i, title: p.label + " " + fmtNum(p.value, opts.unit) });
      s.style.width = (tot ? p.value / tot * 100 : 0) + "%";
      bar.appendChild(s);
    });
    if (opts.mark && tot) {
      var mk = el("div", { "class": "np-stack-mark", title: opts.mark.label });
      mk.style.left = Math.min(100, opts.mark.at / tot * 100) + "%";
      bar.appendChild(mk);
    }
    w.appendChild(bar);
    w.appendChild(el("ul", { "class": "np-legend" }, ps.map(function (p, i) {
      return el("li", null, [el("span", { "class": "np-swatch np-seg" + i, "aria-hidden": "true" }),
        txt(" " + p.label + " " + fmtNum(p.value, opts.unit) + (tot && isNum(p.value) ? "（" + Math.round(p.value / tot * 100) + "%）" : ""))]);
    }).concat(opts.mark ? [el("li", null, [txt("▲ " + opts.mark.label)])] : [])));
    if (known.length < ps.length) w.appendChild(el("p", { "class": "np-sub", text: "割合は未計測の区分を除いて計算しています。" }));
    return w;
  }

  // 段の帯（HTML）。steps: [{label, n, sub?, href?}]。箱を矢印でつなぐ。**割合は出さない**（つながりが記録されていないため）
  function steps(items) {
    var w = el("ol", { "class": "np-steps" });
    items.forEach(function (s, i) {
      var box = el(s.href ? "a" : "div", { "class": "np-step", href: s.href || null }, [
        el("span", { "class": "np-step-label", text: s.label }),
        el("span", { "class": "np-step-n" + (isNum(s.n) ? "" : " np-kpi-unmeasured"), text: isNum(s.n) ? fmtNum(s.n) : (s.n || "未計測") }),
        s.sub ? el("span", { "class": "np-step-sub", text: s.sub }) : null]);
      w.appendChild(el("li", null, [box]));
      if (i < items.length - 1) w.appendChild(el("li", { "class": "np-step-arrow", "aria-hidden": "true", text: "→" }));
    });
    return w;
  }

  // 埋まり具合の升目（HTML）。x / n。**パーセントにしない**（何が足りないかが消えるため）
  function fillDots(x, n, label) {
    var w = el("span", { "class": "np-dots", role: "img", "aria-label": (label || "") + " " + x + " / " + n });
    if (n <= 10) for (var i = 0; i < n; i++) w.appendChild(el("span", { "class": "np-dot" + (i < x ? " np-dot-on" : ""), "aria-hidden": "true" }));
    else { var b = el("span", { "class": "np-dotbar", "aria-hidden": "true" }); var f = el("span"); f.style.width = (n ? x / n * 100 : 0) + "%"; b.appendChild(f); w.appendChild(b); }
    w.appendChild(el("span", { "class": "np-dots-n", text: " " + x + " / " + n }));
    return w;
  }

  // 数字のタイル。state を渡すと数字の代わりに語（未計測・対象なし・未設定）を出す
  /** 札（FR-195）。**語が無ければ何も返さない**（色だけの札を作れないようにする・FR-19） */
  function tag(word, tone, glyph) {
    if (!word) return null;
    return el("span", { "class": "np-tag", "data-tone": tone }, [glyph ? el("span", { "aria-hidden": "true", text: glyph }) : null, txt(word)]);
  }
  /** 行の「！期限切れ n日」（FR-195。塗りの札より弱い語の印）。日付は ISO の日付どうし */
  function overdueFlag(due, today) {
    var n = Math.round((Date.parse(today) - Date.parse(due)) / 864e5);
    return el("span", { "class": "np-flag", "data-tone": "alert" }, [el("span", { "aria-hidden": "true", text: "！" }), txt("期限切れ" + (n > 0 ? " " + n + "日" : ""))]);
  }
  // o = {tone, tag, unit}（FR-195）。色は札の語がある時だけ付ける。6つ目を省いた呼び出しは今までどおり
  function kpi(label, big, sub, href, state, o) {
    o = o || {};
    // 「12 件」のように単位ごと渡された数も、数字と小さな単位に分ける（全画面の KPI をそろえる・FR-195）
    var mu = !o.unit && typeof big === "string" && /^([0-9０-９,.\-−／\/ ]*[0-9０-９])\s*(件|行|本|か月|円|h|点|%|シート|枠)$/.exec(big);
    if (mu) { big = mu[1]; o = Object.assign({}, o, { unit: mu[2] }); }
    var tone = (!state && o.tone && o.tag) ? o.tone : null;
    var k = el(href ? "a" : "div", { "class": "np-kpi", href: href || null, "data-tone": tone, "data-state": state ? "unmeasured" : null });
    k.appendChild(el("div", { "class": "np-kpi-label", text: label }));
    k.appendChild(el("div", { "class": "np-kpi-big" + (state ? " np-kpi-unmeasured" : "") }, [txt(state || big),
      !state && o.unit && big !== "—" ? el("span", { "class": "np-kpi-unit", text: o.unit }) : null,
      tone ? tag(o.tag, tone, tone === "alert" ? "！" : null) : null]));
    if (sub) k.appendChild(el("div", { "class": "np-kpi-sub", text: sub }));
    return k;
  }
  function kpiRow(items) { return el("div", { "class": "np-kpis" }, items); }
  function chartGrid(items) { return el("div", { "class": "np-grid-charts" }, items); }

  // ゲートの帯（1行）。7つの升目に記号、語は次のゲートだけ（ほかは読み上げと title に）。**色ではなく記号と語で**
  function gateStrip(gates, big) {
    var nx = gates.filter(function (g) { return g.state === "判定待ち" || g.state === "差戻し" || g.state === "保留"; })[0];
    var w = el("ol", { "class": "np-gstrip" + (big ? " np-gstrip-big" : ""), "aria-label": "ゲートの進み" });
    gates.forEach(function (g) {
      var li = el("li", { "class": "np-gcell" + (g === nx ? " np-gcell-now" : ""), "data-state": g.state, title: g.gate + " " + (g.name || "") + " " + g.word,
        "aria-label": g.gate + " " + (g.name || "") + " " + g.word });
      li.appendChild(el("span", { "aria-hidden": "true", text: g.glyph }));
      li.appendChild(el("span", { "class": "np-gcode", "aria-hidden": "true", text: g.gate }));
      w.appendChild(li);
    });
    var box = el("div", { "class": "np-gstrip-wrap" }, [w]);
    box.appendChild(el("span", { "class": "np-gstrip-now", text: nx
      ? (big ? "いまここ: " : "") + nx.gate + " " + (nx.name || "") + " " + nx.word + (nx.missing && nx.missing.length ? "（欠 " + nx.missing.length + "）" : "")
      : (gates.every(function (g) { return g.state === "未"; }) ? "ゲートの記録なし" : "判定待ちなし") }));
    return box;
  }

  function gateChips(gates) {
    var w = el("div", { "class": "np-gates" });
    gates.forEach(function (g) {
      w.appendChild(el("span", { "class": "np-gate", "data-state": g.state }, [
        el("span", { "class": "np-glyph", "aria-hidden": "true", text: g.glyph }),
        " " + g.gate + " " + g.word
      ]));
    });
    return w;
  }

  // ══════════════════════════════════════════════════════
  // ダッシュボード（§10-2 ①）
  // **1段目は「いま詰まっているもの」。**毎朝開く人が最初に要るのは
  // 「何をすればいいか」。コンセプト在庫月数は2段目へ置く。
  // ══════════════════════════════════════════════════════
  function viewHome() {
    loading();
    api("/api/dashboard").then(function (d) {
      var b = clear();
      b.appendChild(el("p", { "class": "np-note", text: "きょうは " + d.today + " です。" }));

      // ── 1. 自分のやること（ADR-057・2026-10-09 十文字さん「上に残して5行に縮める」）──
      var my = d.my, mc = el("div", { "class": "np-card" });
      mc.appendChild(el("h2", { text: "自分のやること" }));
      mc.appendChild(el("p", { "class": "np-sub", text: my.roles.length
        ? "あなたが担当のタスクと、まだ担当のいない、あなたの業務ロール（" + my.roles.join("・") + "）のタスクです。案件外の仕事（繰り返しの仕事を含む）も入っています。"
        : "あなたに業務ロールが割り当てられていないため、担当者があなたのタスクだけを数えています（いまのタスクは業務ロールに付いています）。" }));
      var mcnt = my.counts || {};
      // 今日やること・次の営業日にやること（2026-12-14 石原さんの依頼・FR-347）。5件で切らずに全件、やる順の番号つき。
      // 並びはタスクの画面と同じ（発売日の近い案件から、案件の中は期限の近い順）。保留中の案件は出さない（タスクの画面と同じ絞り込み）
      function myList(list, emptyText) {
        if (!list.length) return el("p", { "class": "np-note", text: emptyText });
        return table(["順", "期限", "タスク", "案件（発売日）", "なぜ自分か"], list.map(function (t) {
          return el("tr", { "data-tone": t.overdue ? "alert" : null }, [
            el("td", { "class": "np-num np-rank", text: String(t.rank) }),
            el("td", { "class": "np-nowrap" }, [txt(t.due_on), t.overdue ? overdueFlag(t.due_on, d.today) : null]),
            el("td", { "class": "np-what" }, [el("a", { href: myTaskHref(t, d.today), text: t.title,
              title: "タスクの画面のこの行へ（進捗・期限はそこで変えます）" })]),
            el("td", null, [t.project_id ? el("a", { href: "#/projects/" + t.project_id, text: t.product + (t.launch_date ? "（" + t.launch_date + "）" : "（発売日未定）") })
              : t.kind === "work" ? el("a", { href: "#/tasks?when=all&tab=work&mine=1", text: t.product }) : txt("—")]),
            el("td", { text: t.by === "担当" ? "担当者" : t.role_label })]);
        }));
      }
      mc.appendChild(el("h3", { text: "今日やること（" + d.today + "・" + my.today.length + " 件）" }));
      mc.appendChild(el("p", { "class": "np-sub", text: "今日が期限のものと、期限を過ぎてまだ済んでいないものです。" }));
      mc.appendChild(myList(my.today, "今日やることはありません。"));
      mc.appendChild(el("h3", { text: "次の営業日にやること" + (my.next_day ? "（" + my.next_day + "・" + my.next.length + " 件）" : "") }));
      mc.appendChild(my.next_day ? myList(my.next, "次の営業日（" + my.next_day + "）が期限のタスクはありません。")
        : el("p", { "class": "np-warn", text: "次の営業日が分からないため出していません（" + (my.next_why || "カレンダーアプリにつながりません") + "）。" }));
      mc.appendChild(btnRow([navBtn("#/tasks?when=all&mine=1", "自分のタスクをすべて見る"),
        navBtn("#/tasks?when=all&tab=work&mine=1", "自分の案件外の仕事を見る", "sm")]));
      mc.appendChild(el("p", { "class": "np-sub", text: "件数（タスクの画面と同じ絞り込み）: 期限切れ " + fmtNum(mcnt.overdue) + " 件・今日が期限 "
        + fmtNum(mcnt.today) + " 件・明日から7日以内 " + fmtNum(mcnt.next7) + " 件" }));
      if (mcnt.none) mc.appendChild(el("p", { "class": "np-warn" }, [txt("期限の入っていない自分のタスクが " + mcnt.none + " 件あります。期限が無いと、ここにもカレンダーにも出ません。 "),
        navBtn("#/tasks?when=none&mine=1", "期限を入れる", "sm")]));
      if (my.gates_n) {
        var gg = {};
        my.gates.forEach(function (g) { var k = g.gate + " " + g.name; gg[k] = (gg[k] || 0) + 1; });
        mc.appendChild(el("p", null, [el("strong", { text: "あなたが判定するゲート " + my.gates_n + " 件: " }),
          txt(Object.keys(gg).map(function (k) { return k + " " + gg[k] + "件"; }).join("・") + (my.gates_n > my.gates.length ? " ほか" : "") + " "),
          navBtn("#/gates", "ゲート盤へ", "sm")]));
      }
      b.appendChild(mc);

      // ── 2. いま詰まっているもの ──
      var st = el("div", { "class": "np-card" }), c = d.counts || {}, pl = d.pipeline || {}, pr = pl.projects || {};
      st.appendChild(el("h2", { text: "いま詰まっているもの" }));
      var waitN = (pr.by_next_gate || []).reduce(function (a, x) { return a + x.n; }, 0);
      st.appendChild(kpiRow([
        kpi("期限切れタスク（全員）", fmtNum(c.overdue), "案件タスク＋案件外の仕事", "#/tasks?when=overdue", null,
          { unit: "件", tone: c.overdue > 0 ? "alert" : null, tag: "要対応" }),
        kpi("今日が期限（全員）", fmtNum(c.today), null, "#/tasks?when=today", null, { unit: "件", tone: c.today > 0 ? "info" : null, tag: "今日" }),
        kpi("次のゲートを待つ案件", fmtNum(waitN), "発売済み・保留中は数えていません", "#/gates", null, { unit: "件" }),
        kpi("期限なしのタスク", fmtNum(c.none), "入れないままだと詰まりが見えません", "#/tasks?when=none", null, { unit: "件" })]));
      var hill = [{ x: "期限切れ", y: c.overdue, tone: "alert" }, { x: "今日", y: c.today }];
      ["+1", "+2", "+3", "+4", "+5", "+6"].forEach(function (k) { hill.push({ x: k.replace("+", "") + "日後", y: c[k] }); });
      hill.push({ x: "期限なし", y: c.none, alt: true });
      st.appendChild(chartCard("期限の山（タスクの件数・全員）", columns(hill, { unit: "件", title: "期限ごとのタスクの件数",
        desc: "期限切れ " + c.overdue + " 件、今日 " + c.today + " 件、期限なし " + c.none + " 件", xfmt: function (x) { return x; }, height: 180 }),
        { note: "斜線の棒は「期限なし」（ほかの棒と別の扱い）。棒の数字は件数です。",
          headers: ["期限", "件数"], rows: hill.map(function (h) { return [h.x, fmtNum(h.y, "件")]; }) }));
      st.appendChild(btnRow([navBtn("#/tasks?when=overdue", "期限切れを見る", "sm"), navBtn("#/tasks?when=next7", "7日先までを見る", "sm"), navBtn("#/tasks?when=none", "期限なしを見る", "sm")]));
      b.appendChild(st);

      // ── 3. パイプライン（アイデア → 年間プラン → 案件 → 発売）。**割合は出さない**（つながりが記録されていないため）──
      var pc = el("div", { "class": "np-card" });
      pc.appendChild(el("h2", { text: "パイプライン（アイデア → 年間プラン → 案件 → 発売）" }));
      var ib = (pl.ideas || {}).by_stage || {}, sl = pl.slots || {}, ln = pl.links || {};
      pc.appendChild(steps([
        { label: "アイデア", n: (pl.ideas || {}).total, sub: "採点済 " + (ib["採点済"] || 0) + "・起票 " + (ib["起票"] || 0) + "・候補 " + (ib["候補"] || 0), href: "#/ideas" },
        { label: "年間プランの枠（" + sl.fy + "年度）", n: sl.n === null ? "版なし" : sl.n, sub: sl.state ? sl.state + "・案件化 " + sl.converted : "版がまだありません", href: "#/plan" },
        { label: "開発中の案件", n: pr.active, sub: "全 " + pr.total + " 件（発売済・中止を含む）", href: "#/projects?stage=" + encodeURIComponent("開発中") },
        { label: "発売済", n: pr.launched, sub: null }]));
      pc.appendChild(el("p", { "class": "np-sub", text: "つながりの記録: アイデアから起こした案件 " + ln.from_idea + " / " + ln.projects
        + "・枠から起こした案件 " + (ln.slot_converted === null ? "—" : ln.slot_converted) + " / " + (ln.slots === null ? "—" : ln.slots)
        + "。記録が無いあいだは、段から段へ進んだ割合は出しません（0% と誤って読めるため）。" }));
      var ng = (pr.by_next_gate || []);
      pc.appendChild(chartCard("開発中の案件は、どのゲートの手前にいるか", hbars(ng.map(function (g) {
        return { label: g.gate + " " + g.name, value: g.n, href: "#/gates" };
      }), { unit: "件", label: "ゲートごとの案件数" }), { sub: "0 件のゲートも描いています（数えた結果の 0 です）。" }));
      b.appendChild(pc);

      // ── 4. 発売の見通し ──
      var lo = d.launch_outlook || {}, cs = lo.concept_stock || {};
      var oc = el("div", { "class": "np-card" });
      oc.appendChild(el("h2", { text: "発売の見通し" }));
      var csMax = Math.max(6, (cs.floor || 0) * 2, cs.value || 0);
      var csBox = el("div");
      csBox.appendChild(el("p", { "class": "np-chart-lead", text: cs.value === null || cs.value === undefined
        ? "未計測（" + (cs.why || "") + "）" : cs.value + " か月（" + cs.state + "）" }));
      csBox.appendChild(meter(cs.value, csMax, { unit: "か月", label: "コンセプト在庫月数",
        valueText: cs.value === null ? "未計測" : cs.value + "か月（下限 " + cs.floor + "か月）",
        marks: cs.floor ? [{ at: cs.floor, label: "下限 " + cs.floor + "か月" }] : [] }));
      csBox.appendChild(el("p", { "class": "np-sub", text: "G3通過・未発売 " + cs.stock_n + " 件 ÷ 月の発売目標 " + (cs.monthly_target === null ? "未設定" : cs.monthly_target + " 本") }));
      var tot = (lo.projects_dated || 0) + (lo.projects_undated || 0);
      oc.appendChild(chartGrid([
        chartCard("コンセプト在庫月数", csBox, { source: "案件のゲート G3 の記録と、設定の月の発売目標" }),
        chartCard("案件の発売予定日", el("div", null, [
          el("p", { "class": "np-chart-lead", text: "入っている " + lo.projects_dated + " / " + tot + " 件" }),
          hbars([{ label: "入っている", value: lo.projects_dated }, { label: "未設定", value: lo.projects_undated, alt: true, href: "#/projects" }], { unit: "件", max: tot || 1 }),
          el("p", { "class": "np-sub", text: "発売予定日はカルテの頭で入れられます（理由が必要）。入るとタスクの目安と発売の帯が出ます。" })]))]));
      var lm = (lo.months || []).map(function (m) {
        return { x: m.month, y: m.launch_n, partial: m.month === lo.today_month,
          note: m.slots === 0 ? "枠なし" : (m.other_n ? "他" + m.other_n : null) };
      });
      // 目標の出どころ（R03）: 承認済みの版は承認時点の値で判定する。今の設定と違えば両方を書く
      var tgtTxt = lo.target_basis === "承認時点" && lo.target_current !== null && lo.target_current !== lo.target_per_month
        ? "承認時点の目標は月 " + lo.target_per_month + " 本（今の設定は月 " + lo.target_current + " 本。新しい版を承認すると今の設定で判定します）"
        : "目標は月 " + lo.target_per_month + " 本（" + (lo.target_basis || "今の設定") + "）";
      oc.appendChild(chartCard("月ごとの発売本数（年間プランの枠・" + lo.fy + "年度）", columns(lm, {
        unit: "本", title: "月ごとの発売本数", desc: "年間プランの枠を月ごとに数えた発売本数。" + tgtTxt,
        target: lo.target_per_month ? { y: lo.target_per_month, label: "目標 " + lo.target_per_month + " 本" } : null }), {
        source: lo.source, note: tgtTxt + "。白抜きの棒は今月。棒の下の「他n」はページリニューアル等の本数に数えない枠、「枠なし」は枠が無い月です。",
        headers: ["月", "発売本数", "数えない枠", "案件化"], rows: (lo.months || []).map(function (m) {
          return [m.month, m.launch_n + " 本", m.other_n + " 本", m.converted_n + " / " + m.slots]; }) }));
      b.appendChild(oc);

      // ── 5. 新商品の売上 ──
      var ns = d.newproduct_sales || {}, sc = el("div", { "class": "np-card" });
      sc.appendChild(el("h2", { text: "新商品の売上" }));
      var nsm = ns.months || [];
      if (!nsm.length) sc.appendChild(el("p", { "class": "np-warn", text: "「新商品売上状況」の表が取り込まれていないため、出せません。" }));
      else {
        var lastv = nsm.filter(function (m) { return m.revenue !== null; }).slice(-1)[0];
        sc.appendChild(chartCard("新商品（発売から12か月以内）の売上・月ごと（" + ns.tax + "）", columns(nsm.map(function (m) {
          return { x: m.month, y: m.revenue };
        }), { unit: "円", title: "新商品の月別売上", desc: (lastv ? lastv.month + " は " + fmtNum(lastv.revenue, "円") + "。" : "") + (ns.data_end ? ns.data_end + " より後は未計測" : "") }), {
          source: ns.source, lead: lastv ? "最新 " + lastv.month + "：" + fmtNum(lastv.revenue, "円") : null,
          note: "斜線の月は未計測です（表は " + ns.data_end + " まで）。",
          headers: ["月", "売上", "発売本数"], rows: nsm.slice().reverse().map(function (m) { return [m.month, fmtNum(m.revenue, "円"), fmtNum(m.launches, "本")]; }) }));
        sc.appendChild(chartCard("発売本数・月ごと（同じ表から）", columns(nsm.map(function (m) { return { x: m.month, y: m.launches }; }),
          { unit: "本", title: "月ごとの発売本数（実績）", height: 140 }), { source: ns.source }));
      }
      sc.appendChild(el("p", { "class": "np-sub", text: "アプリで「売上計上」を立てた案件: " + (ns.app_counted ? ns.app_counted + " 件" : "対象なし（0 件）") + "。発売後の売上は売上実績で見られます。" }));
      sc.appendChild(btnRow([navBtn("#/sales", "売上実績を開く", "sm"), navBtn("#/reports", "月次レポートを見る", "sm")]));
      b.appendChild(sc);

      // ── 6. 要注意（空欄・未確定）。**空欄を出す。出さないと空欄のまま増える** ──
      var a = d.attention, ac = el("div", { "class": "np-card" });
      ac.appendChild(el("h2", { text: "要注意（入力済みの割合）" }));
      var allT = c.all || 0;
      // 札は両端だけ（すべて空欄＝注意・そろった＝良い）。間の値には付けない（線を発明しない・FR-195）
      function filled(label, x, n, href, why) { return { label: label, value: n ? x / n * 100 : null, valueText: x + " / " + n, href: href, note: why,
        tag: n > 0 && x === 0 ? { word: "すべて空欄", tone: "alert" } : n > 0 && x === n ? { word: "そろった", tone: "ok" } : null }; }
      ac.appendChild(hbars([
        filled("タスクの期限（未完了）", (a.open_total || 0) - a.no_due, a.open_total || 0, "#/tasks?when=none&mine=0"),
        filled("タスクの所要時間", a.tasks_total - a.no_hours, a.tasks_total),
        filled("案件の工数ポイント", a.projects_total - a.effort_unknown, a.projects_total, "#/projects"),
        filled("案件の発売予定日", lo.projects_dated, tot, "#/projects")], { max: 100, label: "入力済みの割合" }));
      ac.appendChild(el("p", { "class": "np-sub", text: "数字は「入っている件数 / 全体」。ページリニューアルの案件 " + a.pagerenew_no_template + " 件は標準タスクが未定義です。" }));
      b.appendChild(ac);

      if (d.upcoming && d.upcoming.length) {
        var uc = el("div", { "class": "np-card" });
        uc.appendChild(el("h2", { text: "直近の発売予定（4週）" }));
        uc.appendChild(table(["発売予定日", "案件（社内呼称）", "分類", "ステージ"], d.upcoming.map(function (u) {
          return el("tr", null, [el("td", { text: dash(u.launch_date) }), el("td", null, [el("a", { href: "#/projects/" + u.id, text: u.name })]),
            el("td", { text: u.product }), el("td", { text: u.stage })]);
        })));
        b.appendChild(uc);
      }
    }).catch(fail);
  }

  // ══════════════════════════════════════════════════════
  // 案件一覧（画面設計 3-7）
  // ══════════════════════════════════════════════════════
  function viewProjects() {
    loading();
    var q = hashQuery();
    var qs = [];
    // 既定は「進行中」（評価済〜生産確定。2026-12-01 石原さん・ADR-171。11-10 の「開発中だけ」から変更）。
    // 開発中だけ・未発売（保留・中止も含む）・発売済み・すべては「ステージ」で選ぶ。リンクで stage が付いていればそれを守る
    var STAGE_DEFAULT = "_inprogress";
    // 検索窓（2026-11-12 石原さん）。語を入れたら、ステージを選んでいなければ全部の案件から探す
    var word = (q.get("q") || "").trim();
    var stageQ = q.get("stage") || (word ? "_all" : STAGE_DEFAULT);
    qs.push("stage=" + encodeURIComponent(stageQ));
    ["q", "flow", "owner", "launch_month", "source_of_truth"].forEach(function (k) {
      if (q.get(k)) qs.push(k + "=" + encodeURIComponent(q.get(k)));
    });
    api("/api/projects?" + qs.join("&")).then(function (d) {
      var b = clear();

      // 絞り込み
      var f = el("form", { "class": "np-filters", id: "np-pfilter" });
      function sel(name, label, opts, cur) {
        var s = el("select", { name: name, "aria-label": label });
        s.appendChild(el("option", { value: "", text: label + "（すべて）" }));
        opts.forEach(function (o) {
          var v = typeof o === "string" ? o : o.code;
          var t = typeof o === "string" ? o : o.label;
          var op = el("option", { value: v, text: t });
          if (cur === v) op.setAttribute("selected", "selected");
          s.appendChild(op);
        });
        return s;
      }
      var ss = sel("stage", "ステージ", [{ code: "開発中", label: "開発中" }, { code: "_active", label: "未発売の案件（保留・中止も含む全部）" },
        { code: "_launched", label: "発売済み（発売済・追跡中・評価完了）" }, { code: "_all", label: "すべての案件" }]
        .concat(d.filters.stage.filter(function (s) { return (s.code || s) !== "開発中"; })), stageQ === STAGE_DEFAULT ? "" : stageQ);
      ss.firstChild.textContent = word ? "すべての案件（検索のとき）" : "進行中（既定）";
      if (word && !q.get("stage")) ss.value = "";
      f.appendChild(el("input", { type: "search", name: "q", value: word, placeholder: "案件名・ID で探す", "aria-label": "案件を探す（案件名・ID）", maxlength: "60" }));
      f.appendChild(ss);
      f.appendChild(sel("flow", "フロー", d.filters.flow, q.get("flow")));
      f.appendChild(sel("owner", "担当", d.filters.owner, q.get("owner")));
      f.appendChild(sel("launch_month", "発売月", d.filters.launch_month, q.get("launch_month")));
      f.appendChild(el("button", { type: "submit", text: "絞り込む" }));
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var p = [];
        Array.prototype.forEach.call(f.elements, function (x) {
          if (x.name && x.value) p.push(x.name + "=" + encodeURIComponent(x.value));
        });
        location.hash = "#/projects" + (p.length ? "?" + p.join("&") : "");
      });
      b.appendChild(f);

      if (word) b.appendChild(el("p", { "class": "np-sub", text: "「" + word + "」を含む案件を出しています（" + (q.get("stage") ? "選んだステージの中" : "すべてのステージ") + "）。" }));
      else if (stageQ === STAGE_DEFAULT) b.appendChild(el("p", { "class": "np-sub", text: "進行中の案件（評価済・候補・年間プラン採択・コンセプト承認・開発中・生産確定）を出しています。起票・保留・中止・発売済みは出していません。「ステージ」で「開発中」「未発売の案件」「発売済み」「すべての案件」などを選べます。" }));
      else if (stageQ === "_active") b.appendChild(el("p", { "class": "np-sub", text: "発売済みの案件は出していません（保留なども含めた未発売の案件）。" }));
      if (!d.rows.length && stageQ !== STAGE_DEFAULT) {
        b.appendChild(el("p", { "class": "np-note", text: "この条件の案件はありません。" }));
      } else if (!d.rows.length) {
        b.appendChild(el("p", { "class": "np-note",
          text: "案件がまだありません。" }));
        b.appendChild(el("p", { "class": "np-note", text: "本来は年間プランの枠から「案件にする」で起こします（発売の2か月前のタスク設定期限が出ます）。"
          + "枠に無いものは、下のフォームから直接起こせます。" }));
        b.appendChild(btnRow([navBtn("#/plan", "年間プランを開く")]));
      } else {
        // 入力済みの数（2026-10-09 点検 §6 案件一覧）。全行が空の列は表から外し「未入力」の1列にまとめる
        var N = d.rows.length;
        var OPT = [
          { key: "発売予定日", has: function (r) { return !!r.launch_date; }, td: function (r) { return el("td", { "class": "np-nowrap", text: dash(r.launch_date) }); } },
          { key: "分類", has: function (r) { return r.product && r.product.indexOf("未設定") < 0; }, td: function (r) { return el("td", { text: r.product }); } },
          { key: "開発タイプ", has: function (r) { return !!r.flow_type; }, td: function (r) { return el("td", { text: r.flow_label }); } },
          { key: "工数ポイント", has: function (r) { return r.effort_point !== null; }, td: function (r) { return el("td", { "class": "np-num", text: r.effort_point === null ? "未確定" : String(r.effort_point) }); } },
          { key: "担当", has: function (r) { return !!r.owner; }, td: function (r) { return el("td", { text: dash(r.owner) }); } }];
        OPT.forEach(function (o) { o.n = d.rows.filter(o.has).length; });
        b.appendChild(chartCard("入力済みの項目（" + N + " 件のうち）", hbars(OPT.map(function (o) {
          return { label: o.key, value: o.n, valueText: o.n + " / " + N };
        }), { max: N, label: "項目ごとの入力済みの件数" }), { sub: "空のままだと、発売の見通し・タスクの目安・工数の見積もりが出ません。" }));
        var shown = OPT.filter(function (o) { return o.n > 0; }), hidden = OPT.filter(function (o) { return o.n === 0; });
        var head = ["案件（社内呼称）", "ステージ", "ゲート"].concat(shown.map(function (o) { return o.key; }))
          .concat(hidden.length ? ["未入力"] : []).concat(["売上計上", "欠けているもの", "正本"]);
        b.appendChild(table(head, d.rows.map(function (r) {
          return el("tr", null, [
            el("td", { "class": "np-name" }, [el("a", { href: "#/projects/" + r.id, text: r.name })]),
            el("td", { "class": "np-nowrap", text: r.stage }),
            el("td", null, [gateStrip(r.gates)])]
            .concat(shown.map(function (o) { return o.td(r); }))
            .concat(hidden.length ? [el("td", { "class": "np-sub", text: hidden.map(function (o) { return o.key; }).join("・") })] : [])
            .concat([el("td", { text: r.revenue }),
              el("td", { "class": "np-num" }, [el("a", { href: "#/projects/" + r.id, text: String(r.missing_n) + " 件" })]),
              // R-2。**移行期間の正本を列で出す**
              el("td", { text: sotLabel(r) })]));
        })));
        b.appendChild(el("p", { "class": "np-sub", text: "ゲートの記号: ● 通過 ／ ◐ 待ち ／ ◼ 差戻・保留・中止 ／ ○ 未 ／ / 対象外。語は次のゲートだけを書いています。" }));
      }
      d.notes.forEach(function (n) { b.appendChild(el("p", { "class": "np-note", text: n })); });
      // 入口は一覧の上に（点検 M-12・M-5: 「案件を起こす」が長い一覧のいちばん下、ゲート盤へのボタンが無かった）
      var npf = newProjectForm(d.filters.flow);
      b.insertBefore(npf, topOf(b));
      b.insertBefore(el("p", { "class": "np-sub", text: "新しい案件は、ふつうは年間プランの枠の「案件にする」から起こします。枠に無い案件だけ、ここから起こします。" }), npf);
    }).catch(fail);
  }

  function newProjectForm(flows) {
    var box = el("details", { "class": "np-card" });
    box.appendChild(el("summary", { text: "案件を起こす（年間プランの枠に無い案件）" }));
    var f = el("form", { "class": "np-filters" });
    function inp(name, ph) { return el("input", { name: name, placeholder: ph, "aria-label": ph }); }
    f.appendChild(inp("internal_name", "社内呼称（商品名ではありません）"));
    var s = el("select", { name: "flow_type", "aria-label": "開発タイプ" });
    s.appendChild(el("option", { value: "", text: "開発タイプ" }));
    flows.forEach(function (o) {
      s.appendChild(el("option", { value: o.code,
        text: o.label + (o.effort_point === null ? "（工数ポイント未確定）" : "") }));
    });
    f.appendChild(s);
    f.appendChild(el("label", null, [txt("発売予定日 "), el("input", { name: "launch_date", type: "date", "aria-label": "発売予定日" })]));
    f.appendChild(inp("occasion", "機会（なぜその日か）"));
    f.appendChild(inp("cat1", "分類1")); f.appendChild(inp("cat2", "分類2"));
    f.appendChild(inp("size", "サイズ"));
    f.appendChild(el("label", null, [txt("担当 "), userSelect("owner", "")]));
    f.appendChild(el("button", { type: "submit", text: "起こす" }));
    var msg = el("p", { "class": "np-note" });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      Array.prototype.forEach.call(f.elements, function (x) { if (x.name) o[x.name] = x.value; });
      post("/api/projects", o).then(function (r) {
        if (!r.template_defined) {
          msg.textContent = "起こしました。この開発タイプには標準タスクがありません"
            + "（178行の種データに1行もありません）。タスク一覧は空のままです。";
          setTimeout(function () { location.hash = "#/projects/" + r.id; }, 1500);
        } else {
          location.hash = "#/projects/" + r.id;
        }
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  // ══════════════════════════════════════════════════════
  // 案件カルテ（画面設計 3-8・重点1）
  // **17枚をタブにしない。**タブにすると、開いていないタブの不備が見えなくなる。
  // **B「いま欠けているもの」を最上段に置くのがこの画面の設計そのもの。**
  // ══════════════════════════════════════════════════════
  /** 履歴にメモを足す（点検 L-13: 準備シートの「商品改訂履歴」のように、発売後の改訂などを人が書く欄が無かった） */
  function memoForm(pid) {
    var f = el("form", { "class": "np-field" });
    var ta = el("textarea", { name: "body", rows: "2", "aria-label": "履歴に残すメモ", placeholder: "例 2026-11-20 台座の色を黒に変更（仕入先の都合）" });
    var st = el("span", { "class": "np-status", role: "status" });
    f.appendChild(el("label", { text: "履歴にメモを足す（商品の改訂・決めたことなど）" }));
    f.appendChild(ta);
    f.appendChild(el("p", null, [el("button", { type: "submit", text: "足す" }), txt(" "), st]));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!ta.value.trim()) { st.textContent = "メモを書いてください"; return; }
      post("/api/projects/" + encodeURIComponent(pid) + "/memo", { body: ta.value }).then(function () { go(); })
        .catch(function (e) { st.className = "np-err"; st.textContent = "できませんでした: " + e.message; });
    });
    return f;
  }
  /** 企画スプシから取り込む（FR-332 段階2・ADR-169）。毎朝も写す（発売済まで）。
   *  12/15 から企画スプシが正: スプシに記載がある欄はカルテで直していても上書きし、以前のカルテの値を開いて見られる（FR-349・ADR-176） */
  function planSheetSync(pid, h) {
    var w = el("div", { "class": "np-sub" });
    var r = h.plan_sheet_run;
    function said(x) {
      if (!x) return "まだ取り込んでいません（毎朝、発売済になるまで自動で取り込みます）";
      var t = "最後に取り込んだ: " + x.ran_at + "（" + (x.ran_by === "daily" ? "毎朝" : x.ran_by) + "）";
      if (!x.ok) return t + "。読めませんでした: " + (x.message || "");
      t += "。写した " + (x.written.length ? x.written.join("・") : "なし");
      if ((x.replaced || []).length) t += "（うちカルテで直してあった欄: " + x.replaced.join("・") + "）";
      return t;
    }
    var st = el("span", { role: "status", text: said(r) });
    w.appendChild(st);
    (r && r.notes || []).forEach(function (n) { w.appendChild(el("div", { "class": "np-warn", text: n })); });
    // カルテで直してあって写さなかった欄 = スプシと違う欄（石原さん 12/3）。スプシの値を開いて見られる
    var df = (r && r.ok && r.differs) || [];
    if (df.length) {
      var box = el("div", { "class": "np-warn" }, [txt("スプシと違う欄があります（開発タイプは空のときだけ写すので、上書きしていません）: " + df.map(function (d) { return d.field; }).join("・"))]);
      df.forEach(function (d) {
        if (!d.sheet) return;
        box.appendChild(el("details", null, [el("summary", { text: d.field + " のスプシの内容を見る" }),
          el("pre", { "class": "np-pre", text: d.sheet })]));
      });
      w.appendChild(box);
    }
    // 上書きする前のカルテの値（石原さん 12/15 の ③）。欄ごとに開いて見る
    var pv = (r && r.previous) || [];
    if (pv.length) {
      var pb = el("details", null, [el("summary", { text: "スプシで上書きする前のカルテの値（" + pv.length + " 件）" })]);
      pv.forEach(function (v) {
        pb.appendChild(el("details", null, [el("summary", { text: v.field + "（" + v.replaced_at.slice(0, 16) + " に上書き"
            + (v.written_by ? "・書いた人 " + v.written_by : "") + "）" }),
          el("pre", { "class": "np-pre", text: v.body })]));
      });
      w.appendChild(pb);
    }
    if (h.editable) {
      var bt = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "スプシから取り込む" });
      bt.addEventListener("click", function () {
        bt.setAttribute("disabled", "disabled"); st.textContent = "取り込み中…";
        post("/api/projects/" + encodeURIComponent(pid) + "/plan-sheet-sync", {}).then(function (x) {
          if (!x.ok) { st.textContent = "読めませんでした: " + (x.message || ""); bt.removeAttribute("disabled"); return; }
          go();
        }).catch(function (e) { st.textContent = "できませんでした: " + e.message; bt.removeAttribute("disabled"); });
      });
      w.appendChild(txt(" ")); w.appendChild(bt);
    }
    return w;
  }

  /** カルテの頭の欄を直す（点検 H-3）。空の欄を埋めるだけなら理由は要らない。発売予定日は下の別の欄 */
  function headerEdit(pid, h, meta) {
    var w = el("div");
    var open = el("button", { type: "button", "class": "np-btn", text: "頭の欄を直す（社内呼称・開発タイプ・分類・担当・概要・企画スプシなど）" });
    var f = el("form", { "class": "np-field", hidden: "hidden" });
    function inp(name, label, size, val, extra) {
      var i = el("input", Object.assign({ name: name, size: size, value: val === null || val === undefined ? "" : String(val) }, extra || {}));
      return el("label", null, [txt(label + " "), i]);
    }
    var ft = el("select", { name: "flow_type", "aria-label": "開発タイプ" });
    ft.appendChild(el("option", { value: "", text: "（未設定）" }));
    (meta.flow_types || []).forEach(function (o) { var op = el("option", { value: o.code, text: o.label }); if (o.code === h.flow_type) op.setAttribute("selected", "selected"); ft.appendChild(op); });
    f.appendChild(el("p", null, [inp("internal_name", "社内呼称", 28, h.internal_name), txt(" "), el("label", null, [txt("開発タイプ "), ft])]));
    f.appendChild(el("p", null, [inp("cat1", "分類1", 10, h.cat1), txt(" "), inp("cat2", "分類2", 10, h.cat2), txt(" "), inp("cat3", "分類3", 10, h.cat3), txt(" "), inp("size", "サイズ", 8, h.size)]));
    f.appendChild(el("p", null, [inp("area", "作成エリア", 12, h.area), txt(" "), el("label", null, [txt("担当 "), userSelect("owner", h.owner || "")]), txt(" "),
      inp("effort_point", "工数ポイント", 5, h.effort_point, { inputmode: "decimal", placeholder: "空なら開発タイプから" })]));
    f.appendChild(el("p", null, [inp("occasion", "機会（なぜその日か）", 40, h.occasion)]));
    // 概要・仕様（G0 の条件・FR-339）。年間プランから起こした案件は空のまま始まるので、ここで埋める
    f.appendChild(el("p", null, [el("label", null, [txt("概要・仕様 "), el("textarea", { name: "summary", rows: "3", cols: "60", "aria-label": "概要・仕様" }, [txt(h.summary || "")])])]));
    f.appendChild(el("p", null, [inp("plan_sheet_url", "企画スプシの URL", 48, h.plan_sheet_url,
      { type: "url", inputmode: "url", placeholder: "https://docs.google.com/spreadsheets/d/…" })]));
    f.appendChild(el("p", null, [inp("reason", "入っている値を変える理由", 40, "", { placeholder: "空の欄を埋めるだけなら不要" })]));
    f.appendChild(el("p", { "class": "np-sub", text: "開発タイプを変えても、いまのタスクは足しも消しもしません。発売予定日は下の「発売予定日」の欄で変えます（タスクの目安を計算し直すため）。" }));
    var st = el("span", { "class": "np-status", role: "status" });
    var cancel = el("button", { type: "button", text: "やめる" });
    f.appendChild(el("p", null, [el("button", { type: "submit", text: "保存する" }), txt(" "), cancel, txt(" "), st]));
    open.addEventListener("click", function () { f.hidden = false; open.hidden = true; });
    cancel.addEventListener("click", function () { f.hidden = true; open.hidden = false; });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {}, names = [];
      Array.prototype.forEach.call(f.elements, function (x) { if (x.name) { o[x.name] = x.value; if (x.name !== "reason") names.push(x.name); } });
      o._fields = names.join(",");                 // 空にした欄も「空にした」と伝える（フォーム形式では空の値が落ちる）
      st.className = "np-status"; st.textContent = "保存中…";
      post("/api/projects/" + encodeURIComponent(pid) + "/header", o).then(function (r) {
        if (!r.changed) { st.textContent = "変わったところはありません"; return; }
        go();
      }).catch(function (e) { st.className = "np-err"; st.textContent = "できませんでした: " + e.message; });
    });
    w.appendChild(btnRow([open])); w.appendChild(f);
    return w;
  }
  function viewProject(id) {
    loading();
    Promise.all([api("/api/projects/" + encodeURIComponent(id)), api("/api/meta")])
      .then(function (r) {
        var d = r[0], meta = r[1];
        var b = clear();
        var h = d.header;
        setTitle(h.name, "／ 案件 " + d.id);

        // A. ヘッダ（常時固定）。**商品名は出さない**（N-6-2）
        var head = el("div", { "class": "np-card", id: "np-sec-A" });     // 「A節へ」の飛び先
        head.appendChild(el("h2", { text: "A. " + h.name }));
        head.appendChild(table(["項目", "値"], [
          row("社内呼称", dash(h.internal_name)),
          row("分類・サイズ", h.product),
          row("開発タイプ", h.flow_label),
          row("機会（なぜその日か）", dash(h.occasion)),
          row("作成エリア", dash(h.area)),
          row("担当", dash(h.owner)),
          // 企画スプシ（FR-332 段階1）。URL は Google スプレッドシートの形だけをサーバーが受ける
          el("tr", null, [el("th", { text: "企画スプシ" }), el("td", null, [h.plan_sheet_url && /^https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(h.plan_sheet_url)
            ? el("a", { href: h.plan_sheet_url, target: "_blank", rel: "noopener noreferrer", text: "開く" }) : txt("—"),
            h.plan_sheet_url ? planSheetSync(d.id, h) : null])]),
          row("ステージ", h.stage),
          row("売上計上", h.revenue),
          h.effort_point === null ? el("tr", null, [el("th", { text: "工数ポイント" }), el("td", null, [tag("未確定", "neutral")])])
            : row("工数ポイント", String(h.effort_point)),
          row("正本（移行期間）", sotLabel(h))
        ]));
        if (h.effort_point === null && h.effort_point_note)
          head.appendChild(el("p", { "class": "np-warn", text: "工数ポイント: " + h.effort_point_note }));
        if (h.flow_note) head.appendChild(el("p", { "class": "np-warn", text: h.flow_note }));
        if (h.editable) head.appendChild(headerEdit(d.id, h, meta));
        head.insertBefore(gateStrip(d.gates, true), head.children[1] || null);
        // 発売予定日は見出しのすぐ下（2026-11-10 追加修正依頼書 4-3）。ここで変えて、そのまま日程の見込みへ
        head.insertBefore(launchBand(d), head.children[1] || null);
        if (h.editable) head.appendChild(stageControl(d, meta));
        if (h.editable) head.appendChild(revenueControl(d));
        b.appendChild(head);

        // B. いま欠けているもの（最上段）
        var miss = el("div", { "class": "np-card", id: "np-sec-B" });
        var ng = d.next_gate;
        miss.appendChild(el("h2", {
          text: "B. いま欠けているもの" + (ng ? "（" + ng.gate + " " + ng.name
            + " を通すのに " + d.missing.length + "件）" : "")
        }));
        if (!ng) {
          miss.appendChild(el("p", { "class": "np-note", text: "判定待ちのゲートはありません。" }));
        } else if (!d.missing.length) {
          miss.appendChild(el("p", { "class": "np-note", text: "欠けているものはありません。" }));
        } else {
          miss.appendChild(el("p", null, [tag("あと " + d.missing.length + " 件で " + ng.gate + " を通せます", "alert", "！")]));
          var ul = el("ul", { "class": "np-miss np-miss-stop" });
          d.missing.forEach(function (m) {
            var li = el("li", null, [
              m.label + " — " + m.why + " ",
              secBtn("np-sec-" + m.goto, m.goto + "節へ")
            ]);
            if (m.stage) li.appendChild(el("span", { "class": "np-stage",
              text: "（いまは人が確認した記録で判定します）" }));
            // 自動で判定できなかった項目（auto:）も、人が確かめて記録すれば埋まる（12-15 石原さん・ADR-177）
            if ((m.check === "manual" || /^auto:/.test(m.check)) && h.editable) li.appendChild(checkForm(d.id, m));
            if (m.hint) li.appendChild(el("p", { "class": "np-sub", text: m.hint }));
            ul.appendChild(li);
          });
          miss.appendChild(ul);
          var last = ng.review;
          if (last) miss.appendChild(el("p", { "class": "np-note",
            text: last.result + " " + (last.approved_at || "") + " " +
                  (last.approved_by || "") + "「" + (last.comment || "") + "」" }));
        }
        // 判定の欄は G 節（点検 M-5: 「履歴」という名前のたたんだ節の中にあり、判定する人が見つけにくかった）
        if (ng) miss.appendChild(btnRow([secBtn("np-sec-G", ng.gate + " " + ng.name + " を判定する（G節へ）")]));
        b.appendChild(miss);

        [["lp", "LP依頼書の下書き", "np-sec-F", "F節へ"], ["competitor", "競合調査の下書き", "np-sec-C", "C節へ"],
         ["concept", "コンセプトまとめの下書き", "np-sec-C", "C節へ"], ["diff", "差別化の下書き", "np-sec-C", "C節へ"],
         ["share", "部内共有文の下書き", "np-sec-C", "C節へ"], ["quality", "「品質について」の下書き", "np-sec-E", "E節へ"],
         ["price", "販売価格の案", "np-sec-D", "D節へ"], ["goal", "年間目標の案", "np-sec-D", "D節へ"],
         ["testorder", "テスト注文の手順の下書き", "np-sec-F", "F節へ"]].forEach(function (k) {
          if (((d.ai_drafts || {})[k[0]] || []).some(function (p) { return p.state === "提案"; }))
            miss.appendChild(el("p", { "class": "np-warn" }, [txt("AI が出した" + k[1] + "が、確かめるのを待っています。 "), secBtn(k[2], k[3])]));
        });
        if ((d.ai_web || []).some(function (p) { return p.state === "提案"; }))
          miss.appendChild(el("p", { "class": "np-warn" }, [txt("AI がウェブで探した競合の候補が、選ぶのを待っています。 "), secBtn("np-sec-C", "C節へ")]));
        if ((d.ai_names || []).some(function (p) { return p.state === "提案"; })) {
          miss.appendChild(el("p", { "class": "np-warn" }, [txt("AI が出した商品名の案が、選ぶのを待っています。 "),
            secBtn("np-sec-F", "F節へ")]));
        }

        // 止めずに知らせる（FR-101）。**通過は止めない**が、判定する人の目に入る場所に置く
        (d.warnings || []).forEach(function (w) {
          miss.appendChild(el("p", { "class": "np-warn" }, [txt(w.text + " "),
            secBtn("np-sec-" + w.goto, "原価・調達へ")]));
        });

        // C〜F の節
        d.sections.forEach(function (s) {
          var c = el("div", { "class": "np-card", id: "np-sec-" + s.key, "data-filled": String(s.filled), "data-total": String(s.total) });
          c.appendChild(el("h2", {
            text: s.key + ". " + s.title + " — " + s.asks
          }));
          // **パーセントにしない。**「71%」では何が足りないか分からない
          c.appendChild(el("p", { "class": "np-sub",
            text: s.progress + (s.gate_pending ? "　｜　" + s.gate_pending : "") }));
          s.fields.forEach(function (fd) {
            c.appendChild(fieldForm(d.id, fd, h.editable));
            if (fd.key === "F.name") c.appendChild(namePanel(d, meta));      // 商品名の案出し（ADR-082）
            if (fd.key === "F.lp") c.appendChild(draftPanel(d, meta, "lp"));          // LP依頼書の下書き（ADR-087）
            if (fd.key === "C.concept") { c.appendChild(draftPanel(d, meta, "concept")); c.appendChild(draftPanel(d, meta, "share")); }
            if (fd.key === "C.diff") c.appendChild(draftPanel(d, meta, "diff"));
            if (fd.key === "E.quality") c.appendChild(draftPanel(d, meta, "quality"));
            if (fd.key === "D.price") c.appendChild(draftPanel(d, meta, "price"));       // 価格・目標の案（ADR-090）
            if (fd.key === "D.goal") c.appendChild(draftPanel(d, meta, "goal"));
            if (fd.key === "C.competitor") c.appendChild(draftPanel(d, meta, "competitor"));
            if (fd.key === "F.testorder") c.appendChild(draftPanel(d, meta, "testorder"));   // テスト注文の手順（ADR-098）
            if (fd.key === "C.competitor") c.appendChild(webCompetitorPanel(d, meta));   // ウェブで競合を探す（ADR-088）
          });
          b.appendChild(c);
        });

        // WEBチームへ渡す（段階 W・ADR-143）。別の画面で、①〜⑨・ページの材料・版・やり取り
        var wp = el("div", { "class": "np-card", id: "np-sec-web" });
        wp.appendChild(el("h2", { text: "WEBチームへ渡す" }));
        wp.appendChild(el("p", { "class": "np-sub", text: "コンセプトとページの材料を1枚にして、WEBチーム（Webマーケ）へ渡します。渡すと版が固まり、WEBチームは同じ画面で質問・修正の希望を書けます。" }));
        wp.appendChild(btnRow([navBtn("#/projects/" + encodeURIComponent(d.id) + "/web", "WEBチームへ渡す画面を開く")]));
        b.appendChild(wp);

        // LP依頼書（FR-118）。カルテの項目から作る。12-15 から WEB チームへ依頼を出せる（ADR-179）
        var lp = el("div", { "class": "np-card", id: "np-sec-lpreq" });
        lp.appendChild(el("h2", { text: "LP依頼書" }));
        var lpb = el("button", { type: "button", text: "カルテから LP依頼書を作る" });
        lp.appendChild(el("p", null, [lpb, el("span", { "class": "np-sub", text: "　文面と、企画スプシの【LP依頼用】商品内容・ワイヤーフレームのリンクを確かめてから、WEB チームへ依頼を出せます。" })]));
        var lpPast = el("div");
        lp.appendChild(lpPast);
        function lpLink(label, url) {
          return el("li", null, [txt(label + ": "), url && /^https?:\/\//i.test(url)
            ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: url }) : txt("（未記入）")]);
        }
        function lpRequests(rs) {
          while (lpPast.firstChild) lpPast.removeChild(lpPast.firstChild);
          if (!rs || !rs.length) return;
          lpPast.appendChild(el("h3", { text: "出した LP 依頼（" + rs.length + " 件）" }));
          rs.forEach(function (q) {
            lpPast.appendChild(el("p", { "class": "np-sub", text: q.requested_at.slice(0, 16) + "　" + q.requested_by + " が依頼"
              + "　宛先 " + q.recipients.join("・") + (q.done.length ? "（完了: " + q.done.join("・") + "）" : "") }));
            lpPast.appendChild(el("ul", null, [lpLink("企画スプシの【LP依頼用】商品内容", q.sheet_link), lpLink("ワイヤーフレーム", q.wireframe_url)]));
            lpPast.appendChild(el("details", null, [el("summary", { text: "依頼したときの LP依頼書を見る" }), el("pre", { "class": "np-pre", text: q.body || "" })]));
          });
        }
        lpRequests(d.lp_requests);
        lpb.addEventListener("click", function () {
          api("/api/projects/" + encodeURIComponent(d.id) + "/lp-request").then(function (r) {
            while (lp.childNodes.length > 3) lp.removeChild(lp.lastChild);
            lpRequests(r.requests);
            lp.appendChild(el("ul", null, [lpLink("企画スプシの【LP依頼用】商品内容", r.sheet_link), lpLink("ワイヤーフレーム（F節）", r.wireframe_url)]));
            if (h.editable && r.recipients.length) {
              var sb = el("button", { type: "button", "class": "np-btn", text: "WEB チーム（" + r.recipients.map(function (x) { return x.name; }).join("・") + "）へ依頼を出す" });
              var ss = el("span", { role: "status" });
              sb.addEventListener("click", function () {
                var warn = r.missing.length ? "\n埋まっていない項目が " + r.missing.length + " 件あります。" : "";
                if (!window.confirm(r.recipients.map(function (x) { return x.name; }).join("・") + " さんに LP 依頼のタスクを出します（期限は3営業日後）。" + warn + "\nよろしいですか？")) return;
                sb.setAttribute("disabled", "disabled"); ss.textContent = "出しています…";
                post("/api/projects/" + encodeURIComponent(d.id) + "/lp-request-send", {}).then(function (x) {
                  ss.textContent = x.to.join("・") + " さんに依頼を出しました（期限 " + x.due_on + "）。";
                  api("/api/projects/" + encodeURIComponent(d.id) + "/lp-request").then(function (r2) { lpRequests(r2.requests); });
                }).catch(function (e) { ss.textContent = "出せませんでした: " + e.message; sb.removeAttribute("disabled"); });
              });
              lp.appendChild(el("p", null, [sb, txt(" "), ss]));
            }
            if (r.missing.length) lp.appendChild(el("p", { "class": "np-warn", text: "埋まっていない項目が " + r.missing.length + " 件あります（依頼書には「未記入」と出ます）: " + r.missing.join("、") }));
            var ta = el("textarea", { rows: "20", readonly: "readonly", "aria-label": "LP依頼書" });
            ta.value = r.text;
            lp.appendChild(ta);
            var cp = el("button", { type: "button", text: "写す" });
            cp.addEventListener("click", function () {
              ta.select();
              if (navigator.clipboard) navigator.clipboard.writeText(r.text).then(function () { cp.textContent = "写しました"; });
            });
            lp.appendChild(el("p", null, [cp]));
          }).catch(function (e) { lp.appendChild(el("p", { "class": "np-err", text: e.message })); });
        });
        b.appendChild(lp);

        // 4モールの出品依頼（FR-119・ADR-075）。カルテから作る。**送らない**（人が見て渡す）
        var mr = el("div", { "class": "np-card", id: "np-sec-mallreq" });
        mr.appendChild(el("h2", { text: "モールの出品依頼" }));
        mr.appendChild(el("p", { "class": "np-sub", text: "楽天市場・Amazon・Yahoo!ショッピング・ギフトモールに出品するための依頼文を、カルテの項目から作ります。送りません。文字数の上限などは、登録の前に各モールの最新の規定で確かめてください。" }));
        var mrb = el("button", { type: "button", "class": "np-btn", text: "カルテから出品依頼を作る" });
        var mrOut = el("div");
        mrb.addEventListener("click", function () {
          mrOut.textContent = "";
          api("/api/projects/" + encodeURIComponent(d.id) + "/mall-request").then(function (r) {
            if (r.missing.length) mrOut.appendChild(el("p", { "class": "np-warn", text: "カルテで埋まっていない項目: " + r.missing.join("、") }));
            r.malls.forEach(function (m) {
              var det = el("details", { "class": "np-more" });
              det.appendChild(el("summary", { text: m.label + (m.store_codes.length ? "（店の商品番号 " + m.store_codes.join("、") + "）" : "") }));
              var ta = el("textarea", { rows: "16", readonly: "readonly", "aria-label": m.label + " の出品依頼" });
              ta.value = m.text;
              var cp = el("button", { type: "button", text: "写す" });
              cp.addEventListener("click", function () {
                ta.select();
                (navigator.clipboard ? navigator.clipboard.writeText(m.text) : Promise.reject()).then(function () { cp.textContent = "写しました"; })
                  .catch(function () { cp.textContent = "選んであります。⌘C / Ctrl+C で写してください"; });
              });
              det.appendChild(el("div", { "class": "np-field" }, [ta]));
              det.appendChild(el("p", null, [cp]));
              mrOut.appendChild(det);
            });
          }).catch(function (e) { mrOut.appendChild(el("p", { "class": "np-err", text: e.message })); });
        });
        mr.appendChild(el("p", { "class": "np-btnrow" }, [mrb]));
        mr.appendChild(mrOut);
        b.appendChild(mr);

        // 競合調査（FR-141〜143）。**出典と確認日が必須**。カルテ C の自由記述はメモとして残す
        var cm = el("div", { "class": "np-card", id: "np-sec-competitor" });
        cm.appendChild(el("h2", { text: "競合調査" }));
        cm.appendChild(el("p", { "class": "np-note", text: "読み込んでいます。" }));
        b.appendChild(cm);
        competitorPanel(d.id, cm);

        // バリエーション展開（F-4-5）。**40本の複製を作らない**
        var v = el("div", { "class": "np-card", id: "np-sec-variant" });
        v.appendChild(el("h2", { text: "バリエーション展開" }));
        v.appendChild(el("p", { "class": "np-sub", text: "本体モデル（機種など）ごとに1行。案件を複製しません。CIP への登録はバリエーションごとに行います。" }));
        if (!d.variants.length) v.appendChild(el("p", { "class": "np-note", text: "ありません。" }));
        else v.appendChild(table(["本体モデル", "仕様", "対応状況", "発売日", "CIP 商品コード", ""],
          d.variants.map(function (x) {
            var st = el("td", { text: x.state }), act = el("td");
            if (h.editable) {
              var sel = el("select", { "aria-label": "対応状況" });
              d.variant_states.forEach(function (k) { sel.appendChild(el("option", { value: k, text: k })); });
              sel.value = x.state;
              sel.addEventListener("change", function () {
                post("/api/projects/" + d.id + "/variant", { id: x.id, label: x.label, spec: x.spec || "", state: sel.value, launch_date: x.launch_date || "" })
                  .then(function () { go(); }).catch(function (e) { alert(e.message); });
              });
              st = el("td", null, [sel]);
              if (!x.product_code) {
                var del = el("button", { type: "button", text: "消す" });
                del.addEventListener("click", function () {
                  if (!window.confirm("「" + x.label + "」を消します。よろしいですか")) return;
                  post("/api/projects/" + d.id + "/variant-delete", { id: x.id }).then(function () { go(); })
                    .catch(function (e) { alert(e.message); });
                });
                act.appendChild(del);
              }
            }
            return el("tr", null, [el("td", { text: x.label }), el("td", { text: dash(x.spec) }), st,
              el("td", { text: dash(x.launch_date) }), el("td", { text: dash(x.product_code) }), act]);
          })));
        if (h.editable) {
          var vf = el("form", { "class": "np-inline" });
          var vl = el("input", { name: "label", size: "16", "aria-label": "本体モデル" });
          var vs = el("input", { name: "spec", size: "20", "aria-label": "仕様" });
          var vd = el("input", { name: "launch_date", type: "date", "aria-label": "発売日" });
          [txt("足す：本体モデル "), vl, txt(" 仕様 "), vs, txt(" 発売日 "), vd, txt(" "), el("button", { type: "submit", text: "足す" })]
            .forEach(function (x2) { vf.appendChild(x2); });
          vf.addEventListener("submit", function (ev) {
            ev.preventDefault();
            post("/api/projects/" + d.id + "/variant", { label: vl.value, spec: vs.value, launch_date: vd.value })
              .then(function () { go(); }).catch(function (e) { vf.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
          });
          v.appendChild(vf);
        }
        b.appendChild(v);

        // 対応確認（FR-102）。**ひな形は商品開発部が作る**（項目の中身は発明しない）
        var cp = el("div", { "class": "np-card", id: "np-sec-compat" });
        cp.appendChild(el("h2", { text: "対応確認" }));
        b.appendChild(cp);
        compatPanel(d.id, cp, h.editable);

        // 年間目標（FR-109/110・FR-106）。**自由入力にしない**（3方式と根拠が必須）
        var tg = el("div", { "class": "np-card", id: "np-sec-target" });
        tg.appendChild(el("h2", { text: "年間目標" }));
        b.appendChild(tg);
        targetPanel(d.id, tg, h.editable);

        // 発売後の売上（FR-183）。seisan に登録したコード → 店の商品番号 → 売上フィード
        var ps = el("div", { "class": "np-card", id: "np-sec-sales" });
        ps.appendChild(el("h2", { text: "発売後の売上" }));
        b.appendChild(ps);
        api("/api/projects/" + encodeURIComponent(d.id) + "/sales").then(function (r) {
          if (r.why) { ps.appendChild(el("p", { "class": "np-note", text: r.why })); return; }
          ps.appendChild(el("p", { "class": "np-sub", text: "共通商品コード " + r.codes.join("、") + "／発売日 " + r.launch_date
            + "／金額は" + r.tax + "の商品代（取消・返金を除く）。" + r.amazon }));
          ps.appendChild(table(["サイト", "店の商品番号", "発売から" + r.checkpoints[0] + "日", "発売から" + r.checkpoints[1] + "日", "発売からの合計", "数量"],
            r.sites.map(function (x) {
              function cp(c) { return c.revenue === null ? "—" : yen(c.revenue) + (c.reached ? "" : "（途中）"); }
              return el("tr", null, [el("td", { text: x.label }),
                el("td", { text: x.store_codes.length ? x.store_codes.join("、") : "紐付けなし" }),
                el("td", { "class": "np-num", text: cp(x.checkpoints[0]) }), el("td", { "class": "np-num", text: cp(x.checkpoints[1]) }),
                el("td", { "class": "np-num", text: x.total === null ? "—" : yen(x.total) }),
                el("td", { "class": "np-num", text: x.qty === null ? "—" : Math.round(x.qty).toLocaleString("ja-JP") })]);
            })));
          if (r.shared.length) ps.appendChild(el("p", { "class": "np-warn",
            text: "ほかの商品と共有している店の商品番号は数えていません（按分しないため）: " + r.shared.join("、") }));
        }).catch(function (e) { ps.appendChild(el("p", { "class": "np-err", text: e.message })); });

        // 原価・調達（第3段・ADR-047）。**マスタは持たない。**候補と試算だけ
        var cv = el("div", { "class": "np-card", id: "np-sec-cost" });
        cv.appendChild(el("h2", { text: "原価・調達" }));
        cv.appendChild(el("p", { "class": "np-note", text: "読み込んでいます。" }));
        b.appendChild(cv);
        costPanel(d.id, cv);

        // seisan への登録（第3段・FR-103）。**別に読む**（seisan が落ちていても案件は見える）
        var sv = el("div", { "class": "np-card", id: "np-sec-seisan" });
        sv.appendChild(el("h2", { text: "CIP への登録" }));
        sv.appendChild(el("p", { "class": "np-note", text: "読み込んでいます。" }));
        b.appendChild(sv);
        seisanPanel(d.id, sv);

        // タスク
        var tv = el("div", { "class": "np-card", id: "np-sec-tasks" });
        tv.appendChild(el("h2", { text: "タスク（" + d.tasks.length + "件）" }));
        if (!d.header.flow_type) {
          // 進捗管理シートから移した案件は開発タイプが空（2026-10-18 通しの点検。⑦の注意が 20 件に誤って出ていた）
          tv.appendChild(el("p", { "class": "np-note",
            text: "開発タイプが未設定です（進捗管理シートから移した案件）。タスクはシートから写したもので、標準タスクのひな形とは別です。" }));
        } else if (!d.template_defined) {
          tv.appendChild(el("p", { "class": "np-warn",
            text: "標準タスク未定義。この開発タイプ（ページリニューアル）には標準タスクが"
              + "存在しません。178行の種データに1行もなく、発明もしていません。"
              + "そのため、案件を作ってもタスク一覧は空になります。"
              + "定義は商品開発部の未着手事項です。" }));
        }
        if (!d.tasks.length) {
          tv.appendChild(el("p", { "class": "np-note", text: "タスクはありません。" }));
        } else {
          tv.appendChild(schedulePanel(d));
          if (h.editable) {             // 発売予定日に合わせて日程を計算し直す（FR-225）。開いたときに計算する
            var rsd = el("details", { "class": "np-card np-fold-plain" }, [el("summary", { text: "発売予定日に合わせて、開始日・期限を計算し直す" })]);
            var rsb = el("div"), rsDone = false;
            rsd.appendChild(rsb);
            rsd.addEventListener("toggle", function () { if (rsd.open && !rsDone) { rsDone = true; reschedulePanel(d.id, rsb, { from: h.launch_date }); } });
            tv.appendChild(rsd);
          }
          // 期間の帯。期限が入っていれば塗り、目安だけなら白抜きの点線。**完了日が今日より後の行は描かない**（移行時の年の推定の疑い）
          // 並びはタスク表の「期限順」と同じ（2026-11-27 石原さんの修正依頼 ②・FR-337）。番号順では帯が前後に飛んで読めなかった
          var tl = sortTasks(d.tasks, "due").map(function (t) {
            var sus = t.status === "完了" && t.done_at && t.done_at.slice(0, 10) > d.today;
            var st = t.start_on || t.due_on, en = t.due_on;
            var plan = false;
            if (!en && t.plan_due) { st = t.plan_start; en = t.plan_due; plan = true; }
            return { label: t.seq + " " + t.title, start: sus ? null : st, end: sus ? null : en, plan: plan,
              done: t.status === "完了", why: sus ? "完了日に疑い" : (t.status === "対象外" ? "対象外" : "日付なし") };
          });
          if (tl.some(function (x) { return x.start && x.end; })) {
            tv.appendChild(chartCard("タスクの期間（塗り＝期限・白抜きの点線＝目安・灰色＝完了）", timeline(tl, { today: d.today,
              title: "タスクの期間" }), { note: "縦の破線が今日です。" }));
          }
          var picks = {};                // まとめてずらす行（追補依頼書 8-3）
          var shiftBox = h.editable ? shiftPanel(d, picks) : null;
          // 並び（FR-333・ADR-158）。既定は期限順、番号順にも切り替えられる。**番号は変えない**（まとめてずらす・○番の次に足す、は番号で決める）
          var taskOrder = "due";
          try { if (window.localStorage.getItem("np.taskOrder") === "seq") taskOrder = "seq"; } catch (e) { /* 保存できなくても期限順で出す */ }
          var orderBar = el("div", { "class": "np-choice", role: "group", "aria-label": "タスクの並び" });
          var tableWrap = el("div", { "class": "np-tablewrap" });
          tv.appendChild(orderBar);
          tv.appendChild(tableWrap);
          function drawTasks() {
            orderBar.textContent = "";
            orderBar.appendChild(el("span", { "class": "np-sub", text: "並び: " }));
            [["due", "期限順"], ["seq", "番号順"]].forEach(function (o) {
              var bt = el("button", { type: "button", "aria-pressed": taskOrder === o[0] ? "true" : "false", text: o[1] });
              bt.addEventListener("click", function () {
                taskOrder = o[0];
                try { window.localStorage.setItem("np.taskOrder", taskOrder); } catch (e) { /* この画面だけで切り替える */ }
                drawTasks();
              });
              orderBar.appendChild(bt);
            });
            if (taskOrder === "due") orderBar.appendChild(el("span", { "class": "np-sub", text: "　期限の早い順。期限の無いタスクは目安の順、その後に予備時間" }));
            tableWrap.textContent = "";
            // 列の並び（2026-11-27 石原さんの修正依頼 ②・FR-337）: 「目安（開始〜期限）」は外し、あまり見ない
            // ロール・担当・標準h を右端へ。「直す」は タスク名のすぐ右に置き、開く欄は下の行に広げる（右端が切れていた）
            tableWrap.appendChild(table((h.editable ? ["選ぶ"] : []).concat(["#", "進捗", h.editable ? "開始・期限" : "期限", "タスク", "", "ロール", "担当", "標準h"]),
            sortTasks(d.tasks, taskOrder).map(function (t) {
              var pick = null;
              if (h.editable) {
                var cb = el("input", { type: "checkbox", "data-task-id": String(t.id), "aria-label": "ずらす行に選ぶ: " + t.seq + " " + t.title });
                if (t.status === "完了" || t.status === "対象外" || t.kind === "予備") cb.disabled = true;
                else if (picks[t.id]) { cb.checked = true; picks[t.id] = cb; }      // 並びを切り替えても選んだ行は残す
                cb.addEventListener("change", function () { if (cb.checked) picks[t.id] = cb; else delete picks[t.id]; shiftBox.refresh(); });
                pick = el("td", null, [cb]);
              }
              return el("tr", null, [
                pick,
                el("td", { "class": "np-num", text: String(t.seq) }),
                el("td", null, [h.editable ? statusForm(t, "task") : txt(t.status)]),
                h.editable ? dateEditCell("task", t, { lock: true })
                  : el("td", { "class": "np-nowrap" }, [txt(t.due_on ? t.due_on : "期限なし"), t.date_locked ? el("div", null, [tag("固定", "neutral")]) : null]),
                el("td", { text: t.title }),
                h.editable ? taskEditCell("task", t, meta, d.id) : el("td"),
                el("td", { text: dash(t.role_label) }),
                h.editable ? assigneeCell("task", t) : el("td", { text: dash(t.assignee) }),
                el("td", { "class": "np-num", text: t.hours === null ? "—" : String(t.hours) })
              ]);
            })));
          }
          drawTasks();
          if (shiftBox) tv.appendChild(shiftBox);
          if (h.editable) tv.appendChild(taskAddForm(d.id, meta, d.tasks));
          tv.appendChild(el("p", { "class": "np-note", text: "担当を入れると、期限のあるタスクが担当者のカレンダー（Calendar アプリ）のタスクに出ます（FR-121）。担当が無いタスクは送られません。" }));
          tv.appendChild(el("p", { "class": "np-note",
            text: "標準h は予備時間を含まない実作業hです（テンプレート由来）。" }));
        }
        b.appendChild(tv);

        // G. 履歴 ＋ ゲートの判定
        var g = el("div", { "class": "np-card", id: "np-sec-G" });
        g.appendChild(el("h2", { text: ng ? "G. ゲートの判定（" + ng.gate + " " + ng.name + "）と履歴" : "G. 履歴 — 誰がいつ何を決めたか" }));
        if (ng) g.appendChild(gateForm(d, ng, meta));
        g.appendChild(followupBox(d, h.editable));
        if (h.editable) g.appendChild(memoForm(d.id));
        g.appendChild(table(["日時", "誰が", "何を"], d.revisions.map(function (x) {
          return el("tr", null, [el("td", { "class": "np-nowrap", text: x.changed_at }),
            el("td", { text: dash(x.changed_by) }),
            el("td", null, [txt(x.what), x.detail ? el("div", { "class": "np-sub", text: x.detail }) : null])]);
        })));
        b.appendChild(g);
        // タスクの節は「いま欠けているもの」のすぐ下へ（点検 M-9: 毎日触るのに下から3番目だった）
        if (miss.nextSibling) b.insertBefore(tv, miss.nextSibling);
        foldSections(b);
        // ?sec= で節を指定して開く（ゲート盤・原価の一覧から。点検 M-5・M-8）
        var want = hashQuery().get("sec");
        if (want && document.getElementById("np-sec-" + want)) setTimeout(function () { goSection("np-sec-" + want); }, 0);
      }).catch(fail);

    function row(k, v) {
      return el("tr", null, [el("th", { text: k }), el("td", { text: v })]);
    }
  }

  /** 発売後の仕事（2026-11-09 修正依頼書 H05・H07・ADR-128）。新商品の案件のタスクは発売まで。
   *  G5 を通すと、生産確認・モール出品・FBA化の検討が案件外の仕事として1件ずつ作られる。ここでは生産確認の要否と時期を決める */
  function followupBox(d, editable) {
    var box = el("div", { "class": "np-box" });
    box.appendChild(el("h3", { text: "発売後の仕事（案件外の仕事として作る）" }));
    var s = d.plc || {};
    box.appendChild(el("p", { "class": "np-sub", text: "発売後の生産確認: " + (s.need ? "要" : "不要") + "（" + s.label + "・" + s.source + "）。"
      + "G5 を通すと、要なら生産部の仕事を1件作ります。発売日が空のときは作りません。" }));
    if (editable) {
      var f = el("form", { "class": "np-inline" });
      var sel = el("select", { name: "kind", "aria-label": "発売後の生産確認" });
      [["", "既定（開発タイプで決まる・2か月後）"], ["months", "か月後を指定"], ["days", "日後を指定"], ["date", "期限日を指定"], ["none", "不要"]]
        .forEach(function (o) { sel.appendChild(el("option", { value: o[0], text: o[1] })); });
      var num = el("input", { name: "n", size: "4", inputmode: "numeric", "aria-label": "か月・日数", placeholder: "2" });
      var dt = el("input", { name: "date", type: "date", "aria-label": "期限日" });
      var st = el("span", { "class": "np-status", role: "status" });
      f.appendChild(sel); f.appendChild(txt(" ")); f.appendChild(num); f.appendChild(txt(" ")); f.appendChild(dt);
      f.appendChild(el("button", { type: "submit", text: "保存" })); f.appendChild(txt(" ")); f.appendChild(st);
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var k = sel.value, v = k === "" ? "" : k === "none" ? "none" : k === "date" ? "date:" + dt.value : k + ":" + num.value;
        st.textContent = "保存中…";
        post("/api/projects/" + d.id + "/plc", { value: v })
          .then(function () { st.textContent = "保存しました"; go(); })
          .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
      });
      box.appendChild(f);
      box.appendChild(el("p", { "class": "np-sub", text: "「か月後」は暦で数えた日以降の最初の営業日（会社の休業日はカレンダーアプリで判定）。60日後とは同じではありません。" }));
    }
    box.appendChild(el("p", { "class": "np-sub" }, [txt("この商品の改善要望（未完了）: " + (d.improve_open || 0) + " 件　"),
      el("a", { href: "#/improve?project=" + encodeURIComponent(d.id), text: "改善要望を見る・受け付ける" })]));
    // 新商品の売上（週次レポート・H06 段階1）
    var np = d.newprod || {};
    if (np.state) box.appendChild(el("p", { "class": "np-sub", text: "新商品の売上: " + np.state
      + (np.labels && np.labels.length ? "（週次レポートの商品ラベル: " + np.labels.join("、") + "）" : "")
      + (np.period ? "。" + np.source + " の売上 " + yen(np.period.sales) + "・期間目標 " + yen(np.period.target_sales, "—")
        + (np.period.rate === null ? "" : "・達成率 " + Math.round(np.period.rate * 100) + "%") + "・今年の累計 " + yen(np.cumulative_sales) : "")
      + (np.state === "登録待ち" ? "。新商品マスタに足したら「売上・原価」の「新商品の売上（週次レポート）」で登録済みにします" : "") }));
    // 発売済みにしたときの CIP の確認（4-5・ADR-137）。発売済みのステージとは別。済んでいないものだけもう一度
    (d.launch_links || []).forEach(function (l) {
      var lb = el("div", { "class": l.state === "済" ? "np-note" : "np-warn" });
      lb.appendChild(el("p", null, [txt((l.kind === "cip" ? "CIP の登録の確認" : l.kind === "weekly" ? "週次レポートの新商品マスタ" : l.kind) + ": " + l.state + "　" + l.summary
        + "（" + l.checked_at + "・" + l.tries + " 回目）")]));
      var items = (l.detail && l.detail.items) || [];
      if (items.length) lb.appendChild(table(["単位", "共通商品コード", "結果", "理由"], items.map(function (i) {
        return el("tr", null, [el("td", { text: i.label }), el("td", { text: dash(i.code) }), el("td", { text: i.state }), el("td", { text: dash(i.why) })]);
      })));
      if (l.detail && l.detail.note) lb.appendChild(el("p", { "class": "np-sub", text: l.detail.note }));
      if (l.state !== "済" && l.kind === "weekly") lb.appendChild(el("p", { "class": "np-sub" }, [txt("直すときは「売上・原価」の「新商品の売上（週次レポート）」の未紐付けの欄で、キーワードを直してもう一度載せます。")]));
      if (l.state !== "済" && l.kind === "cip") {
        var rb = el("button", { type: "button", text: "もう一度確かめる" });
        rb.addEventListener("click", function () {
          rb.disabled = true;
          post("/api/projects/" + encodeURIComponent(d.id) + "/launch-link-retry", { kind: l.kind }).then(function () { go(); })
            .catch(function (e) { rb.disabled = false; lb.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        lb.appendChild(btnRow([rb]));
      }
      box.appendChild(lb);
    });
    if ((d.followups || []).length) {
      box.appendChild(table(["仕事", "担当区分", "期限", "進捗"], d.followups.map(function (w) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/tasks?when=all&tab=work&focus=work_item-" + w.id, text: w.title })]),
          el("td", { text: w.role_label || "—" }), el("td", { "class": "np-nowrap", text: dash(w.due_on) }), el("td", { text: w.status })]);
      })));
    } else {
      box.appendChild(el("p", { "class": "np-note", text: "まだ作っていません（G5 を通すと作ります）。" }));
    }
    return box;
  }

  /** やること（ガイド・2026-11-09 十文字さん「Business Analysis のガイドと同じ仕組みを」・ADR-133）。
   *  数えるのはサーバ（app/guide.py）だけ。ここは描くだけ。右上の件数・この画面でやること・一覧の3か所 */
  var GUIDE_T = null;
  function manualHref(sec) { return "/#/manual?sec=" + encodeURIComponent(sec); }
  function guideItemLine(x, withHow) {
    var tone = x.state === "期限切れ" ? "alert" : x.state === "今やる" ? "info" : x.state === "済" ? null : null;
    return el("li", { "class": "np-guide-item", "data-state": x.state }, [
      tag(x.state, tone), txt(" "),
      x.href ? el("a", { href: x.href, text: x.title }) : txt(x.title),
      x.due ? el("span", { "class": "np-sub", text: "　期限 " + x.due }) : null,
      x.why ? el("div", { "class": "np-sub", text: x.why }) : null,
      withHow && x.how ? el("div", { "class": "np-sub" }, [el("a", { href: manualHref(x.how), target: "np-manual", text: "やり方（使い方の「" + x.how + "」）↗" })]) : null]);
  }
  function refreshGuide(path) {
    var n = document.getElementById("np-todo-n"), box = document.getElementById("np-screen-todo");
    api("/api/guide/screen?path=" + encodeURIComponent(path || hashPath())).then(function (g) {
      if (n) n.textContent = g.count ? String(g.count) : "";
      if (!box) return;
      box.textContent = "";
      if (!g.items.length || path === "#/todo") { box.setAttribute("hidden", "hidden"); return; }
      box.appendChild(el("p", { "class": "np-screen-todo-h", text: "この画面でやること" }));
      var ul = el("ul");
      g.items.forEach(function (x) { ul.appendChild(guideItemLine(x, false)); });
      box.appendChild(ul);
      box.appendChild(el("p", { "class": "np-sub" }, [el("a", { href: "#/todo", text: "やることをすべて見る" })]));
      box.removeAttribute("hidden");
    }).catch(function () { if (box) box.setAttribute("hidden", "hidden"); });
    if (!GUIDE_T) GUIDE_T = setInterval(function () { refreshGuide(hashPath()); }, 30000);   // 30秒ごとに数え直す
  }
  function viewTodo() {
    loading();
    api("/api/guide").then(function (g) {
      var b = clear();
      setTitle("やること");
      b.appendChild(el("p", { "class": "np-note", text: "アプリがデータを数えて、あなたに関係するやることを出しています（" + g.today + " 時点）。"
        + "済んだものは自動で消えます。アプリで確かめられないものだけ「済にする」を押します。" }));
      if (g.failed.length) b.appendChild(el("p", { "class": "np-warn", text: "数えられなかったもの: " + g.failed.join("・") + "（ほかは出しています）" }));
      function section(title, items, empty, withMark) {
        var c = el("div", { "class": "np-card" });
        c.appendChild(el("h2", { text: title + "（" + items.length + "）" }));
        if (!items.length) { c.appendChild(el("p", { "class": "np-note", text: empty })); return c; }
        var ul = el("ul", { "class": "np-guide" });
        items.forEach(function (x) {
          var li = guideItemLine(x, true);
          if (withMark && x.manual && g.can_mark) {
            var bt = el("button", { type: "button", "class": "np-btn np-btn-sm", text: x.state === "済" ? "未に戻す" : "済にする" });
            bt.addEventListener("click", function () { post("/api/guide/mark", { key: x.key, done: x.state === "済" ? "0" : "1" }).then(function () { go(); }); });
            li.appendChild(bt);
          }
          if (x.state === "済" && x.done_by) li.appendChild(el("span", { "class": "np-sub", text: "　" + x.done_by + " が " + x.done_at + " に済" }));
          ul.appendChild(li);
        });
        c.appendChild(ul);
        return c;
      }
      b.appendChild(section("いまやること", g.now, "いまやることはありません。"));
      b.appendChild(section("事前の準備", g.prep, "事前の準備はありません。", true));
      b.appendChild(section("これから（30日以内）", g.soon, "30日以内の予定はありません。"));
      var cc = el("div", { "class": "np-card" });
      cc.appendChild(el("h2", { text: "1年の入力カレンダー" }));
      cc.appendChild(table(["いつ", "何を", "どこで"], g.calendar.map(function (r) {
        return el("tr", null, [el("td", { "class": "np-nowrap", text: r.when }), el("td", { text: r.what }), el("td", { text: r.where })]);
      })));
      b.appendChild(cc);
    }).catch(fail);
  }

  /** 発売後の改善要望（2026-11-09 十文字さん・ADR-132）。受け付け → 優先度・担当部署・担当者・期限 → タスクにする。
   *  タスクは案件外の仕事。担当者と期限があればカレンダーに出る。**後から何でも直せる。消さない（見送りにする）** */
  function viewImprove() {
    loading();
    var q = hashQuery();
    var state = q.get("state") || "open", proj = q.get("project") || "";
    Promise.all([api("/api/improve?state=" + encodeURIComponent(state) + (proj ? "&project=" + encodeURIComponent(proj) : "")),
      metaP(), usersP(), api("/api/projects?stage=_all")]).then(function (all) {
      var d = all[0], meta = all[1], users = all[2], projects = all[3].rows || [];
      var b = clear();
      setTitle("改善要望");
      b.appendChild(el("p", { "class": "np-note", text: "発売した商品の改善要望を受け付けて、優先度・担当部署・担当者・期限を決め、タスクにします。"
        + "タスクは「案件外の仕事」に入り、担当者と期限が入っていればカレンダーアプリのタスクに出ます。どの項目も後から直せます（消さずに「見送り」にします）。" }));
      var fl = el("div", { "class": "np-filters" });
      [["open", "未完了"]].concat(d.statuses.map(function (s) { return [s, s]; })).concat([["all", "すべて"]]).forEach(function (x) {
        var n = x[0] === "open" ? d.counts["受付"] + d.counts["検討中"] + d.counts["対応中"] : x[0] === "all" ? null : d.counts[x[0]];
        fl.appendChild(el("a", { href: "#/improve?state=" + x[0] + (proj ? "&project=" + encodeURIComponent(proj) : ""),
          text: x[1] + (n === null || n === undefined ? "" : " " + n), "aria-current": x[0] === state ? "true" : null }));
      });
      if (proj) fl.appendChild(el("a", { href: "#/improve?state=" + state, text: "商品の絞り込みを外す" }));
      b.appendChild(fl);

      function sel(name, opts, cur, empty) {
        var s = el("select", { name: name, "aria-label": name });
        if (empty !== undefined) s.appendChild(el("option", { value: "", text: empty }));
        opts.forEach(function (o) { var op = el("option", { value: o[0], text: o[1] }); if (o[0] === (cur || "")) op.setAttribute("selected", "selected"); s.appendChild(op); });
        return s;
      }
      function form(r, onSave, onFold) {
        r = r || {};
        var f = el("form", { "class": "np-improve-form" });       // 縦に並べる（横並びだと入力欄が細くなる）
        var ff = {
          // 文が全部見える大きさにする（2026-11-09 十文字さん「入力欄が小さい」）。幅は画面いっぱい、高さは中身に合わせて伸びる
          title: el("textarea", { name: "title", rows: "1", "class": "np-grow", placeholder: "何を直すか（必須）", "aria-label": "要望" }),
          detail: el("textarea", { name: "detail", rows: "3", "class": "np-grow", placeholder: "くわしく・決めたこと", "aria-label": "くわしく" }),
          source: el("input", { name: "source", size: "28", value: r.source || "", placeholder: "例 外部署から", "aria-label": "受付元" }),
          received_on: el("input", { name: "received_on", type: "date", value: r.received_on || "", "aria-label": "受付日" }),
          project_id: sel("project_id", projects.map(function (p) { return [p.id, p.name || p.id]; }), r.project_id || proj, "（商品なし）"),
          priority: sel("priority", d.priorities.map(function (x) { return [x, x]; }), r.priority || "未設定"),
          status: sel("status", d.statuses.map(function (x) { return [x, x]; }), r.status || "受付"),
          role: sel("role", (meta.roles || []).map(function (x) { return [x.code, x.label]; }), r.role, "（担当部署なし）"),
          assignee: sel("assignee", users.map(function (u) { return [u.user_id, u.name || u.user_id]; }), r.assignee, "（担当者なし）"),
          due_on: el("input", { name: "due_on", type: "date", value: r.due_on || "", "aria-label": "期限" })
        };
        ff.title.value = r.title || "";
        ff.detail.value = r.detail || "";
        ff.title.addEventListener("keydown", function (ev) { if (ev.key === "Enter") ev.preventDefault(); });   // 要望は1行（改行させない）
        [ff.title, ff.detail].forEach(function (t) {
          function fit() { t.style.height = "auto"; t.style.height = (t.scrollHeight + 2) + "px"; }
          t.addEventListener("input", fit);
          setTimeout(fit, 0);
          f.addEventListener("np-shown", fit);
        });
        f.appendChild(el("p", null, [ff.title]));
        f.appendChild(el("p", null, [ff.detail]));
        // 受付元は入力した人が自動で入る（新しく受け付けるときは欄を出さない）。直すときは書き換えられる
        f.appendChild(el("p", null, r.id ? [txt("商品 "), ff.project_id, txt(" 受付元 "), ff.source, txt(" 受付日 "), ff.received_on]
          : [txt("商品 "), ff.project_id, txt(" 受付日 "), ff.received_on, el("span", { "class": "np-sub", text: "受付元には、あなたの名前が自動で入ります" })]));
        if (!r.id) delete ff.source;
        f.appendChild(el("p", null, [txt("優先度 "), ff.priority, txt(" 状態 "), ff.status, txt(" 担当部署 "), ff.role, txt(" 担当者 "), ff.assignee, txt(" 期限 "), ff.due_on]));
        var st = el("span", { "class": "np-status", role: "status" });
        var foldB = onFold ? el("button", { type: "button", "class": "np-btn np-btn-sm", text: "畳む" }) : null;
        if (foldB) foldB.addEventListener("click", onFold);
        f.appendChild(el("p", null, [el("button", { type: "submit", "class": "np-btn np-btn-primary", text: r.id ? "保存" : "受け付ける" }), foldB, st]));
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var o = {}; Object.keys(ff).forEach(function (k) { o[k] = ff[k].value; });
          st.textContent = "保存中…";
          onSave(o).then(function () { go(); }).catch(function (e) { st.textContent = "できませんでした: " + e.message; });
        });
        return f;
      }

      // 受け付けの入口は目立つボタン（2026-11-09 十文字さん）。押すと下に欄が開く
      var addBox = el("div", { "class": "np-card np-edit-area", hidden: "hidden" });
      var addBtn = el("button", { type: "button", "class": "np-btn np-btn-primary np-btn-lg", text: "＋ 改善要望を伝える" });
      function setAdd(open) {
        if (open) { addBox.removeAttribute("hidden"); addBtn.textContent = "受付の欄を畳む"; var t = addBox.querySelector("textarea"); if (t) t.focus(); }
        else { addBox.setAttribute("hidden", "hidden"); addBtn.textContent = "＋ 改善要望を伝える"; }
      }
      addBtn.addEventListener("click", function () { setAdd(addBox.hasAttribute("hidden")); });
      addBox.appendChild(el("h2", { text: "改善要望を伝える" }));
      addBox.appendChild(form(null, function (o) { return post("/api/improve", o); }, function () { setAdd(false); }));
      b.appendChild(btnRow([addBtn]));
      b.appendChild(addBox);
      if (!d.rows.length) setAdd(true);

      if (!d.rows.length) {
        b.appendChild(el("p", { "class": "np-note", text: "この条件の改善要望はありません。" }));
        return;
      }
      var tone = { "高": "alert", "中": "info" };
      var rows = [];
      d.rows.forEach(function (r) {
        var late = r.due_on && r.due_on < d.today && ["受付", "検討中", "対応中"].indexOf(r.status) >= 0;
        var eb = el("button", { type: "button", text: "直す" });
        function setEdit(open) {
          if (open) {
            editRow.removeAttribute("hidden"); eb.textContent = "畳む";
            dataRow.setAttribute("data-editing", "1");
            // 隠れているあいだは高さを測れないので、開いたときに合わせ直す
            var fm = editRow.querySelector("form"); if (fm) fm.dispatchEvent(new Event("np-shown"));
          } else { editRow.setAttribute("hidden", "hidden"); eb.textContent = "直す"; dataRow.removeAttribute("data-editing"); }
        }
        // 入力する範囲が分かるように枠で囲み、見出しを付ける（2026-11-09 十文字さん）
        var editRow = el("tr", { hidden: "hidden", "class": "np-edit-row" }, [el("td", { colspan: "8" }, [el("div", { "class": "np-edit-area" }, [
          el("h3", { text: "この要望を直す" }),
          form(r, function (o) { return post("/api/improve/" + r.id, o); }, function () { setEdit(false); })])])]);
        var actions = el("td", { "class": "np-nowrap" });
        eb.addEventListener("click", function () { setEdit(editRow.hasAttribute("hidden")); });
        actions.appendChild(eb);
        if (r.work_item_id) {
          actions.appendChild(txt(" "));
          actions.appendChild(el("a", { href: "#/tasks?when=all&tab=work&focus=work_item-" + r.work_item_id, text: "タスク（" + (r.task_status || "—") + "）" }));
        } else if (["受付", "検討中", "対応中"].indexOf(r.status) >= 0) {
          var tb = el("button", { type: "button", text: "タスクにする" });
          var ts = el("span", { "class": "np-status", role: "status" });
          tb.addEventListener("click", function () {
            ts.textContent = "作成中…";
            post("/api/improve/" + r.id + "/task", {}).then(function (x) { ts.textContent = x.calendar; setTimeout(go, 1200); })
              .catch(function (e) { ts.textContent = "できませんでした: " + e.message; });
          });
          actions.appendChild(txt(" ")); actions.appendChild(tb); actions.appendChild(ts);
        }
        if (["受付", "検討中", "対応中"].indexOf(r.status) >= 0) {   // 担当へ ChatWork で頼む（ADR-135）
          actions.appendChild(txt(" "));
          actions.appendChild(askBtn("improve", r.id, "", "ChatWork で依頼", "依頼", true));
        }
        var dataRow = el("tr", { "data-tone": late ? "alert" : null }, [
          el("td", null, [tag(r.priority, tone[r.priority] || null)]),
          el("td", { "class": "np-what" }, [txt(r.title), r.detail ? el("div", { "class": "np-sub", text: r.detail }) : null]),
          el("td", null, [r.project_id ? el("a", { href: "#/projects/" + encodeURIComponent(r.project_id), text: r.project_name || r.project_id }) : txt("—")]),
          el("td", { "class": "np-sub", text: (r.source || "—") + "・" + r.received_on }),
          el("td", { text: (r.role_label || "—") + (r.assignee ? "／" + r.assignee : "") }),
          el("td", { "class": "np-nowrap" }, [txt(dash(r.due_on)), late ? overdueFlag(r.due_on, d.today) : null]),
          el("td", { text: r.status }),
          actions]);
        rows.push(dataRow);
        rows.push(editRow);
      });
      b.appendChild(table(["優先度", "要望", "商品", "受付元・受付日", "担当部署／担当者", "期限", "状態", ""], rows));
    }).catch(fail);
  }

  /** 案件画面の節をたたむ（全体の見直し・2026-10-06 十文字さん選択）。縦に長すぎて目当ての節が探せないため。
   *  ・ヘッダ（A）と「いま欠けているもの」はたたまない（判断の起点なので常に見せる）
   *  ・上に目次のボタンを置く。押すとその節を開いて移動する
   *  ・既定は閉じる。開いた・閉じたは、この端末に節ごとに覚える（案件をまたいで同じ節が同じ状態になる） */
  var FOLD_KEY = "newproduct-fold-";
  function foldSections(b) {
    var cards = Array.prototype.filter.call(b.children, function (c) {
      // ヘッダ（A）はたたまない（判断の起点なので常に見せる。「A節へ」の飛び先でもある）
      // B（いま欠けているもの）もたたまない（次の判定に足りないものを最上段に出す設計）
      return c.classList && c.classList.contains("np-card") && /^np-sec-/.test(c.id || "") && c.id !== "np-sec-A" && c.id !== "np-sec-B";
    });
    if (!cards.length) return;
    var toc = [];
    cards.forEach(function (c) {
      var h = c.querySelector("h2");
      var title = h ? h.textContent : c.id;
      var det = el("details", { "class": "np-fold" });
      var open = null;
      try { open = localStorage.getItem(FOLD_KEY + c.id); } catch (e) { /* 使えなくても開いたまま */ }
      if (open === "1") det.setAttribute("open", "open");          // 既定は閉じる（目次から開く）
      if (c.querySelector("[data-np-attention]")) det.setAttribute("open", "open");   // 人の判断を待つ案がある節は開く
      var sm = el("summary", { text: title });
      if (c.getAttribute("data-total")) {      // 埋まり具合の升目（たたんだままでも見えるように）
        sm.appendChild(txt("　"));
        sm.appendChild(fillDots(+c.getAttribute("data-filled"), +c.getAttribute("data-total"), "入力済"));
      }
      det.appendChild(sm);
      det.addEventListener("toggle", function () {
        try { localStorage.setItem(FOLD_KEY + c.id, det.open ? "1" : "0"); } catch (e) { /* 覚えないだけ */ }
      });
      b.insertBefore(det, c);
      det.appendChild(c);
      if (h) h.classList.add("np-fold-h");
      toc.push(secBtn(c.id, title.replace(/^[A-G]\. /, "").replace(/ — .*$/, "")));
    });
    var bar = btnRow(toc);
    bar.classList.add("np-toc");
    var allOpen = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "すべて開く" });
    var allClose = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "すべて閉じる" });
    allOpen.addEventListener("click", function () { b.querySelectorAll("details.np-fold").forEach(function (x) { x.open = true; }); });
    allClose.addEventListener("click", function () { b.querySelectorAll("details.np-fold").forEach(function (x) { x.open = false; }); });
    bar.appendChild(allOpen); bar.appendChild(allClose);
    b.insertBefore(el("p", { "class": "np-sub", text: "節へ移動（押すと開きます）" }), cards[0].parentNode);
    b.insertBefore(bar, cards[0].parentNode);
  }

  function fieldForm(pid, fd, editable) {
    var w = el("div", { "class": "np-field" });
    var id = "f-" + pid + "-" + fd.key.replace(".", "-");
    w.appendChild(el("label", { "for": id, text: fd.label }));
    if (!editable) {
      w.appendChild(el("p", { "class": "np-note", text: fd.body || "（まだ入力がありません）" }));
      return w;
    }
    var f = el("form");
    var ta = el("textarea", { id: id, name: "body" });
    ta.value = fd.body || "";
    var saved = ta.value;
    f.appendChild(ta);
    var bar = el("p", { "class": "np-sub" });
    var st = el("span", { "class": "np-status", role: "status" });
    bar.appendChild(el("button", { type: "submit", text: "保存する" }));
    bar.appendChild(txt(fd.updated_at ? "　最終更新 " + fd.updated_at + " " + (fd.updated_by || "") + " " : "　まだ入力がありません "));
    bar.appendChild(st);
    f.appendChild(bar);
    // 書きかけの印（点検 H-5: 保存のたびに画面全体を描き直し、ほかの欄の書きかけが黙って消えていた）
    ta.addEventListener("input", function () {
      if (ta.value !== saved) { ta.setAttribute("data-np-dirty", "1"); st.className = "np-warn"; st.textContent = "まだ保存していません"; }
      else { ta.removeAttribute("data-np-dirty"); st.className = "np-status"; st.textContent = ""; }
    });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      st.className = "np-status"; st.textContent = "保存中…";
      post("/api/projects/" + pid + "/section", { key: fd.key, body: ta.value })
        .then(function () {
          saved = ta.value; ta.removeAttribute("data-np-dirty");
          // ほかの欄に書きかけが無ければ描き直す（「いま欠けているもの」とゲートの欠けを新しくする）。あれば描き直さない
          if (!dirtyFields().length) return go();
          st.textContent = "保存しました（" + new Date().toTimeString().slice(0, 5) + "）。ほかに書きかけの欄があるので、画面はそのままにしています";
        })
        .catch(function (e) { st.className = "np-err"; st.textContent = "できませんでした: " + e.message; });
    });
    w.appendChild(f);
    return w;
  }

  /** 売上計上（F-4-9）。**既定は「含める（全額）」**（2026-11-10 依頼書 4-1・ページリニューアルだけ既定は含めない）。増分（同じ商品番号の前年との差）にも変えられる */
  function revenueControl(d) {
    var f = el("form", { "class": "np-inline" });
    var sel = el("select", { "aria-label": "売上計上" });
    [["0", "新商品売上に含めない"], ["全額", "含める（全額）"], ["増分", "含める（増分＝前年の同じ期間との差）"]].forEach(function (o) {
      sel.appendChild(el("option", { value: o[0], text: o[1] })); });
    var cur = d.header.revenue;
    sel.value = cur.indexOf("全額") >= 0 ? "全額" : cur.indexOf("増分") >= 0 ? "増分" : "0";
    [txt("売上計上: "), sel, txt(" "), el("button", { type: "submit", text: "変える" })].forEach(function (x) { f.appendChild(x); });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/projects/" + encodeURIComponent(d.id) + "/revenue", { counted: sel.value === "0" ? "0" : "1", basis: sel.value === "0" ? "" : sel.value })
        .then(function () { go(); }).catch(function (e) { f.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
    });
    return f;
  }

  // 発売予定日（ADR-085）。**理由が要る。**変えるとタスクの目安を計算し直す（期限は変えない）
  /** 発売予定日に合わせてタスクの日程を計算し直す（FR-225・ADR-124・石原さんの依頼書 §2）。
   *  見込みを一覧で出し、「反映する」で書く。完了・対象外・固定は動かさない。直前の反映は元に戻せる */
  // 選んだタスクを営業日でまとめてずらす（追補依頼書 8-3）。見込みを一覧で見てから反映・直後なら元に戻せる
  function shiftPanel(d, picks) {
    var box = el("div", { "class": "np-card np-shift" });
    box.appendChild(el("h3", { text: "選んだタスクをまとめてずらす（営業日）" }));
    var cnt = el("span", { "class": "np-sub" });
    var days = el("input", { type: "number", step: "1", min: "-250", max: "250", size: "4", value: "", "aria-label": "ずらす営業日（＋は後ろ・−は前）", placeholder: "+3" });
    var see = el("button", { type: "button", text: "変わる前後を見る" });
    var below = el("button", { type: "button", "class": "np-linkbtn", text: "選んだ最初の番号から後ろを全部選ぶ" });
    var out = el("div");
    box.appendChild(el("p", { "class": "np-inline" }, [cnt, txt(" を "), days, txt(" 営業日ずらす（＋は後ろ・−は前） "), see, txt(" "), below]));
    box.appendChild(el("p", { "class": "np-note", text: "土日とカレンダーアプリの会社休業日を飛ばして数え、休業日には着地しません。完了・対象外と、日付を固定したタスクは動かしません。表の左の「選ぶ」で行を選んでください。" }));
    box.appendChild(out);
    box.refresh = function () {
      var n = Object.keys(picks).length;
      cnt.textContent = n ? "選んだ " + n + " 件" : "（まだ選んでいません）";
      see.disabled = !n; below.disabled = !n;
      while (out.firstChild) out.removeChild(out.firstChild);
    };
    below.addEventListener("click", function () {
      var first = null;
      d.tasks.forEach(function (t) { if (picks[t.id] && (first === null || t.seq < first)) first = t.seq; });
      // **タスクの ID で行を探す**（期限順で並べると、表の行の順と d.tasks の順が違う・FR-333）。「後ろ」は番号で決める
      d.tasks.forEach(function (t) {
        var cb = BOX.querySelector('#np-sec-tasks input[type="checkbox"][data-task-id="' + t.id + '"]');
        if (cb && !cb.disabled && t.seq >= first && !cb.checked) { cb.checked = true; picks[t.id] = cb; }
      });
      box.refresh();
    });
    function ids() { return Object.keys(picks).join(","); }
    see.addEventListener("click", function () {
      var n = parseInt(String(days.value).replace("+", ""), 10);
      while (out.firstChild) out.removeChild(out.firstChild);
      if (!n) { out.appendChild(el("p", { "class": "np-err", text: "ずらす営業日を入れてください（例: +3、-2）" })); return; }
      out.appendChild(el("p", { "class": "np-note", text: "計算しています…" }));
      api("/api/projects/" + d.id + "/shift?ids=" + ids() + "&days=" + n).then(function (r) {
        while (out.firstChild) out.removeChild(out.firstChild);
        out.appendChild(table(["#", "タスク", "いま（開始〜期限）", "ずらしたあと", ""], r.rows.map(function (x) {
          var span = function (a, b) { return (a || "—") + " 〜 " + (b || "—"); };
          return el("tr", { "data-tone": x.change ? null : "muted" }, [el("td", { "class": "np-num", text: String(x.seq) }), el("td", { text: x.title }),
            el("td", { "class": "np-nowrap", text: span(x.old_start, x.old_due) }),
            el("td", { "class": "np-nowrap", text: x.change ? span(x.new_start, x.new_due) : "—" }),
            el("td", { "class": "np-sub", text: x.why || "" })]);
        })));
        if (!r.n_change) { out.appendChild(el("p", { "class": "np-note", text: "変わるタスクはありません。" })); return; }
        var go1 = el("button", { type: "button", text: r.n_change + " 件を " + (n > 0 ? "+" : "−") + Math.abs(n) + " 営業日ずらす" });
        var st = el("span", { "class": "np-status", role: "status" });
        go1.addEventListener("click", function () {
          if (PHASE === "parallel" && !window.confirm("並行運用中は進捗管理シートが正です。シートにも同じことを書きましたか？\n「OK」でアプリの日程もずらします。")) return;
          go1.disabled = true; st.textContent = "反映しています…";
          post("/api/projects/" + d.id + "/shift", { ids: ids(), days: String(n) }).then(function (a) {
            st.textContent = a.changed + " 件をずらしました。";
            var u = el("button", { type: "button", "class": "np-linkbtn", text: "元に戻す" });
            u.addEventListener("click", function () {
              post("/api/projects/" + d.id + "/reschedule-undo", {}).then(function (b) {
                st.textContent = b.restored + " 件を元に戻しました" + (b.kept ? "（そのあと直された " + b.kept + " 件はそのまま）" : "") + "。";
                setTimeout(go, 900);
              }).catch(function (e) { st.textContent = "戻せませんでした: " + e.message; });
            });
            var rl = el("button", { type: "button", "class": "np-linkbtn", text: "表を読み直す" });
            rl.addEventListener("click", go);
            st.appendChild(txt(" ")); st.appendChild(u); st.appendChild(txt(" ")); st.appendChild(rl);
          }).catch(function (e) { go1.disabled = false; st.textContent = "できませんでした: " + e.message; });
        });
        out.appendChild(btnRow([go1, txt(" "), st]));
      }).catch(function (e) { while (out.firstChild) out.removeChild(out.firstChild); out.appendChild(el("p", { "class": "np-err", text: "計算できませんでした: " + e.message })); });
    });
    box.refresh();
    return box;
  }

  function reschedulePanel(pid, box, o) {
    o = o || {};
    var P = "/api/projects/" + encodeURIComponent(pid);
    box.appendChild(el("p", { "class": "np-note", text: "計算しています…" }));
    api(P + "/reschedule").then(function (r) {
      while (box.firstChild) box.removeChild(box.firstChild);
      if (o.title) box.appendChild(el("h3", { text: o.title }));
      if (!r.ok) { box.appendChild(el("p", { "class": "np-warn", text: r.why })); return; }
      box.appendChild(el("p", { "class": "np-sub", text: "発売予定日 " + r.launch + " に合わせて、開始日・期限を営業日（カレンダーの会社休業日）で計算しました。"
        + "完了・対象外のタスクと、日付を固定したタスクは動かしません。"
        + (r.flow_guessed && r.flow ? "開発タイプが空なので、タスク名から「" + r.flow + "」のルールを当てています。" : "") }));
      var chg = r.rows.filter(function (x) { return x.change; });
      var st = el("span", { "class": "np-status", role: "status" });
      if (!chg.length) box.appendChild(el("p", { "class": "np-note", text: "日程が変わるタスクはありません。" }));
      else {
        box.appendChild(el("p", null, [tag(chg.length + " 件の日程が変わります", "info")]));
        box.appendChild(table(["タスク", "いま（開始〜期限）", "計算した日程", "ルール"], chg.map(function (x) {
          function span(a, b2) { return a || b2 ? dash(a) + (b2 && b2 !== a ? " 〜 " + b2 : "") : "（空）"; }
          return el("tr", null, [el("td", { "class": "np-what", text: x.title }), el("td", { "class": "np-nowrap", text: span(x.old_start, x.old_due) }),
            el("td", { "class": "np-nowrap" }, [el("strong", { text: span(x.new_start, x.new_due) })]),
            el("td", null, [txt(dash(x.rule_label)), x.rule_src === "proposal" ? el("div", null, [tag("提案のルール", "neutral")]) : null])]);
        })));
        if (r.proposal) box.appendChild(el("p", { "class": "np-sub", text: "「提案のルール」は、シートが固定の日付だった開発タイプ（資材リニューアル・既成デザイン）などで、アプリが Webdeco などの流れに合わせて置いたものです。" }));
        var ap = el("button", { type: "button", "class": "np-btn", text: "この日程で反映する（" + chg.length + " 件）" });
        var armed = PHASE !== "parallel";
        if (!armed) box.appendChild(el("p", { "class": "np-warn", text: "並行運用中（" + mdLabel(SHEET_UNTIL) + " まで）は進捗管理シートが正です。反映すると、ここの日付がシートと違う行になります（次の同期でシートの値が入らなくなります）。シートにも同じ日付を書く場合だけ反映してください。" }));
        ap.addEventListener("click", function () {
          if (!armed) { armed = true; ap.textContent = "もう一度押すと反映します（シートにも書く場合）"; return; }
          ap.disabled = true; st.textContent = "反映しています…";
          post(P + "/reschedule", { launch_from: o.from || "" }).then(function () { go(); })
            .catch(function (e) { ap.disabled = false; st.className = "np-err"; st.textContent = "できませんでした: " + e.message; });
        });
        box.appendChild(el("p", null, [ap, txt(" "), st]));
      }
      var skip = r.rows.filter(function (x) { return x.why && !/^(完了|対象外)のタスク|予備時間/.test(x.why); });
      if (skip.length) {
        var det = el("details", { "class": "np-more" }, [el("summary", { text: "計算しないタスク " + skip.length + " 件（理由）" })]);
        det.appendChild(table(["タスク", "理由"], skip.map(function (x) { return el("tr", null, [el("td", { text: x.title }), el("td", { text: x.why })]); })));
        box.appendChild(det);
      }
      if (r.last_undo) {
        var ub = el("button", { type: "button", text: "直前の反映を元に戻す（" + r.last_undo.applied_at.slice(0, 16).replace("T", " ") + "・" + r.last_undo.n + " 件）" });
        var us = el("span", { "class": "np-status", role: "status" });
        ub.addEventListener("click", function () {
          ub.disabled = true;
          post(P + "/reschedule-undo", {}).then(function (u) { us.textContent = u.restored + " 件を元に戻しました" + (u.kept ? "（反映のあと直された " + u.kept + " 件はそのまま）" : ""); setTimeout(go, 1200); })
            .catch(function (e) { ub.disabled = false; us.className = "np-err"; us.textContent = "できませんでした: " + e.message; });
        });
        box.appendChild(el("p", null, [ub, txt(" "), us]));
      }
    }).catch(function (e) { while (box.firstChild) box.removeChild(box.firstChild); box.appendChild(el("p", { "class": "np-err", text: e.message })); });
  }
  /** 案件ページの上の発売予定日（4-3）。大きく出し、同じ場所で変える。別の日付欄は作らない（launch-date の口をそのまま使う） */
  function launchBand(d) {
    var h = d.header, w = el("div", { "class": "np-launch", id: "np-launch" });
    var ld = h.launch_date, big = el("p", { "class": "np-launch-date" });
    if (ld) {
      var p = ld.split("-"), dd = new Date(+p[0], +p[1] - 1, +p[2]);
      var t = (d.today || "").split("-"), td = new Date(+t[0], +t[1] - 1, +t[2]);
      var n = Math.round((dd - td) / 86400000);
      big.appendChild(el("span", { "class": "np-launch-label", text: "発売予定日" }));
      big.appendChild(el("strong", { text: ld + "（" + "日月火水木金土".charAt(dd.getDay()) + "）" }));
      big.appendChild(el("span", { "class": "np-sub", text: n > 0 ? "あと " + n + " 日" : n === 0 ? "今日" : (-n) + " 日前" }));
    } else {
      big.appendChild(el("span", { "class": "np-launch-label", text: "発売予定日" }));
      big.appendChild(el("strong", { text: "未定" }));
    }
    w.appendChild(big);
    // 年間プランの枠と月がずれたら知らせる（枠は版の約束なので、ここでは書き換えない）
    (h.plan_slots || []).forEach(function (s) {
      if (ld && s.launch_month && ld.slice(0, 7) !== s.launch_month)
        w.appendChild(el("p", { "class": "np-warn", text: "年間プラン（" + s.fiscal_year + "年度・" + s.state + "）の枠は " + s.launch_month
          + (s.launch_date ? "（" + s.launch_date + "）" : "") + " のままです。枠の月を合わせるときは、年間プランの改訂下書きで直します。" }));
    });
    if (h.editable) {
      w.appendChild(launchControl(d));
      w.appendChild(el("p", { "class": "np-sub", text: "変えると、発売後の仕事（未完了）の期限も合わせます。続けて、未完了タスクの開始日・期限の変更前後を出します（完了・対象外・日付固定のタスクは動かしません）。" }));
    }
    return w;
  }
  function launchControl(d) {
    var f = el("form", { "class": "np-inline" });
    var di = el("input", { type: "date", name: "launch_date", "aria-label": "発売予定日" });
    if (d.header.launch_date) di.setAttribute("value", d.header.launch_date);
    var ri = el("input", { name: "reason", maxlength: "200", placeholder: "理由（必須）", "aria-label": "発売予定日を変える理由" });
    [txt("変える: "), di, txt(" "), ri, txt(" "), el("button", { type: "submit", text: d.header.launch_date ? "発売日を変える" : "発売日を入れる" })]
      .forEach(function (x) { f.appendChild(x); });
    var msg = el("span", { "class": "np-sub", role: "status" });
    f.appendChild(msg);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/projects/" + encodeURIComponent(d.id) + "/launch-date", { launch_date: di.value, reason: ri.value })
        .then(function (r) {
          // 保存したら、その場でタスクの日程の見込みを出す（FR-225。反映するかは人が決める）
          while (msg.firstChild) msg.removeChild(msg.firstChild);
          msg.appendChild(txt(" 発売予定日を保存しました。"));
          // 上の大きな日付も新しい日に（4-3。見出しのすぐ下の帯）
          var bandDate = f.closest && f.closest(".np-launch") && f.closest(".np-launch").querySelector(".np-launch-date strong");
          if (bandDate) {
            var q = (di.value || "").split("-");
            bandDate.textContent = di.value ? di.value + "（" + "日月火水木金土".charAt(new Date(+q[0], +q[1] - 1, +q[2]).getDay()) + "）" : "未定";
            var ago = bandDate.nextSibling; if (ago) ago.textContent = "保存しました";
          }
          var box = el("div", { "class": "np-card np-resched", id: "np-resched-after" });
          f.parentNode.insertBefore(box, f.nextSibling);
          reschedulePanel(d.id, box, { from: d.header.launch_date, title: "タスクの日程も、新しい発売予定日に合わせますか？" });
        })
        .catch(function (e) { msg.textContent = " " + e.message; });
    });
    return f;
  }

  /** ステージの遷移（FR-33）。**1本の道。分岐は保留・中止だけ。**関門と対応するステージは関門の通過が要る */
  function stageControl(d, meta) {
    var o = d.stage_options, w = el("div", { "class": "np-inline" });
    var P = "/api/projects/" + encodeURIComponent(d.id) + "/stage";
    function go2(body) { post(P, body).then(function () { go(); }).catch(function (e) { w.appendChild(el("span", { "class": "np-err", text: " " + e.message })); }); }
    w.appendChild(txt("ステージ: " + o.stage + "　"));
    if (o.next) {
      var nb = el("button", { type: "button", text: "次へ: " + o.next });
      if (o.next_why) nb.setAttribute("disabled", "disabled");
      nb.addEventListener("click", function () { go2({ action: "next" }); });
      w.appendChild(nb);
      if (o.next_why) w.appendChild(el("span", { "class": "np-sub", text: " " + o.next_why }));
    }
    if (o.can_resume) {
      var rb = el("button", { type: "button", text: "再開（" + o.resume_to + " に戻す）" });
      rb.addEventListener("click", function () { go2({ action: "resume" }); });
      w.appendChild(rb);
    }
    function reasonPick(action, label, list) {
      var sel = el("select", { "aria-label": label + "の理由" });
      sel.appendChild(el("option", { value: "", text: label + "の理由を選ぶ" }));
      list.forEach(function (r) { sel.appendChild(el("option", { value: r.code, text: r.label })); });
      var bt = el("button", { type: "button", text: label });
      bt.addEventListener("click", function () {
        if (action === "abort" && !window.confirm("中止にします。中止の後はステージを動かせません。よろしいですか")) return;
        go2({ action: action, reason_code: sel.value });
      });
      w.appendChild(txt("　")); w.appendChild(sel); w.appendChild(bt);
    }
    if (o.can_hold) reasonPick("hold", "保留", meta.reasons.hold);
    if (o.can_abort) reasonPick("abort", "中止", meta.reasons.abort);
    return w;
  }

  /** 年間目標（F-10-8）。発売から1年・税込の商品代。**未設定は「目標未設定」**（0 と書かない） */
  function targetPanel(pid, box, editable) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    api(P + "/target").then(function (t) {
      if (t.state === "目標未設定") {
        box.appendChild(el("p", { "class": "np-alert", text: "要対応: 目標未設定（G3・G5 を通すには、方式と根拠つきの年間目標が要ります）" }));
      } else {
        box.appendChild(table(["項目", "値"], [
          el("tr", null, [el("th", { text: "年間目標（発売から1年・税込の商品代）" }), el("td", { text: yen(t.annual_yen) })]),
          el("tr", null, [el("th", { text: "方式" }), el("td", { text: t.method })]),
          el("tr", null, [el("th", { text: "根拠" }), el("td", { text: t.basis })]),
          el("tr", null, [el("th", { text: "発売からの実績" }), el("td", { text: t.actual === undefined || t.actual === null ? "未計測（CIP 登録と発売の後に出ます）" : yen(t.actual) + "（発売から " + t.days + " 日）" })]),
          el("tr", null, [el("th", { text: "達成率" }), el("td", { text: t.rate === null || t.rate === undefined ? "—" : t.rate + "%（年間目標に対して）"
            + (t.pace_rate !== null && t.pace_rate !== undefined ? "／経過日数で按分した目安に対して " + t.pace_rate + "%" : "") })])
        ]));
        box.appendChild(el("p", { "class": "np-sub", text: "最終更新 " + dash(t.updated_at) + " " + dash(t.updated_by) + "。Amazon の実績はまだ含みません（売上フィードに無いため）。" }));
      }
      if (!editable) return;
      var f = el("form", { "class": "np-field" });
      var ms = el("select", { name: "method", "aria-label": "方式" });
      ms.appendChild(el("option", { value: "", text: "（方式を選ぶ）" }));
      Object.keys(t.methods).forEach(function (m) { ms.appendChild(el("option", { value: m, text: m })); });
      if (t.method) ms.value = t.method;
      var hint = el("span", { "class": "np-sub" });
      ms.addEventListener("change", function () { hint.textContent = ms.value ? "　根拠に書くこと: " + t.methods[ms.value] : ""; });
      var yenIn = el("input", { name: "annual_yen", size: "10", "aria-label": "年間目標（円）" });
      if (t.annual_yen) yenIn.value = Math.round(t.annual_yen);
      var bs = el("textarea", { name: "basis", rows: "3", "aria-label": "根拠" });
      bs.value = t.basis || "";
      f.appendChild(el("p", null, [ms, txt(" 年間目標（円・税込の商品代） "), yenIn, hint]));
      f.appendChild(el("label", { text: "根拠（必須）" }));
      f.appendChild(bs);
      var dsx = t.dist || {};
      var bar = el("p", null, [el("button", { type: "submit", text: t.state === "目標未設定" ? "目標を決める" : "目標を直す" }),
        el("span", { "class": "np-sub", text: dsx.n ? "　平均で置くとほぼ全商品が未達になります（過去の新商品 " + dsx.n + " 件の発売から12か月の中央値は " + yen(dsx.median) + "・上位 " + dsx.top80 + " 商品で8割）。似ている商品の実績から置くのが目安です。" : "" })]);
      // FR-177。確定した販売計画があれば、その1本あたりを「逆算法」で入れられる
      if (t.plan_revision) {
        var prv = t.plan_revision;
        f.appendChild(el("p", { "class": "np-warn", text: "この目標の元にした販売計画は、経営管理の計画の改訂（" + prv.was + " → " + prv.now + "）で変わっています。"
          + (prv.new_each ? "改訂後の1本あたりは " + yen(prv.new_each) + "（前は " + yen(prv.old_each) + "）。" : "") + "見直してください。" }));
      }
      var pr = t.plan_ref;
      if (pr && !pr.none && pr.each) {
        var fill = el("button", { type: "button", text: "販売計画（" + pr.fy + "年度・" + pr.n + "本）の1本あたり " + yen(pr.each) + " を入れる" });
        fill.addEventListener("click", function () {
          ms.value = "逆算法"; yenIn.value = pr.each; bs.value = pr.basis;
          hint.textContent = "　根拠に書くこと: " + t.methods["逆算法"];
        });
        f.appendChild(el("p", { "class": "np-btnrow" }, [fill]));
      } else if (pr && pr.none) {
        f.appendChild(el("p", { "class": "np-sub", text: pr.fy + "年度の販売計画はまだ確定していません（確定すると、ここから1本あたりを入れられます）。" }));
      }
      f.appendChild(bar);
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        post(P + "/target", { method: ms.value, annual_yen: yenIn.value, basis: bs.value }).then(function () { go(); })
          .catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
      });
      box.appendChild(f);
    }).catch(function (e) { box.appendChild(el("p", { "class": "np-err", text: e.message })); });
  }

  /** 競合調査（FR-141〜143）。価格・仕様・デザイン傾向・レビューを表で比べる。**出典と確認日が必須。**
   *  売上の推計（累計）＝ レビュー件数 ÷ レビュー率 × 価格。**レビュー率が決まるまで推計は出さない。** */
  function competitorPanel(pid, box) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    function u(v, unit) { return (v === null || v === undefined) ? "未確認" : Number(v).toLocaleString("ja-JP") + (unit || ""); }
    api(P + "/competitor").then(function (o) {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      box.appendChild(el("p", { "class": "np-sub", text: "比べた競合商品を1行ずつ。値は確認日の時点のものです。調べ直したら確認日も直してください。分からない値は空欄のまま（未確認。0 にはしません）。" }));
      var rate = el("p", { "class": o.review_rate === null ? "np-warn" : "np-note",
        text: o.review_rate === null
          ? "レビュー率が未設定のため、売上の推計は出していません（決めるのは商品開発部）。"
          : "売上の推計（累計）＝ レビュー件数 ÷ レビュー率 " + o.review_rate + "% × 販売価格。仮定の率で出した目安で、実績ではありません。" });
      box.appendChild(rate);
      if (o.can_set_rate) box.appendChild(btnRow([navBtn("#/settings", "レビュー率を決める・変える（設定）", "back")]));
      if (o.price_range) box.appendChild(el("p", { "class": "np-note",
        text: "価格の幅: " + u(o.price_range[0], "円") + " 〜 " + u(o.price_range[1], "円") + "（価格が分かっている " + o.price_known + " 件・税込）" }));
      if (!o.rows.length) box.appendChild(el("p", { "class": "np-note", text: "まだ競合がありません。" }));
      else box.appendChild(table(["店・メーカー／商品", "販路", "価格（税込）", "仕様", "デザイン傾向", "レビュー", "目立つ声", "売上の推計（累計）", "確認日", ""],
        o.rows.map(function (r) {
          var est = r.estimate.revenue === null ? "—（" + r.estimate.missing.join("・") + "が無い）"
            : u(r.estimate.revenue, "円") + "（" + u(r.estimate.qty, "個") + "）";
          var act = el("td");
          if (o.editable) {
            var del = el("button", { type: "button", text: "消す" });
            del.addEventListener("click", function () {
              if (!window.confirm("「" + r.shop + "／" + r.item + "」を消します。よろしいですか")) return;
              post(P + "/competitor-delete", { id: r.id }).then(function () { competitorPanel(pid, box); })
                .catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            act.appendChild(del);
          }
          return el("tr", null, [
            el("td", null, [txt(r.shop + "／"), /^https?:\/\//i.test(r.url) ? el("a", { href: r.url, rel: "noopener noreferrer", target: "_blank", text: r.item }) : txt(r.item)]),
            el("td", { text: dash(r.channel) }), el("td", { "class": "np-num", text: u(r.price_yen, "円") }),
            el("td", { text: dash(r.spec) }), el("td", { text: dash(r.design) }),
            el("td", { "class": "np-num", text: u(r.review_count, "件") + (r.review_avg === null ? "" : "・評価 " + r.review_avg) }),
            el("td", { text: dash(r.review_note) }), el("td", { "class": "np-num", text: est }),
            el("td", { text: r.checked_on + (r.age_days > 90 ? "（" + r.age_days + "日前・古い）" : "") }), act]);
        })));
      if (!o.editable) return;
      var f = el("form", { "class": "np-field" });
      f.appendChild(el("p", { "class": "np-sub", text: "競合を足す（店・商品・出典 URL・確認日は必須）" }));
      function inp(name, label, size, type) { return el("label", null, [label + " ", el("input", { name: name, size: size || "10", type: type || "text" })]); }
      var ch = el("select", { name: "channel", "aria-label": "販路" });
      [""].concat(o.channels).forEach(function (k) { ch.appendChild(el("option", { value: k, text: k || "—" })); });
      [el("p", null, [inp("shop", "店・メーカー", 14), txt(" "), inp("item", "商品", 20), txt(" "), el("label", null, ["販路 ", ch])]),
       el("p", null, [inp("url", "出典 URL", 28), txt(" "), inp("checked_on", "確認日", 10, "date")]),
       el("p", null, [inp("price_yen", "価格（円・税込）", 7), txt(" "), inp("review_count", "レビュー件数", 5), txt(" "), inp("review_avg", "平均評価（0〜5）", 3)]),
       el("p", null, [inp("spec", "仕様", 18), txt(" "), inp("design", "デザイン傾向", 18)]),
       el("p", null, [inp("review_note", "レビューで目立つ声", 28), txt(" "), inp("note", "備考", 18)])
      ].forEach(function (x) { f.appendChild(x); });
      var bar = el("p", null, [el("button", { type: "submit", text: "足す" })]);
      f.appendChild(bar);
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var obj = {};
        ["shop", "item", "channel", "url", "checked_on", "price_yen", "review_count", "review_avg", "spec", "design", "review_note", "note"]
          .forEach(function (k) { obj[k] = f.elements[k].value; });
        post(P + "/competitor", obj).then(function () { competitorPanel(pid, box); })
          .catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
      });
      box.appendChild(f);
    }).catch(function (e) { box.appendChild(el("p", { "class": "np-err", text: e.message })); });
  }

  /** 対応確認（FR-102・2026-10-01「商品開発部に決めてもらう」）。
   *  ひな形を選ぶと項目が写る。**写した後にひな形を直しても、この案件の記録は変わらない。** */
  function compatPanel(pid, box, editable) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    api(P + "/compat").then(function (o) {
      var sm = o.summary;
      box.appendChild(el("p", { "class": "np-sub", text: "確認済 " + sm["確認済"] + "／不可 " + sm["不可"] + "／未確認 " + sm["未確認"] }));
      if (o.rows.length) {
        box.appendChild(table(["項目", "結果", "備考", ""], o.rows.map(function (r) {
          var act = el("td");
          if (editable) o.results.forEach(function (res) {
            if (res === r.result) return;
            var bt = el("button", { type: "button", text: res });
            bt.addEventListener("click", function () {
              var note = res === "不可" ? window.prompt("「不可」の理由（必須）", r.note || "") : (r.note || "");
              if (note === null) return;
              post(P + "/compat-result", { id: r.id, result: res, note: note }).then(function () { go(); })
                .catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            act.appendChild(bt); act.appendChild(txt(" "));
          });
          return el("tr", null, [el("td", { text: r.item }), el("td", { text: r.result }), el("td", { text: dash(r.note) }), act]);
        })));
      } else {
        box.appendChild(el("p", { "class": "np-note", text: "まだ確認項目がありません。下で商品の種類（ひな形）を選ぶと項目が入ります。" }));
      }
      if (editable && o.templates.length) {
        var f = el("form", { "class": "np-inline" });
        var sel = el("select", { name: "template_id", "aria-label": "商品の種類" });
        o.templates.forEach(function (t) { sel.appendChild(el("option", { value: String(t.id), text: t.name + "（" + t.items.length + "項目）" })); });
        [txt("商品の種類を選んで項目を入れる "), sel, txt(" "), el("button", { type: "submit", text: "入れる" })].forEach(function (x) { f.appendChild(x); });
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          post(P + "/compat-apply", { template_id: sel.value }).then(function () { go(); })
            .catch(function (e) { f.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        box.appendChild(f);
      } else if (!o.templates.length) {
        box.appendChild(el("p", { "class": "np-warn", text: "商品の種類ごとの確認項目（ひな形）がまだありません。商品開発部で作ってください（下の「ひな形を作る・直す」）。" }));
      }
      if (o.can_edit_templates) {
        var det = el("details");
        det.appendChild(el("summary", { text: "ひな形を作る・直す（商品開発部・管理者）" }));
        var tf = el("form", { "class": "np-field" });
        var nm = el("input", { name: "name", size: "20", list: "np-ctpl" });
        var dl = el("datalist", { id: "np-ctpl" });
        o.templates.forEach(function (t) { dl.appendChild(el("option", { value: t.name })); });
        var ta = el("textarea", { name: "items", rows: "5", "aria-label": "確認する項目（1行に1つ）" });
        nm.addEventListener("change", function () {
          var t = o.templates.filter(function (x) { return x.name === nm.value; })[0];
          if (t) ta.value = t.items.join("\n");
        });
        tf.appendChild(el("p", null, [el("label", null, ["商品の種類 ", nm]), dl,
          el("span", { "class": "np-sub", text: "　同じ名前なら上書きします（案件に写した項目は変わりません）" })]));
        tf.appendChild(el("label", { text: "確認する項目（1行に1つ）" }));
        tf.appendChild(ta);
        var bar = el("p", null, [el("button", { type: "submit", text: "保存" })]);
        tf.appendChild(bar);
        tf.addEventListener("submit", function (ev) {
          ev.preventDefault();
          post("/api/compat/templates", { name: nm.value, items: ta.value }).then(function () { go(); })
            .catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        det.appendChild(tf);
        box.appendChild(det);
      }
    }).catch(function (e) { box.appendChild(el("p", { "class": "np-err", text: e.message })); });
  }

  /** タスクを直す・足す（ADR-107）。シートで行を足したり期限を書き換えていた代わり。消す代わりに進捗を「対象外」に */
  function roleSelect(meta, cur, name) {
    var sel = el("select", { name: name || "role", "aria-label": "ロール" });
    sel.appendChild(el("option", { value: "", text: "（ロールなし）" }));
    (meta.roles || []).forEach(function (r) { var o = el("option", { value: r.code, text: r.label }); if (r.code === cur) o.setAttribute("selected", "selected"); sel.appendChild(o); });
    return sel;
  }
  function taskFields(meta, t) {
    t = t || {};
    var f = {
      title: el("input", { name: "title", size: "30", value: t.title || "", "aria-label": "タスク名", placeholder: "タスク名（必須）" }),
      role: roleSelect(meta, t.role),
      start_on: el("input", { name: "start_on", type: "date", value: t.start_on || "", "aria-label": "開始" }),
      due_on: el("input", { name: "due_on", type: "date", value: t.due_on || "", "aria-label": "期限" }),
      hours: el("input", { name: "hours", size: "4", inputmode: "decimal", value: t.hours === null || t.hours === undefined ? "" : String(t.hours), "aria-label": "標準時間（h）", placeholder: "h" })
    };
    var row = el("p", { "class": "np-inline" }, [f.title, txt(" ロール "), f.role, txt(" 開始 "), f.start_on, txt(" 期限 "), f.due_on, txt(" 時間 "), f.hours]);
    return { f: f, row: row, values: function () { var o = {}; Object.keys(f).forEach(function (k) { o[k] = f[k].value; }); return o; } };
  }
  // 開始日・期限をその場で直す（フォームを開かない・追補依頼書 8-1）。kind は "task"／"work"。
  // o.lock なら「固定」の切り替えも置く（カルテの表）。並行運用中は進捗と同じく確かめてから書く
  function dateEditCell(kind, t, o) {
    o = o || {};
    var c = el("td", { "class": "np-nowrap np-dates" });
    var cur = { start_on: t.start_on || "", due_on: t.due_on || "" };
    var msg = el("div", { "class": "np-status", role: "status" });
    function clearMsg() { while (msg.firstChild) msg.removeChild(msg.firstChild); msg.className = "np-status"; }
    var inp = {};
    function save(k, v, back) {
      clearMsg(); msg.textContent = "保存中…";
      var body = {}; body[k] = v;
      return post("/api/tasks/" + kind + "/" + t.id + "/edit", body).then(function () {
        var prev = cur[k]; cur[k] = v; t[k] = v || null; inp[k].value = v;
        clearMsg();
        msg.appendChild(txt(back ? "元に戻しました" : "保存しました"));
        if (!back) {
          var u = el("button", { type: "button", "class": "np-linkbtn", text: "元に戻す" });
          u.addEventListener("click", function () { save(k, prev, true); });
          msg.appendChild(txt(" ")); msg.appendChild(u);
        }
        if (o.onSaved) o.onSaved();
      }).catch(function (e) { inp[k].value = cur[k]; clearMsg(); msg.className = "np-err"; msg.textContent = "できませんでした: " + e.message; });
    }
    [["start_on", "開始"], ["due_on", "期限"]].forEach(function (x) {
      var k = x[0];
      var i = el("input", { type: "date", value: cur[k], "aria-label": x[1] + "（" + t.title + "）", "class": "np-dateinp" });
      inp[k] = i;
      i.addEventListener("change", function () {
        var v = i.value;
        if (v === cur[k]) return;
        if (PHASE !== "parallel") return save(k, v);
        i.value = cur[k]; clearMsg();                // 確かめるまで変えない
        msg.appendChild(txt("並行運用中は進捗管理シートが正です。シートにも同じことを書きましたか？ "));
        var ok = el("button", { type: "button", "class": "np-linkbtn", text: "アプリでも " + x[1] + " を " + (v || "空") + " にする" });
        var no = el("button", { type: "button", "class": "np-linkbtn", text: "やめる" });
        ok.addEventListener("click", function () { save(k, v); });
        no.addEventListener("click", clearMsg);
        msg.appendChild(ok); msg.appendChild(txt(" ")); msg.appendChild(no);
      });
      c.appendChild(el("label", { "class": "np-dateline" }, [el("span", { "class": "np-sub", text: x[1] + " " }), i]));
    });
    if (o.lock) {
      var lk = el("input", { type: "checkbox" });
      lk.checked = !!t.date_locked;
      lk.addEventListener("change", function () {
        clearMsg(); msg.textContent = "保存中…";
        post("/api/tasks/task/" + t.id + "/lock", { locked: lk.checked ? "1" : "0" }).then(function () {
          t.date_locked = lk.checked; clearMsg(); msg.textContent = lk.checked ? "固定しました" : "固定を外しました";
        }).catch(function (e) { lk.checked = !lk.checked; clearMsg(); msg.className = "np-err"; msg.textContent = "できませんでした: " + e.message; });
      });
      c.appendChild(el("label", { "class": "np-dateline np-sub" }, [lk, txt(" 日付を固定")]));
    } else if (t.date_locked) {
      c.appendChild(el("div", null, [tag("固定", "neutral")]));
    }
    if (o.after) c.appendChild(o.after);
    c.appendChild(msg);
    return c;
  }
  function taskEditCell(kind, t, meta, pid) {
    var c = el("td", { "class": "np-nowrap" });
    var bt = el("button", { type: "button", text: "直す" });
    var slot = null;                              // 開いた欄の行。もう一度押すと閉じる
    bt.addEventListener("click", function () {
      if (slot) { slot.parentNode && slot.parentNode.removeChild(slot); slot = null; bt.textContent = "直す"; return; }
      if (!meta) { api("/api/meta").then(function (m) { meta = m; bt.click(); }).catch(function (e) { c.appendChild(el("span", { "class": "np-err", text: e.message })); }); return; }
      var tf = taskFields(meta, t);
      var form = el("form", { "class": "np-field" }, [tf.row]);
      var lk = null;
      if (kind === "task") {                      // 日付の固定（FR-225）。**手で日付を直しても自動では固定にしない**（追補依頼書 8-2）
        lk = el("input", { type: "checkbox", name: "date_locked" });
        if (t.date_locked) lk.checked = true;
        form.appendChild(el("p", null, [el("label", null, [lk, txt(" 日付を固定（発売予定日を変えても、この開始日・期限は動かさない）")])]));
        form.appendChild(el("p", { "class": "np-note", text: "手で日付を直しても固定にはなりません。発売予定日を変えたときは計算し直されます。今の日付を守りたいときだけ固定を付けてください。" }));
      }
      var cat = null;
      if (kind === "work") {                      // 案件外の仕事は「区分」も直せる（点検 L-9）
        cat = el("input", { name: "category", size: "10", value: t.category || "", "aria-label": "区分" });
        form.appendChild(el("p", null, [txt("区分 "), cat]));
      }
      var st = el("span", { "class": "np-status", role: "status" });
      var bar = el("p", null, [el("button", { type: "submit", text: "保存する" }), txt(" "), st]);
      form.appendChild(bar);
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        st.textContent = "保存中…";
        var vals = tf.values();
        if (cat && cat.value.trim()) vals.category = cat.value;
        post("/api/tasks/" + kind + "/" + t.id + "/edit", vals)
          .then(function (r) {
            var lockChanged = lk && lk.checked !== !!t.date_locked;
            var done = function () { st.textContent = (r.changed.length || lockChanged) ? "保存しました" : "変わったところはありません"; if (r.changed.length || lockChanged) setTimeout(go, 400); };
            if (!lockChanged) return done();
            return post("/api/tasks/task/" + t.id + "/lock", { locked: lk.checked ? "1" : "0" }).then(done);
          })
          .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
      });
      // 欄はセルの中に入れず、押した行のすぐ下に表の幅いっぱいの行として開く（2026-11-27 石原さんの修正依頼 ②）。
      // セルの中だと表が横に伸び、右端が切れて、遠い横のスライダーで戻すしかなかった
      var tr = c.closest("tr");
      if (!tr || !tr.parentNode) { c.appendChild(form); return; }
      var ncol = tr.children.length;
      slot = el("tr", { "class": "np-edit-row" }, [el("td", { colspan: String(ncol), "class": "np-edit-cell" }, [form])]);
      tr.parentNode.insertBefore(slot, tr.nextSibling);
      bt.textContent = "閉じる";
      var first = form.querySelector("input,select");
      if (first) first.focus();
    });
    c.appendChild(bt);
    if (t.status !== "完了" && t.status !== "対象外") {          // 担当者へ ChatWork で頼む・催促する（ADR-135）
      c.appendChild(txt(" "));
      c.appendChild(askBtn(kind === "task" ? "task" : "work", t.id, "", "ChatWork で依頼", "依頼", true));
    }
    return c;
  }
  function taskAddForm(pid, meta, tasks) {
    var det = el("details", { "class": "np-more" });
    det.appendChild(el("summary", { text: "タスクを足す" }));
    var tf = taskFields(meta, null);
    var after = el("select", { name: "after_seq", "aria-label": "どこに足すか" });
    after.appendChild(el("option", { value: "", text: "いちばん後ろに" }));
    (tasks || []).filter(function (t) { return t.seq < 900; }).forEach(function (t) { after.appendChild(el("option", { value: String(t.seq), text: t.seq + " 「" + t.title.slice(0, 24) + "」の次に" })); });
    var form = el("form", { "class": "np-field" }, [tf.row, el("p", null, [txt("位置 "), after])]);
    var st = el("span", { "class": "np-status", role: "status" });
    form.appendChild(el("p", null, [el("button", { type: "submit", text: "足す" }), txt(" "), st]));
    form.appendChild(el("p", { "class": "np-sub", text: "要らなくなったタスクは消さずに、進捗を「対象外」にしてください（記録が残ります）。" }));
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = tf.values(); o.after_seq = after.value;
      st.textContent = "足しています…";
      post("/api/projects/" + encodeURIComponent(pid) + "/tasks", o).then(function () { go(); })
        .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
    });
    det.appendChild(form);
    return det;
  }

  /** 担当を入れる（FR-121 の前提）。一覧は /api/users（共通ログインID）。空は「担当なし」 */
  var USERS = null;                                // /api/users の約束（画面を開いている間は1回）
  function usersP() {
    if (!USERS) USERS = api("/api/users").then(function (r) { return r.rows; }, function (e) { USERS = null; throw e; });
    return USERS;
  }
  var META = null;                                 // /api/meta の約束（画面を開いている間は1回）
  function metaP() {
    if (!META) META = api("/api/meta").then(function (r) { return r; }, function (e) { META = null; throw e; });
    return META;
  }
  /** ロールをその場で選び直す欄（2026-11-09 修正依頼書 H08）。保存した値を出し、ひな形で上書きしない。
   *  **個人の担当は消さない。**区分と担当が食い違うときは知らせて、割り振りの画面へ案内する */
  function roleEditCell(kind, t) {
    var c = el("td", { "class": "np-nowrap" });
    var st = el("span", { "class": "np-status", role: "status" });
    metaP().then(function (m) {
      var sel = roleSelect(m, t.role);
      if (!t.role) sel.firstChild.textContent = "（要確認・ロールなし）";
      sel.addEventListener("change", function () {
        st.textContent = "保存中…";
        post("/api/tasks/" + kind + "/" + t.id + "/edit", { role: sel.value })
          .then(function () {
            t.role = sel.value;
            if (!t.assignee) { st.textContent = "保存しました"; return; }
            return usersP().then(function (rows) {
              var u = rows.filter(function (x) { return x.user_id === t.assignee; })[0];
              var fits = !sel.value || (u && (u.roles || []).indexOf(sel.value) >= 0);
              st.textContent = fits ? "保存しました" : "保存しました。個人の担当（" + t.assignee + "）はこの区分に入っていません。担当はそのまま残しています";
            });
          }).catch(function (e) { st.textContent = "できませんでした: " + e.message; });
      });
      c.insertBefore(sel, st);
    }).catch(function () { c.insertBefore(txt(t.role_label || "—"), st); });
    c.appendChild(txt(" ")); c.appendChild(st);
    return c;
  }
  /** 担当を選ぶ欄（利用者台帳から）。**手で打たせない**（点検 H-5: 綴り違いで誰の「自分のやること」にも出ない仕事ができた） */
  function userSelect(name, cur, emptyLabel) {
    var sel = el("select", { name: name, "aria-label": "担当" });
    sel.appendChild(el("option", { value: "", text: emptyLabel || "（担当なし）" }));
    usersP().then(function (rows) {
      rows.forEach(function (u) {
        var o = el("option", { value: u.user_id, text: u.user_id + (u.name && u.name !== u.user_id ? " " + u.name : "") });
        if (u.user_id === cur) o.setAttribute("selected", "selected");
        sel.appendChild(o);
      });
      if (cur && !rows.some(function (u) { return u.user_id === cur; })) {
        var o2 = el("option", { value: cur, text: cur + "（台帳に無い）" }); o2.setAttribute("selected", "selected"); sel.appendChild(o2);
      }
    }).catch(function () { /* 読めなければ空のまま。保存はサーバが確かめる */ });
    return sel;
  }
  function assigneeCell(kind, t) {
    var c = el("td", { "class": "np-nowrap" });
    var sel = el("select", { "aria-label": "担当" });
    sel.appendChild(el("option", { value: "", text: "（担当なし）" }));
    function fill(rows) {
      // そのタスクの担当区分の人を先に（区分に対応する人から選べるように・ADR-123）。ほかの人も選べる
      function opt(u) {
        var o = el("option", { value: u.user_id, text: u.user_id + (u.name && u.name !== u.user_id ? " " + u.name : "") });
        if (u.user_id === t.assignee) o.setAttribute("selected", "selected");
        return o;
      }
      var inRole = t.role ? rows.filter(function (u) { return (u.roles || []).indexOf(t.role) >= 0; }) : [];
      if (inRole.length) {
        var g1 = el("optgroup", { label: "この区分（" + (t.role_label || t.role) + "）の人" });
        inRole.forEach(function (u) { g1.appendChild(opt(u)); });
        var g2 = el("optgroup", { label: "ほかの人" });
        rows.filter(function (u) { return inRole.indexOf(u) < 0; }).forEach(function (u) { g2.appendChild(opt(u)); });
        sel.appendChild(g1); sel.appendChild(g2);
      } else rows.forEach(function (u) { sel.appendChild(opt(u)); });
      if (t.assignee && !rows.some(function (u) { return u.user_id === t.assignee; })) {
        var o2 = el("option", { value: t.assignee, text: t.assignee + "（台帳に無い）" }); o2.setAttribute("selected", "selected"); sel.appendChild(o2);
      }
    }
    // 約束ごと持つ（2026-10-18: 値だけ持つと、最初の返事より前に描いた行の数だけ取りに行っていた。カルテ 20 行で 20 回）
    usersP().then(fill)
      .catch(function (e) { c.appendChild(el("span", { "class": "np-err", text: e.message })); });
    var st = el("span", { "class": "np-status", role: "status" });
    sel.addEventListener("change", function () {
      st.textContent = "保存中…";
      post("/api/tasks/" + kind + "/" + t.id + "/assignee", { assignee: sel.value })
        .then(function () { st.textContent = "保存しました"; }).catch(function (e) { st.textContent = "できませんでした: " + e.message; });
    });
    c.appendChild(sel); c.appendChild(txt(" ")); c.appendChild(st);
    return c;
  }

  /** 原価・調達（第3段・ADR-047）。
   *  **マスタは seisan。**ここは案件ごとの相見積の候補と試算原価の版だけ。
   *  金額は円・税抜（為替は持たない）。**未確定は 0 と書かない。** */
  function cyen(v) { return (v === null || v === undefined) ? "未確定" : Math.round(v).toLocaleString("ja-JP") + "円"; }
  function cnum(v, u) { return (v === null || v === undefined) ? "未確定" : String(v) + (u || ""); }

  /** 原価・調達の AI 案（FR-202）。CIP の原材料マスタから AI が選ぶだけ。**単価などは CIP の値・使用量は人** */
  function aiCostBox(pid, reload) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    var w = el("div", { "class": "np-how" });
    w.appendChild(el("h3", { text: "CIP の原材料から AI に候補を出させる" }));
    w.appendChild(el("p", { "class": "np-sub", text: "AI が、カルテの「資材の検討・決定」「生産方法」「サンプル」の文を読んで、CIP の原材料マスタの中から使いそうなものを選びます。単価・仕入先・リードタイム・ロットは CIP の値をそのまま使い、AI には作らせません。使用量は出しません（足したあと、試算原価の行で人が入れます）。" }));
    var st = el("p", { "class": "np-sub", role: "status" });
    api(P + "/cost-ai").then(function (o) {
      var p = o.proposal;
      if (p) {
        w.appendChild(el("p", null, [tag("AI の案", "info"), txt(" " + p.items.length + " 件（" + dash(p.model) + "・CIP のマスタは " + dash(p.as_of) + " 時点）")]));
        w.appendChild(table(["原材料（CIP）", "区分", "単価（CIP・税抜）", "仕入先（CIP）", "リードタイム", "選んだ理由（AI）", ""], p.items.map(function (it) {
          var act = el("td", { "class": "np-nowrap" });
          if (it.state !== "提案") act.appendChild(txt(it.state));
          else if (o.can_run) {
            var add = el("button", { type: "button", text: "候補に足す" }), sk = el("button", { type: "button", text: "見送る" });
            add.addEventListener("click", function () { post(P + "/cost-ai-add", { proposal_id: p.id, code: it.code }).then(reload).catch(function (e) { st.textContent = "できませんでした: " + e.message; }); });
            sk.addEventListener("click", function () { post(P + "/cost-ai-skip", { proposal_id: p.id, code: it.code }).then(reload).catch(function (e) { st.textContent = "できませんでした: " + e.message; }); });
            act.appendChild(add); act.appendChild(txt(" ")); act.appendChild(sk);
          }
          return el("tr", null, [el("td", { text: it.code + " " + dash(it.name) + (it.unit ? "（" + it.unit + "）" : "") }), el("td", { text: it.part }),
            el("td", { "class": "np-num", text: it.unit_price === null || it.unit_price === undefined ? "未登録" : yen(it.unit_price) }),
            el("td", { text: dash(it.supplier) }), el("td", { "class": "np-num", text: it.lead_days === null || it.lead_days === undefined ? "—" : it.lead_days + "日" }),
            el("td", { text: dash(it.why) }), act]);
        })));
        if (p.unverified.length) w.appendChild(el("p", { "class": "np-sub", text: "未確認: " + p.unverified.join("／") }));
      }
      if (!o.can_run) return;
      var bt = el("button", { type: "button", "class": "np-btn", text: p ? "出し直させる" : "AI に候補を出させる" });
      bt.addEventListener("click", function () {
        bt.setAttribute("disabled", "disabled");
        post(P + "/cost-ai", {}).then(function (r) {
          if (!r.started) { st.textContent = r.reason; bt.removeAttribute("disabled"); return; }
          st.textContent = "CIP の原材料の一覧を読んで、選んでいます（1分ほど）。";
          var tries = 0;
          (function poll() {
            api("/api/ai/score-runs/" + r.run_id).then(function (x) {
              if (x.stage === "待ち" || x.stage === "実行中") { if (++tries < 40) return setTimeout(poll, 3000); st.textContent = "まだ終わりません。少したってから開き直してください。"; return; }
              if (x.stage === "失敗") { st.textContent = "出せませんでした: " + (x.error || ""); bt.removeAttribute("disabled"); return; }
              reload();
            }).catch(function (e) { st.textContent = e.message; });
          })();
        }).catch(function (e) { st.textContent = "できませんでした: " + e.message; bt.removeAttribute("disabled"); });
      });
      w.appendChild(btnRow([bt]));
    }).catch(function (e) { st.textContent = e.message; });
    w.appendChild(st);
    return w;
  }

  function costPanel(pid, box) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    function err(node, e) { node.appendChild(el("p", { "class": "np-err", text: e.message })); }
    api(P + "/cost").then(function (o) {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      box.appendChild(el("p", { "class": "np-sub",
        text: "外注先・仕入先・原材料の一覧は CIP が持ちます。ここには、この案件で比べた候補と試算原価だけを置きます。金額は円・税抜で入れてください（外貨で見積もったときは、換算したレートを備考に）。" }));

      // 発注の締切（FR-101）
      var dl = o.deadline;
      box.appendChild(el("h3", { text: "本番発注の締切" }));
      box.appendChild(el("p", { "class": dl.state === "間に合う" ? "np-note" : dl.state === "間に合わない" ? "np-alert" : "np-warn",
        text: (dl.state === "間に合わない" ? "要対応: " : "") + dl.state + (dl.due ? "：" + dl.due + " まで（発売日 " + dl.launch_date + " − " + dl.by + " のリードタイム "
          + dl.lead_days + "日。" + (dl.days_left >= 0 ? "あと " + dl.days_left + " 日" : "") + "）" : "") + (dl.why ? "　" + dl.why : "") }));

      // 相見積（FR-98・FR-96）
      box.appendChild(el("h3", { text: "相見積の候補（" + o.candidates.length + "件）" }));
      box.appendChild(aiCostBox(pid, function () { costPanel(pid, box); }));
      if (o.candidates.length) {
        box.appendChild(table(["種類", "仕入先・外注先", "形状・サイズ", "単価", "最低ロット", "リードタイム", "安定供給", "判断", "seisan"],
          o.candidates.map(function (c) {
            var judge = el("td");
            judge.appendChild(txt(c.adopted ? "採用" : (c.not_adopted_reason ? "不採用：" + c.not_adopted_reason : "未判断")));
            if (o.editable) {
              var yes = el("button", { type: "button", text: "採用" });
              var no = el("button", { type: "button", text: "不採用" });
              yes.addEventListener("click", function () {
                post(P + "/cost-adopt", { id: c.id, adopted: "1" }).then(function () { go(); }).catch(function (e) { err(judge, e); });
              });
              no.addEventListener("click", function () {
                var r = window.prompt("採用しなかった理由（後で同じ候補を探し直さないため・必須）", c.not_adopted_reason || "");
                if (r === null) return;
                post(P + "/cost-adopt", { id: c.id, adopted: "0", reason: r }).then(function () { go(); }).catch(function (e) { err(judge, e); });
              });
              judge.appendChild(txt(" ")); judge.appendChild(yes); judge.appendChild(txt(" ")); judge.appendChild(no);
            }
            return el("tr", null, [el("td", { text: c.kind + (c.part ? "・" + c.part : "") }),
              el("td", null, [c.url && /^https?:\/\//i.test(c.url) ? el("a", { href: c.url, rel: "noopener noreferrer", target: "_blank", text: c.supplier }) : txt(c.supplier)]),
              el("td", { text: dash(c.shape_size) }), el("td", { "class": "np-num", text: cyen(c.unit_price) }),
              el("td", { "class": "np-num", text: cnum(c.min_lot, "個") }), el("td", { "class": "np-num", text: cnum(c.lead_days, "日") }),
              el("td", { text: dash(c.stability) }), judge, seisanCell(P, o, c)]);
          })));
      } else {
        box.appendChild(el("p", { "class": "np-note", text: "まだ候補がありません。" }));
      }
      if (o.editable) box.appendChild(candidateForm(P, o));

      // 試算原価（FR-88〜92）
      box.appendChild(el("h3", { text: "試算原価" }));
      if (!o.versions.length) {
        box.appendChild(el("p", { "class": "np-note", text: "まだ版がありません。「v1 を作る」から始めてください（ゼロから行を積みます）。" }));
      }
      // バリエーションごとに版を持つ（ADR-178）。企画スプシから作った下書きは「確認する」を押すまで、いまの版に使わない
      var groups = [null].concat(o.variants || []);
      o.versions.forEach(function (v) { if (groups.indexOf(v.variant) < 0) groups.push(v.variant); });
      var multi = (o.variants || []).length > 0;
      if (multi) box.appendChild(el("p", { "class": "np-sub", text: "版はバリエーションごとに持てます。企画スプシの⑤原材料・使用資材と⑥販売価格から、取り込みのたびに下書きを作ります。中身を見て「確認する」を押してください（確認するまでは、ゲートや LP依頼書の価格に使いません）。" }));
      var next = o.versions.length ? o.versions[0].version + 1 : 1;
      groups.forEach(function (g) {
        var vs = o.versions.filter(function (v) { return v.variant === g; });
        if (!vs.length && g !== null && !o.editable) return;
        if (multi) box.appendChild(el("h4", { text: g === null ? "案件全体" : "バリエーション：" + g }));
        vs.forEach(function (v) { box.appendChild(versionBlock(P, o, v)); });
        if (o.editable) {
          var nb = el("button", { type: "button", "class": "np-btn np-btn-sm", text: (vs.length ? "新しい版を作る" : "版を作る") + "（v" + next + (vs.length ? "。前の版は残ります" : "") + "）" });
          nb.addEventListener("click", function () {
            post(P + "/cost-version", g === null ? {} : { variant: g }).then(function () { go(); }).catch(function (e) { err(box, e); });
          });
          box.appendChild(el("p", null, [nb]));
        }
      });
      box.appendChild(costCheckBlock(P));
    }).catch(function (e) { err(box, e); });
  }

  /** 発売後の「試算 vs 確定」（FR-93・ADR-095）。1個あたり・税抜・直接費＝材料費＋外注費。
   *  **比べられないときは理由を出す（0 と比べない）。**60日が締まった値は1回だけ残り、いまの値と並べる */
  function ccPct(dd) { return dd && isNum(dd.pct) ? (dd.pct > 0 ? "+" : "") + dd.pct + "%" : "—"; }
  function ccYen(v) { return isNum(v) ? (v > 0 ? "+" : "") + Math.round(v).toLocaleString("ja-JP") + "円" : "—"; }
  function ccBasis(a) {
    if (!a || !a.basis) return "CIP に原価なし";
    if (a.basis === "マスタ") return "受注なし・いまのマスタの材料費";
    var off = (a.no_material_lines || 0) + (a.no_oz_price_lines || 0);
    return "受注 " + a.costed_lines + "行" + (off ? "（原価の出ない " + off + "行は除外）" : "");
  }
  function ccRows(it, est) {
    var out = [];
    if (it.recorded) {
      var rc = it.recorded;
      out.push([it.code + (it.variant ? "（" + it.variant + "）" : ""), "60日分 " + rc.from + "〜" + rc.to + "（" + rc.at.slice(0, 10) + " に記録）",
        cyen(rc.estimate && rc.estimate.direct), cyen(rc.actual.direct), ccYen(rc.diff.yen), ccPct(rc.diff), rc.diff.word, ccBasis(rc.actual)]);
    }
    // 残した値と、いまの値が同じなら2行にしない（seisan が計算し直したときだけ並べる）
    var same = it.recorded && it.actual && (it.recorded.actual.direct === it.actual.direct
      || (isNum(it.recorded.actual.direct) && isNum(it.actual.direct) && Math.abs(it.recorded.actual.direct - it.actual.direct) < 0.5));
    if (it.actual && !same) {
      out.push([it.recorded ? "　いまの値" : it.code + (it.variant ? "（" + it.variant + "）" : ""),
        (it.complete ? "60日分 " : "途中経過 ") + it.from + "〜" + it.to,
        it.recorded ? "" : cyen(est && est.direct), cyen(it.actual.direct), ccYen(it.diff.yen), ccPct(it.diff), it.diff.word, ccBasis(it.actual)]);
    }
    return out;
  }
  function costCheckBlock(P) {
    var w = el("div");
    w.appendChild(el("h3", { text: "発売後：試算と確定の突き合わせ" }));
    var st = el("p", { "class": "np-note", text: "読み込み中…" });
    w.appendChild(st);
    api(P + "/cost-check").then(function (r) {
      w.removeChild(st);
      w.appendChild(el("p", { "class": "np-sub", text: "試算原価の最新の版と、CIP の確定原価（発売日から60日の受注に保存された原価）を、1個あたり・税抜で比べます。直接費＝材料費＋外注費（工数は別）。60日が締まった時点の値を1回だけ残します。" }));
      if (r.why) w.appendChild(el("p", { "class": "np-note", text: r.state + "：" + r.why }));
      var rows = [];
      r.items.forEach(function (it) { rows = rows.concat(ccRows(it, r.estimate)); });
      if (!rows.length) return;
      var e = r.estimate;
      if (e) w.appendChild(el("p", { "class": "np-sub", text: "試算 v" + e.version + "（確度 " + dash(e.confidence) + "）: 直接費 " + cyen(e.direct)
        + (e.unknown ? "・未確定 " + e.unknown + " 行を含む（試算は実際より小さく出ています）" : "") }));
      var bars = [];
      r.items.forEach(function (it) {
        var a = it.recorded ? it.recorded.actual : it.actual;
        if (!a) return;
        bars.push({ label: it.code + " 試算", value: e ? e.direct : null, valueText: cyen(e && e.direct) });
        bars.push({ label: it.code + " 確定", value: a.direct, valueText: cyen(a.direct), alt: true });
      });
      if (bars.length && bars.length <= 12) {
        w.appendChild(chartCard("1個あたりの直接費（税抜）", hbars(bars, { label: "試算と確定" }),
          { source: "試算＝この案件の試算原価・確定＝CIP（受注時点の原価）", at: r.as_of, legend: [{ mark: "■", label: "試算" }, { mark: "▨", label: "確定" }] }));
      }
      w.appendChild(table(["共通商品コード", "期間", "試算", "確定", "差", "比率", "", "確定の出どころ"],
        rows.map(function (c) { return el("tr", null, c.map(function (v, i) { return el("td", { "class": i >= 2 && i <= 5 ? "np-num" : null, text: v }); })); })));
      if (r.error) w.appendChild(el("p", { "class": "np-sub", text: "いまの値は読めませんでした（" + r.error + "）。残した値だけを出しています。" }));
    }).catch(function (e) { w.removeChild(st); w.appendChild(el("p", { "class": "np-err", text: e.message })); });
    return w;
  }

  /** 採用した候補を seisan に登録する（FR-184）。**マスタは seisan。**ここには「どこに入れたか」だけ残る */
  function seisanCell(P, o, c) {
    var td = el("td");
    if (c.seisan_ref) {
      td.appendChild(txt("登録済 " + c.seisan_ref));
      if (c.seisan_note) td.appendChild(el("p", { "class": "np-warn", text: c.seisan_note }));
      return td;
    }
    if (!c.adopted) { td.appendChild(txt("—")); return td; }
    if (!(o.can_register && o.editable)) { td.appendChild(txt("未登録")); return td; }
    var btn = el("button", { type: "button", text: "CIP に登録" });
    td.appendChild(btn);
    btn.addEventListener("click", function () {
      btn.setAttribute("disabled", "disabled");
      api(P + "/cost-seisan-vocab").then(function (v) {
        if (!v.configured) { td.appendChild(el("p", { "class": "np-warn", text: v.why })); return; }
        td.appendChild(c.kind === "資材" ? materialForm(P, c, v) : outsourceForm(P, c, v));
      }).catch(function (e) { td.appendChild(el("p", { "class": "np-err", text: e.message })); });
    });
    return td;
  }

  function pickList(name, label, items, first) {
    var s = el("select", { name: name, "aria-label": label });
    if (first) s.appendChild(el("option", { value: "", text: first }));
    items.forEach(function (x) { s.appendChild(el("option", { value: x[0], text: x[1] })); });
    return el("label", null, [label + " ", s]);
  }

  function submitTo(P, f, c, fields) {
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var obj = { id: c.id };
      fields.forEach(function (k) {
        var e = f.elements[k];
        if (e) obj[k] = e.type === "checkbox" ? (e.checked ? "1" : "") : e.value;
      });
      if (!window.confirm("CIP のマスタに登録します。取り消しや修正は CIP の画面で行います。よろしいですか")) return;
      post(P + "/cost-seisan", obj).then(function (r) {
        if (r.note) window.alert(r.note);
        go();
      }).catch(function (e) { f.appendChild(el("p", { "class": "np-err", text: e.message })); });
    });
  }

  function materialForm(P, c, v) {
    var f = el("form", { "class": "np-field" });
    f.appendChild(el("p", { "class": "np-sub", text: "原材料として CIP に入れます。材料コードは登録する人が決めます（CIP は採番しません）。仕入先「" + c.supplier + "」・リードタイム・最低ロットは候補から写します。" }));
    f.appendChild(el("p", null, [el("label", null, [el("input", { type: "checkbox", name: "existing" }), " CIP に既にある材料に、仕入条件だけ付ける"])]));
    f.appendChild(el("p", null, [el("label", null, ["材料コード（必須） ", el("input", { name: "code", size: "12" })]), txt(" "),
      pickList("material_kind", "種別（必須）", v.kinds.map(function (k) { return [k, k]; }), "（選ぶ）")]));
    var cat = el("input", { name: "category", size: "14", list: "np-mcat-" + c.id });
    var dl = el("datalist", { id: "np-mcat-" + c.id });
    v.categories.forEach(function (x) { dl.appendChild(el("option", { value: x })); });
    f.appendChild(el("p", null, [el("label", null, ["分類（新規のとき必須・既存の分類から選べます） ", cat]), dl]));
    f.appendChild(el("p", null, [el("label", null, ["名称（新規のとき必須） ", el("input", { name: "name", size: "24" })]), txt(" "),
      el("label", null, ["単価（空欄なら候補の単価 " + cyen(c.unit_price) + "） ", el("input", { name: "unit_price", size: "7" })]), txt(" "),
      el("label", null, ["単位 ", el("input", { name: "unit", size: "4" })])]));
    f.appendChild(el("p", null, [el("button", { type: "submit", text: "CIP に登録する" })]));
    submitTo(P, f, c, ["existing", "code", "material_kind", "category", "name", "unit_price", "unit"]);
    return f;
  }

  function outsourceForm(P, c, v) {
    var f = el("form", { "class": "np-field" });
    f.appendChild(el("p", { "class": "np-sub", text: "外注先として CIP に入れます。CIP に既にある外注先なら選んでください（同じ相手を二重に作らないため）。単価・最低ロット・リードタイムは候補から写します。" }));
    f.appendChild(el("p", null, [pickList("outsourcer_id", "外注先", v.outsourcers.map(function (x) { return [String(x.id), x.name]; }),
      "新しく作る（名前: " + c.supplier + "）")]));
    f.appendChild(el("p", null, [el("label", null, ["対応できる加工（新規のとき） ", el("input", { name: "capabilities", size: "20" })]), txt(" "),
      el("label", null, ["発注方法（新規のとき） ", el("input", { name: "order_method", size: "10" })])]));
    f.appendChild(el("p", null, [pickList("target_kind", "単価の品目", v.target_kinds.map(function (k) { return [k, k]; }), "単価は登録しない"), txt(" "),
      el("label", null, ["品目（商品コード・分類名・工程） ", el("input", { name: "target_key", size: "14" })]), txt(" "),
      el("label", null, ["単位 ", el("input", { name: "unit", size: "4" })])]));
    f.appendChild(el("p", null, [el("button", { type: "submit", text: "CIP に登録する" })]));
    submitTo(P, f, c, ["outsourcer_id", "capabilities", "order_method", "target_kind", "target_key", "unit"]);
    return f;
  }

  function candidateForm(P, o) {
    var f = el("form", { "class": "np-field" });
    f.appendChild(el("p", { "class": "np-sub", text: "候補を足す" }));
    function sel(name, label, opts) {
      var s = el("select", { name: name, "aria-label": label });
      opts.forEach(function (x) { s.appendChild(el("option", { value: x[0], text: x[1] })); });
      return el("label", null, [label + " ", s]);
    }
    function inp(name, label, size) { return el("label", null, [label + " ", el("input", { name: name, size: size || "10" })]); }
    var row1 = el("p", null, [sel("kind", "種類", o.kinds.map(function (k) { return [k, k]; })), txt(" "),
      sel("part", "区分（資材）", [["", "—"]].concat(o.parts_material.map(function (k) { return [k, k]; }))), txt(" "),
      inp("supplier", "仕入先・外注先", 16), txt(" "), inp("shape_size", "形状・サイズ", 10)]);
    var row2 = el("p", null, [inp("unit_price", "単価（円・税抜）", 7), txt(" "), inp("min_lot", "最低ロット", 5), txt(" "),
      inp("lead_days", "リードタイム（日）", 4), txt(" "), inp("min_designs", "最低デザイン数（外注）", 4), txt(" "),
      sel("sample_ok", "印刷サンプル", [["", "未確認"], ["1", "可"], ["0", "不可"]])]);
    var row3 = el("p", null, [inp("url", "URL", 24), txt(" "), inp("stability", "安定供給の見込み", 14), txt(" "),
      inp("features", "特徴", 18), txt(" "), inp("note", "備考", 18)]);
    var bar = el("p", null, [el("button", { type: "submit", text: "候補を足す" }),
      el("span", { "class": "np-sub", text: "　分からない値は空欄のまま（未確定として扱い、0 にはしません）" })]);
    [row1, row2, row3, bar].forEach(function (x) { f.appendChild(x); });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var obj = {};
      ["kind", "part", "supplier", "shape_size", "unit_price", "min_lot", "lead_days", "min_designs",
       "sample_ok", "url", "stability", "features", "note"].forEach(function (k) { obj[k] = f.elements[k].value; });
      post(P + "/cost-candidate", obj).then(function () { go(); })
        .catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
    });
    return f;
  }

  function versionBlock(P, o, v) {
    var w = el("div", { "class": "np-field" });
    var t = v.totals;
    w.appendChild(el("h4", { text: "v" + v.version + (v.variant ? "・" + v.variant : "") + (v.latest ? "（最新）" : "（前の版・変更不可）")
      + (v.draft ? "（企画スプシからの下書き・確認待ち）" : "")
      + "　確度 " + dash(v.confidence) + "　作成 " + dash(v.created_at) + " " + dash(v.created_by)
      + (v.confirmed_at ? "　確認 " + v.confirmed_at + " " + dash(v.confirmed_by) : "") }));
    if (v.draft && o.editable) {
      var cb = el("button", { type: "button", "class": "np-btn", text: "この下書きを確認する" });
      cb.addEventListener("click", function () {
        post(P + "/cost-confirm", { version_id: v.id }).then(function () { go(); })
          .catch(function (e) { w.appendChild(el("p", { "class": "np-err", text: e.message })); });
      });
      w.appendChild(el("p", null, [cb, txt(" 中身が合っていれば押してください。直すときは下の欄で直してから押します。")]));
    }
    var unknown = t.direct.unknown ? "（未確定 " + t.direct.unknown + " 行を含む。その分は入っていません）" : "";
    w.appendChild(table(["項目", "金額"], [
      el("tr", null, [el("td", { text: "材料費" }), el("td", { "class": "np-num", text: cyen(t.material.yen) + (t.material.unknown ? "＋未確定" + t.material.unknown + "行" : "") })]),
      el("tr", null, [el("td", { text: "外注費" }), el("td", { "class": "np-num", text: cyen(t.outsource.yen) + (t.outsource.unknown ? "＋未確定" + t.outsource.unknown + "行" : "") })]),
      el("tr", null, [el("td", { text: "直接費（材料＋外注）" }), el("td", { "class": "np-num", text: cyen(t.direct.yen) + unknown })]),
      el("tr", null, [el("td", { text: "工数費（別列・粗利から引かない）" }), el("td", { "class": "np-num", text: cyen(t.labor.yen) })]),
      el("tr", null, [el("td", { text: "販売価格（税抜）" }), el("td", { "class": "np-num",
        text: cyen(t.price_ex_tax) + (t.price_in_tax !== null ? "（税込 " + cyen(t.price_in_tax) + "・税率 " + t.tax_rate + "%）" : "") })]),
      el("tr", null, [el("td", { text: "想定粗利" }), el("td", { "class": "np-num",
        text: cyen(t.gross.yen) + (t.gross.rate !== null ? "（" + t.gross.rate + "%）" : "") + (t.gross.overstated ? "　※未確定の行があるため、実際より大きく出ています" : "") })])
    ]));
    if (v.lines.length) {
      w.appendChild(table(["区分", "何の費用か", "使用量", "単価", "小計", "備考", ""], v.lines.map(function (l) {
        var sub = (l.qty === null || l.unit_price === null) ? null : l.qty * l.unit_price;
        var act = el("td");
        if (v.latest && o.editable) {
          var del = el("button", { type: "button", text: "消す" });
          del.addEventListener("click", function () {
            post(P + "/cost-line-delete", { version_id: v.id, id: l.id }).then(function () { go(); })
              .catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: e.message })); });
          });
          act.appendChild(del);
        }
        return el("tr", null, [el("td", { text: l.part }), el("td", { text: l.name }),
          el("td", { "class": "np-num", text: cnum(l.qty, l.unit ? " " + l.unit : "") }),
          el("td", { "class": "np-num", text: cyen(l.unit_price) }), el("td", { "class": "np-num", text: cyen(sub) }),
          el("td", { text: dash(l.note) }), act]);
      })));
    }
    if (!(v.latest && o.editable)) return w;

    // 価格・確度
    var vf = el("form", { "class": "np-inline" });
    var pr = el("input", { name: "price_ex_tax", size: "8", "aria-label": "販売価格（税抜）" }); pr.value = v.price_ex_tax === null ? "" : v.price_ex_tax;
    var cf = el("select", { name: "confidence", "aria-label": "確度" });
    cf.appendChild(el("option", { value: "", text: "確度—" }));
    o.confidence.forEach(function (c) { cf.appendChild(el("option", { value: c, text: "確度 " + c })); });
    cf.value = v.confidence || "";
    var nt = el("input", { name: "note", size: "20", "aria-label": "版の備考" }); nt.value = v.note || "";
    [txt("販売価格（税抜） "), pr, txt(" "), cf, txt(" 備考 "), nt, txt(" "), el("button", { type: "submit", text: "保存" })].forEach(function (x) { vf.appendChild(x); });
    vf.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post(P + "/cost-version-update", { version_id: v.id, price_ex_tax: pr.value, confidence: cf.value, note: nt.value })
        .then(function () { go(); }).catch(function (e) { vf.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
    });
    w.appendChild(vf);

    // 行を足す
    var lf = el("form", { "class": "np-inline" });
    var part = el("select", { name: "part", "aria-label": "区分" });
    o.parts.forEach(function (p2) { part.appendChild(el("option", { value: p2, text: p2 })); });
    var cand = el("select", { name: "candidate_id", "aria-label": "候補から単価を写す" });
    cand.appendChild(el("option", { value: "", text: "候補から写さない" }));
    o.candidates.forEach(function (c) {
      cand.appendChild(el("option", { value: String(c.id), text: c.supplier + "（" + cyen(c.unit_price) + (c.adopted ? "・採用" : "") + "）" }));
    });
    var nm = el("input", { name: "name", size: "14", "aria-label": "何の費用か" });
    var qy = el("input", { name: "qty", size: "4", "aria-label": "使用量" });
    var un = el("input", { name: "unit", size: "3", "aria-label": "単位" });
    var up = el("input", { name: "unit_price", size: "6", "aria-label": "単価（円・税抜）" });
    var no = el("input", { name: "note", size: "12", "aria-label": "備考" });
    [txt("行を足す："), part, txt(" 何の費用か "), nm, txt(" 使用量 "), qy, un, txt(" 単価 "), up, txt(" "), cand,
     txt(" 備考 "), no, txt(" "), el("button", { type: "submit", text: "足す" })].forEach(function (x) { lf.appendChild(x); });
    lf.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post(P + "/cost-line", { version_id: v.id, part: part.value, name: nm.value, qty: qy.value, unit: un.value,
        unit_price: up.value, candidate_id: cand.value, note: no.value })
        .then(function () { go(); }).catch(function (e) { lf.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
    });
    w.appendChild(lf);
    w.appendChild(el("p", { "class": "np-sub", text: "単価が分からない行は空欄で足してください（未確定として残ります）。候補を選ぶと、その時点の単価を写します（あとで候補を直しても、この版は変わりません）。" }));
    return w;
  }

  /** seisan への商品登録（第3段・FR-103／FR-60・ADR-043）。
   *  **マスタは持たない。正は seisan。**ここは「登録前の下書き」と「共通商品コード」だけ。
   *  経路は2つ: この画面から登録する／seisan の画面で登録してコードを記録する。
   *  **商品名の欄はこの画面だけの例外**（N-6-2）。seisan が必須とするため。
   *  開発部が付ける名前で、お客さまの入力値ではない。登録できたら消える。 */
  function seisanPanel(pid, box) {
    function fail(e) {
      box.appendChild(el("p", { "class": "np-err", text: e.message }));
    }
    api("/api/projects/" + encodeURIComponent(pid) + "/seisan").then(function (o) {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild);
      box.appendChild(el("p", { "class": "np-sub",
        text: "商品マスタは CIP が持ちます。ここで入れるのは登録前の下書きで、"
          + "登録できたら消え、共通商品コードだけが残ります。" }));
      if (!o.configured) box.appendChild(el("p", { "class": "np-warn",
        text: "この画面からの登録はまだできません。" + o.why }));
      var aiBox = el("div");
      if (o.configured && o.editable) box.appendChild(aiBox);
      o.targets.forEach(function (t) { box.appendChild(seisanTarget(pid, o, t)); });
      if (o.configured && o.editable) seisanAiBox(pid, aiBox, box);
    }).catch(fail);
  }

  /** CIP 登録票の AI 入力アシスト（FR-228）。AI は CIP の選択肢と商品の構成から候補を出すだけ。「登録票に入れる」で下書きの欄に入る（保存・登録は人） */
  var SEISAN_LABEL = { sales_type: "販売タイプ", cat1: "大分類", cat2: "中分類", cat3: "小分類", shape: "形状", size: "サイズ", color: "色", copy_recipe_from: "レシピ複製元" };
  function seisanAiBox(pid, w, panel) {
    var P = "/api/projects/" + encodeURIComponent(pid);
    w.className = "np-how";
    w.appendChild(el("h3", { text: "AI に登録票の候補を出させる" }));
    w.appendChild(el("p", { "class": "np-sub", text: "AI が、カルテの文と CIP の商品の構成（販売タイプ・分類・形状・サイズ・色・レシピの有無。商品名は使いません）を読み、販売タイプ・分類・形状・サイズ・色・レシピ複製元の候補を理由つきで出します。CIP に無い値は出しません。共通商品コードは下の「コードの案」、商品名は人が決めます。" }));
    var st = el("p", { "class": "np-sub", role: "status" });
    api(P + "/seisan-ai").then(function (o) {
      var p = o.proposal;
      if (p) {
        w.appendChild(el("p", null, [tag("AI の案", "info"), txt(" " + dash(p.model) + "・CIP の構成は " + dash(p.as_of) + " 時点")]));
        w.appendChild(table(["欄", "候補", "理由（AI）"], Object.keys(SEISAN_LABEL).filter(function (k) { return p.fields[k]; }).map(function (k) {
          return el("tr", null, [el("td", { text: SEISAN_LABEL[k] }), el("td", null, [el("strong", { text: p.fields[k] })]),
            el("td", { text: dash(p.reasons[k] || p.reasons[SEISAN_LABEL[k]]) })]);
        })));
        if (p.unverified.length) w.appendChild(el("p", { "class": "np-sub", text: "未確認: " + p.unverified.join("／") }));
        if (o.can_run) {
          var forms = panel.querySelectorAll("form[data-seisan-target]");
          var put = el("button", { type: "button", "class": "np-btn", text: "登録票に入れる（" + forms.length + " つの下書き・空の欄だけ）" });
          var sk = el("button", { type: "button", text: "見送る" });
          put.addEventListener("click", function () {
            var n = 0;
            Array.prototype.forEach.call(forms, function (f) {
              Object.keys(SEISAN_LABEL).forEach(function (k) {
                var inp = f.elements[k];
                if (!inp || !p.fields[k] || inp.value) return;
                if (inp.tagName === "SELECT" && ![].some.call(inp.options, function (op) { return op.value === p.fields[k]; })) return;
                inp.value = p.fields[k]; inp.setAttribute("data-np-dirty", "1"); n++;
              });
            });
            st.textContent = n + " か所に入れました。中身を確かめて、各下書きの「下書きを保存」を押してください（まだ保存していません）。";
            post(P + "/seisan-ai-decide", { proposal_id: p.id, state: "使った" }).catch(function () {});
          });
          sk.addEventListener("click", function () { post(P + "/seisan-ai-decide", { proposal_id: p.id, state: "見送り" }).then(function () { go(); }).catch(function (e) { st.textContent = e.message; }); });
          w.appendChild(btnRow([put, sk]));
        }
      }
      if (!o.can_run) { w.appendChild(el("p", { "class": "np-sub", text: "AI に出させられるのは、商品開発部・管理者・社長の業務ロールの人です。" })); return; }
      var bt = el("button", { type: "button", "class": p ? "" : "np-btn", text: p ? "出し直させる" : "AI に候補を出させる" });
      bt.addEventListener("click", function () {
        bt.setAttribute("disabled", "disabled");
        post(P + "/seisan-ai", {}).then(function (r) {
          if (!r.started) { st.textContent = r.reason; bt.removeAttribute("disabled"); return; }
          st.textContent = "CIP の商品の構成を読んで、候補を選んでいます（1分ほど）。";
          var tries = 0;
          (function poll() {
            api("/api/ai/score-runs/" + r.run_id).then(function (x) {
              if (x.stage === "待ち" || x.stage === "実行中") { if (++tries < 40) return setTimeout(poll, 3000); st.textContent = "まだ終わりません。少したってから開き直してください。"; return; }
              if (x.stage === "失敗") { st.textContent = "出せませんでした: " + (x.error || ""); bt.removeAttribute("disabled"); return; }
              go();
            }).catch(function (e) { st.textContent = e.message; });
          })();
        }).catch(function (e) { st.textContent = "できませんでした: " + e.message; bt.removeAttribute("disabled"); });
      });
      w.appendChild(btnRow([bt]));
    }).catch(function (e) { st.textContent = e.message; });
    w.appendChild(st);
  }
  /** 共通商品コードの採番の案（FR-227）。大分類・中分類から、CIP の既存のコードの付け方に合わせた「次の番号」を出す */
  function codeSuggest(pid, f, input) {
    var w = el("span");
    var bt = el("button", { type: "button", text: "コードの案を出す" });
    var out = el("span", { "class": "np-sub", role: "status" });
    bt.addEventListener("click", function () {
      var c1 = f.elements.cat1 ? f.elements.cat1.value : "", c2 = f.elements.cat2 ? f.elements.cat2.value : "", c3 = f.elements.cat3 ? f.elements.cat3.value : "";
      out.textContent = " 調べています…";
      api("/api/projects/" + encodeURIComponent(pid) + "/seisan-code-suggest?cat1=" + encodeURIComponent(c1) + "&cat2=" + encodeURIComponent(c2) + "&cat3=" + encodeURIComponent(c3))
        .then(function (r) {
          while (out.firstChild) out.removeChild(out.firstChild);
          if (!r.proposal) { out.textContent = " " + r.why; return; }
          var use = el("button", { type: "button", text: r.proposal + " を入れる" });
          use.addEventListener("click", function () { input.value = r.proposal; input.setAttribute("data-np-dirty", "1"); });
          out.appendChild(txt(" 案: ")); out.appendChild(el("strong", { text: r.proposal })); out.appendChild(txt(" "));
          out.appendChild(use);
          out.appendChild(el("span", { "class": "np-sub", text: "（" + r.basis + "。" + r.note + (r.others.length ? "。ほかの頭: " + r.others.map(function (x) { return x.prefix + " " + x.n + "件"; }).join("・") : "") + "）" }));
        }).catch(function (e) { out.textContent = " " + e.message; });
    });
    w.appendChild(bt); w.appendChild(out);
    return w;
  }
  function seisanTarget(pid, o, t) {
    var w = el("div", { "class": "np-field" });
    var vid = t.variant_id === null ? "" : String(t.variant_id);
    w.appendChild(el("h3", { text: t.label + " — " + t.state }));
    function err(node, e) { node.appendChild(el("p", { "class": "np-err", text: e.message })); }

    if (t.state === "登録済") {
      w.appendChild(el("p", { text: "共通商品コード " + t.product_code + "（"
        + (t.via === "newproduct" ? "この画面から登録" : "CIP の画面で登録") + "・"
        + (t.registered_at || "") + " " + (t.registered_by || "") + "）" }));
      w.appendChild(el("p", { "class": t.verified ? "np-note" : "np-warn",
        text: t.verified ? "CIP に在ることを確かめました。"
          : "CIP に在るかは未確認です（CIP の登録口ができたら、開いたときに確かめます）。" }));
      w.appendChild(el("p", { "class": "np-sub",
        text: "内容を直すときは CIP の画面で直してください（正は CIP）。" }));
      if (t.via === "newproduct") w.appendChild(el("p", { "class": "np-warn",
        text: "CIP の商品の画面で入れてください: 販売価格・作業時間・売場の分類（登録票からは入りません）。材料の内訳は、レシピ複製元を選ばなかったときや、写したものと違うときに直してください。"
          + "登録前に届いていた注文は自動では決まりません（CIP の「受注の取込」→「商品が未決定の注文」で確定）。" }));
      if (o.can_register && o.editable) {
        var rb = el("button", { type: "button", text: "この記録を取り消す（CIP の商品は消えません）" });
        rb.addEventListener("click", function () {
          if (!window.confirm("このアプリの記録だけを下書きに戻します。CIP の商品は残ります。よろしいですか")) return;
          post("/api/projects/" + pid + "/seisan-reset", { variant_id: vid })
            .then(function () { go(); }).catch(function (e) { err(w, e); });
        });
        w.appendChild(rb);
      }
      return w;
    }

    if (t.last_error) w.appendChild(el("p", { "class": "np-err",
      text: "前回 CIP が断った理由: " + t.last_error }));

    // 下書き。**seisan の画面と同じ並び・同じ選択肢**
    var f = el("form", { "data-seisan-target": vid || "0" });
    o.fields.forEach(function (fd) {
      var id = "sz-" + pid + "-" + (vid || "0") + "-" + fd.key;
      var lab = el("label", { "for": id, text: fd.label + (fd.required ? "（必須）" : "") });
      var cur = (t.draft && t.draft[fd.key]) || "";
      var input;
      var choices = fd.key === "sales_type" ? o.vocab.sales_types
        : (/^cat[123]$/.test(fd.key) ? o.vocab[fd.key] : null);
      if (choices) {
        input = el("select", { id: id, name: fd.key });
        input.appendChild(el("option", { value: "", text: "（選ぶ）" }));
        choices.forEach(function (c) { input.appendChild(el("option", { value: c, text: c })); });
        if (cur && choices.indexOf(cur) < 0)
          input.appendChild(el("option", { value: cur, text: cur + "（CIP に無い値）" }));
        input.value = cur;
      } else {
        input = el("input", { id: id, name: fd.key, maxlength: "200" });
        input.value = cur;
      }
      if (!o.editable) input.setAttribute("disabled", "disabled");
      var row = el("p", null, [lab, input]);
      if (fd.hint) row.appendChild(el("span", { "class": "np-sub", text: " " + fd.hint }));
      f.appendChild(row);
      if (fd.key === "copy_recipe_from" && o.configured && o.editable) f.appendChild(similarPicker(pid, f, input));
      if (fd.key === "code" && o.configured && o.editable) row.appendChild(codeSuggest(pid, f, input));
    });
    if (o.vocab.cat1 === null) f.appendChild(el("p", { "class": "np-sub",
      text: "分類は、CIP の登録口ができるまで既存の値と照らせません。CIP の画面の表記どおりに入れてください。" }));

    var list = t.errors.map(function (m) { return el("li", { text: "止まる: " + m }); })
      .concat(t.warnings.map(function (m) { return el("li", { text: "注意: " + m }); }));
    if (list.length) f.appendChild(el("ul", { "class": "np-miss" }, list));

    var bar = el("p", { "class": "np-sub" });
    if (o.editable) bar.appendChild(el("button", { type: "submit", text: "下書きを保存" }));
    var reg = el("button", { type: "button", text: "CIP に登録する" });
    var why = !o.configured ? "（CIP の登録口がまだありません）"
      : !o.can_register ? "（G5 を判定できる業務ロールの人だけが登録できます）"
      : t.state === "未着手" ? "（先に下書きを保存してください）"
      : t.errors.length ? "（止まる項目を直してください）" : "";
    if (why || !o.editable) reg.setAttribute("disabled", "disabled");
    bar.appendChild(txt(" "));
    bar.appendChild(reg);
    if (why) bar.appendChild(txt(" " + why));
    f.appendChild(bar);

    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var obj = { variant_id: vid };
      o.fields.forEach(function (fd) { obj[fd.key] = f.elements[fd.key].value; });
      Array.prototype.forEach.call(f.querySelectorAll('[data-np-dirty="1"]'), function (x) { x.removeAttribute("data-np-dirty"); });  // 保存するので書きかけではない
      post("/api/projects/" + pid + "/seisan-draft", obj)
        .then(function () { go(); }).catch(function (e) { err(bar, e); });
    });
    reg.addEventListener("click", function () {
      var code = (t.draft && t.draft.code) || "";
      if (!window.confirm("保存済みの下書きで、CIP に共通商品コード「" + code
        + "」を登録します。CIP の商品マスタに入り、取り消しは CIP の画面で行います。よろしいですか")) return;
      post("/api/projects/" + pid + "/seisan-register", { variant_id: vid })
        .then(function (r) {
          if (r.copy_error) window.alert("登録しました。ただしレシピの複製は失敗しました: " + r.copy_error);
          go();
        }).catch(function (e) { err(bar, e); });
    });
    w.appendChild(f);

    // もう1つの経路: seisan の画面で登録した
    if (o.can_register && o.editable) {
      var g = el("form", { "class": "np-inline" });
      var cid = "szc-" + pid + "-" + (vid || "0");
      g.appendChild(el("label", { "for": cid, text: "CIP の画面で登録した場合 — 共通商品コード " }));
      g.appendChild(el("input", { id: cid, name: "code", maxlength: "64" }));
      g.appendChild(el("button", { type: "submit", text: "記録する" }));
      g.addEventListener("submit", function (ev) {
        ev.preventDefault();
        post("/api/projects/" + pid + "/seisan-code", { variant_id: vid, code: g.elements.code.value })
          .then(function () { go(); }).catch(function (e) { err(g, e); });
      });
      w.appendChild(g);
    }
    return w;
  }

  /** レシピ複製元を、seisan の既存商品から分類で探して選ぶ。**商品名は出ない**（seisan が返さない）。 */
  function similarPicker(pid, f, input) {
    var w = el("div");
    var btn = el("button", { type: "button", text: "似ている商品を探す（上の分類で絞ります）" });
    w.appendChild(btn);
    btn.addEventListener("click", function () {
      var q = ["cat1", "cat2", "cat3"].filter(function (k) { return f.elements[k].value; })
        .map(function (k) { return k + "=" + encodeURIComponent(f.elements[k].value); });
      while (w.childNodes.length > 1) w.removeChild(w.lastChild);
      if (!q.length) { w.appendChild(el("p", { "class": "np-err", text: "先に大分類を選んでください" })); return; }
      api("/api/projects/" + encodeURIComponent(pid) + "/seisan-similar?" + q.join("&")).then(function (r) {
        if (!r.rows.length) { w.appendChild(el("p", { "class": "np-note", text: "この分類の商品は CIP にありません。" })); return; }
        w.appendChild(el("p", { "class": "np-sub", text: r.rows.length + " 件（レシピのある商品が先。最大50件）。行の「選ぶ」で複製元に入ります。" }));
        w.appendChild(table(["コード", "販売タイプ", "分類", "形状", "サイズ", "色", "レシピ", ""],
          r.rows.map(function (x) {
            var pick = el("button", { type: "button", text: "選ぶ" });
            pick.addEventListener("click", function () { input.value = x.code; input.focus(); });
            return el("tr", null, [el("td", { text: x.code }), el("td", { text: dash(x.sales_type) }),
              el("td", { text: [x.cat1, x.cat2, x.cat3].filter(Boolean).join(" / ") }),
              el("td", { text: dash(x.shape) }), el("td", { text: dash(x.size) }), el("td", { text: dash(x.color) }),
              el("td", { text: x.has_recipe ? "あり" : "なし" }), el("td", null, [pick])]);
          })));
      }).catch(function (e) { w.appendChild(el("p", { "class": "np-err", text: e.message })); });
    });
    return w;
  }

  /** 第3段/第4段でしか自動化できない項目を、人が確認したと記録する。
   *  **「無い」を「有る」に化けさせないため、誰がいつ確認したかを残す。** */
  function checkForm(pid, m) {
    var f = el("form", { "class": "np-inline" });
    f.appendChild(el("input", { name: "note", placeholder: "根拠（どこで確認したか）",
      "aria-label": "根拠" }));
    f.appendChild(el("button", { type: "submit", text: "確認した" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/projects/" + pid + "/check",
        { item_key: m.key, done: "1", note: f.elements.note.value })
        .then(function () { go(); })
        .catch(function (e) { f.appendChild(el("span", { "class": "np-err", text: e.message })); });
    });
    return f;
  }

  // ══════════════════════════════════════════════════════
  // ChatWork で頼む（2026-11-09 十文字さん・ADR-135）。「FUN 商品開発」へ TO 付きで承認・確認・依頼・催促を送る。
  // **押す前に、送る文面と TO の相手をそのまま見せる**（ChatWork は取り消せない・ADR-034）。送るのは「この文面で送る」を押したときだけ
  // ══════════════════════════════════════════════════════
  function askBtn(kind, id, gate, label, purpose, small) {
    var bt = el("button", { type: "button", "class": "np-btn-cw" + (small ? " np-btn-sm" : ""), text: label });
    bt.addEventListener("click", function () { openAsk(kind, id, gate || "", purpose, label); });
    return bt;
  }
  function openAsk(kind, id, gate, purpose, label) {
    var dlg = el("dialog", { "class": "np-ask", "aria-label": label });
    var area = el("div", { "class": "np-edit-area" });
    dlg.appendChild(area);
    area.appendChild(el("h3", { text: label + "（ChatWork「FUN 商品開発」へ）" }));
    var sel = el("select", { "aria-label": "何を頼むか" });
    var opts = (kind === "gate" || kind === "plan") ? ["承認", "確認", "催促"] : ["依頼", "確認", "催促"];
    var word = { "承認": "承認のお願い", "確認": "確認のお願い", "依頼": "お願い（タスクの依頼）", "催促": "催促" };
    opts.forEach(function (x) { var o = el("option", { value: x, text: word[x] }); if (x === purpose) o.setAttribute("selected", "selected"); sel.appendChild(o); });
    var note = el("textarea", { rows: "2", placeholder: "ひとこと（なくても送れます）", "aria-label": "ひとこと" });
    var toP = el("p");
    // 文面は画面で直せる（2026-11-09 十文字さん）。TO の行だけは直せない（宛先はアプリが決める）
    var toLine = el("p", { "class": "np-ask-to" });
    var pre = el("textarea", { "class": "np-ask-text", rows: "12", "aria-label": "送る文面（直せます）" });
    var edited = false, ready = false;
    var redo = el("button", { type: "button", "class": "np-btn-sm", text: "文面を作り直す（直したところは消えます）", hidden: "hidden" });
    function grow() { pre.style.height = "auto"; pre.style.height = Math.min(pre.scrollHeight + 4, window.innerHeight * 0.45) + "px"; }
    var blk = el("div");
    var lastP = el("p", { "class": "np-sub" });
    var st = el("span", { "class": "np-status", role: "status" });
    var send = el("button", { type: "button", "class": "np-btn-primary", text: "この文面で ChatWork に送る" });
    var close = el("button", { type: "button", text: "閉じる" });
    area.appendChild(el("label", { text: "何を頼むか" })); area.appendChild(sel);
    area.appendChild(el("label", { text: "ひとこと" })); area.appendChild(note);
    area.appendChild(toP);
    area.appendChild(el("label", { text: "送る文面（直せます。直した文面をそのまま送ります）" })); area.appendChild(toLine); area.appendChild(pre);
    area.appendChild(el("p", { "class": "np-sub" }, [txt("先頭の TO の行は直せません。[toall]・[To:]・[rp] は効かないように変えて送ります。 "), redo]));
    area.appendChild(blk); area.appendChild(lastP);
    area.appendChild(el("p", { "class": "np-note", text: "ChatWork は取り消せません。文面と TO の相手を確かめてから送ってください。送り主は FUN-CREATE BOT で、本文に「依頼した人」としてあなたの名前が入ります。" }));
    area.appendChild(el("p", { "class": "np-btnrow" }, [send, txt(" "), close, txt(" "), st]));
    function q() {
      return "kind=" + encodeURIComponent(kind) + "&id=" + encodeURIComponent(id) + "&gate=" + encodeURIComponent(gate)
        + "&purpose=" + encodeURIComponent(sel.value) + "&note=" + encodeURIComponent(note.value);
    }
    var first = true, seq = 0;
    function refresh() {
      var my = ++seq;
      send.disabled = true;
      api("/api/ask?" + q()).then(function (c) {
        if (my !== seq) return;
        if (first && (c.last.length || c.default_purpose === "催促") && sel.value !== "催促") {   // 前に送ってある・期限切れなら催促から
          first = false; sel.value = "催促"; return refresh();
        }
        first = false;
        toP.textContent = "TO: " + (c.to.length ? c.to.map(function (x) { return x.name + (x.account_id ? "" : "（宛先不明）"); }).join("・") : "なし");
        toLine.textContent = c.to_line;
        if (!edited) { pre.value = c.body; grow(); }
        else redo.removeAttribute("hidden");
        while (blk.firstChild) blk.removeChild(blk.firstChild);
        c.blockers.forEach(function (b) { blk.appendChild(el("p", { "class": "np-warn", text: "送れません: " + b })); });
        lastP.textContent = c.last.length ? "前に送ったもの: " + c.last.map(function (x) {
          return x.sent_at.slice(0, 16) + " " + x.purpose + "（" + x.sent_by + " → " + x.to.join("・") + "）"; }).join(" ／ ") : "まだ送っていません。";
        ready = c.ready;
        send.disabled = !(ready && pre.value.trim());
      }).catch(function (e) { if (my === seq) { toLine.textContent = "文面を作れませんでした: " + e.message; send.disabled = true; } });
    }
    var tm = null;
    pre.addEventListener("input", function () { edited = true; grow(); send.disabled = !(ready && pre.value.trim()); });
    redo.addEventListener("click", function () { edited = false; redo.setAttribute("hidden", "hidden"); refresh(); });
    sel.addEventListener("change", refresh);
    note.addEventListener("input", function () { clearTimeout(tm); tm = setTimeout(refresh, 400); });
    close.addEventListener("click", function () { dlg.close(); });
    dlg.addEventListener("close", function () { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); });
    send.addEventListener("click", function () {
      send.disabled = true; st.textContent = "送っています…";
      var o = { kind: kind, id: id, gate: gate, purpose: sel.value, note: note.value };
      if (edited) o.body = pre.value;
      post("/api/ask/send", o)
        .then(function (r) { st.textContent = "送りました（TO: " + r.to.join("・") + "）"; close.textContent = "閉じる"; setTimeout(function () { dlg.close(); }, 1800); })
        .catch(function (e) { st.textContent = e.message; send.disabled = false; });
    });
    document.body.appendChild(dlg);
    dlg.showModal();
    refresh();
  }

  /** ゲートの判定。**理由は選択式**（F-6-5・B-14）。 */
  function gateForm(d, ng, meta) {
    var can = d.can_approve && d.can_approve[ng.gate];
    var w = el("div");
    var rl = (meta.roles || []).reduce(function (a, r) { a[r.code] = r.label; return a; }, {});
    w.appendChild(el("p", { "class": "np-sub",
      text: ng.gate + " " + ng.name + " の承認者（業務ロール）: "
        + ng.approver_role.map(function (c) { return rl[c] || c; }).join("／")
        + "　あなたの業務ロール: " + (d.my_roles.length
          ? d.my_roles.map(function (c) { return rl[c] || c; }).join("／") : "なし") }));
    if (!can) {
      w.appendChild(el("p", { "class": "np-warn",
        text: "あなたはこのゲートを判定できません。承認資格はアプリ権限（admin/user）ではなく業務ロールで決まります。" }));
      // 判定できる人へ ChatWork で頼む（ADR-135）
      w.appendChild(btnRow([askBtn("gate", d.id, ng.gate, "ChatWork で承認依頼する", "承認"), txt(" "),
        askBtn("gate", d.id, ng.gate, "確認依頼をする", "確認")]));
      return w;
    }
    var f = el("form", { "class": "np-inline" });
    var res = el("select", { name: "result", "aria-label": "判定" });
    ["通過", "差戻し", "保留", "中止"].forEach(function (x) {
      res.appendChild(el("option", { value: x, text: x }));
    });
    f.appendChild(res);
    var reason = el("select", { name: "reason_code", "aria-label": "理由（選択式）" });
    function fillReasons() {
      reason.innerHTML = "";
      var list = res.value === "保留" ? meta.reasons.hold
        : res.value === "中止" ? meta.reasons.abort : [];
      reason.disabled = !list.length;
      if (!list.length) { reason.appendChild(el("option", { value: "", text: "理由は不要" })); return; }
      reason.appendChild(el("option", { value: "", text: "理由を選ぶ（必須）" }));
      list.forEach(function (x) { reason.appendChild(el("option", { value: x.code, text: x.label })); });
    }
    res.addEventListener("change", fillReasons); fillReasons();
    f.appendChild(reason);
    f.appendChild(el("input", { name: "comment", placeholder: "コメント", "aria-label": "コメント" }));
    f.appendChild(el("button", { type: "submit", text: "記録する" }));
    var msg = el("span", { "class": "np-sub" });
    f.appendChild(msg);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/gates/" + d.id + "/" + ng.gate, {
        result: res.value, reason_code: reason.value || "",
        comment: f.elements.comment.value
      }).then(function () { go(); })
        .catch(function (e) { msg.textContent = " " + e.message; });
    });
    if (d.missing.length) w.appendChild(el("p", { "class": "np-sub",
      text: "欠けているものが " + d.missing.length + " 件あります。通過させると、その内容が判定の記録に残ります。" }));
    w.appendChild(f);
    return w;
  }

  // ══════════════════════════════════════════════════════
  // タスク（画面設計 3-10・重点2）
  // **1画面＋期間フィルタ。既定は「期限切れ＋今日」。**
  // ══════════════════════════════════════════════════════
  var WHEN_LABEL = {
    "overdue+today": "期限切れ＋今日（既定）", "overdue": "期限切れ", "today": "今日",
    "+1": "+1", "+2": "+2", "+3": "+3", "+4": "+4", "+5": "+5", "+6": "+6",
    "week": "今週", "next7": "7日先まで（未完）", "none": "期限なし", "all": "すべて"
  };
  var TAB_LABEL = { project: "案件タスク", work: "案件外の仕事", request: "他部署への依頼" };

  /** 担当のまとめ割り振り（ADR-106）。案件 × ロールで「まだ担当のいないタスク」を数え、人を選んでまとめて入れる。
   *  **入っている担当は変えない**（空の行だけ）。担当が入ると、その人のカレンダーのタスクにも出る */
  function viewAssign() {
    loading();
    Promise.all([api("/api/tasks/unassigned"), api("/api/users")]).then(function (r) {
      var d = r[0], users = r[1].rows, b = clear();
      setTitle("担当のまとめ割り振り");
      b.appendChild(btnRow([navBtn("#/tasks", "タスクへ戻る")]));
      b.appendChild(el("p", { "class": "np-note", text: "まだ担当のいない未完了のタスクを、案件とロールごとにまとめています。人を選んで「入れる」を押すと、その行のタスクにまとめて担当が入ります。すでに担当の入っているタスクは変えません。担当が入ったタスクは、その人のカレンダー（Calendar アプリ）のタスクにも出ます。" }));
      b.appendChild(kpiRow([kpi("担当のいない未完了のタスク", d.total + " 件"), kpi("案件 × ロール", d.rows.length + " 行"),
        kpi("案件外の仕事", d.work.reduce(function (a, w) { return a + w.n; }, 0) + " 件")]));
      if (!d.can_assign) b.appendChild(el("p", { "class": "np-warn", text: "割り振れるのは、商品開発部・管理者・社長の業務ロールの人です。見ることはできます。" }));
      function picker(row, kind) {
        var td = el("td", { "class": "np-nowrap" });
        if (!d.can_assign) return td;
        var sel = el("select", { "aria-label": "割り振る人" });
        sel.appendChild(el("option", { value: "", text: "（人を選ぶ）" }));
        var pref = (d.members[row.role] || []);
        users.slice().sort(function (a, b2) { return (pref.indexOf(b2.user_id) >= 0) - (pref.indexOf(a.user_id) >= 0) || a.user_id.localeCompare(b2.user_id); })
          .forEach(function (u) { sel.appendChild(el("option", { value: u.user_id, text: u.user_id + (u.name && u.name !== u.user_id ? " " + u.name : "") + (pref.indexOf(u.user_id) >= 0 ? "（このロール）" : "") })); });
        var bt = el("button", { type: "button", text: "入れる" });
        var st = el("span", { "class": "np-status", role: "status" });
        bt.addEventListener("click", function () {
          if (!sel.value) { st.textContent = "人を選んでください"; return; }
          bt.setAttribute("disabled", "disabled"); st.textContent = "入れています…";
          post("/api/tasks/assign-bulk", { kind: kind, project_id: row.project_id || "", role: row.role || "", assignee: sel.value })
            .then(function (res) { st.textContent = res.assigned + " 件に入れました"; bt.textContent = "済み"; })
            .catch(function (e) { st.textContent = "できませんでした: " + e.message; bt.removeAttribute("disabled"); });
        });
        td.appendChild(sel); td.appendChild(txt(" ")); td.appendChild(bt); td.appendChild(txt(" ")); td.appendChild(st);
        return td;
      }
      // 2026-10-18 通しの点検: 発売済の案件にも未完了のタスクが残っている（シートで閉じていなかったもの）
      if (d.rows.some(function (x) { return x.stage === "発売済"; }))
        b.appendChild(el("p", { "class": "np-note", text: "「（発売済）」の案件に残っているタスクは、担当を入れる前に、もう済んでいないか（完了か対象外にできないか）を確かめてください。" }));
      if (!d.rows.length) b.appendChild(el("p", { "class": "np-note", text: "担当のいない未完了の案件タスクはありません。" }));
      else b.appendChild(el("div", { "class": "np-tablewrap" }, [table(["案件", "発売予定日", "ロール（シートの担当者）", "件数", "いちばん早い期限", "割り振る人"],
        d.rows.map(function (x) {
          var nm = [el("a", { href: "#/projects/" + encodeURIComponent(x.project_id), text: x.internal_name || x.project_id })];
          if (x.stage === "発売済") nm.push(txt("（発売済）"));
          return el("tr", null, [el("td", null, nm),
            el("td", { "class": "np-nowrap", text: dash(x.launch_date) }), el("td", { text: x.role_label || "（ロールなし）" }),
            el("td", { "class": "np-num", text: String(x.n) }), el("td", { "class": "np-nowrap", text: dash(x.first_due) }), picker(x, "task")]);
        }))]));
      if (d.work.length) {
        b.appendChild(el("h2", { text: "案件外の仕事" }));
        b.appendChild(table(["ロール", "件数", "いちばん早い期限", "割り振る人"], d.work.map(function (x) {
          return el("tr", null, [el("td", { text: x.role_label || "（ロールなし）" }), el("td", { "class": "np-num", text: String(x.n) }),
            el("td", { "class": "np-nowrap", text: dash(x.first_due) }), picker(x, "work")]);
        })));
      }
      b.appendChild(btnRow([navBtn("#/tasks/assign", "数え直す")]));
    }).catch(fail);
  }

  /** 繰り返しの仕事（ADR-108）。毎年・毎月・毎週は、時期が近づいたら「案件外の仕事」に起きる。毎日は一覧で見るだけ */
  var WEEKDAY = "月火水木金土日";
  /** 一覧の行で「使う／使わない」を切り替える（点検 M-6）。時期が未定の行は押せない */
  function routineQuick(x, canEdit) {
    var w = el("div");
    var st = el("span", { "class": "np-status", role: "status" });
    if (!canEdit) { w.appendChild(txt(x.active ? "使う" : "使わない")); }
    else {
      w.className = "np-choice";
      var und = /（(月|日)が未定）/.test(x.rule || "");
      [["1", "使う"], ["0", "使わない"]].forEach(function (o) {
        var on = String(x.active ? 1 : 0) === o[0];
        var bt = el("button", { type: "button", "aria-pressed": String(on), text: o[1] });
        if (o[0] === "1" && und && !on) { bt.setAttribute("disabled", "disabled"); bt.setAttribute("title", "時期が未定です。「直す」で時期を入れてください"); }
        bt.addEventListener("click", function () {
          if (on) return;
          st.textContent = "保存中…";
          post("/api/routines/" + x.id + "/quick", { active: o[0] }).then(function () { viewRoutines(); })
            .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
        });
        w.appendChild(bt); w.appendChild(txt(" "));
      });
      if (und) w.appendChild(el("div", { "class": "np-sub", text: "時期が未定のため「使う」にできません" }));
    }
    if (x.note) w.appendChild(el("div", { "class": "np-sub", text: x.note }));
    w.appendChild(st);
    return w;
  }
  function routineAssignee(x) {
    var sel = userSelect("assignee", x.assignee || "");
    var st = el("span", { "class": "np-status", role: "status" });
    sel.addEventListener("change", function () {
      st.textContent = "保存中…";
      post("/api/routines/" + x.id + "/quick", { field: "assignee", assignee: sel.value }).then(function () { st.textContent = "保存しました"; })
        .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
    });
    return el("span", null, [sel, txt(" "), st]);
  }
  function viewRoutines(after) {
    loading();
    Promise.all([api("/api/routines"), api("/api/meta")]).then(function (r) {
      var d = r[0], meta = r[1], b = clear();
      setTitle("繰り返しの仕事（ルーティン）");
      b.appendChild(btnRow([navBtn("#/tasks", "タスクへ戻る")]));
      b.appendChild(el("p", { "class": "np-note", text: "毎年・毎月・毎週の仕事は、時期が近づくと（毎週は6日前・毎月は14日前・毎年は30日前）「案件外の仕事」に1件ずつ起きます。担当が入っていれば、その人のカレンダーのタスクにも出ます。毎日の仕事はタスクにせず、ここで見るだけです。「使わない」にしてある行は起きません。" }));
      var c = d.counts || {};
      b.appendChild(kpiRow([kpi("毎年", (c.yearly || 0) + " 件"), kpi("毎月", (c.monthly || 0) + " 件"), kpi("毎週", (c.weekly || 0) + " 件"),
        kpi("毎日（見るだけ）", (c.daily || 0) + " 件"), kpi("使う", d.active + " 件", "残りは「使わない」")]));
      if (d.ai) b.appendChild(aiRunCard(d.ai, { title: "自動化の AI 案", endpoint: "/api/routines/ai", what: "案のまだ無い仕事",
        desc: "AI が、各仕事を自動化（または AI で軽く）できるか・どうやって・人が残すところ・効果の大きさ（大・中・小）の案を出します。時間（分）は出しません。良さそうなら「自動化依頼にする」で依頼の下書きができます（送りはしません）。"
          + (d.ai.pending ? " いま決めていない案: " + d.ai.pending + " 件。" : "") }));
      var slot = el("div");
      function form(x) {
        x = x || { cadence: "weekly", active: 1 };
        var f = el("form", { "class": "np-field" });
        f.appendChild(el("h3", { text: x.id ? "直す: " + x.title : "繰り返しの仕事を足す" }));
        var cad = el("select", { name: "cadence", "aria-label": "繰り返し" });
        d.cadences.forEach(function (k) { var o = el("option", { value: k.code, text: k.label }); if (k.code === x.cadence) o.setAttribute("selected", "selected"); cad.appendChild(o); });
        function inp(name, label, size, val, ph) { return el("label", null, [label + " ", el("input", { name: name, size: size, value: val === null || val === undefined ? "" : String(val), placeholder: ph || "" })]); }
        var wd = el("span");
        var cur = (x.weekdays || "").split(",");
        WEEKDAY.split("").forEach(function (ch, i) {
          var cb = el("input", { type: "checkbox", name: "wd", value: String(i) }); if (cur.indexOf(String(i)) >= 0) cb.setAttribute("checked", "checked");
          wd.appendChild(el("label", null, [cb, txt(ch)])); wd.appendChild(txt(" "));
        });
        var act = el("input", { type: "checkbox", name: "active" }); if (x.active) act.setAttribute("checked", "checked");
        f.appendChild(el("p", null, [inp("title", "何をするか（必須）", 30, x.title), txt(" "), cad]));
        var mY = inp("months", "月（毎年・例 4,8,12）", 10, x.months);
        var pY = el("p", null, [mY, txt(" "), inp("day", "日（1〜31 か 月末）", 5, x.day === "last" ? "月末" : x.day)]);
        var pW = el("p", null, [txt("曜日（毎週） "), wd]);
        var pD = el("p", null, [inp("timing", "いつ（毎日・例 出勤時）", 14, x.timing)]);
        f.appendChild(pY); f.appendChild(pW); f.appendChild(pD);
        function show() { var v = cad.value; pY.hidden = !(v === "yearly" || v === "monthly"); mY.hidden = v !== "yearly"; pW.hidden = v !== "weekly"; pD.hidden = v !== "daily"; }
        cad.addEventListener("change", show); show();
        f.appendChild(el("p", null, [txt("ロール "), roleSelect(meta, x.role), txt(" "), userSelect("assignee", x.assignee || ""), txt(" "), inp("hours", "時間", 4, x.hours), txt(" "), inp("lead_days", "何日前に起こすか", 4, x.lead_days, "既定")]));
        f.appendChild(el("p", null, [inp("reason", "なぜ（実行理由）", 30, x.reason), txt(" "), inp("manual", "マニュアル・記入シート", 30, x.manual)]));
        f.appendChild(el("p", null, [el("label", null, [act, txt(" 使う（時期が来たら仕事を起こす）")]), txt(" "), inp("note", "メモ", 24, x.note)]));
        var st = el("span", { "class": "np-status", role: "status" });
        f.appendChild(el("p", null, [el("button", { type: "submit", text: x.id ? "直す" : "足す" }), txt(" "), st]));
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var o = { id: x.id ? String(x.id) : "", cadence: cad.value, active: act.checked ? "1" : "0", role: f.elements.role.value,
            weekdays: Array.prototype.filter.call(f.querySelectorAll("input[name=wd]"), function (c2) { return c2.checked; }).map(function (c2) { return c2.value; }).join(",") };
          ["title", "months", "day", "timing", "assignee", "hours", "lead_days", "reason", "manual", "note"].forEach(function (k) { o[k] = f.elements[k].value; });
          st.textContent = "保存中…";
          post("/api/routines", o).then(function () { viewRoutines(); }).catch(function (e) { st.textContent = "できませんでした: " + e.message; });
        });
        return f;
      }
      ["yearly", "monthly", "weekly", "daily"].forEach(function (k) {
        var rows = d.rows.filter(function (x) { return x.cadence === k; });
        if (!rows.length) return;
        var card = el("div", { "class": "np-card" });
        card.appendChild(el("h2", { text: (d.cadences.filter(function (c2) { return c2.code === k; })[0] || {}).label }));
        var head = k === "daily" ? ["いつ", "何をするか", "なぜ", "マニュアル・記入シート", "状態", ""] : ["時期", "何をするか", "次の回", "ロール・担当", "前の回", "状態", ""];
        card.appendChild(el("div", { "class": "np-tablewrap" }, [table(head, rows.map(function (x) {
          var a = el("td");
          if (d.can_edit) { var e1 = el("button", { type: "button", text: "直す" }); e1.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(x)); slot.scrollIntoView({ block: "nearest" }); }); a.appendChild(e1); }
          var state = el("td", null, [routineQuick(x, d.can_edit)]);
          var manual = x.manual && /^https?:\/\//i.test(x.manual) ? el("a", { href: x.manual, rel: "noopener noreferrer", target: "_blank", text: "開く" }) : txt(dash(x.manual));
          var ap = routineAiProp((d.ai_props || {})[String(x.id)], d.can_edit);
          if (k === "daily") return el("tr", null, [el("td", { text: dash(x.timing) }), el("td", null, [txt(x.title), ap]), el("td", { text: dash(x.reason) }), el("td", null, [manual]), state, a]);
          return el("tr", null, [el("td", { "class": "np-nowrap", text: x.rule }), el("td", null, [txt(x.title), x.reason ? el("div", { "class": "np-sub", text: x.reason }) : txt(""), ap]),
            el("td", { "class": "np-nowrap", text: x.active ? dash(x.next) : "—" }), el("td", null, [txt(dash(x.role_label)), d.can_edit ? el("div", null, [routineAssignee(x)]) : txt(x.assignee ? "・" + x.assignee : "")]),
            el("td", { "class": "np-nowrap", text: x.last ? x.last.occurs_on + "（" + (x.last.status || "—") + "）" : "—" }), state, a]);
        }))]));
        b.appendChild(card);
      });
      b.appendChild(slot);
      if (d.can_edit) { var add = el("button", { type: "button", "class": "np-btn", text: "繰り返しの仕事を足す" }); add.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(null)); }); b.appendChild(btnRow([add])); }
      else b.appendChild(el("p", { "class": "np-note", text: "登録・修正できるのは、商品開発部・管理者・社長の業務ロールの人です。" }));
    }).catch(fail);
  }

  /** ダッシュボードの「自分のやること」の行 → タスクの画面のその行（点検 H-2）。ダッシュボードは見るだけ、変えるのはタスクの画面 */
  function myTaskHref(t, today) {
    var when = t.due_on < today ? "overdue" : t.due_on === today ? "today" : "next7";
    var tab = t.kind === "work" ? "work" : "project";
    var key = t.kind === "work" ? "work_item-" + t.work_id : "task-" + t.id;
    return "#/tasks?when=" + when + "&tab=" + tab + "&mine=1&focus=" + key;
  }
  function viewTasks() {
    loading();
    var q = hashQuery();
    var when = q.get("when") || "overdue+today";
    var tab = q.get("tab") || "project";
    var focus = q.get("focus");
    var mine, mq;
    var roleQ = q.get("role") || "";                                      // 担当区分で絞る（ADR-123）
    api("/api/tasks?when=" + encodeURIComponent(when) + "&tab=" + encodeURIComponent(tab) + (q.get("mine") ? "&mine=" + q.get("mine") : "")
        + (roleQ ? "&role=" + encodeURIComponent(roleQ) : ""))
      .then(function (d) {
        mine = !!d.mine; mq = (mine ? "&mine=1" : "&mine=0") + (roleQ ? "&role=" + encodeURIComponent(roleQ) : "");  // 既定はサーバが決める
        var b = clear();
        setTitle("タスク", "／ " + (WHEN_LABEL[when] || when));

        // タブ
        var tabs = el("div", { "class": "np-filters", role: "tablist" });
        Object.keys(TAB_LABEL).forEach(function (k) {
          tabs.appendChild(el("a", {
            href: "#/tasks?when=" + encodeURIComponent(when) + "&tab=" + k + mq,
            text: TAB_LABEL[k], "aria-current": k === tab ? "true" : null
          }));
        });
        b.appendChild(tabs);

        // 「期限ごとの件数」のグラフは外した（2026-11-09 修正依頼書 H08: 件数では仕事量が分からない。時間に直す定義が
        // 複雑になるので削除を優先）。期間は下の絞り込みで選ぶ
        var fl = el("div", { "class": "np-filters" });
        ["overdue+today", "week", "next7", "none", "all"].forEach(function (k) {    // 期限なし: 手順書「期限なしを選ぶ」（2026-10-18）
          var n = mine ? undefined : d.counts[k];
          fl.appendChild(el("a", { href: "#/tasks?when=" + encodeURIComponent(k) + "&tab=" + tab + mq,
            text: WHEN_LABEL[k] + (n === undefined ? "" : " " + n), "aria-current": k === when ? "true" : null }));
        });
        b.appendChild(fl);
        // 自分の分だけ（担当者が自分＋自分の業務ロール）。ダッシュボードの「自分のやること」の続き
        var mf = el("div", { "class": "np-filters" });
        var rq = roleQ ? "&role=" + encodeURIComponent(roleQ) : "";
        mf.appendChild(el("a", { href: "#/tasks?when=" + encodeURIComponent(when) + "&tab=" + tab + "&mine=0" + rq, text: "全員の分", "aria-current": mine ? null : "true" }));
        mf.appendChild(el("a", { href: "#/tasks?when=" + encodeURIComponent(when) + "&tab=" + tab + "&mine=1" + rq, text: "自分の分だけ", "aria-current": mine ? "true" : null }));
        // 担当区分で絞る（他部署パートさんへの依頼中のタスクを一覧で見る、など・石原さんの依頼書 §3-4）
        var rs = el("select", { "aria-label": "担当区分で絞る" });
        rs.appendChild(el("option", { value: "", text: "担当区分（すべて）" }));
        api("/api/meta").then(function (m) {
          (m.roles || []).forEach(function (r) { var o = el("option", { value: r.code, text: r.label }); if (r.code === roleQ) o.setAttribute("selected", "selected"); rs.appendChild(o); });
        }).catch(function () { /* 読めなければ絞れないだけ */ });
        rs.addEventListener("change", function () {
          location.hash = "#/tasks?when=" + encodeURIComponent(when) + "&tab=" + tab + "&mine=" + (mine ? "1" : "0") + (rs.value ? "&role=" + encodeURIComponent(rs.value) : "");
        });
        mf.appendChild(rs);
        b.appendChild(btnRow([navBtn("#/tasks/assign", "担当をまとめて割り振る"), navBtn("#/routines", "繰り返しの仕事（ルーティン）")]));
        b.appendChild(mf);
        b.appendChild(el("p", { "class": "np-note",
          text: "きょうは " + d.today + " です。期限切れ " + d.overdue_total
            + " 件／期限なし " + d.no_due_total + " 件。ロールはその場で選び直せます。個人の担当は「担当をまとめて割り振る」で入れます（カレンダーに送るのは担当と期限のあるタスク）。" }));
        // 出すのは未着手・着手だけ。保留中の案件のタスクは外した数だけ知らせる（FR-336）
        if (d.held) b.appendChild(el("p", { "class": "np-sub", text: "保留中の案件のタスク " + d.held + " 件は出していません（案件の画面で見られます）。" }));

        if (!d.rows.length) {
          b.appendChild(el("p", { "class": "np-note",
            text: "この期間のタスクはありません。（期限切れ " + d.overdue_total
              + " 件・期限なし " + d.no_due_total + " 件は別にあります）" }));
        } else {
          var rows = [], sepDone = false, grp;
          // 案件タスクは案件ごとにまとめる（2026-12-11 石原さんの依頼 ①・FR-345）。並びはサーバーが決める（発売日の近い案件から）。
          // 見出しの行に案件名・発売日・件数。期限なしは案件の中の最後なので、全体の「ここから下は期限なし」は出さない
          var grpN = {};
          if (tab === "project") d.rows.forEach(function (t) { var k = t.project_id || ""; grpN[k] = (grpN[k] || 0) + 1; });
          d.rows.forEach(function (t) {
            if (tab === "project") {
              var gk = t.project_id || "";
              if (gk !== grp) {
                grp = gk;
                rows.push(el("tr", { "class": "np-grp" }, [el("th", { colspan: "7", scope: "colgroup" }, gk
                  ? [el("a", { href: "#/projects/" + gk, text: t.project }),
                     txt("（" + (t.launch_date ? "発売 " + t.launch_date : "発売日未定") + "・" + grpN[gk] + " 件）")]
                  : [txt("案件に紐づいていないタスク（" + grpN[gk] + " 件）")])]));
              }
            } else if (!t.due_on && !sepDone) {
              sepDone = true;
              rows.push(el("tr", { "class": "np-sep" }, [
                el("td", { colspan: "7", text: "ここから下は期限なし（" + d.no_due_total + "件）" })]));
            }
            // 期限切れ（未完）の行に左の帯と「！期限切れ n日」（FR-195 第2段）
            var late = !!(t.due_on && t.due_on < d.today && t.status !== "完了" && t.status !== "対象外");
            var fk = t.kind + "-" + t.id;
            rows.push(el("tr", { "data-tone": late ? "alert" : null, id: "np-row-" + fk, "data-focus": fk === focus ? "1" : null }, [
              el("td", null, [t.dept !== undefined && tab === "request" ? requestCell(t) : statusForm(t),
                t.sheet_diff ? el("div", null, [tag("シートと違う", "alert")]) : null]),
              t.dept !== undefined && tab === "request"
                ? el("td", { "class": "np-nowrap" }, [txt(dash(t.due_on)), late ? overdueFlag(t.due_on, d.today) : null])
                : dateEditCell(t.project_id ? "task" : "work", t, { after: late ? overdueFlag(t.due_on, d.today) : null }),
              el("td", null, [t.project_id
                ? el("a", { href: "#/projects/" + t.project_id, text: t.project })
                : t.origin_project_id ? el("a", { href: "#/projects/" + t.origin_project_id, text: "元の案件へ" })
                : txt("—")]),
              el("td", { "class": "np-what", text: t.title }),
              roleEditCell(t.project_id ? "task" : "work", t),
              el("td", { "class": "np-num", text: t.hours === null ? "—" : String(t.hours) }),
              // 「AI適用」「削減見込」はひな形の性質なので一覧から外した（点検 M-4）。量は下の見通しの表「AI削減可能h」で見る
              taskEditCell(t.project_id ? "task" : "work", t, null, t.project_id)
            ]));
          });
          b.appendChild(table(["進捗", "開始・期限", "案件", "タスク名", "ロール",
            "時間（h）", ""], rows));
          // ダッシュボードから来たときは、その行へ移って印を付ける（点検 H-2）
          var fr = focus && b.querySelector('tr[data-focus="1"]');
          if (fr) setTimeout(function () { fr.scrollIntoView({ block: "center" }); }, 0);
          else if (focus) b.insertBefore(el("p", { "class": "np-note", text: "選んだタスクはこの期間の一覧にありません（期限や進捗が変わったかもしれません）。" }), topOf(b));
        }
        if (tab === "work" || tab === "request") b.appendChild(workItemForm(tab));
        d.notes.forEach(function (n) { b.appendChild(el("p", { "class": "np-note", text: n })); });

        // 自動化依頼の入口は「設定」へ移した（2026-10-19 目視チェック「設定内に移動してほしい」）

        // ここから下は見通しの表（点検 M-4: 毎日の消し込みに要らない表が起票欄の下に続いていた）。最後にたたんだ箱へ移す
        var anN = b.children.length;
        // ロール別の負荷（F-5-5）
        b.appendChild(el("h2", { text: "ロール別の負荷（月 × ロール）" }));
        b.appendChild(el("p", { "class": "np-note", text: d.load.caption }));
        if (!d.load.months.length) {
          b.appendChild(el("p", { "class": "np-note",
            text: "積める行がありません。" + d.load.no_month_caption }));
        } else {
          var lr = [];
          d.load.months.forEach(function (m) {
            m.own.forEach(function (x) {
              lr.push(el("tr", null, [el("td", { text: m.month }),
                el("td", { text: x.role_label }),
                // **実作業と予備を1つの数にしない**（2026-09-23 の決定）
                el("td", { "class": "np-num", text: x.work_hours + "h" }),
                el("td", { "class": "np-num", text: x.reserve_hours + "h" }),
                el("td", { "class": "np-num", text: x.hours + "h" + (x.hours_unknown_n ? "（時間未入力 " + x.hours_unknown_n + " 件は入っていません）" : "") }),
                el("td", { "class": "np-num", text: String(x.n) }),
                el("td", { text: d.load.limit_label })]));
            });
            m.external.forEach(function (x) {
              lr.push(el("tr", null, [el("td", { text: m.month }),
                el("td", { text: x.role_label + "（他部署・試算対象外）" }),
                el("td", { "class": "np-num", text: x.work_hours + "h" }),
                el("td", { "class": "np-num", text: x.reserve_hours + "h" }),
                el("td", { "class": "np-num", text: x.hours + "h" }),
                el("td", { "class": "np-num", text: String(x.n) }),
                el("td", { text: "—" })]));
            });
          });
          // 自部署の月の合計を「実作業＋予備（斜線）」の積み上げで。**時間の空いた行は合計に入っていない**ので件数を語で添える。
          // 全行が空の月は棒を描かず「未計測」。他部署は同じ棒に積まない。上限は未設定なので線を引かない（2026-10-09 点検 1-3）
          var lpts = d.load.months.map(function (m) {
            var w = 0, r = 0, n = 0, u = 0;
            m.own.forEach(function (x) { w += x.work_hours; r += x.reserve_hours; n += x.n; u += x.hours_unknown_n || 0; });
            if (!n) return { x: m.month, y: 0, note: "行なし" };
            if (u === n) return { x: m.month, y: null, note: "時間未入力" + u };
            return { x: m.month, y: Math.round(w * 10) / 10, y2: Math.round(r * 10) / 10, note: u ? "未入力" + u : null };
          });
          b.appendChild(chartCard("自部署の月ごとの負荷（実作業h＋予備h・タスク実施月）", columns(lpts, { unit: "h", y2label: "予備",
            title: "自部署の月ごとの負荷" }), {
            legend: [{ mark: "■", label: "実作業（塗り）" }, { mark: "▨", label: "予備時間（斜線）" }],
            note: "棒の下の「未入力n」は時間の入っていない行の数で、合計に入っていません。全行が未入力の月は「未計測」。上限は未設定のため線を引いていません。",
            headers: ["月", "実作業h", "予備h", "件数", "時間未入力"], rows: d.load.months.map(function (m) {
              var w = 0, r = 0, n = 0, u = 0;
              m.own.forEach(function (x) { w += x.work_hours; r += x.reserve_hours; n += x.n; u += x.hours_unknown_n || 0; });
              return [m.month, Math.round(w * 10) / 10 + "h", Math.round(r * 10) / 10 + "h", n + " 件", u + " 件"]; }) }));
          var det = el("details", { "class": "np-more" });
          det.appendChild(el("summary", { text: "月 × ロールの表を開く" }));
          det.appendChild(table(["月（タスク実施月）", "ロール", "実作業h", "予備h",
                               "合計h", "件数", "上限"], lr));
          b.appendChild(det);
          b.appendChild(el("p", { "class": "np-note", text: d.load.reserve_caption }));
          b.appendChild(el("p", { "class": "np-note", text: d.load.external_caption }));
          b.appendChild(el("p", { "class": "np-note", text: d.load.no_month_caption }));
        }

        // テンプレートの標準工数。**見出しに「6フロー合算」を必ず付ける**（§5-6）
        var tt = d.template_totals;
        b.appendChild(el("h2", { text: "テンプレートの標準工数 — " + tt.caption }));
        b.appendChild(el("p", { "class": "np-warn",
          text: "この表は " + tt.caption + " です。"
            + "つまり 1本あたりではない 数字です。" + tt.per_project_caption }));
        b.appendChild(table(["ロール", "タスク数", "実作業h（6フロー合算）",
          "予備h（6フロー合算）", "AI削減可能h（6フロー合算）"],
          tt.by_role.map(function (r) {
            return el("tr", null, [
              el("td", { text: (r.role_label || "—") + (r.external ? "（他部署・試算対象外）" : "") }),
              el("td", { "class": "np-num", text: String(r.n) }),
              el("td", { "class": "np-num", text: r.work_hours + "h" }),
              el("td", { "class": "np-num", text: r.reserve_hours + "h" }),
              el("td", { "class": "np-num", text: r.ai_hours + "h" })]);
          })));
        b.appendChild(el("p", { "class": "np-note", text: tt.reserve_caption }));
        b.appendChild(table(["開発タイプ", "タスク数", "実作業h（1本あたり）",
                             "予備h（1本あたり）"],
          tt.by_flow.map(function (r) {
            return el("tr", null, [el("td", { text: r.label }),
              el("td", { "class": "np-num", text: String(r.n) }),
              el("td", { "class": "np-num", text: r.work_hours + "h" }),
              el("td", { "class": "np-num", text: r.reserve_hours + "h" })]);
          })));
        b.appendChild(el("p", { "class": "np-note",
          text: "⑦ページリニューアルはこの表に出ません。標準タスクが1行も定義されていないためです。" }));
        var an = el("details", { "class": "np-card np-analysis" }, [el("summary", { text: "見通しの表（ロール別の負荷・標準工数）— 毎日の消し込みには使いません" })]);
        while (b.children.length > anN) an.appendChild(b.children[anN]);
        b.appendChild(an);
      }).catch(fail);
  }

  /** 他部署への依頼。**受け側の完了をもって完了**（FR-48）。送った側の進捗だけでは閉じない */
  function requestCell(t) {
    var w = el("span");
    // FR-117。依頼日・受領日・完了日。止まっている段を日数で見せる
    var dy = t.days || {};
    var line = "依頼 " + (t.created_at || "—").slice(0, 10)
      + "／受領 " + (t.received_at ? t.received_at.slice(0, 10) + "（" + dy.to_receive + "日）" : "まだ（" + dash(dy.to_receive) + "日たっています）")
      + "／完了 " + (t.accepted_at ? t.accepted_at.slice(0, 10) + "（受領から " + dy.to_finish + "日）" : "まだ");
    if (t.accepted_at) { w.appendChild(txt(line)); return w; }
    w.appendChild(statusForm(t));
    if (!t.received_at) {
      var rb = el("button", { type: "button", text: "受け側が受け取った" });
      rb.addEventListener("click", function () {
        post("/api/work-items/" + t.id + "/receive", {}).then(function () { go(); }).catch(function (e) { alert(e.message); });
      });
      w.appendChild(txt(" ")); w.appendChild(rb);
    }
    var bt = el("button", { type: "button", text: "受け側が完了" });
    bt.addEventListener("click", function () {
      if (!window.confirm("依頼先（" + (t.dept || "—") + "）が完了したことを記録して閉じます。よろしいですか")) return;
      post("/api/work-items/" + t.id + "/accept", {}).then(function () { go(); }).catch(function (e) { alert(e.message); });
    });
    w.appendChild(txt(" ")); w.appendChild(bt);
    w.appendChild(el("span", { "class": "np-sub", text: " 依頼先: " + (t.dept || "—") + "　" + line }));
    return w;
  }

  /** 案件外の仕事・他部署への依頼を起票する（FR-47・FR-48）。同じ工数勘定に載る */
  function workItemForm(tab) {
    var f = el("form", { "class": "np-field" });
    var kind = tab === "request" ? "他部署依頼" : "案件外";
    f.appendChild(el("p", { "class": "np-sub", text: (kind === "他部署依頼" ? "他部署への依頼を起票（受け側の完了をもって完了）" : "案件に紐づかない仕事を起票（FBA納品・BtoB整備・旧商品修正・仕組み化など）") }));
    var title = el("input", { name: "title", size: "28", "aria-label": "何をするか" });
    var cat = el("input", { name: "category", size: "10", "aria-label": "区分" });
    var dept = el("input", { name: "dept", size: "10", "aria-label": "依頼先の部署" });
    var due = el("input", { name: "due_on", type: "date", "aria-label": "期限" });
    var hours = el("input", { name: "hours", size: "4", "aria-label": "時間" });
    var who = userSelect("assignee", "");
    var role = roleSelect({}, "");
    api("/api/meta").then(function (m) { (m.roles || []).forEach(function (r) { role.appendChild(el("option", { value: r.code, text: r.label })); }); })
      .catch(function () { /* ロールが読めなければ担当で */ });
    var p1 = el("p", null, [txt("何をするか "), title, txt(" 区分 "), cat]);
    if (kind === "他部署依頼") { p1.appendChild(txt(" 依頼先（必須） ")); p1.appendChild(dept); }
    var p2 = el("p", null, [txt("担当 "), who, txt(" ロール "), role,
      el("span", { "class": "np-sub", text: kind === "案件外" ? "　どちらか1つは必須（両方空だと、誰の「自分のやること」にも出ません）" : "　受け側で決めるなら空のままで構いません" })]);
    var msg = el("span", { "class": "np-status", role: "status" });
    var bar = el("p", null, [txt("期限 "), due, txt(" 時間（h） "), hours, txt(" "), el("button", { type: "submit", text: "起票" }), txt(" "), msg]);
    f.appendChild(p1); f.appendChild(p2); f.appendChild(bar);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      msg.className = "np-status"; msg.textContent = "保存中…";
      post("/api/work-items", { kind: kind, title: title.value, category: cat.value, dept: dept.value,
        due_on: due.value, hours: hours.value, assignee: who.value, role: role.value })
        .then(function () { go(); }).catch(function (e) { msg.className = "np-err"; msg.textContent = "できませんでした: " + e.message; });
    });
    return f;
  }

  /** 進捗を変える。**描き直さない**（点検 H-5・M-3: 描き直すとカルテの書きかけが消え、一覧では行が消えて行き先が分からなかった）。
   *  保存したらその場に「保存しました（元に戻す）」。並行運用の間は、変える前に1回確かめる（シートが正・点検 H-1） */
  // kind は保存先（task ／ work_item）。**カルテのタスクは t.kind にタスクの種類（実作業・予備）が入っている**ので
  // 呼ぶ側が渡す（2026-12-17 石原さん: t.kind で "task" を上書きし、保存されないのに「保存しました」と出ていた）
  function statusForm(t, kind) {
    kind = kind || t.kind;
    var w = el("span", { "class": "np-statusform" });
    var s = el("select", { "aria-label": "進捗" });
    ["未着手", "着手", "完了", "保留", "対象外"].forEach(function (x) {
      var o = el("option", { value: x, text: x });
      if (x === t.status) o.setAttribute("selected", "selected");
      s.appendChild(o);
    });
    var cur = t.status;
    var msg = el("span", { "class": "np-status", role: "status" });
    function clearMsg() { while (msg.firstChild) msg.removeChild(msg.firstChild); msg.className = "np-status"; }
    function save(v, back) {
      clearMsg(); msg.textContent = "保存中…";
      post("/api/tasks/" + kind + "/" + t.id + "/status", { status: v }).then(function () {
        var prev = cur; cur = v; s.value = v; t.status = v;
        clearMsg();
        msg.appendChild(txt(back ? "元に戻しました" : "保存しました（" + v + "）"));
        if (!back) {
          var u = el("button", { type: "button", "class": "np-linkbtn", text: "元に戻す" });
          u.addEventListener("click", function () { save(prev, true); });
          msg.appendChild(txt(" ")); msg.appendChild(u);
        }
      }).catch(function (e) { s.value = cur; clearMsg(); msg.className = "np-err"; msg.textContent = "できませんでした: " + e.message; });
    }
    s.addEventListener("change", function () {
      var v = s.value;
      if (PHASE !== "parallel") return save(v);
      s.value = cur; clearMsg();                     // 確かめるまで変えない
      msg.appendChild(txt("並行運用中は進捗管理シートが正です。シートにも同じことを書きましたか？ "));
      var ok = el("button", { type: "button", "class": "np-linkbtn", text: "アプリでも「" + v + "」にする" });
      var no = el("button", { type: "button", "class": "np-linkbtn", text: "やめる" });
      ok.addEventListener("click", function () { save(v); });
      no.addEventListener("click", clearMsg);
      msg.appendChild(ok); msg.appendChild(txt(" ")); msg.appendChild(no);
    });
    w.appendChild(s); w.appendChild(txt(" ")); w.appendChild(msg);
    return w;
  }

  // ══════════════════════════════════════════════════════
  // ゲート盤（画面設計 3-9）
  // **いま誰の番かを1枚に。**自分が判断者のものが最初に来る。
  // ══════════════════════════════════════════════════════
  function viewGates() {
    loading();
    var showL = hashQuery().get("launched") === "1";
    api("/api/gates" + (showL ? "?launched=1" : "")).then(function (d) {
      var b = clear();
      setTitle("ゲート盤");
      // 発売済みの案件は既定で出さない（2026-11-09 修正依頼書 H04）
      b.appendChild(el("p", { "class": "np-sub" }, showL
        ? [txt("発売済みの案件も出しています。 "), el("a", { href: "#/gates", text: "未発売だけにする" })]
        : [txt("発売済みの案件 " + (d.launched_hidden || 0) + " 件は出していません。 "), el("a", { href: "#/gates?launched=1", text: "発売済みの案件も出す" })]));
      b.appendChild(el("p", { "class": "np-note",
        text: "あなたの業務ロール: " + (d.my_role_labels.length ? d.my_role_labels.join("／")
          : "なし（承認資格は業務ロールで決まります。アプリ権限 admin では通せません）") }));

      // 記号のルール。**色だけにしない**
      b.appendChild(el("p", { "class": "np-note",
        text: "記号: ● 通過 ／ ◐ 待ち ／ ◼ 差戻・保留・中止 ／ ○ 未 ／ / 対象外。"
          + "記号は列の表現にすぎません。状態は語で出しています。" }));

      if (d.rows.length) {
        var mineN = d.rows.filter(function (r) { return r.mine; }).length;
        b.appendChild(kpiRow([
          kpi("自分が判定するもの", String(mineN), null, null, null, { unit: "件", tone: mineN > 0 ? "info" : null, tag: "あなたの番" }),
          kpi("直近30日の通過", d.passed_30d === null ? null : String(d.passed_30d), "0 件のときも 0 と出します", null, d.passed_30d === null ? "未計測" : null, { unit: "件" }),
          kpi("案件", String(d.rows.length), null, "#/projects", null, { unit: "件" })]));
        var cntg = {};
        d.rows.forEach(function (r) { cntg[r.next_gate] = (cntg[r.next_gate] || 0) + 1; });
        b.appendChild(chartCard("次の判定がどのゲートか", hbars(Object.keys(cntg).sort().map(function (k) {
          return { label: k, value: cntg[k] };
        }), { unit: "件" }), { sub: "発売済みの案件は数えていません。" }));
      }
      if (!d.rows.length) {
        b.appendChild(el("p", { "class": "np-note",
          text: "案件がありません。" + (d.passed_30d !== null
            ? "直近30日で通過したゲートは " + d.passed_30d + " 件です。" : "") }));
      } else {
        var head = ["案件（社内呼称）", "開発タイプ", "次の判定", "誰の番か"]
          .concat(d.gates.map(function (g) { return g.gate + " " + g.name; }));
        b.appendChild(table(head, d.rows.map(function (r) {
          var tds = [
            el("td", null, [el("a", { href: "#/projects/" + r.id, text: r.product })]),
            el("td", { text: r.flow_label }),
            el("td", null, [txt(r.next_gate), r.mine ? el("div", null, [el("a", { href: "#/projects/" + r.id + "?sec=G", text: "判定する →" })]) : null]),
            el("td", { text: r.who })
          ];
          r.cells.forEach(function (c) {
            tds.push(el("td", { "data-gate": c.state }, [
              el("span", { "aria-hidden": "true", text: c.glyph }), " ",
              c.state === "判定待ち" && c.missing_n
                ? el("a", { href: "#/projects/" + r.id + "?sec=B", text: c.word + "（欠 " + c.missing_n + "）" })
                : txt(c.word)
            ]));
          });
          return el("tr", null, tds);
        })));
      }
      b.appendChild(el("p", { "class": "np-note",
        text: "対象外 は放置ではなく設計です。④ニューモデル追加は G2 → G5 の簡易フローで、"
          + "G1・G3・G4 を通しません。" }));
      if (d.passed_30d !== null) b.appendChild(el("p", { "class": "np-note",
        text: "直近30日で通過したゲート: " + d.passed_30d + " 件。" }));
    }).catch(fail);
  }

  // ══════════════════════════════════════════════════════
  // アイデア台帳（第1段・F-1）
  //
  // **採点の版を混ぜない。**v1（シートのままの点）と v2（新しい軸）は
  // 同じ画面に並べるが、足し算はしない（F-1-10・第8章 ⑦）。
  // **ランクは絶対点ではなく百分位**（F-1-9）。
  // **色に意味を持たせない。**ランクも状態も語として列に出す（N-11）。
  // ══════════════════════════════════════════════════════
  var IDEA_FILTER_KEYS = ["stage", "rank", "rubric", "origin", "theme", "q"];

  // 金額の書き方は1つ（2026-10-09 app-ui 点検 2-3。同じ名前の関数が2つあり、後のものだけが効いていた）。
  // 欠けたときの語は呼ぶ側が選ぶ（入力欄由来は「未入力」、取れていないものは「未計測」）
  function yen(v, missing) {
    return (v === null || v === undefined || v === "") ? (missing || "未計測") : Math.round(Number(v)).toLocaleString("ja-JP") + "円";
  }
  function pctText(p) {
    if (p === null || p === undefined) return "—";
    return "上位 " + (Math.round(p * 1000) / 10) + "%";
  }

  function viewIdeas() {
    loading();
    var q = hashQuery();
    var qs = [];
    IDEA_FILTER_KEYS.forEach(function (k) {
      if (q.get(k)) qs.push(k + "=" + encodeURIComponent(q.get(k)));
    });
    Promise.all([api("/api/ideas" + (qs.length ? "?" + qs.join("&") : "")),
                 api("/api/meta")]).then(function (r) {
      var d = r[0], meta = r[1];
      var b = clear();
      setTitle("アイデア", d.rubric ? "（" + d.rubric + "）" : "");
      // 起票の入口を2つに（2026-10-06 点検「十文字さんが名指しした起票の流れが分かりにくい」）。
      // 自分で書く → 下の起票フォームへ移る／トレンドから選ぶ → トレンド画面で「アイデアにする」
      // 起票フォームはボタンのすぐ下に置き、押すとその場で開く（2026-10-19 目視チェック「一番下まで移動する方法を変えたい」。
      // 以前は一覧（最大数百行）の下にあり、押すと一番下まで流れていた）
      var formBox = newIdeaForm(meta);
      var toForm = el("button", { type: "button", "class": "np-btn", "aria-expanded": "false", text: "アイデアを起票する" });
      toForm.addEventListener("click", function () {
        formBox.open = !formBox.open;
      });
      formBox.addEventListener("toggle", function () {
        toForm.setAttribute("aria-expanded", String(formBox.open));
        if (!formBox.open) return;
        var t = formBox.querySelector("input[name=title]");
        if (t) t.focus({ preventScroll: true });
        formBox.scrollIntoView({ block: "nearest" });
      });
      var ai = meta.ai_scoring || {};
      b.appendChild(btnRow([toForm, navBtn("#/trends", "トレンド（FCTR）から選んで起票する"),
        navBtn("#/ai-score", "AI採点の案" + (ai.pending ? "（確認待ち " + ai.pending + " 件）" : "")),
        navBtn("#/calibration", "採点の校正（発売後の実績と）"), navBtn("#/devices", "新機種調査（スキンシール）"),
        navBtn("#/skin-report", "スキンシール展開判断レポート（週次）")]));
      b.appendChild(formBox);

      // ── 全体の形（絞り込み後の全件で数える。表は上限まで）──
      var sm = d.summary || {};
      if (sm.by_stage) {
        var charts = [chartCard("ステージ別（" + d.total + " 件）", hbars(d.filters.stage.map(function (k) {
          return { label: k, value: sm.by_stage[k] || 0, href: "#/ideas?stage=" + encodeURIComponent(k) };
        }), { unit: "件" }), { sub: "0 件のステージも出しています。" }),
          chartCard("テーマ別", hbars((sm.by_theme || []).map(function (x) { return { label: x.label, value: x.n }; }), { unit: "件" }))];
        if (d.rubric && sm.by_rank) {
          charts.push(chartCard("ランク別（版 " + d.rubric + " の中で）", hbars(d.filters.rank.concat(["未採点"]).map(function (k) {
            return { label: k, value: sm.by_rank[k] || 0 };
          }), { unit: "件" }), { sub: "版ごとに分布が違うため、版をまたいでは数えません。" }));
        }
        b.appendChild(chartGrid(charts));
        if (sm.origin_unknown && sm.origin_unknown === d.total)
          b.appendChild(el("p", { "class": "np-sub", text: "起票経路: 不明 " + sm.origin_unknown + " / " + d.total + "（移行分。起票した経路が記録されていません）" }));
      }

      // ── 絞り込み（ステージ・ランク・rubric版・起票経路・テーマ）──
      var f = el("form", { "class": "np-filters", id: "np-ifilter" });
      function sel(name, label, opts, cur) {
        var s = el("select", { name: name, "aria-label": label });
        s.appendChild(el("option", { value: "", text: label + "（すべて）" }));
        opts.forEach(function (o) {
          var v = typeof o === "string" ? o : (o.code || o.version);
          var t = typeof o === "string" ? o : o.label;
          var op = el("option", { value: v, text: t });
          if (cur === v) op.setAttribute("selected", "selected");
          s.appendChild(op);
        });
        return s;
      }
      f.appendChild(sel("stage", "ステージ", d.filters.stage, q.get("stage")));
      f.appendChild(sel("rubric", "採点の版", d.filters.rubric, q.get("rubric")));
      f.appendChild(sel("rank", "ランク", d.filters.rank, q.get("rank")));
      f.appendChild(sel("origin", "起票経路", d.filters.origin, q.get("origin")));
      f.appendChild(sel("theme", "テーマ", d.filters.theme, q.get("theme")));
      var qi = el("input", { name: "q", placeholder: "商品案名で探す", "aria-label": "商品案名で探す" });
      if (q.get("q")) qi.setAttribute("value", q.get("q"));
      f.appendChild(qi);
      f.appendChild(el("button", { type: "submit", text: "絞り込む" }));
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var p = [];
        Array.prototype.forEach.call(f.elements, function (x) {
          if (x.name && x.value) p.push(x.name + "=" + encodeURIComponent(x.value));
        });
        location.hash = "#/ideas" + (p.length ? "?" + p.join("&") : "");
      });
      b.appendChild(f);

      b.appendChild(el("p", { "class": "np-note",
        text: "該当 " + d.total + " 件。うち " + d.shown + " 件を表示しています（上限 " + d.limit + " 件）。" }));

      if (!d.rows.length) {
        b.appendChild(el("p", { "class": "np-note",
          text: "アイデアがありません。上の「アイデアを起票する」を押すと、その場で入力欄が開きます。" }));
      } else if (d.rubric) {
        // 版を選んだとき。**その版の点とランクだけ**を出す
        b.appendChild(table(
          ["商品案（社内の企画名）", "ステージ", "テーマ", "起票経路", "需要発生",
           "生産方法", "想定粗利額", "共通点", "テーマ適合", "減点係数", "総合点",
           "百分位", "ランク"],
          d.rows.map(function (x) {
            var s = x.score || {};
            return el("tr", null, [
              el("td", null, [el("a", { href: "#/ideas/" + x.id, text: x.title })]),
              el("td", { text: x.stage }),
              el("td", { text: x.theme_label }),
              el("td", { text: x.origin_label }),
              el("td", { text: dash(x.demand_cycle) }),
              el("td", { "class": "np-num", text: x.production_feasibility === null ? "未入力" : String(x.production_feasibility) }),
              el("td", { "class": "np-num", text: yen(x.expected_margin_yen, "未入力") }),
              el("td", { "class": "np-num", text: s.common_score === null || s.common_score === undefined ? "—" : String(s.common_score) }),
              el("td", { "class": "np-num", text: s.theme_fit === null || s.theme_fit === undefined ? "—" : String(s.theme_fit) }),
              el("td", { "class": "np-num", text: s.feasibility_factor === null || s.feasibility_factor === undefined ? "—" : String(s.feasibility_factor) }),
              el("td", { "class": "np-num", text: s.total === null || s.total === undefined ? "—" : String(s.total) }),
              el("td", { "class": "np-num", text: pctText(s.percentile) }),
              el("td", { text: dash(s.rank) })
            ]);
          })));
      } else {
        b.appendChild(table(
          ["商品案（社内の企画名）", "ステージ", "テーマ", "起票経路", "需要発生",
           "生産方法", "想定粗利額", "採点の版"],
          d.rows.map(function (x) {
            return el("tr", null, [
              el("td", null, [el("a", { href: "#/ideas/" + x.id, text: x.title })]),
              el("td", { text: x.stage }),
              el("td", { text: x.theme_label }),
              el("td", { text: x.origin_label }),
              el("td", { text: dash(x.demand_cycle) }),
              el("td", { "class": "np-num", text: x.production_feasibility === null ? "未入力" : String(x.production_feasibility) }),
              el("td", { "class": "np-num", text: yen(x.expected_margin_yen, "未入力") }),
              el("td", { text: x.score_versions.length ? x.score_versions.join("／") : "未採点" })
            ]);
          })));
      }
      d.notes.forEach(function (n) { b.appendChild(el("p", { "class": "np-note", text: n })); });
    }).catch(fail);
  }

  /** 起票フォーム。**4項目＋起票経路だけ**（F-1-3）。ここを重くしない。 */
  function newIdeaForm(meta) {
    var box = el("details", { "class": "np-card", id: "np-newidea" });
    box.appendChild(el("summary", { text: "アイデアを起票する（4項目＋起票経路だけ）" }));
    box.appendChild(el("p", { "class": "np-note",
      text: "起票に要るのは 商品案名・概要・想定ターゲット・起票経路 の4つだけです。デザイン自由度・生産方法・参考URL・エリアは採点のときに足します。" }));
    var f = el("form", { "class": "np-form" });
    var title = el("input", { name: "title", placeholder: "商品案名（社内の企画名）", "aria-label": "商品案名" });
    var summary = el("textarea", { name: "summary", rows: "3", placeholder: "概要・仕様", "aria-label": "概要・仕様" });
    var target = el("textarea", { name: "target_scene", rows: "2", placeholder: "想定ターゲットと使用シーン", "aria-label": "想定ターゲットと使用シーン" });
    var origin = el("select", { name: "origin", "aria-label": "起票経路" });
    origin.appendChild(el("option", { value: "", text: "起票経路を選ぶ（必須）" }));
    meta.idea.origins.forEach(function (o) {
      origin.appendChild(el("option", { value: o.code, text: o.label }));
    });
    var theme = el("select", { name: "theme_id", "aria-label": "テーマ" });
    theme.appendChild(el("option", { value: "", text: "テーマ（あとで選べます）" }));
    meta.idea.themes.forEach(function (t) {
      theme.appendChild(el("option", { value: t.id, text: t.label }));
    });
    f.appendChild(title); f.appendChild(summary); f.appendChild(target);
    f.appendChild(origin); f.appendChild(theme);
    f.appendChild(el("button", { type: "submit", text: "起票する" }));

    // F-1-12。**起票時に似た案を出す。**完全な名寄せはしない
    var simBox = el("div", { "class": "np-sim" });
    var msg = el("p", { "class": "np-note" });
    var timer = null;
    function lookSimilar() {
      var t = title.value.trim();
      simBox.innerHTML = "";
      if (t.length < 2) return;
      post("/api/ideas/similar", { title: t, summary: (summary && summary.value) || "", theme_id: (theme && theme.value) || "" }).then(function (r) {
        simBox.innerHTML = "";
        simBox.appendChild(sametypeNote(r.sametype));
        if (!r.rows.length) {
          simBox.appendChild(el("p", { "class": "np-note", text: "似た案は見つかりませんでした。" }));
          return;
        }
        simBox.appendChild(el("p", { "class": "np-warn",
          text: "似た案が " + r.rows.length + " 件あります。重複かどうかは人が見てください（自動では名寄せしません）。" }));
        var ul = el("ul", { "class": "np-miss" });
        r.rows.forEach(function (x) {
          ul.appendChild(el("li", null, [
            el("a", { href: "#/ideas/" + x.id, text: x.title }),
            " — 近さ " + x.score + "／" + x.stage
          ]));
        });
        simBox.appendChild(ul);
      }).catch(function () { /* 似た案が出せなくても起票は止めない */ });
    }
    title.addEventListener("input", function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(lookSimilar, 350);
    });

    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      Array.prototype.forEach.call(f.elements, function (x) { if (x.name) o[x.name] = x.value; });
      post("/api/ideas", o).then(function (r) {
        location.hash = "#/ideas/" + r.id;
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(simBox); box.appendChild(msg);
    return box;
  }

  // ── アイデア1件（採点画面を含む）────────────────────────
  /** 同型の検知（FR-139・ADR-104）。構成の印（商品の形の語）が同じ案を数えて見せる。止めない */
  function sametypeNote(s) {
    var w = el("div", { "class": "np-sametype" });
    if (!s) return w;
    if (s.state === "判定できない") { w.appendChild(el("p", { "class": "np-note", text: "同型: 判定できない — " + s.why })); return w; }
    var head = "構成の印: " + s.signature.join("＋") + "。";
    if (s.state === "同型なし") { w.appendChild(el("p", { "class": "np-note", text: head + "同じ構成の案・過去の新商品はありません。" })); return w; }
    w.appendChild(el("p", { "class": s.other_theme ? "np-warn" : "np-note",
      text: head + "同じ構成の案が " + s.ideas.length + " 件（別テーマ " + s.other_theme + " 件・同じテーマ " + s.same_theme + " 件）、過去の新商品に " + s.past.length + " 件。"
        + (s.other_theme ? "テーマが違うのに構成が同じ＝使い回しの疑いです。構成を変えるか、違いを概要に書いてください。" : "") }));
    if (s.ideas.length) w.appendChild(el("ul", { "class": "np-miss" }, s.ideas.slice(0, 10).map(function (x) {
      return el("li", null, [el("a", { href: "#/ideas/" + x.id, text: x.title }), txt(" — " + x.stage + (x.other_theme ? "・別テーマ" : ""))]); })));
    if (s.past.length) w.appendChild(el("p", { "class": "np-sub", text: "過去の新商品: " + s.past.slice(0, 5).map(function (p) { return p.name + "（" + (p.launch_date || "—") + "）"; }).join("、") + (s.past.length > 5 ? " ほか" : "") }));
    return w;
  }

  /** このアイデアを年間プランの枠に入れる（点検 H-4・ADR-121。シートではアイデアリストの良い案を緑に塗って年間プランに書いていた） */
  function ideaPlanBox(d) {
    var ps = d.plan_slots || { placed: [], candidates: [] };
    var w = el("div", { "class": "np-card" });
    w.appendChild(el("h3", { text: "年間プランの枠" }));
    if (ps.placed.length) {
      w.appendChild(el("ul", null, ps.placed.map(function (x) {
        var li = el("li", null, [txt(x.launch_month + "　" + (x.product || "（発売する商品は未記入）") + "（" + x.version_label + "・" + x.state + "）")]);
        if (x.project_id) li.appendChild(el("span", null, [txt(" → "), el("a", { href: "#/projects/" + encodeURIComponent(x.project_id), text: "案件 " + x.project_id })]));
        else if (ps.can_link) {
          var rm = el("button", { type: "button", "class": "np-linkbtn", text: "枠から外す" });
          rm.addEventListener("click", function () {
            post("/api/plan/slots/" + encodeURIComponent(x.id) + "/idea-remove", {}).then(function () { go(); })
              .catch(function (e) { li.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
          });
          li.appendChild(txt(" ")); li.appendChild(rm);
        }
        return li;
      })));
    } else {
      w.appendChild(el("p", { "class": "np-sub", text: "まだどの枠にも入っていません。良い案は、年間プランの空いている枠に入れます（入れると、ステージが「候補」になります）。" }));
    }
    if (!ps.can_link) { w.appendChild(el("p", { "class": "np-sub", text: "枠に入れるのは、商品開発部・管理者・社長の業務ロールの人です。" })); return w; }
    if (!ps.candidates.length) { w.appendChild(el("p", { "class": "np-sub", text: "入れられる空いた枠がありません。年間プランで枠を足してから入れます。" })); return w; }
    var sel = el("select", { "aria-label": "入れる枠" });
    ps.candidates.forEach(function (x) {
      sel.appendChild(el("option", { value: x.id, text: x.launch_month + "　" + (x.product || "（未記入）") + "・" + dash(x.kind_label) + "（" + x.version_label + "・" + x.state + "）" }));
    });
    var ok = el("button", { type: "button", text: "この枠に入れる" });
    var st = el("span", { "class": "np-status", role: "status" });
    ok.addEventListener("click", function () {
      st.textContent = "保存中…";
      post("/api/plan/slots/" + encodeURIComponent(sel.value) + "/idea", { idea_id: d.id }).then(function () { go(); })
        .catch(function (e) { st.className = "np-err"; st.textContent = "できませんでした: " + e.message; });
    });
    w.appendChild(el("p", null, [txt("空いている枠 "), sel, txt(" "), ok, txt(" "), st]));
    return w;
  }
  function viewIdea(id) {
    loading();
    Promise.all([api("/api/ideas/" + encodeURIComponent(id)), api("/api/meta"),
                 api("/api/rubrics")]).then(function (r) {
      var d = r[0], meta = r[1], rubrics = r[2].rows;
      var b = clear();
      setTitle("アイデア", d.title);

      b.appendChild(el("h2", { text: d.title }));
      // 情報を足す入口を上に（2026-10-19 目視チェック「情報を追加入力したいときにどうすれば良いかわからない」。
      // 下のほうの「項目を足す・直す」を開いて、そこへ移る）
      var toEdit = el("button", { type: "button", "class": "np-btn", text: "この案に情報を足す・直す" });
      toEdit.addEventListener("click", function () {
        var fb = document.getElementById("np-ideafields");
        if (!fb) return;
        fb.open = true;
        fb.scrollIntoView({ block: "start" });
        var first = fb.querySelector("textarea, input, select");
        if (first) first.focus({ preventScroll: true });
      });
      b.appendChild(btnRow([toEdit]));
      b.appendChild(ideaPlanBox(d));
      b.appendChild(table(["項目", "値"], [
        ["ステージ", d.stage],
        ["テーマ", dash(d.theme_label)],
        ["起票経路", d.origin_label],
        ["需要発生（通年／季節／単発）", d.demand_cycle === null ? "未入力" : d.demand_cycle],
        ["デザイン自由度(1-5)", d.design_freedom === null ? "未入力" : String(d.design_freedom)],
        ["生産方法(1-5)", d.production_feasibility === null ? "未入力" : String(d.production_feasibility)],
        ["想定粗利額（1個あたり）", yen(d.expected_margin_yen, "未入力")],
        ["エリア候補", dash(d.area1) + "／" + dash(d.area2)],
        ["参考商品1", dash(d.ref_url1)],
        ["参考商品2", dash(d.ref_url2)],
        ["移行元", d.source_sheet ? (d.source_sheet + " の " + d.source_row + " 行目") : "このアプリで起票"]
      ].map(function (x) {
        return el("tr", null, [el("th", { scope: "row", text: x[0] }), el("td", { text: x[1] })]);
      })));
      if (d.summary) {
        b.appendChild(el("h3", { text: "概要・仕様" }));
        b.appendChild(el("p", { "class": "np-body", text: d.summary }));
      }
      if (d.target_scene) {
        b.appendChild(el("h3", { text: "想定ターゲットと使用シーン" }));
        b.appendChild(el("p", { "class": "np-body", text: d.target_scene }));
      }
      if (!d.origin) {
        b.appendChild(el("p", { "class": "np-warn",
          text: "起票経路が不明です（移行分）。元のシートに起票経路の列がありません。推測では埋めていません。分かる人が上の「この案に情報を足す・直す」で入れてください。" }));
      }

      // ── 同型（FR-139）──
      b.appendChild(el("h2", { text: "同型の案（商品の形の組み合わせが同じもの）" }));
      b.appendChild(sametypeNote(d.sametype));
      // ── 似た案（F-1-12）──
      b.appendChild(el("h2", { text: "似た案" }));
      if (!d.similar.length) {
        b.appendChild(el("p", { "class": "np-note", text: "似た案は見つかりませんでした（文字の近さで機械的に出しています。名寄せ済みという意味ではありません）。" }));
      } else {
        var ul = el("ul", { "class": "np-miss" });
        d.similar.forEach(function (x) {
          ul.appendChild(el("li", null, [
            el("a", { href: "#/ideas/" + x.id, text: x.title }),
            " — 近さ " + x.score + "／" + x.stage
          ]));
        });
        b.appendChild(ul);
      }

      // ══ 採点。**v1 と v2 を並べる。合算しない** ══
      b.appendChild(el("h2", { text: "採点" }));
      b.appendChild(el("p", { "class": "np-warn",
        text: "版の違う点数を合算していません。v1 は移行したシートの点そのもの（再採点していません）、v2 は新しい軸です。並べて見比べるためのものです。" }));

      var gen1 = d.scores.filter(function (s) { return s.generation === 1; });
      var gen2 = d.scores.filter(function (s) { return s.generation === 2; });

      var grid = el("div", { "class": "np-grid np-grid-2" });
      grid.appendChild(scorePanel("v1（移行したそのまま・再採点しない）", gen1, rubrics, d, false));
      grid.appendChild(scorePanel("v2（2層採点・百分位）", gen2, rubrics, d, true));
      b.appendChild(grid);

      // v2 の採点フォーム
      b.appendChild(scoreV2Form(d, meta));

      // ウェブで需要・市場を調べる（ADR-088）。採用すると採点の案の根拠に渡す
      b.appendChild(webDemandPanel(d, meta));

      // AI採点（F-1-11）。**既定 off**
      b.appendChild(aiPanel(d, meta));

      // 項目の追記
      b.appendChild(ideaFieldsForm(d, meta));

      if (d.projects.length) {
        b.appendChild(el("h2", { text: "この案から起こした案件" }));
        b.appendChild(table(["案件", "ステージ", "発売予定日"], d.projects.map(function (p) {
          return el("tr", null, [
            el("td", null, [el("a", { href: "#/projects/" + p.id, text: p.id })]),
            el("td", { text: p.stage }), el("td", { text: dash(p.launch_date) })]);
        })));
      }
    }).catch(fail);
  }

  function scorePanel(title, scores, rubrics, d, isV2) {
    var c = el("div", { "class": "np-card" });
    c.appendChild(el("h3", { text: title }));
    if (!scores.length) {
      c.appendChild(el("p", { "class": "np-note",
        text: isV2 ? "v2 ではまだ採点していません。" : "この案に v1 の点はありません（このアプリで起票した案です）。" }));
      return c;
    }
    scores.forEach(function (s) {
      var rb = null;
      rubrics.forEach(function (x) { if (x.version === s.rubric_version) rb = x; });
      c.appendChild(el("h4", { text: s.rubric_label + "（" + s.rubric_version + "）" }));
      var rows = [];
      if (rb) {
        rb.axes.forEach(function (ax) {
          if (ax.layer === "attribute") return;
          var raw = s.axes[ax.code];
          rows.push(el("tr", null, [
            el("th", { scope: "row", text: ax.label }),
            el("td", { "class": "np-num", text: raw === undefined || raw === null ? "—" : String(raw) }),
            el("td", { "class": "np-num", text: ax.weight === null ? "未実測" : "×" + ax.weight })
          ]));
        });
      }
      // 軸ごとの横棒（素点 ÷ 満点）。ウェイトと寄与は文字で（2026-10-09 点検 §6 アイデア1件）
      if (rb) {
        c.appendChild(hbars(rb.axes.filter(function (ax) { return ax.layer !== "attribute"; }).map(function (ax) {
          var raw = s.axes[ax.code], mx = ax.scale_max || 10;
          var has = raw !== undefined && raw !== null;
          return { label: ax.label, value: has ? raw / mx * 10 : null, valueText: has ? raw + "／" + mx : "点なし",
            note: ax.weight === null ? "ウェイト未実測" : "×" + ax.weight + (has ? "＝" + Math.round(raw * ax.weight * 10) / 10 : "") };
        }), { max: 10, label: "評価項目ごとの素点" }));
      }
      if (isV2 && s.common_score !== null && s.theme_fit !== null) {
        c.appendChild(stackbar([{ label: "①共通点", value: s.common_score }, { label: "②テーマ適合", value: s.theme_fit }], { unit: "点" }));
        c.appendChild(el("p", { "class": "np-chart-lead", text: "（" + s.common_score + " ＋ " + s.theme_fit + "）× 減点係数 " + dash(s.feasibility_factor) + " ＝ 総合点 " + dash(s.total) }));
        if (s.percentile !== null && s.percentile !== undefined) c.appendChild(meter(Math.round((1 - s.percentile) * 100), 100, {
          label: "テーマ内の位置", valueText: "上位 " + Math.round(s.percentile * 100) + "%",
          marks: [{ at: 50, label: "真ん中" }] }));
      }
      var dt0 = el("details", { "class": "np-more" });
      dt0.appendChild(el("summary", { text: "素点とウェイトの表" }));
      dt0.appendChild(table(["評価項目", "素点", "ウェイト"], rows));
      c.appendChild(dt0);
      var sum = [
        ["総合点", s.total === null ? "—" : String(s.total) + (s.total_max ? "／" + s.total_max : "")],
        ["ランク", dash(s.rank)],
        ["ランクの決め方", s.rank_basis === "percentile" ? "テーマ内の百分位" : "シートに書かれていた絶対点の閾値"],
        ["採点者", s.scored_by === "import" ? "移行（シートの値）" : s.scored_by],
        ["モデル名", dash(s.model)],
        ["採点日時", dash(s.scored_at)]
      ];
      if (isV2) {
        sum.splice(0, 0,
          ["①共通点（0〜70）", s.common_score === null ? "—" : String(s.common_score)],
          ["②テーマ適合点（0〜30）", s.theme_fit === null ? "—" : String(s.theme_fit)],
          ["減点係数（生産方法）", s.feasibility_factor === null ? "—" : String(s.feasibility_factor)],
          ["係数を掛ける前", s.raw_total === null ? "—" : String(s.raw_total)]);
        sum.push(["テーマ内の百分位", pctText(s.percentile) + "（母数 " + d.v2_population + " 件）"]);
        sum.push(["共通点だけの横並び（テーマをまたぐ）", pctText(s.common_percentile)]);
      }
      c.appendChild(table(["", ""], sum.map(function (x) {
        return el("tr", null, [el("th", { scope: "row", text: x[0] }), el("td", { text: x[1] })]);
      })));
      if (s.source_note) c.appendChild(el("p", { "class": "np-note", text: s.source_note }));
    });
    return c;
  }

  function scoreV2Form(d, meta) {
    var box = el("details", { "class": "np-card" });
    box.appendChild(el("summary", { text: "v2 で採点する" }));
    box.appendChild(el("p", { "class": "np-note",
      text: "総合点 =（①共通点 0〜70 ＋ ②テーマ適合点 0〜30）× 生産方法の減点係数。ランクはテーマ内の百分位で決まります。" }));
    if (!d.v2_ready) {
      box.appendChild(el("p", { "class": "np-alert", text: "要対応: まだ採点できません。足りないものがあります:" }));
      var ul = el("ul", { "class": "np-miss" });
      d.v2_blockers.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
      box.appendChild(ul);
      box.appendChild(el("p", { "class": "np-note",
        text: "足りない値を 1.0 や 0 で代用しません。作れない案が上位に来るのを防ぐのが v2 の目的です。" }));
      return box;
    }
    var f = el("form", { "class": "np-form" });
    [["demand", "購買意欲・ニーズ（1〜10）"], ["market_size", "ターゲット規模（1〜10）"],
     ["advantage", "競合優位性（1〜10）"], ["theme_fit", "テーマ適合（1〜10）"]].forEach(function (x) {
      f.appendChild(el("label", { "class": "np-label" }, [
        el("span", { text: x[1] }),
        el("input", { type: "number", name: x[0], min: "1", max: "10", step: "1", required: "required" })
      ]));
    });
    f.appendChild(el("p", { "class": "np-note",
      text: "想定粗利額は " + yen(d.expected_margin_yen, "未入力") + " → " + d.margin_points + " 点として入ります。生産方法 " + d.production_feasibility + " → 減点係数 " + d.feasibility_factor + " を総合点に掛けます。" }));
    f.appendChild(el("p", { "class": "np-note", text: meta.idea.margin_bands_note }));
    f.appendChild(el("button", { type: "submit", text: "v2 で採点する" }));
    var msg = el("p", { "class": "np-note" });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      Array.prototype.forEach.call(f.elements, function (x) { if (x.name) o[x.name] = x.value; });
      post("/api/ideas/" + encodeURIComponent(d.id) + "/score", o).then(function () {
        go();
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  // AI採点の案（ADR-081）。**AI は案を出すだけ。**点になるのは人が「採用」を押したとき
  function aiPanel(d, meta) {
    var a = meta.ai_scoring;
    var c = el("div", { "class": "np-card" });
    c.appendChild(el("h3", { text: "AI採点の案" }));
    c.appendChild(el("p", { "class": "np-note",
      text: "AI は4つの軸（購買意欲・ターゲット規模・競合優位性・テーマ適合）に、点の案と根拠を出すだけです。"
          + "点になるのは、人が「採用」を押したときです。想定粗利額と生産方法は人が入れます。" }));
    var props = d.ai_proposals || [];
    var open = props.filter(function (p) { return p.state === "提案"; })[0];
    if (open) c.appendChild(proposalForm(d, open));
    if (!a.enabled) c.appendChild(el("p", { "class": "np-warn", text: a.reason }));
    if (a.can_run) {
      var btn = el("button", { type: "button", "class": "np-btn",
        text: open ? "AI にもう一度出させる" : "この案の採点の案を AI に出させる" });
      if (!a.enabled) btn.setAttribute("disabled", "disabled");
      var msg = el("p", { "class": "np-note", role: "status" });
      btn.addEventListener("click", function () {
        btn.setAttribute("disabled", "disabled");
        post("/api/ideas/" + encodeURIComponent(d.id) + "/ai-score", {}).then(function (r) {
          if (!r.started) { msg.textContent = r.reason; btn.removeAttribute("disabled"); return; }
          pollRun(r.run_id, msg, go);
        }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; btn.removeAttribute("disabled"); });
      });
      c.appendChild(btnRow([btn])); c.appendChild(msg);
    } else {
      c.appendChild(el("p", { "class": "np-note", text: "AI に案を出させられるのは、" + a.runners_label + "です。" }));
    }
    var past = props.filter(function (p) { return p.state !== "提案"; });
    if (past.length) {
      c.appendChild(el("h4", { text: "これまでの案" }));
      c.appendChild(el("div", { "class": "np-tablewrap" }, [table(["出した日時", "モデル", "結果", "決めた人", "メモ"],
        past.map(function (p) {
          return el("tr", null, [el("td", { text: p.created_at }), el("td", { text: p.model }),
            el("td", { text: p.state }), el("td", { text: dash(p.decided_by) }), el("td", { text: dash(p.decided_note) })]);
        }))]));
    }
    c.appendChild(btnRow([navBtn("#/ai-score", "AI採点の案の一覧と状態")]));
    return c;
  }

  function proposalForm(d, p) {
    var box = el("div", { "class": "np-card" });
    box.appendChild(el("h4", { text: "確認待ちの案（" + p.created_at + "）" }));
    box.appendChild(el("div", { "class": "np-tablewrap" }, [table(["軸", "案の点（1〜10）", "根拠"],
      p.axes_view.map(function (x) {
        return el("tr", null, [el("td", { text: x.label }),
          el("td", { text: x.value == null ? "点なし（根拠が書けなかった）" : String(x.value) }),
          el("td", { text: dash(x.reason) })]);
      }))]));
    if (p.unverified && p.unverified.length) {
      box.appendChild(el("p", { "class": "np-sub", text: "未確認（AI が確かめられなかったこと）:" }));
      box.appendChild(el("ul", null, p.unverified.map(function (u) { return el("li", { text: u }); })));
    }
    var items = (p.inputs && p.inputs["項目"]) ? Object.keys(p.inputs["項目"]).join("・") : "—";
    box.appendChild(el("p", { "class": "np-note",
      text: "モデル: " + p.model + "／出した日時: " + p.created_at + "／渡した項目: " + items
          + "（出所: " + ((p.inputs && p.inputs["出所"]) || "—") + "）" }));
    if (!d.v2_ready) {
      box.appendChild(el("p", { "class": "np-warn",
        text: "採用の前に、下の「項目を足す・直す」で入れてください: " + (d.v2_blockers || []).join("、") }));
    }
    var f = el("form", { "class": "np-form" });
    p.axes_view.forEach(function (x) {
      var i = el("input", { type: "number", name: x.code, min: "1", max: "10", step: "1",
        "aria-label": x.label + "（直すときだけ）" });
      if (x.value != null) i.setAttribute("value", String(x.value));
      f.appendChild(el("label", null, [document.createTextNode(x.label + " "), i]));
    });
    f.appendChild(el("label", null, [document.createTextNode("メモ（任意） "),
      el("input", { name: "note", maxlength: "200", "aria-label": "メモ" })]));
    var ok = el("button", { type: "submit", "class": "np-btn", text: "この点で採用する" });
    var no = el("button", { type: "button", text: "見送る" });
    var msg = el("p", { "class": "np-note", role: "status" });
    f.appendChild(btnRow([ok, no]));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var body = {};
      Array.prototype.forEach.call(f.elements, function (x) { if (x.name) body[x.name] = x.value; });
      post("/api/ideas/" + encodeURIComponent(d.id) + "/ai-proposals/" + p.id + "/adopt", body).then(function (r) {
        msg.textContent = r.changed ? "直した点で採用しました（人の採点として残ります）" : "そのまま採用しました";
        go();
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    no.addEventListener("click", function () {
      var note = f.elements.namedItem("note").value;
      post("/api/ideas/" + encodeURIComponent(d.id) + "/ai-proposals/" + p.id + "/reject", { note: note })
        .then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  // タスクの目安（FR-41・ADR-084）。**目安は期限ではない。**「目安を期限にする」を押したときだけ期限になる
  function schedulePanel(d) {
    var sc = d.schedule || {}, h = d.header;
    var box = el("div");
    box.appendChild(el("p", { "class": "np-note",
      text: "目安は、今日から発売日の前日までの営業日（カレンダーアプリの会社休業日を除く）を、タスクの順に標準工数の比で割ったものです。"
          + "期限ではありません。担当が確かめて「目安を期限にする」を押すと期限になります（期限が入っているタスクは変えません）。" }));
    box.appendChild(el("p", { "class": "np-sub",
      text: sc.planned ? ("目安あり " + sc.planned + " 件（計算 " + sc.plan_at + "）／まだ期限になっていない " + sc.adoptable + " 件"
                          + (sc.hours_unknown ? "／工数が空の " + sc.hours_unknown + " 件は幅を持たず、前のタスクと同じ日に置いています（0 時間とは限りません）" : ""))
                       : "目安はまだありません。" }));
    if (!h.editable) return box;
    var msg = el("p", { "class": "np-note", role: "status" });
    var re = el("button", { type: "button", "class": "np-btn", text: sc.planned ? "目安を計算し直す" : "目安を計算する" });
    re.addEventListener("click", function () {
      post("/api/projects/" + encodeURIComponent(d.id) + "/schedule", {}).then(function (r) {
        if (!r.ok) { msg.textContent = "目安を出せませんでした: " + r.why; return; }
        go();
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    var kids = [re];
    if (sc.adoptable) {
      var ad = el("button", { type: "button", "class": "np-btn", text: "目安を期限にする（" + sc.adoptable + " 件）" });
      ad.addEventListener("click", function () {
        if (!window.confirm("期限の入っていない " + sc.adoptable + " 件に、目安の日付を期限として入れます。よろしいですか")) return;
        post("/api/projects/" + encodeURIComponent(d.id) + "/schedule-adopt", {}).then(function () { go(); })
          .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
      });
      kids.push(ad);
    }
    box.appendChild(btnRow(kids)); box.appendChild(msg);
    return box;
  }

  // LP依頼書・競合調査の下書き（FR-149・ADR-087）。**AI は案を出すだけ。**直した文面だけを欄の末尾に足す
  var DRAFT = {
    price: { title: "AI に販売価格の案を出させる", target: "販売価格",
          about: "試算原価と競合の表の価格からアプリが計算した数字（粗利率ごとの価格・競合の価格の幅）をもとに、価格の幅と理由を出します。AI は数字を作りません。価格を決めるのは人です（原価・調達の版で入れます）。" },
    goal: { title: "AI に年間目標の案を出させる", target: "目標設定",
          about: "過去の新商品の売れ方（真ん中・上位/下位25%）と、確定した販売計画の1本あたりから、発売から1年の目標の案と決め方（類似商品法・積み上げ法・逆算法）を出します。目標を入れるのは人です（「年間目標」で根拠つきで入れます）。" },
    concept: { title: "AI にコンセプトまとめの下書きを出させる", target: "コンセプトまとめ",
          about: "ターゲット・ニーズ・差別化・競合のメモから、コンセプト（1文）の案・誰の何を解決するか・大事にすることを出します。" },
    share: { title: "AI に「商品決定の根拠」の部内共有文を出させる", target: "", copyOnly: true,
          about: "なぜこの商品を作るかを商品開発部内に共有する文の下書きです（ひとことで・なぜ作るか・勝ち筋・決まっていないこと）。カルテには足しません。写して使ってください。" },
    diff: { title: "AI に差別化の下書きを出させる", target: "差別化",
          about: "競合の表やメモと比べて言える差別化を、1行1点で出します。足すときは行だけを足します（見出しは付けません。ゲートの「3点以上」は行の数で数えるため）。" },
    quality: { title: "AI に「品質について」の下書きを出させる", target: "品質について",
          about: "生産方法・試作・資材・リスクのメモから、検品で見る点・起きやすい不具合と対策・お客さまへの注意書きの案を出します。数値はカルテに無ければ「要確認」になります。" },
    lp: { title: "AI に LP依頼書の下書きを出させる", target: "LP依頼用",
          about: "カルテの内容から、キャッチコピーの案・ページの構成案・よくある質問の案を出します。" },
    testorder: { title: "AI にテスト注文の手順の下書きを出させる", target: "テスト注文",
          about: "注文する組み合わせ・手順ごとの確認項目（商品ページ→カート→決済→確認メール→CIP→現物）・公開ページと仕様の突き合わせの観点を出します。注文は人が行います（AI は注文しません。名入れの入力値はお客さまの情報ではなく検査用の値です）。G5 の「テスト注文チェック済み」は人が確かめて記録します。" },
    competitor: { title: "AI に競合調査の進め方を出させる", target: "競合調査",
          about: "比べる観点・探す競合の種類と検索語・いまの競合の表から読めることを出します。AI はウェブを見られないので、競合の店名・価格・URL は出しません（表に入れるのは人が調べた値だけです）。" }
  };
  function draftPanel(d, meta, kind) {
    var a = meta.ai_scoring, h = d.header, K = DRAFT[kind];
    var c = el("details", { "class": "np-more" });
    var props = ((d.ai_drafts || {})[kind]) || [];
    var open = props.filter(function (p) { return p.state === "提案"; })[0];
    if (open) { c.setAttribute("open", "open"); c.setAttribute("data-np-attention", "1"); }
    c.appendChild(el("summary", { text: K.title + (open ? "（確かめるのを待っている下書きがあります）" : "") }));
    c.appendChild(el("p", { "class": "np-note", text: K.about + (K.copyOnly ? "" : "直してから「" + K.target + "に足す」を押すと、欄の末尾に足します（書いてある文は消しません）。") }));
    if (open) {
      var f = el("form", { "class": "np-form" });
      f.appendChild(el("h4", { text: "下書き（" + open.created_at + "・" + open.model + "）" }));
      var ta = el("textarea", { rows: "16", name: "text", "aria-label": K.target + "に足す文面" });
      ta.value = open.text;
      f.appendChild(el("div", { "class": "np-field" }, [ta]));
      if (open.unverified.length) {
        f.appendChild(el("p", { "class": "np-sub", text: "未確認（AI が確かめられなかったこと）:" }));
        f.appendChild(el("ul", null, open.unverified.map(function (u) { return el("li", { text: u }); })));
      }
      f.appendChild(el("p", { "class": "np-note", text: "渡した項目: " + ((open.inputs && open.inputs["項目"]) || []).join("・") }));
      var msg = el("p", { "class": "np-note", role: "status" });
      if (h.editable) {
        var ok = el("button", { type: "submit", "class": "np-btn", text: K.copyOnly ? "使った（記録する）" : K.target + "に足す" });
        var no = el("button", { type: "button", text: "使わない" });
        var row = [ok, no];
        if (K.copyOnly) {
          var cp = el("button", { type: "button", text: "写す" });
          cp.addEventListener("click", function () {
            ta.select();
            (navigator.clipboard ? navigator.clipboard.writeText(ta.value) : Promise.reject()).then(function () { cp.textContent = "写しました"; })
              .catch(function () { cp.textContent = "選んであります。⌘C / Ctrl+C で写してください"; });
          });
          row = [cp, ok, no];
        }
        f.appendChild(btnRow(row));
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          post("/api/projects/" + encodeURIComponent(d.id) + "/ai-draft-proposals/" + open.id + "/adopt", { text: ta.value })
            .then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        no.addEventListener("click", function () {
          post("/api/projects/" + encodeURIComponent(d.id) + "/ai-draft-proposals/" + open.id + "/reject", {})
            .then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
      }
      f.appendChild(msg);
      c.appendChild(f);
    }
    if (a.can_run && h.editable) {
      var btn = el("button", { type: "button", "class": "np-btn", text: open ? "AI にもう一度出させる" : K.title });
      if (!a.enabled) btn.setAttribute("disabled", "disabled");
      var m2 = el("p", { "class": "np-note", role: "status" });
      btn.addEventListener("click", function () {
        btn.setAttribute("disabled", "disabled");
        post("/api/projects/" + encodeURIComponent(d.id) + "/ai-drafts/" + kind, {}).then(function (r) {
          if (!r.started) { m2.textContent = r.reason; btn.removeAttribute("disabled"); return; }
          pollRun(r.run_id, m2, go);
        }).catch(function (e) { m2.textContent = "できませんでした: " + e.message; btn.removeAttribute("disabled"); });
      });
      if (!a.enabled) c.appendChild(el("p", { "class": "np-warn", text: a.reason }));
      c.appendChild(btnRow([btn])); c.appendChild(m2);
    } else if (!a.can_run) {
      c.appendChild(el("p", { "class": "np-note", text: "AI に案を出させられるのは、" + a.runners_label + "です。" }));
    }
    var past = props.filter(function (p) { return p.state !== "提案"; });
    if (past.length) c.appendChild(el("div", { "class": "np-tablewrap" }, [table(["出した日時", "モデル", "結果", "決めた人", "メモ"],
      past.map(function (p) {
        return el("tr", null, [el("td", { text: p.created_at }), el("td", { text: p.model }), el("td", { text: p.state }),
          el("td", { text: dash(p.decided_by) }), el("td", { text: dash(p.decided_note) })]);
      }))]));
    return c;
  }

  // ── AI のウェブ調査（ADR-088）。**AI が検索した言葉と開いたページを全部見せる** ──
  function traceBlock(t) {
    t = t || {};
    var calls = t.calls || [];
    var det = el("details", { "class": "np-more" });
    det.appendChild(el("summary", { text: "AI が検索した言葉・開いたページ（" + calls.length + " 回）" }));
    det.appendChild(el("p", { "class": "np-sub", text: "カルテの文が検索語や URL にそのまま入っていないかを、ここで確かめられます。" }));
    if (calls.length) det.appendChild(el("ol", null, calls.map(function (c) {
      return el("li", null, [el("strong", { text: c.tool + ": " }), txt(c.what)]);
    })));
    return det;
  }
  var SEEN_WORD = { "開いた": "ページを開いて確かめた", "検索結果に出た": "検索結果に出た（ページは開いていない）", "見ていない": "AI が見ていない URL（使えません）" };
  function webRunButton(path, label, a, editable, msgEl) {
    if (!(a.can_run && editable)) return null;
    var btn = el("button", { type: "button", "class": "np-btn", text: label });
    if (!a.enabled) btn.setAttribute("disabled", "disabled");
    btn.addEventListener("click", function () {
      btn.setAttribute("disabled", "disabled");
      post(path, {}).then(function (r) {
        if (!r.started) { msgEl.textContent = r.reason; btn.removeAttribute("disabled"); return; }
        pollRun(r.run_id, msgEl, go);
      }).catch(function (e) { msgEl.textContent = "できませんでした: " + e.message; btn.removeAttribute("disabled"); });
    });
    return btn;
  }
  function webPast(props) {
    var past = props.filter(function (p) { return p.state !== "提案"; });
    if (!past.length) return null;
    return el("div", { "class": "np-tablewrap" }, [table(["調べた日時", "モデル", "結果", "決めた人", "メモ"], past.map(function (p) {
      return el("tr", null, [el("td", { text: p.created_at }), el("td", { text: p.model }), el("td", { text: p.state }),
        el("td", { text: dash(p.decided_by) }), el("td", { text: dash(p.decided_note) })]);
    }))]);
  }

  function webCompetitorPanel(d, meta) {
    var a = meta.ai_scoring, h = d.header;
    var c = el("details", { "class": "np-more" });
    var props = d.ai_web || [];
    var open = props.filter(function (p) { return p.state === "提案"; })[0];
    if (open) { c.setAttribute("open", "open"); c.setAttribute("data-np-attention", "1"); }
    c.appendChild(el("summary", { text: "AI にウェブで競合を探させる" + (open ? "（選ぶのを待っている候補があります）" : "") }));
    c.appendChild(el("p", { "class": "np-note", text: "AI がウェブを検索し、ページを読んで、似た商品の店・価格・仕様・レビュー・出典 URL を候補として出します。"
      + "選んだ行だけを下の競合の表に入れます（確認日は AI が調べた日、メモに「AI調べ」と残ります）。値は必ず人が出典で確かめてください。" }));
    if (open) {
      var rows = open.body.rows || [];
      var f = el("form", { "class": "np-form" });
      f.appendChild(el("h4", { text: "候補（" + open.created_at + "・" + open.model + "）" }));
      f.appendChild(el("div", { "class": "np-tablewrap" }, [table(["", "店／商品", "販路", "価格", "仕様", "レビュー", "出典"], rows.map(function (x, i) {
        var cb = el("input", { type: "checkbox", name: "pick", value: String(i), "aria-label": x.item + " を表に入れる" });
        if (x.seen === "見ていない") cb.setAttribute("disabled", "disabled");
        return el("tr", null, [el("td", null, [cb]), el("td", null, [el("strong", { text: x.shop }), el("br"), txt(x.item)]),
          el("td", { "class": "np-nowrap", text: x.channel }),
          el("td", { "class": "np-num np-nowrap", text: x.price_yen == null ? "未確認" : x.price_yen.toLocaleString() + "円" }),
          el("td", { text: dash(x.spec) }),
          el("td", { "class": "np-nowrap", text: (x.review_count == null ? "件数 未確認" : x.review_count + "件") + (x.review_avg == null ? "" : "・" + x.review_avg) }),
          el("td", null, [el("a", { href: x.url, target: "_blank", rel: "noopener noreferrer", text: "開く" }), el("br"),
            el("span", { "class": "np-sub", text: SEEN_WORD[x.seen] || x.seen })])]);
      }))]));
      if (open.unverified.length) {
        f.appendChild(el("p", { "class": "np-sub", text: "未確認（AI が確かめきれなかったこと）:" }));
        f.appendChild(el("ul", null, open.unverified.map(function (u) { return el("li", { text: u }); })));
      }
      f.appendChild(traceBlock(open.trace));
      var msg = el("p", { "class": "np-note", role: "status" });
      if (h.editable) {
        var ok = el("button", { type: "submit", "class": "np-btn", text: "選んだ行を競合の表に入れる" });
        var no = el("button", { type: "button", text: "どれも使わない" });
        f.appendChild(btnRow([ok, no]));
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var picks = Array.prototype.filter.call(f.querySelectorAll("input[name=pick]"), function (x) { return x.checked; }).map(function (x) { return x.value; });
          if (!picks.length) { msg.textContent = "表に入れる行を1つ以上選んでください"; return; }
          post("/api/ai-web/" + open.id + "/adopt", { picks: picks.join(",") }).then(function () { go(); })
            .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        no.addEventListener("click", function () {
          post("/api/ai-web/" + open.id + "/reject", {}).then(function () { go(); })
            .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
      }
      f.appendChild(msg);
      c.appendChild(f);
    }
    var m2 = el("p", { "class": "np-note", role: "status" });
    var btn = webRunButton("/api/projects/" + encodeURIComponent(d.id) + "/ai-web", open ? "AI にもう一度探させる" : "AI にウェブで競合を探させる", a, h.editable, m2);
    if (btn) {
      if (!a.enabled) c.appendChild(el("p", { "class": "np-warn", text: a.reason }));
      c.appendChild(el("p", { "class": "np-sub", text: "1回に数分かかります。費用の目安は 1回 $0.1〜0.3 です。" }));
      c.appendChild(btnRow([btn])); c.appendChild(m2);
    } else if (!a.can_run) c.appendChild(el("p", { "class": "np-note", text: "AI に調べさせられるのは、" + a.runners_label + "です。" }));
    var p = webPast(props);
    if (p) c.appendChild(p);
    return c;
  }

  function webDemandPanel(d, meta) {
    var a = meta.ai_scoring;
    var c = el("div", { "class": "np-card" });
    c.appendChild(el("h3", { text: "ウェブで調べた需要・市場" }));
    c.appendChild(el("p", { "class": "np-note", text: "AI がウェブを検索し、このアイデアの需要や市場の様子を、出典つきの要点で出します。"
      + "「採点の根拠に使う」を押すと、AI に採点の案を出させるときに一緒に渡します（AI が見ていない出典の要点は渡しません）。" }));
    var props = d.ai_web || [];
    var open = props.filter(function (p) { return p.state === "提案"; })[0];
    var used = props.filter(function (p) { return p.state === "採用"; })[0];
    function show(w, label) {
      var box = el("div", { "class": "np-card" });
      box.appendChild(el("h4", { text: label + "（" + w.created_at + "・" + w.model + "）" }));
      if (w.body.summary) box.appendChild(el("p", { text: w.body.summary }));
      box.appendChild(el("ul", null, (w.body.findings || []).map(function (x) {
        return el("li", null, [txt(x.point + " "), el("a", { href: x.url, target: "_blank", rel: "noopener noreferrer", text: "出典" }),
          el("span", { "class": "np-sub", text: "（" + (SEEN_WORD[x.seen] || x.seen) + "）" })]);
      })));
      if (w.unverified.length) {
        box.appendChild(el("p", { "class": "np-sub", text: "未確認: " + w.unverified.join("；") }));
      }
      box.appendChild(traceBlock(w.trace));
      return box;
    }
    if (open) {
      var bx = show(open, "確認待ちの調べ");
      var msg = el("p", { "class": "np-note", role: "status" });
      var ok = el("button", { type: "button", "class": "np-btn", text: "採点の根拠に使う" });
      var no = el("button", { type: "button", text: "使わない" });
      ok.addEventListener("click", function () {
        post("/api/ai-web/" + open.id + "/adopt", {}).then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
      });
      no.addEventListener("click", function () {
        post("/api/ai-web/" + open.id + "/reject", {}).then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
      });
      bx.appendChild(btnRow([ok, no])); bx.appendChild(msg);
      c.appendChild(bx);
    } else if (used) {
      c.appendChild(show(used, "採点の根拠に使っている調べ"));
    }
    var m2 = el("p", { "class": "np-note", role: "status" });
    var btn = webRunButton("/api/ideas/" + encodeURIComponent(d.id) + "/ai-web", (open || used) ? "AI にもう一度調べさせる" : "AI にウェブで需要を調べさせる", a, true, m2);
    if (btn) {
      if (!a.enabled) c.appendChild(el("p", { "class": "np-warn", text: a.reason }));
      c.appendChild(el("p", { "class": "np-sub", text: "1回に数分かかります。費用の目安は 1回 $0.1〜0.3 です。" }));
      c.appendChild(btnRow([btn])); c.appendChild(m2);
    } else if (!a.can_run) c.appendChild(el("p", { "class": "np-note", text: "AI に調べさせられるのは、" + a.runners_label + "です。" }));
    var p = webPast(props);
    if (p) c.appendChild(p);
    return c;
  }

  // 商品名の案出し（FR-149・ADR-082）。**AI は案を出すだけ。**選んだ名前だけを上の欄に足す
  function namePanel(d, meta) {
    var a = meta.ai_scoring, h = d.header;
    var c = el("details", { "class": "np-more" });
    var props = d.ai_names || [];
    var open = props.filter(function (p) { return p.state === "提案"; })[0];
    if (open) { c.setAttribute("open", "open"); c.setAttribute("data-np-attention", "1"); }
    c.appendChild(el("summary", { text: "AI に商品名の案を出させる" + (open ? "（選ぶのを待っている案があります）" : "") }));
    c.appendChild(el("p", { "class": "np-note",
      text: "カルテの分類・概要・ターゲット・ニーズ・差別化・コンセプト・これまでの検討から、AI が名前の案と理由を出します。"
          + "選んだ名前だけを上の欄に1行ずつ足します（書いてある行は消しません）。商標の登録状況は AI には確かめられないので、必ず調べてください。" }));
    if (open) {
      var f = el("form", { "class": "np-form" });
      f.appendChild(el("h4", { text: "案（" + open.created_at + "・" + open.model + "）" }));
      open.candidates.forEach(function (x, i) {
        var cb = el("input", { type: "checkbox", name: "pick", value: String(i), id: "np-nm-" + open.id + "-" + i });
        f.appendChild(el("div", { "class": "np-pick" }, [cb,
          el("label", { "for": "np-nm-" + open.id + "-" + i }, [el("strong", { text: x.name }), txt("　" + x.why)])]));
      });
      if (open.unverified.length) {
        f.appendChild(el("p", { "class": "np-sub", text: "未確認（AI が確かめられなかったこと）:" }));
        f.appendChild(el("ul", null, open.unverified.map(function (u) { return el("li", { text: u }); })));
      }
      f.appendChild(el("p", { "class": "np-note", text: "渡した項目: " + ((open.inputs && open.inputs["項目"]) || []).join("・") }));
      var msg = el("p", { "class": "np-note", role: "status" });
      if (h.editable) {
        var ok = el("button", { type: "submit", "class": "np-btn", text: "選んだ名前を欄に足す" });
        var no = el("button", { type: "button", text: "どれも使わない" });
        f.appendChild(btnRow([ok, no]));
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var picks = Array.prototype.filter.call(f.querySelectorAll("input[name=pick]"), function (x) { return x.checked; })
            .map(function (x) { return x.value; });
          if (!picks.length) { msg.textContent = "名前を1つ以上選んでください"; return; }
          post("/api/projects/" + encodeURIComponent(d.id) + "/ai-names/" + open.id + "/adopt", { picks: picks.join(",") })
            .then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        no.addEventListener("click", function () {
          post("/api/projects/" + encodeURIComponent(d.id) + "/ai-names/" + open.id + "/reject", {})
            .then(function () { go(); }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
      }
      f.appendChild(msg);
      c.appendChild(f);
    }
    if (a.can_run && h.editable) {
      var btn = el("button", { type: "button", "class": "np-btn", text: open ? "AI にもう一度出させる" : "AI に名前の案を出させる" });
      if (!a.enabled) btn.setAttribute("disabled", "disabled");
      var m2 = el("p", { "class": "np-note", role: "status" });
      btn.addEventListener("click", function () {
        btn.setAttribute("disabled", "disabled");
        post("/api/projects/" + encodeURIComponent(d.id) + "/ai-names", {}).then(function (r) {
          if (!r.started) { m2.textContent = r.reason; btn.removeAttribute("disabled"); return; }
          pollRun(r.run_id, m2, go);
        }).catch(function (e) { m2.textContent = "できませんでした: " + e.message; btn.removeAttribute("disabled"); });
      });
      if (!a.enabled) c.appendChild(el("p", { "class": "np-warn", text: a.reason }));
      c.appendChild(btnRow([btn])); c.appendChild(m2);
    } else if (!a.can_run) {
      c.appendChild(el("p", { "class": "np-note", text: "AI に案を出させられるのは、" + a.runners_label + "です。" }));
    }
    var past = props.filter(function (p) { return p.state !== "提案"; });
    if (past.length) c.appendChild(el("div", { "class": "np-tablewrap" }, [table(["出した日時", "モデル", "結果", "決めた人", "メモ"],
      past.map(function (p) {
        return el("tr", null, [el("td", { text: p.created_at }), el("td", { text: p.model }), el("td", { text: p.state }),
          el("td", { text: dash(p.decided_by) }), el("td", { text: dash(p.decided_note) })]);
      }))]));
    return c;
  }

  // AI の回を見守る。**画面を離れたら止める**（別の画面で書き換えない）
  function pollRun(id, msg, done) {
    var here = location.hash;
    function tick() {
      if (location.hash !== here) return;
      api("/api/ai/score-runs/" + id).then(function (r) {
        if (r.stage === "待ち" || r.stage === "実行中") {
          msg.textContent = "AI が考えています（" + r.n + " 件・回" + r.id + "）。数十秒〜数分かかります。";
          setTimeout(tick, 3000);
          return;
        }
        msg.textContent = r.stage === "完了"
          ? ("案が出ました: " + r.n_ok + " 件" + (r.n_ng ? "／出せなかった " + r.n_ng + " 件" : ""))
          : ("止まりました（" + r.stage + "）: " + (r.error || ""));
        if (done && r.stage === "完了") setTimeout(done, 800);
      }).catch(function (e) { msg.textContent = "様子を見られませんでした: " + e.message; });
    }
    tick();
  }

  /** 新機種調査（FR-140・ADR-102）。AI がウェブで探した新機種の候補を人が決める。展開の表の正本はここ */
  // スキンシール展開判断レポート（週次・Auto GROWTH から引き取り・ADR-140・FR-251）。**見るだけ。**配るのは月曜 8:00 のタイマー
  // ── WEBチームへ渡すページ（段階 W・ADR-143・FR-303〜314）。カルテ C 節の上に「ページの材料」を足し、1枚にして渡す ──
  /** 上げた素材の並び（ADR-144）。画像は縮小して見せ、HEIC・PDF は開くリンクだけ（ブラウザが表示できないものがある） */
  function assetGrid(pid, assets, onDelete) {
    var g = el("ul", { "class": "np-assets" });
    assets.forEach(function (a) {
      var src = "/api/projects/" + encodeURIComponent(pid) + "/web-asset/" + a.id;
      var show = /^image\/(jpeg|png|gif|webp)$/.test(a.mime);
      var li = el("li", null, [show ? el("a", { href: src, target: "_blank", rel: "noopener" }, [el("img", { src: src, alt: a.kind + "・" + a.name, loading: "lazy" })])
        : el("a", { href: src, target: "_blank", rel: "noopener", text: (a.mime === "application/pdf" ? "PDF を開く" : "ファイルを開く（" + a.mime + "）") }),
        el("p", { "class": "np-sub", text: a.kind + "・" + a.name + (a.note ? "　" + a.note : "") })]);
      if (onDelete) {
        var db = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "外す" });
        db.addEventListener("click", function () { db.disabled = true; onDelete(a, db); });
        li.appendChild(db);
      }
      g.appendChild(li);
    });
    return g;
  }
  function webPage(page, holder) {
    page.sections.forEach(function (sec, i) {
      var c = el("section", { "class": "np-card np-webpage-sec" });
      c.appendChild(el("h3", { text: (i + 1) + ". " + sec.title }));
      var dl = el("dl", { "class": "np-webpage" });
      sec.items.forEach(function (it) {
        dl.appendChild(el("dt", null, [txt(it.label + " "), it.missing && it.required ? tag("必須・未記入", "alert") : null,
          it.pending ? tag("あとで", "neutral") : null]));
        if (it.assets) {
          dl.appendChild(el("dd", null, [assetGrid(page.project_id, it.assets, null)]));
          return;
        }
        if (it.lines) {
          var ol = el("ol");
          it.lines.forEach(function (x) { ol.appendChild(el("li", { text: x })); });
          dl.appendChild(el("dd", null, [ol]));
        } else dl.appendChild(el("dd", { text: it.text, style: "white-space: pre-wrap" }));
      });
      c.appendChild(dl);
      holder.appendChild(c);
    });
  }
  function viewWebPass(pid) {
    loading();
    var v = (hashQuery().get("v") || "").replace(/[^0-9]/g, "");
    if (v) return viewWebVersion(pid, v);
    api("/api/projects/" + encodeURIComponent(pid) + "/web").then(function (d) {
      var b = clear();
      setTitle("WEBチームへ渡す", d.project.internal_name || pid);
      b.appendChild(btnRow([navBtn("#/projects/" + encodeURIComponent(pid), "案件へ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-note", text: "アイデアから順にコンセプトを固め、ページの材料を足して、1枚のページで WEBチーム（Webマーケ）へ渡します。"
        + "前の段が空でも先へ進めます。必須を確かめるのは「渡す」を押したときだけです。渡すと、その時点の中身が版として固まります。" }));
      // ①〜⑨
      var st = el("div", { "class": "np-card" });
      st.appendChild(el("h2", { text: "どこまで済んだか" }));
      var ol = el("ol", { "class": "np-steps" });
      d.steps.forEach(function (x) {
        ol.appendChild(el("li", null, [tag(x.done ? "済み" : (x.pending ? "あとで" : "まだ"), x.done ? "ok" : (x.pending ? "neutral" : "caution")),
          txt(" " + x.label + "　"), el("span", { "class": "np-sub", text: x.how })]));
      });
      st.appendChild(ol);
      st.appendChild(btnRow([navBtn("#/projects/" + encodeURIComponent(pid), "②〜⑥はカルテ C 節で書く", "sm")]));
      b.appendChild(st);
      // ⑦ ページの材料
      var mc = el("div", { "class": "np-card", id: "np-web-materials" });
      mc.appendChild(el("h2", { text: "⑦ ページの材料" }));
      if (!d.can.edit || !d.project.editable) mc.appendChild(el("p", { "class": "np-sub", text: d.project.editable ? "書けるのは商品開発部・社長の業務ロールの人です。" : "Drive 側が正本の案件はアプリで編集できません。" }));
      var f = el("form", { "class": "np-form" });
      var inputs = {};
      d.materials.forEach(function (m) {
        var id = "np-wm-" + m.key;
        f.appendChild(el("label", { "for": id }, [txt(m.label + " "), m.required ? tag("必須", "info") : null]));
        var inp = m.key === "deadline" ? el("input", { type: "date", id: id, value: m.body })
          : el("textarea", { id: id, rows: m.key === "contact" ? "1" : "4" });
        if (m.key !== "deadline") inp.value = m.body;
        if (!d.can.edit || !d.project.editable) inp.setAttribute("disabled", "disabled");
        inputs[m.key] = { el: inp, was: m.body };
        f.appendChild(inp);
        f.appendChild(el("p", { "class": "np-sub", text: m.hint }));
      });
      var msg = el("p", { "class": "np-status", role: "status" });
      var save = el("button", { type: "submit", "class": "np-btn", text: "材料を保存する" });
      if (d.can.edit && d.project.editable) { f.appendChild(save); f.appendChild(msg); }
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var ch = Object.keys(inputs).filter(function (k) { return inputs[k].el.value.trim() !== (inputs[k].was || "").trim(); });
        if (!ch.length) { msg.textContent = "変わった欄がありません。"; return; }
        save.disabled = true;
        ch.reduce(function (pr, k) {
          return pr.then(function () { return post("/api/projects/" + encodeURIComponent(pid) + "/web-material", { key: k, body: inputs[k].el.value }); });
        }, Promise.resolve()).then(function () { msg.textContent = ch.length + " 欄を保存しました。"; setTimeout(function () { viewWebPass(pid); }, 600); })
          .catch(function (e) { save.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
      });
      mc.appendChild(f);
      b.appendChild(mc);
      // 素材（FR-306・ADR-144）。上げたものはページの「素材」に並ぶ
      var ac = el("div", { "class": "np-card", id: "np-web-assets" });
      ac.appendChild(el("h2", { text: "素材（写真・図・試作品の写真）" }));
      ac.appendChild(el("p", { "class": "np-sub", text: "JPEG・PNG・GIF・WebP・HEIC・PDF。1つ 10MB まで。お客さまの写真（名入れの実例など）は上げないでください。外しても、渡した版からは見られます。" }));
      var cur = d.page.sections.filter(function (x) { return x.key === "assets"; })[0].items.filter(function (x) { return x.assets; })[0];
      if (cur) ac.appendChild(assetGrid(pid, cur.assets, d.can.edit && d.project.editable ? function (a, btn) {
        post("/api/projects/" + encodeURIComponent(pid) + "/web-asset/" + a.id + "/delete", {}).then(function () { viewWebPass(pid); })
          .catch(function (e) { btn.disabled = false; ac.appendChild(el("p", { "class": "np-err", text: e.message })); });
      } : null));
      else ac.appendChild(el("p", { "class": "np-note", text: "まだ上げていません。" }));
      if (d.can.edit && d.project.editable) {
        var uf = el("form", { "class": "np-form" });
        var fin = el("input", { type: "file", multiple: "multiple", accept: "image/jpeg,image/png,image/gif,image/webp,image/heic,.heic,application/pdf", "aria-label": "上げるファイル" });
        var kd = el("select", { "aria-label": "種類" }, ["写真", "図", "試作品の写真", "そのほか"].map(function (k) { return el("option", { value: k, text: k }); }));
        var nt = el("input", { type: "text", placeholder: "メモ（どこに使いたいか など・なくてよい）", "aria-label": "メモ" });
        var ust = el("p", { "class": "np-status", role: "status" });
        uf.appendChild(fin); uf.appendChild(el("p", null, [kd, txt(" "), nt]));
        uf.appendChild(el("button", { type: "submit", "class": "np-btn np-btn-sm", text: "上げる" }));
        uf.appendChild(ust);
        uf.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var fs = Array.prototype.slice.call(fin.files || []);
          if (!fs.length) { ust.textContent = "ファイルを選んでください"; return; }
          var done = 0;
          fs.reduce(function (pr, fl) {
            return pr.then(function () {
              if (fl.size > 10 * 1024 * 1024) throw new Error(fl.name + " は 10MB を超えています");
              return new Promise(function (ok, ng) {
                var rd = new FileReader();
                rd.onload = function () { ok(String(rd.result).split(",")[1] || ""); };
                rd.onerror = function () { ng(new Error(fl.name + " を読めませんでした")); };
                rd.readAsDataURL(fl);
              }).then(function (b64) {
                ust.textContent = "上げています（" + (done + 1) + " / " + fs.length + "）…";
                return post("/api/projects/" + encodeURIComponent(pid) + "/web-asset", { name: fl.name, kind: kd.value, note: nt.value, data: b64 });
              }).then(function () { done++; });
            });
          }, Promise.resolve()).then(function () { ust.textContent = done + " 個上げました。"; setTimeout(function () { viewWebPass(pid); }, 600); })
            .catch(function (e) { ust.textContent = (done ? done + " 個上げたところで止まりました: " : "") + e.message; ust.className = "np-err"; });
        });
        ac.appendChild(uf);
      }
      b.appendChild(ac);
      // 渡すページ（いまの中身）
      var pg = el("div", { "class": "np-card", id: "np-web-page" });
      pg.appendChild(el("h2", { text: "渡すページ（いまの中身）" }));
      if (d.page.missing.length) pg.appendChild(el("p", { "class": "np-warn", text: "渡す前に埋める欄が " + d.page.missing.length + " つあります: " + d.page.missing.join("、") }));
      if (d.changed_since_last) pg.appendChild(el("p", { "class": "np-sub", text: d.changed_since_last.length
        ? "前に渡した版から変わった所: " + d.changed_since_last.join("、") : "前に渡した版から変わっていません。" }));
      webPage(d.page, pg);
      // ⑨ 渡す
      var hb = el("div", { "class": "np-btnrow" });
      var hmsg = el("p", { "class": "np-status", role: "status" });
      if (d.can.hand && d.project.editable) {
        var hbtn = el("button", { type: "button", "class": "np-btn", text: d.versions.length ? "直した中身で渡し直す（版を上げる）" : "WEBチームへ渡す" });
        hbtn.addEventListener("click", function () {
          hbtn.disabled = true;
          post("/api/projects/" + encodeURIComponent(pid) + "/web-hand", {}).then(function (r) {
            hmsg.textContent = "v" + r.ver + " として渡しました。" + (r.changed ? "前の版から変わった所: " + (r.changed.join("、") || "なし") : "");
            setTimeout(function () { viewWebPass(pid); }, 900);
          }).catch(function (e) { hbtn.disabled = false; hmsg.textContent = e.message; hmsg.className = "np-err"; });
        });
        hb.appendChild(hbtn);
      }
      pg.appendChild(hb);
      pg.appendChild(hmsg);
      pg.appendChild(el("p", { "class": "np-sub", text: d.notify }));
      b.appendChild(pg);
      // 渡した版とやり取り
      var vc = el("div", { "class": "np-card", id: "np-web-versions" });
      vc.appendChild(el("h2", { text: "渡した版とやり取り" }));
      if (!d.versions.length) vc.appendChild(el("p", { "class": "np-note", text: "まだ渡していません。" }));
      d.versions.forEach(function (x, i) {
        var box = el("div", { "class": "np-webver" });
        box.appendChild(el("h3", null, [txt("v" + x.ver + " "), tag(x.state, x.state === "仕上がり受領" ? "ok" : "info"),
          txt("　" + x.handed_at.slice(0, 16) + " " + x.handed_by + " が渡した")]));
        if (x.changed) box.appendChild(el("p", { "class": "np-sub", text: "前の版から変わった所: " + (x.changed.join("、") || "なし") }));
        if (x.state_at) box.appendChild(el("p", { "class": "np-sub", text: "状態を変えた: " + x.state_at.slice(0, 16) + " " + x.state_by }));
        var row = [navBtn("#/projects/" + encodeURIComponent(pid) + "/web?v=" + x.ver, "この版のページを開く（印刷・PDF）", "sm")];
        if (i === 0) d.can.states.forEach(function (s) {
          if (d.states.indexOf(s) <= d.states.indexOf(x.state)) return;
          var sb = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "「" + s + "」にする" });
          sb.addEventListener("click", function () {
            sb.disabled = true;
            post("/api/projects/" + encodeURIComponent(pid) + "/web-state", { state: s }).then(function () { viewWebPass(pid); })
              .catch(function (e) { sb.disabled = false; box.appendChild(el("p", { "class": "np-err", text: e.message })); });
          });
          row.push(sb);
        });
        box.appendChild(btnRow(row));
        var byId = {};
        x.comments.forEach(function (c) { byId[c.id] = c; });
        if (x.comments.length) {
          var ul = el("ul", { "class": "np-comments" });
          x.comments.forEach(function (c) {
            ul.appendChild(el("li", null, [tag(c.kind, c.kind === "答え" ? "ok" : "caution"),
              txt(" " + (c.reply_to && byId[c.reply_to] ? "（#" + c.reply_to + " へ）" : "") + c.body + "　"),
              el("span", { "class": "np-sub", text: "#" + c.id + "・" + c.by_user + "・" + c.at.slice(0, 16) })]));
          });
          box.appendChild(ul);
        }
        if (d.can.comment) {
          var cf = el("form", { "class": "np-form" });
          var kind = el("select", { "aria-label": "種類" }, ["質問", "修正の希望", "答え"].map(function (k) { return el("option", { value: k, text: k }); }));
          var rto = el("select", { "aria-label": "どれへの答えか" }, [el("option", { value: "", text: "（答えのときだけ選ぶ）" })]
            .concat(x.comments.filter(function (c) { return c.kind !== "答え"; }).map(function (c) { return el("option", { value: String(c.id), text: "#" + c.id + " " + c.body.slice(0, 30) }); })));
          var ta = el("textarea", { rows: "3", "aria-label": "書き込む中身" });
          var cmsg = el("p", { "class": "np-status", role: "status" });
          cf.appendChild(el("p", null, [kind, txt(" "), rto]));
          cf.appendChild(ta);
          cf.appendChild(el("button", { type: "submit", "class": "np-btn np-btn-sm", text: "v" + x.ver + " に書き込む" }));
          cf.appendChild(cmsg);
          cf.addEventListener("submit", function (e) {
            e.preventDefault();
            post("/api/projects/" + encodeURIComponent(pid) + "/web-comment", { version_id: x.id, kind: kind.value, body: ta.value, reply_to: rto.value })
              .then(function () { viewWebPass(pid); })
              .catch(function (er) { cmsg.textContent = er.message; cmsg.className = "np-err"; });
          });
          box.appendChild(cf);
        }
        vc.appendChild(box);
      });
      b.appendChild(vc);
    }).catch(fail);
  }
  function viewWebVersion(pid, ver) {
    api("/api/projects/" + encodeURIComponent(pid) + "/web?v=" + encodeURIComponent(ver)).then(function (d) {
      var b = clear();
      setTitle("WEBチームへ渡すページ v" + d.ver, d.page.internal_name || pid);
      var pb = el("button", { type: "button", "class": "np-btn", text: "印刷・PDF にする" });
      pb.addEventListener("click", function () { window.print(); });
      b.appendChild(btnRow([navBtn("#/projects/" + encodeURIComponent(pid) + "/web", "渡す画面へ戻る", "back"), pb]));
      b.appendChild(el("p", { "class": "np-sub", text: "v" + d.ver + "・" + d.state + "・" + d.handed_at.slice(0, 16) + " " + d.handed_by + " が渡した。この版の中身は固まっています（直すと次の版になります）。" }));
      webPage(d.page, b);
    }).catch(fail);
  }

  // ── 店への書き出しの承認と反映の記録（段階4・ADR-152）──
  function viewExports() {
    loading();
    var st = hashQuery().get("state") || "";
    api("/api/exports" + (st ? "?state=" + encodeURIComponent(st) : "")).then(function (d) {
      var b = clear();
      setTitle("店への書き出し");
      b.appendChild(el("p", { "class": "np-warn", role: "note", text: d.unverified }));
      b.appendChild(el("p", { "class": "np-note", text: "店の登録用ファイルの書き出しの依頼です。頼む → 検査 → 承認者が中身を見て承認（差し戻し）→ ファイルができる → 管理画面に取り込んだ人が結果を記録、の順です。"
        + "頼むのは出品の画面の「この出品の書き出しを頼む」からです。" }));
      var fl = el("div", { "class": "np-filters" });
      [["", "すべて"], ["承認待ち", "承認待ち"], ["書き出し済み", "書き出し済み"], ["反映済み", "反映済み"], ["反映失敗", "反映失敗"], ["差し戻し", "差し戻し"]].forEach(function (x) {
        fl.appendChild(el("a", { href: "#/exports" + (x[0] ? "?state=" + encodeURIComponent(x[0]) : ""), text: x[1], "aria-current": x[0] === st ? "true" : null }));
      });
      b.appendChild(fl);
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "まだありません。" })); return; }
      b.appendChild(table(["番号", "店", "新規・更新", "出品", "状態", "頼んだ人・日時", "承認", "反映"], d.rows.map(function (r) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/exports/" + r.id, text: "#" + r.id })]), el("td", { text: r.shop_label }), el("td", { text: r.kind }),
          el("td", { text: fmtNum(r.n_listings, " 件") }), el("td", null, [tag(r.state, r.state === "反映済み" ? "ok" : r.state === "反映失敗" || r.state === "差し戻し" ? "alert" : "info")]),
          el("td", { text: r.requested_by + "・" + r.requested_at.slice(0, 16) }), el("td", { text: r.decided_by ? r.decided_by + "・" + r.decided_at.slice(0, 16) : "—" }),
          el("td", { text: r.applied_by ? r.applied_by + "・" + r.applied_at.slice(0, 16) : "—" })]);
      })));
    }).catch(fail);
  }
  function viewExport(id) {
    loading();
    api("/api/exports/" + encodeURIComponent(id)).then(function (d) {
      var b = clear();
      setTitle("店への書き出し #" + d.id, d.state);
      b.appendChild(btnRow([navBtn("#/exports", "書き出しの一覧へ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-warn", role: "note", text: d.unverified }));
      b.appendChild(table(["項目", "値"], [["店", d.shop], ["新規・更新", d.kind], ["状態", d.state], ["頼んだ人", d.requested_by + "・" + d.requested_at.slice(0, 16)],
        ["理由", d.reason || "—"], ["承認できる人", d.approvers.join("、") || "（設定が空）"],
        ["承認・差し戻し", d.decided_by ? d.decided_by + "・" + d.decided_at.slice(0, 16) + (d.decision_note ? "「" + d.decision_note + "」" : "") : "—"],
        ["取り込んだ結果", d.applied_by ? d.applied_by + "・" + d.applied_at.slice(0, 16) + (d.applied_note ? "「" + d.applied_note + "」" : "") : "—"]]
        .map(function (x) { return el("tr", null, [el("th", { scope: "row", text: x[0] }), el("td", { text: x[1] })]); })));
      b.appendChild(el("h2", { text: "頼んだときの検査" }));
      var ul = el("ul");
      (d.check.errors || []).forEach(function (e) { ul.appendChild(el("li", null, [tag("止める", "alert"), txt(" " + e)])); });
      (d.check.warnings || []).forEach(function (w) { ul.appendChild(el("li", { text: w })); });
      b.appendChild(ul);
      b.appendChild(el("h2", { text: "書き出す出品（" + d.listings.length + " 件）" }));
      b.appendChild(table(["識別子", "掲載名", "価格", "状態", "選択肢の行"], d.listings.map(function (l) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/listings/" + l.id, text: l.ext_id })]), el("td", { text: l.title || "—" }), el("td", { text: yen(l.price, "—") }),
          el("td", { text: l.state }), el("td", { text: fmtNum(l.n_options, " 行") })]);
      })));
      if (d.preview.length) {
        var det = el("details", { "class": "np-card" }, [el("summary", { text: "商品ファイルに書く中身（空でない列）" })]);
        d.preview.forEach(function (row) {
          det.appendChild(table(["列", "値"], Object.keys(row).map(function (k) { return el("tr", null, [el("th", { scope: "row", text: k }), el("td", { text: String(row[k]) })]); })));
        });
        b.appendChild(det);
      }
      var msg = el("p", { "class": "np-status", role: "status" });
      if (d.can_decide) {
        var note = el("input", { type: "text", placeholder: "ひとこと（差し戻すときは理由）", "aria-label": "承認・差し戻しのひとこと" });
        var ok = el("button", { type: "button", "class": "np-btn", text: "中身を見て承認する（ファイルを作る）" });
        var ng = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "差し戻す" });
        [[ok, "1"], [ng, "0"]].forEach(function (x) {
          x[0].addEventListener("click", function () {
            x[0].disabled = true;
            post("/api/exports/" + d.id + "/decide", { ok: x[1], note: note.value }).then(function () { viewExport(id); })
              .catch(function (e) { x[0].disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
          });
        });
        b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "承認" }), el("p", null, [note]), btnRow([ok, ng])]));
      }
      if (d.files.length) {
        b.appendChild(el("h2", { text: "書き出したファイル" }));
        b.appendChild(table(["ファイル", "行", "SHA-256（先頭）"], d.files.map(function (f) {
          return el("tr", null, [el("td", null, [el("a", { href: "/api/exports/" + d.id + "/file/" + f.id, text: f.name })]), el("td", { text: String(f.rows) }), el("td", { text: f.sha256.slice(0, 12) })]);
        })));
      }
      if (d.can_record) {
        var rn = el("input", { type: "text", placeholder: "管理画面に出た結果・エラーの内容（お客さまの情報は書かない）", "aria-label": "取り込んだ結果" });
        var rok = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "取り込めた（反映済み）" });
        var rng = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "エラーになった（反映失敗）" });
        [[rok, "1"], [rng, "0"]].forEach(function (x) {
          x[0].addEventListener("click", function () {
            x[0].disabled = true;
            post("/api/exports/" + d.id + "/result", { ok: x[1], note: rn.value }).then(function () { viewExport(id); })
              .catch(function (e) { x[0].disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
          });
        });
        b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "管理画面に取り込んだ結果" }), el("p", null, [rn]), btnRow([rok, rng])]));
      }
      b.appendChild(msg);
    }).catch(fail);
  }

  // ── 選択肢の整理（段階3・ADR-148）。取り込んだ店の項目名を、使い回せる「選択肢の定義」に寄せる ──
  var OPT_SRC = { opt_select: "価格つきの選択肢", selection: "項目選択肢", rakuten_option: "商品オプション", gm_class: "規格", gm_option: "オプション", yahoo_option: "オプション" };
  function viewOptClusters() {
    loading();
    var q = hashQuery();
    var f = { group: q.get("group") || "own", priced: q.get("priced") || "1", todo: q.get("todo") || "1", page: q.get("page") || "1" };
    var qs = Object.keys(f).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
    api("/api/options/clusters?" + qs).then(function (d) {
      var b = clear();
      setTitle("選択肢の整理");
      b.appendChild(el("p", { "class": "np-note", text: "取り込んだ店の項目名を、似たもの同士でまとめて並べています（空白・□・「表面：」「裏面：」・「【1個目】」などを外した形が同じもの）。"
        + "同じ意味のものに印を付け、新しい定義にするか、作ってある定義に寄せます。寄せると、その項目名の値が定義の値になり、台帳の行が定義の値と結ばれます。"
        + "まとめ方は案です。どの項目名を入れるかは人が決めます。店の管理画面は変わりません。" }));
      b.appendChild(btnRow([navBtn("#/options/defs", "作った定義を見る")]));
      var form = el("form", { "class": "np-filters" });
      var gs = el("select", { "aria-label": "店" }, [["own", "自社 EC（グッズ本店・うちわ本店・アットフレーム）"], ["rakuten", "楽天"], ["yahoo", "Yahoo（2店）"], ["giftmall", "ギフトモール"]]
        .map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.group ? "selected" : null }); }));
      var ps = el("select", { "aria-label": "価格" }, [["1", "価格の付くものだけ"], ["0", "価格を問わない"]].map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.priced ? "selected" : null }); }));
      var ts = el("select", { "aria-label": "済んだもの" }, [["1", "まだ寄せていないもの"], ["0", "寄せたものも"]].map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.todo ? "selected" : null }); }));
      form.appendChild(gs); form.appendChild(ps); form.appendChild(ts); form.appendChild(el("button", { type: "submit", "class": "np-btn", text: "絞り込む" }));
      form.addEventListener("submit", function (e) { e.preventDefault(); location.hash = "#/options?group=" + gs.value + "&priced=" + ps.value + "&todo=" + ts.value; });
      b.appendChild(form);
      b.appendChild(el("p", { "class": "np-sub", text: "まとまり " + fmtNum(d.total, " 件") + "・この店で定義に寄せた項目名 " + fmtNum(d.aliased, " 件") + "・定義 " + fmtNum(d.defs.length, " 件") }));
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "この条件のまとまりはありません。" })); return; }
      d.rows.forEach(function (c) {
        var card = el("div", { "class": "np-card" });
        card.appendChild(el("h3", { text: c.key + "（出品 " + fmtNum(c.n_listings, " 件") + "）" }));
        var picks = [];
        var tb = table(["印", "店", "元", "項目名", "出品", "値（多い順・価格）"], c.members.map(function (m) {
          var cb = el("input", { type: "checkbox", "aria-label": m.item_name + " を寄せる" });
          if (!m.def_id) cb.checked = true; else cb.disabled = true;
          picks.push([cb, m]);
          return el("tr", null, [el("td", null, [cb]), el("td", { text: m.shop }), el("td", { text: OPT_SRC[m.src] || m.src }),
            el("td", null, [txt(m.item_name), m.def_id ? tag("寄せ済み", "ok") : null]), el("td", { text: fmtNum(m.n_listings, " 件") }),
            el("td", { text: m.values.length ? m.values.map(function (v) { return v.value + (v.price ? "（" + (v.price > 0 ? "+" : "") + v.price + "円）" : ""); }).join("、")
              + (m.n_values > m.values.length ? " ほか" : "") : "値なし（自由入力など）" })]);
        }));
        card.appendChild(tb);
        var nm = el("input", { type: "text", value: c.suggest_name, "aria-label": "定義の名前" });
        var kd = el("select", { "aria-label": "種類" }, ["作るもの", "追加料金", "お客さまの入力"].map(function (k) { return el("option", { value: k, text: k, selected: k === c.suggest_kind ? "selected" : null }); }));
        var it = el("select", { "aria-label": "型" }, ["選ぶ", "自由入力"].map(function (k) { return el("option", { value: k, text: k, selected: k === c.suggest_input ? "selected" : null }); }));
        var ex = el("select", { "aria-label": "既存の定義" }, [el("option", { value: "", text: "（新しい定義にする）" })]
          .concat(d.defs.map(function (x) { return el("option", { value: String(x.id), text: x.name + "（" + x.kind + "）" }); })));
        var msg = el("p", { "class": "np-status", role: "status" });
        var go = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "印を付けた項目名を寄せる" });
        go.addEventListener("click", function () {
          var ms = picks.filter(function (x) { return x[0].checked && !x[0].disabled; }).map(function (x) { return x[1].shop + "|" + x[1].src + "|" + x[1].item_name; });
          if (!ms.length) { msg.textContent = "印を付けてください。"; return; }
          go.disabled = true;
          post("/api/options/assign", { def_id: ex.value, name: nm.value, kind: kd.value, input_type: it.value, members: ms.join("\n") }).then(function (r) {
            msg.textContent = "寄せました（定義の値 " + r.values + "・結んだ台帳の行 " + r.linked + "）。";
            setTimeout(function () { viewOptClusters(); }, 900);
          }).catch(function (e) { go.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
        });
        if (c.tier_tables) {
          var pr = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "価格の決まりにする（段の表ごとに1つ）" });
          var tierTxt = function (ts) { return ts.map(function (t) { return t.min + (t.max === null ? "個以上" : t.max !== t.min ? "〜" + t.max + "個" : "個") + " " + t.rate + "%"; }).join("・"); };
          card.appendChild(el("p", { "class": "np-warn", text: "値が数量の段として読めます（出品によって段の表が " + c.tier_tables.length + " 種類）。"
            + "数量割引なら、選択肢の定義ではなく「価格の決まり」にします。割引の額は商品ごとに違うので、率の段だけを持ち、出品を表に結びます。" }));
          var tl = el("ul", { "class": "np-plain" });
          c.tier_tables.forEach(function (t, i) { tl.appendChild(el("li", { text: (c.tier_tables.length > 1 ? String.fromCharCode(65 + i) + "（出品 " + t.n_listings + " 件）: " : "") + tierTxt(t.tiers) })); });
          card.appendChild(tl);
          pr.addEventListener("click", function () {
            var ms = picks.filter(function (x) { return x[0].checked && !x[0].disabled; }).map(function (x) { return x[1].shop + "|" + x[1].src + "|" + x[1].item_name; });
            if (!ms.length) { msg.textContent = "印を付けてください。"; return; }
            pr.disabled = true;
            post("/api/options/rules", { name: nm.value, members: ms.join("\n") }).then(function (r) {
              msg.textContent = "価格の決まりを " + r.rules.length + " つ作りました" + (r.bad_listings ? "（段が読めない・食い違う出品 " + r.bad_listings + " 件は結んでいません）" : "") + "。";
              setTimeout(function () { viewOptClusters(); }, 900);
            }).catch(function (e) { pr.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
          });
          card.appendChild(btnRow([pr]));
        }
        card.appendChild(el("p", null, [txt("新しい定義: "), nm, txt(" "), kd, txt(" "), it]));
        card.appendChild(el("p", null, [txt("または既存の定義へ: "), ex]));
        card.appendChild(btnRow([go])); card.appendChild(msg);
        b.appendChild(card);
      });
      var pg = pager("#/options?group=" + f.group + "&priced=" + f.priced + "&todo=" + f.todo + "&", d);
      if (pg) b.appendChild(pg);
    }).catch(fail);
  }
  function viewOptDefs() {
    loading();
    api("/api/options/defs").then(function (d) {
      var b = clear();
      setTitle("選択肢の定義");
      b.appendChild(btnRow([navBtn("#/options", "選択肢の整理へ", "back")]));
      b.appendChild(el("p", { "class": "np-note", text: "使い回せる選択肢の定義です。種類は 作るもの（選ぶと作るものが変わる）・追加料金・お客さまの入力 の3つです。" }));
      if (d.rules.length) {
        b.appendChild(el("h2", { text: "価格の決まり（数量で割引）" }));
        b.appendChild(table(["名前", "段", "寄せた店の項目名", "結んだ出品"], d.rules.map(function (r) {
          var ul = el("ul", { "class": "np-plain" });
          r.aliases.forEach(function (a) {
            var x = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "外す" });
            x.addEventListener("click", function () { x.disabled = true; post("/api/options/rules/" + r.id + "/detach", { shop: a.shop, src: a.src, item_name: a.item_name }).then(function () { viewOptDefs(); }); });
            ul.appendChild(el("li", null, [txt(a.shop_label + "：" + a.item_name + " "), x]));
          });
          return el("tr", null, [el("td", { text: r.name }), el("td", { text: r.tiers.map(function (t) { return t.min + (t.max === null ? "個以上" : t.max !== t.min ? "〜" + t.max + "個" : "個") + " " + t.rate + "%"; }).join("・") }),
            el("td", null, [ul]), el("td", { text: fmtNum(r.n_listings, " 件") })]);
        })));
        b.appendChild(el("h2", { text: "選択肢の定義" }));
      }
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "選択肢の定義はまだありません。「選択肢の整理」から作ります。" })); return; }
      b.appendChild(table(["定義", "種類", "型", "値", "寄せた項目名", "結んだ出品"], d.rows.map(function (r) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/options/defs/" + r.id, text: r.name })]), el("td", { text: r.kind }), el("td", { text: r.input_type }),
          el("td", { text: fmtNum(r.n_values, " 個") }), el("td", { text: fmtNum(r.n_alias, " 件") }), el("td", { text: fmtNum(r.n_listings, " 件") })]);
      })));
    }).catch(fail);
  }
  function viewOptDef(id) {
    loading();
    api("/api/options/defs/" + encodeURIComponent(id)).then(function (d) {
      var b = clear();
      setTitle("選択肢の定義 " + d.name);
      b.appendChild(btnRow([navBtn("#/options/defs", "定義の一覧へ戻る", "back")]));
      var nm = el("input", { type: "text", id: "np-od-name", value: d.name });
      var kd = el("select", { id: "np-od-kind" }, d.kinds.map(function (k) { return el("option", { value: k, text: k, selected: k === d.kind ? "selected" : null }); }));
      var it = el("select", { id: "np-od-input" }, d.inputs.map(function (k) { return el("option", { value: k, text: k, selected: k === d.input_type ? "selected" : null }); }));
      var msg = el("p", { "class": "np-status", role: "status" });
      var f = el("form", { "class": "np-form" }, [el("label", { "for": "np-od-name", text: "名前" }), nm, el("label", { "for": "np-od-kind", text: "種類" }), kd,
        el("label", { "for": "np-od-input", text: "型" }), it, el("button", { type: "submit", "class": "np-btn np-btn-sm", text: "直す" }), msg]);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        post("/api/options/defs/" + d.id, { name: nm.value, kind: kd.value, input_type: it.value }).then(function (r) { msg.textContent = r.changed.length ? "直しました。" : "変わった所がありません。"; if (r.changed.length) setTimeout(function () { viewOptDef(id); }, 600); })
          .catch(function (er) { msg.textContent = er.message; msg.className = "np-err"; });
      });
      b.appendChild(el("div", { "class": "np-card" }, [f]));
      b.appendChild(el("h2", { text: "値（" + d.values.length + " 個）" }));
      b.appendChild(el("p", { "class": "np-sub", text: "追加の価格は、寄せた出品でいちばん多い価格です。出品ごとに違う価格は台帳にそのまま残っています。" }));
      b.appendChild(table(["コード", "値", "追加の価格", "結んだ台帳の行"], d.values.map(function (v) {
        return el("tr", null, [el("td", { text: v.code }), el("td", { text: v.label }), el("td", { text: v.add_price === null ? "なし" : yen(v.add_price) }), el("td", { text: fmtNum(v.n, " 行") })]);
      })));
      b.appendChild(el("h2", { text: "寄せた店の項目名（" + d.aliases.length + " 件）" }));
      b.appendChild(table(["店", "元", "店での項目名", "寄せた人・日時", ""], d.aliases.map(function (a) {
        var x = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "外す" });
        x.addEventListener("click", function () {
          x.disabled = true;
          post("/api/options/defs/" + d.id + "/detach", { shop: a.shop, src: a.src, item_name: a.item_name }).then(function () { viewOptDef(id); })
            .catch(function (e) { x.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
        });
        return el("tr", null, [el("td", { text: a.shop_label }), el("td", { text: OPT_SRC[a.src] || a.src }), el("td", { text: a.item_name }),
          el("td", { text: a.by_user + "・" + a.at.slice(0, 16) }), el("td", null, [x])]);
      })));
      b.appendChild(el("h2", { text: "変更の履歴" }));
      b.appendChild(table(["日時", "誰が", "何を", "中身"], d.revisions.map(function (r) {
        return el("tr", null, [el("td", { text: r.changed_at.slice(0, 16) }), el("td", { text: r.changed_by }), el("td", { text: r.what }), el("td", { text: r.detail || "" })]);
      })));
    }).catch(fail);
  }

  // ── 売るもの・束ねる候補（段階2・ADR-147）。CIP の共通商品コードが同じ出品を、人が選んで1つの売るものにする ──
  function pager(base, d) {
    if (d.pages <= 1) return null;
    var pg = el("p", { "class": "np-btnrow" });
    if (d.page > 1) pg.appendChild(navBtn(base + "page=" + (d.page - 1), "前のページ", "sm"));
    pg.appendChild(txt(" " + d.page + " / " + d.pages + " ページ "));
    if (d.page < d.pages) pg.appendChild(navBtn(base + "page=" + (d.page + 1), "次のページ", "sm"));
    return pg;
  }
  function viewCandidates() {
    loading();
    var q = hashQuery();
    var f = { min_shops: q.get("min_shops") || "2", q: q.get("q") || "", page: q.get("page") || "1" };
    api("/api/sellables/candidates?min_shops=" + encodeURIComponent(f.min_shops) + "&q=" + encodeURIComponent(f.q) + "&page=" + encodeURIComponent(f.page)).then(function (d) {
      var b = clear();
      setTitle("束ねる候補");
      b.appendChild(el("p", { "class": "np-note", text: "CIP の共通商品コードが同じ出品を、店をまたいで1つの候補にしています（台帳と CIP の結び付けから）。"
        + "同じ商品だと確かめたものに印を付けて「売るものにする」を押すと、候補ごとに売るもの（基準の商品）が1つできます。決めるのは人です。"
        + "作るのは社長と商品開発部管理者の業務ロールの人です。店の管理画面は変わりません。" }));
      b.appendChild(el("p", { "class": "np-sub", text: "候補 " + fmtNum(d.total, " 件") + "・もう売るもの " + fmtNum(d.bundled, " 件")
        + "・選択肢で作るものが変わる出品 " + fmtNum(d.held_multi, " 件") + "（候補に入れていません。選択肢の整理＝段階3で扱います）" }));
      var form = el("form", { "class": "np-filters", role: "search" });
      var ms = el("select", { name: "min_shops", "aria-label": "店の数" }, [["1", "1店から"], ["2", "2店以上にある"], ["3", "3店以上にある"], ["4", "4店以上にある"]]
        .map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.min_shops ? "selected" : null }); }));
      var qi = el("input", { type: "search", value: f.q, placeholder: "共通商品コードの一部", "aria-label": "共通商品コード" });
      form.appendChild(ms); form.appendChild(qi); form.appendChild(el("button", { type: "submit", "class": "np-btn", text: "絞り込む" }));
      form.addEventListener("submit", function (e) { e.preventDefault(); location.hash = "#/sellables/candidates?min_shops=" + ms.value + "&q=" + encodeURIComponent(qi.value.trim()); });
      b.appendChild(form);
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "この条件の候補はありません。" })); return; }
      var picks = {};
      var msg = el("p", { "class": "np-status", role: "status" });
      var go = el("button", { type: "button", "class": "np-btn", text: "印を付けた候補を売るものにする" });
      var all = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "このページの候補に全部印を付ける" });
      var boxes = [];
      b.appendChild(table(["印", "共通商品コード", "分類・形・サイズ・入数", "店", "出品"], d.rows.map(function (g) {
        var cb = el("input", { type: "checkbox", "aria-label": g.product_code + " を売るものにする" });
        cb.addEventListener("change", function () { if (cb.checked) picks[g.product_code] = 1; else delete picks[g.product_code]; });
        boxes.push([cb, g.product_code]);
        var ul = el("ul", { "class": "np-plain" });
        g.listings.forEach(function (l) {
          ul.appendChild(el("li", null, [txt(l.shop_label + "："), el("a", { href: "#/listings/" + l.id, text: l.ext_id }),
            txt("（" + l.state + (l.price !== null ? "・" + yen(l.price) : "") + "） "), el("span", { "class": "np-sub", text: (l.title || "").slice(0, 40) })]));
        });
        return el("tr", null, [el("td", null, [cb]), el("td", null, [el("a", { href: "#/listings?code=" + encodeURIComponent(g.product_code), text: g.product_code })]),
          el("td", { text: [[g.cat1, g.cat2, g.cat3].filter(Boolean).join(" / "), g.shape, g.size, g.pack_qty ? g.pack_qty + "個入" : ""].filter(Boolean).join("・") || "—" }),
          el("td", { text: g.n_shops + " 店" }), el("td", null, [ul])]);
      })));
      all.addEventListener("click", function () { boxes.forEach(function (x) { x[0].checked = true; picks[x[1]] = 1; }); });
      go.addEventListener("click", function () {
        var codes = Object.keys(picks);
        if (!codes.length) { msg.textContent = "印を付けてください。"; return; }
        go.disabled = true;
        post("/api/sellables/bundle", { codes: codes.join(",") }).then(function (r) {
          msg.textContent = r.made.length + " 件の売るものを作りました" + (r.skipped.length ? "（" + r.skipped.length + " 件はもう候補ではありませんでした）" : "") + "。";
          setTimeout(function () { viewCandidates(); }, 900);
        }).catch(function (e) { go.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
      });
      b.appendChild(btnRow([all, go]));
      b.appendChild(msg);
      var pg = pager("#/sellables/candidates?min_shops=" + f.min_shops + "&q=" + encodeURIComponent(f.q) + "&", d);
      if (pg) b.appendChild(pg);
    }).catch(fail);
  }
  function viewSellables() {
    loading();
    var q = hashQuery();
    var f = { state: q.get("state") || "", q: q.get("q") || "", page: q.get("page") || "1" };
    api("/api/sellables?state=" + encodeURIComponent(f.state) + "&q=" + encodeURIComponent(f.q) + "&page=" + encodeURIComponent(f.page)).then(function (d) {
      var b = clear();
      setTitle("売るもの");
      b.appendChild(el("p", { "class": "np-note", text: "売るもの（基準の商品）の一覧です。店の出品と CIP の作るものを、この単位でつなぎます。名前は社内の呼び名で、あとで直せます。" }));
      b.appendChild(btnRow([navBtn("#/sellables/candidates", "束ねる候補を見る")]));
      var form = el("form", { "class": "np-filters", role: "search" });
      var ss = el("select", { "aria-label": "状態" }, [["", "すべて"], ["準備中", "準備中"], ["販売中", "販売中"], ["終了", "終了"]]
        .map(function (x) { var n = x[0] ? (d.counts[x[0]] || 0) : null; return el("option", { value: x[0], text: x[1] + (n === null ? "" : " " + n), selected: x[0] === f.state ? "selected" : null }); }));
      var qi = el("input", { type: "search", value: f.q, placeholder: "番号・呼び名・共通商品コード", "aria-label": "探す語" });
      form.appendChild(ss); form.appendChild(qi); form.appendChild(el("button", { type: "submit", "class": "np-btn", text: "絞り込む" }));
      form.addEventListener("submit", function (e) { e.preventDefault(); location.hash = "#/sellables?state=" + encodeURIComponent(ss.value) + "&q=" + encodeURIComponent(qi.value.trim()); });
      b.appendChild(form);
      b.appendChild(el("p", { "class": "np-sub", text: fmtNum(d.total, " 件") }));
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "まだありません。「束ねる候補」から作ります。" })); return; }
      b.appendChild(table(["番号", "呼び名", "状態", "共通商品コード", "店・出品", "基準の価格"], d.rows.map(function (r) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/sellables/" + r.id, text: r.id })]), el("td", { text: r.label }), el("td", { text: r.state }),
          el("td", { text: (r.codes || "—").split(",").join("、") }), el("td", { text: r.n_shops + " 店・" + r.n_listings + " 件" }), el("td", { text: yen(r.base_price, "未定") })]);
      })));
      var pg = pager("#/sellables?state=" + encodeURIComponent(f.state) + "&q=" + encodeURIComponent(f.q) + "&", d);
      if (pg) b.appendChild(pg);
    }).catch(fail);
  }
  function viewSellable(id) {
    loading();
    api("/api/sellables/" + encodeURIComponent(id)).then(function (d) {
      var b = clear();
      setTitle("売るもの " + d.id, d.label);
      b.appendChild(btnRow([navBtn("#/sellables", "売るものの一覧へ戻る", "back")]));
      var f = el("form", { "class": "np-form" });
      var lb = el("input", { type: "text", id: "np-sl-label", value: d.label });
      var st = el("select", { id: "np-sl-state" }, d.states.map(function (x) { return el("option", { value: x, text: x, selected: x === d.state ? "selected" : null }); }));
      var bp = el("input", { type: "text", id: "np-sl-price", inputmode: "numeric", value: d.base_price === null ? "" : String(d.base_price), placeholder: "未定なら空" });
      var msg = el("p", { "class": "np-status", role: "status" });
      f.appendChild(el("label", { "for": "np-sl-label", text: "呼び名（社内）" })); f.appendChild(lb);
      f.appendChild(el("label", { "for": "np-sl-state", text: "状態" })); f.appendChild(st);
      f.appendChild(el("label", { "for": "np-sl-price", text: "基準の価格（税込・円）" })); f.appendChild(bp);
      f.appendChild(el("button", { type: "submit", "class": "np-btn np-btn-sm", text: "直す" })); f.appendChild(msg);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        post("/api/sellables/" + encodeURIComponent(d.id), { label: lb.value, state: st.value, base_price: bp.value })
          .then(function (r) { msg.textContent = r.changed.length ? "直しました。" : "変わった所がありません。"; if (r.changed.length) setTimeout(function () { viewSellable(id); }, 600); })
          .catch(function (er) { msg.textContent = er.message; msg.className = "np-err"; });
      });
      b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "基本" }), el("p", { "class": "np-sub", text: "分類: " + ([d.cat1, d.cat2, d.cat3].filter(Boolean).join(" / ") || "—") }), f]));
      b.appendChild(el("h2", { text: "作るもの（CIP の共通商品コード）" }));
      b.appendChild(table(["選択肢の組", "共通商品コード", "数量"], d.makes.map(function (m) {
        return el("tr", null, [el("td", { text: m.combo || "（選択肢なし）" }), el("td", null, [el("a", { href: "#/listings?code=" + encodeURIComponent(m.product_code), text: m.product_code })]), el("td", { text: String(m.qty) })]);
      })));
      // 選択肢（ADR-150・FR-263）。使う値を絞り、価格を商品ごとに上書きする（空なら定義の価格）
      b.appendChild(el("h2", { text: "選択肢（" + d.options.length + " つ）" }));
      var omsg = el("p", { "class": "np-status", role: "status" });
      var cp = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "台帳から写す" });
      cp.addEventListener("click", function () {
        cp.disabled = true;
        post("/api/sellables/" + encodeURIComponent(d.id) + "/options/copy", {}).then(function (r) {
          omsg.textContent = r.defs ? "定義 " + r.defs + "・値 " + r.values + " を写しました。" : "写すものがありません（束ねた出品の選択肢が、まだ定義に寄せていないか、もう付いています）。";
          if (r.defs) setTimeout(function () { viewSellable(id); }, 700); else cp.disabled = false;
        }).catch(function (e) { cp.disabled = false; omsg.textContent = e.message; omsg.className = "np-err"; });
      });
      var adSel = el("select", { "aria-label": "付ける定義" }, [el("option", { value: "", text: "（定義を選ぶ）" })].concat(d.all_defs.map(function (x) { return el("option", { value: String(x.id), text: x.name + "（" + x.kind + "）" }); })));
      var ad = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "定義を付ける" });
      ad.addEventListener("click", function () {
        if (!adSel.value) { omsg.textContent = "定義を選んでください。"; return; }
        post("/api/sellables/" + encodeURIComponent(d.id) + "/options/attach", { def_id: adSel.value }).then(function () { viewSellable(id); })
          .catch(function (e) { omsg.textContent = e.message; omsg.className = "np-err"; });
      });
      b.appendChild(el("p", { "class": "np-sub", text: "束ねた出品が使っている選択肢を「台帳から写す」で写せます（価格は出品でいちばん多い価格・定義と同じなら空）。"
        + (d.in_listings_not_attached.length ? "まだ付けていない定義: " + d.in_listings_not_attached.map(function (x) { return x.name; }).join("、") : "") }));
      b.appendChild(btnRow([cp, adSel, ad]));
      b.appendChild(omsg);
      d.options.forEach(function (o) {
        var card = el("div", { "class": "np-card" });
        card.appendChild(el("h3", null, [txt(o.name + " "), tag(o.kind, "neutral")]));
        var inputs = [];
        card.appendChild(table(["使う", "コード", "値", "価格（空なら定義の価格）", "定義の価格", "使っている出品"], o.values.map(function (v) {
          var en = el("input", { type: "checkbox", "aria-label": v.label + " を使う" }); en.checked = v.enabled;
          var pr = el("input", { type: "text", inputmode: "numeric", value: v.price === null ? "" : String(v.price), placeholder: v.def_price === null ? "なし" : String(v.def_price), "aria-label": v.label + " の価格", size: "8" });
          inputs.push([v.id, en, pr]);
          return el("tr", null, [el("td", null, [en]), el("td", { text: v.code }), el("td", { text: v.label }), el("td", null, [pr]),
            el("td", { text: v.def_price === null ? "なし" : yen(v.def_price) }), el("td", { text: v.listings ? fmtNum(v.listings, " 件") : "—" })]);
        })));
        var sv = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "この選択肢を保存" });
        var rm = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "外す" });
        var m2 = el("p", { "class": "np-status", role: "status" });
        sv.addEventListener("click", function () {
          post("/api/sellables/" + encodeURIComponent(d.id) + "/options/save", { def_id: o.id, rows: inputs.map(function (x) { return x[0] + "|" + (x[1].checked ? "1" : "0") + "|" + x[2].value.trim(); }).join("\n") })
            .then(function (r) { m2.textContent = r.changed ? r.changed + " 値を直しました。" : "変わった所がありません。"; })
            .catch(function (e) { m2.textContent = e.message; m2.className = "np-err"; });
        });
        rm.addEventListener("click", function () {
          rm.disabled = true;
          post("/api/sellables/" + encodeURIComponent(d.id) + "/options/detach", { def_id: o.id }).then(function () { viewSellable(id); })
            .catch(function (e) { rm.disabled = false; m2.textContent = e.message; m2.className = "np-err"; });
        });
        card.appendChild(btnRow([sv, rm])); card.appendChild(m2);
        b.appendChild(card);
      });
      if (d.price_rules.length) {
        b.appendChild(el("h2", { text: "価格の決まり（束ねた出品が使っているもの）" }));
        b.appendChild(table(["名前", "段", "出品"], d.price_rules.map(function (r) {
          return el("tr", null, [el("td", { text: r.name }), el("td", { text: r.tiers.map(function (t) { return t.min + (t.max === null ? "個以上" : t.max !== t.min ? "〜" + t.max + "個" : "個") + " " + t.rate + "%"; }).join("・") }),
            el("td", { text: fmtNum(r.n, " 件") })]);
        })));
      }
      b.appendChild(el("h2", { text: "束ねている出品（" + d.listings.length + " 件）" }));
      b.appendChild(table(["店", "識別子", "掲載名", "価格", "状態", ""], d.listings.map(function (l) {
        var ub = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "外す" });
        ub.addEventListener("click", function () {
          ub.disabled = true;
          post("/api/sellables/" + encodeURIComponent(d.id) + "/unlink", { listing_id: l.id }).then(function () { viewSellable(id); })
            .catch(function (e) { ub.disabled = false; msg.textContent = e.message; msg.className = "np-err"; });
        });
        return el("tr", null, [el("td", { text: l.shop_label }), el("td", null, [el("a", { href: "#/listings/" + l.id, text: l.ext_id })]),
          el("td", { text: l.title || "—" }), el("td", { text: yen(l.price, "—") }), el("td", { text: l.gone_import_id ? "最後のファイルに無かった" : l.state }), el("td", null, [ub])]);
      })));
      b.appendChild(el("h2", { text: "変更の履歴" }));
      b.appendChild(table(["日時", "誰が", "何を", "中身"], d.revisions.map(function (r) {
        return el("tr", null, [el("td", { text: r.changed_at.slice(0, 16) }), el("td", { text: r.changed_by }), el("td", { text: r.what }), el("td", { text: r.detail || "" })]);
      })));
    }).catch(fail);
  }

  // ── 店の出品の台帳（段階1・ADR-141・FR-275〜290）。**見るだけ。**取り込みは管理者が tools/listing_import.py で ──
  var LISTING_STATES = ["公開", "非公開", "そのほか", "消えた"];
  function viewListings() {
    loading();
    var q = hashQuery();
    var f = { shop: q.get("shop") || "", state: q.get("state") || "", linked: q.get("linked") || "", cip: q.get("cip") || "", code: q.get("code") || "", q: q.get("q") || "",
              page: q.get("page") || "1" };
    var qs = Object.keys(f).filter(function (k) { return f[k]; }).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
    Promise.all([api("/api/listings/summary"), api("/api/listings" + (qs ? "?" + qs : ""))]).then(function (all) {
      var sm = all[0], d = all[1];
      var b = clear();
      setTitle("店の出品の台帳");
      b.appendChild(el("p", { "class": "np-note", text: "9店の出品を、店の出力ファイルから取り込んだ台帳です（2026-11-12 十文字さん決定・売るもの・店の出品は NEW PRODUCT が正本）。"
        + "この画面は見るだけで、ここから店の管理画面は変わりません。説明文と画像は取り込んでいません（新商品だけ持つ決定）。在庫の数は CIP の範囲なので持ちません。" }));
      var srows = sm.shops.map(function (s) {
        var li = s.last_import;
        return el("tr", null, [el("td", null, [el("a", { href: "#/listings?shop=" + s.code, text: s.label })]),
          el("td", { text: fmtNum(s.counts["公開"] || 0, " 件") }), el("td", { text: fmtNum(s.counts["非公開"] || 0, " 件") }),
          el("td", { text: s.counts["そのほか"] ? fmtNum(s.counts["そのほか"], " 件") : "—" }),
          el("td", { text: s.gone ? fmtNum(s.gone, " 件") : "—" }),
          el("td", { text: s.total ? (s.cip_store ? fmtNum(s.cip_linked, " 件") : "CIP に無い店") : "—" }),
          el("td", { text: li ? li.at.slice(0, 16) + "（" + li.by_user + "）" : "まだ取り込んでいません" }),
          el("td", { text: s.total ? (s.state_checked ? "画面で確かめた" : "カートの仕様（画面では未確認）") : "—" })]);
      });
      b.appendChild(el("h2", { text: "店ごとの件数" }));
      b.appendChild(table(["店", "公開", "非公開", "そのほか", "最後のファイルに無かった", "CIP の商品と結んだ", "最後の取り込み", "公開・非公開の読み方"], srows));
      b.appendChild(el("p", { "class": "np-sub", text: sm.cip_run ? "CIP の商品との結び付け: CIP の店コードの対応表（時点 " + (sm.cip_run.as_of || "不明") + "）から " + sm.cip_run.at.slice(0, 16) + " に作り直した。CIP の対応表が正で、ここでは直せません。"
        : "CIP の商品との結び付けは、まだ作っていません。" }));

      var form = el("form", { "class": "np-filters", role: "search" });
      var shopSel = el("select", { name: "shop", "aria-label": "店" }, [el("option", { value: "", text: "すべての店" })]
        .concat(sm.shops.map(function (s) { return el("option", { value: s.code, text: s.label, selected: s.code === f.shop ? "selected" : null }); })));
      var stSel = el("select", { name: "state", "aria-label": "公開の状態" }, [el("option", { value: "", text: "消えたもの以外" })]
        .concat(LISTING_STATES.map(function (x) { return el("option", { value: x, text: x === "消えた" ? "最後のファイルに無かった" : x, selected: x === f.state ? "selected" : null }); })));
      var lkSel = el("select", { name: "linked", "aria-label": "売るものと結んだか" }, [["", "結んだかを問わない"], ["yes", "結んだ"], ["no", "まだ結んでいない"]]
        .map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.linked ? "selected" : null }); }));
      var ckSel = el("select", { name: "cip", "aria-label": "CIP の商品と結んだか" }, [["", "CIP と結んだかを問わない"], ["yes", "CIP と結んだ"], ["no", "CIP とまだ結んでいない"]]
        .map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === f.cip ? "selected" : null }); }));
      var qIn = el("input", { type: "search", name: "q", value: f.q, placeholder: "識別子・掲載名の語（空白で区切ると全部を含むもの）", "aria-label": "探す語" });
      form.appendChild(shopSel); form.appendChild(stSel); form.appendChild(ckSel); form.appendChild(qIn);
      form.appendChild(el("button", { type: "submit", "class": "np-btn", text: "絞り込む" }));
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var o = { shop: shopSel.value, state: stSel.value, cip: ckSel.value, q: qIn.value.trim() };
        location.hash = "#/listings?" + Object.keys(o).filter(function (k) { return o[k]; }).map(function (k) { return k + "=" + encodeURIComponent(o[k]); }).join("&");
      });
      b.appendChild(el("h2", { text: "出品の一覧" }));
      b.appendChild(form);
      if (f.code) b.appendChild(el("p", { "class": "np-note" }, [txt("CIP の共通商品コード " + f.code + " と結んだ出品（店をまたいで同じ商品）。 "), el("a", { href: "#/listings", text: "絞り込みを外す" })]));
      b.appendChild(el("p", { "class": "np-sub", text: fmtNum(d.total, " 件") + "（" + d.page + " / " + d.pages + " ページ・1ページ " + d.per_page + " 件）" }));
      if (!d.rows.length) b.appendChild(el("p", { "class": "np-note", text: sm.shops.some(function (s) { return s.total; }) ? "この条件に当たる出品はありません。" : "まだ1店も取り込んでいません。" }));
      else b.appendChild(table(["店", "識別子", "2つ目の識別子", "掲載名", "価格", "状態", "選択肢の行", "レイアウト・カテゴリ", "CIP の共通商品コード"], d.rows.map(function (r) {
        return el("tr", null, [el("td", { text: r.shop_label }), el("td", null, [el("a", { href: "#/listings/" + r.id, text: r.ext_id })]),
          el("td", { text: r.ext_sub || "—" }), el("td", { text: r.title || "（掲載名なし）" }), el("td", { text: yen(r.price, "—") }),
          el("td", { text: r.gone_import_id ? "最後のファイルに無かった" : r.state + (r.first_import_id === 0 ? "（NEW PRODUCT で作った・店にまだ無い）" : "") }), el("td", { text: fmtNum(r.n_options, " 行") }),
          el("td", { text: r.layout || r.category || "—" }), el("td", { text: r.cip_codes ? r.cip_codes.split(",").join("、") : "まだ結んでいない" })]);
      })));
      if (d.pages > 1) {
        var pg = el("p", { "class": "np-btnrow" });
        var base = "#/listings?" + Object.keys(f).filter(function (k) { return f[k] && k !== "page"; }).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
        if (d.page > 1) pg.appendChild(navBtn(base + "&page=" + (d.page - 1), "前のページ", "sm"));
        if (d.page < d.pages) pg.appendChild(navBtn(base + "&page=" + (d.page + 1), "次のページ", "sm"));
        b.appendChild(pg);
      }
    }).catch(fail);
  }
  function viewListing(id) {
    loading();
    api("/api/listings/" + encodeURIComponent(id)).then(function (d) {
      var b = clear();
      setTitle("出品 " + d.ext_id, d.shop_label);
      b.appendChild(btnRow([navBtn("#/listings?shop=" + d.shop, "台帳へ戻る", "back")]));
      var rows = [["店", d.shop_label], [d.id_label, d.ext_id], ["2つ目の識別子", d.ext_sub || "—"], ["掲載名", d.title || "（掲載名なし）"],
        ["価格", yen(d.price, "—")], ["状態", (d.gone_import_id ? "最後のファイルに無かった（前は " + d.state + "）" : d.state) + "（店の値: " + (d.state_raw || "空") + "）"],
        ["販売期間", (d.sale_from || "—") + " 〜 " + (d.sale_to || "—")], ["カテゴリ", d.category || "—"], ["レイアウト", d.layout || "—"],
        ["売るもの", d.sellable ? d.sellable.label + "（" + d.sellable.id + "・" + d.sellable.state + "）" : "まだ束ねていない（「束ねる候補」から）"]];
      b.appendChild(table(["項目", "値"], rows.map(function (x) { return el("tr", null, [el("th", { scope: "row", text: x[0] }), el("td", { text: x[1] })]); })));
      if (d.sellable) b.appendChild(btnRow([navBtn("#/sellables/" + d.sellable.id, "売るもの " + d.sellable.id + " を開く", "sm")]));
      // NEW PRODUCT で新しい出品を作る・直す（ADR-155）
      var fsShop = ["goods", "uchiwa", "frame"].indexOf(d.shop) >= 0 && !d.gone_import_id;
      function newForm(vals, label, url, after) {
        var f = el("form", { "class": "np-form" });
        var ins = {};
        [["url_code", "商品URLコード（2〜32 文字の半角英数字と - _）", vals.url_code], ["item_no", "商品番号（32 文字まで・~ 不可）", vals.item_no],
         ["title", "商品名（300 文字まで）", vals.title], ["price", "本体価格（円）", vals.price], ["catch", "キャッチコピー（200 文字まで・なくてよい）", vals["catch"]],
         ["sellable_id", "売るものの番号（なくてよい）", vals.sellable_id]].forEach(function (x) {
          var id = "np-nl-" + x[0] + "-" + label.length;
          f.appendChild(el("label", { "for": id, text: x[1] }));
          ins[x[0]] = el("input", { type: "text", id: id, value: x[2] || "" });
          f.appendChild(ins[x[0]]);
        });
        var st = el("select", { "aria-label": "ステータス" }, [["1", "1（非公開）"], ["0", "0（公開）"]].map(function (x) { return el("option", { value: x[0], text: x[1], selected: x[0] === (vals.status || "1") ? "selected" : null }); }));
        f.appendChild(el("p", null, [txt("ステータス "), st]));
        var m = el("p", { "class": "np-status", role: "status" });
        f.appendChild(el("button", { type: "submit", "class": "np-btn np-btn-sm", text: label })); f.appendChild(m);
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          var o = { status: st.value };
          Object.keys(ins).forEach(function (k) { o[k] = ins[k].value; });
          post(url, o).then(after).catch(function (er) { m.textContent = er.message; m.className = "np-err"; });
        });
        return f;
      }
      if (d.first_import_id === 0) {
        b.appendChild(el("p", { "class": "np-warn", role: "note", text: "NEW PRODUCT で作った出品です。店にはまだありません。店に入れるには「この出品の書き出しを頼む」（新規）から。" }));
        b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "この出品を直す" }),
          newForm({ url_code: d.ext_id, item_no: d.raw["商品番号"], title: d.raw["商品名"], price: d.raw["本体価格"], "catch": d.raw["キャッチコピー"],
                    status: d.raw["ステータス"], sellable_id: d.sellable_id }, "直す", "/api/listings/" + d.id + "/edit-new", function () { viewListing(id); })]));
      } else if (fsShop) {
        b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "この出品を雛形に、新しい出品を作る" }),
          el("p", { "class": "np-sub", text: "グループ・レイアウト・送料などの設定と選択肢を写します。登録日時・JANコード・キャッチコピーは写しません。作った出品は店にはまだ無く、書き出し（新規）を承認してから店に入れます。" }),
          newForm({ status: "1" }, "新しい出品を作る", "/api/listings/" + d.id + "/new", function (r) { location.hash = "#/listings/" + r.id; })]));
      }
      if (["goods", "uchiwa", "frame"].indexOf(d.shop) >= 0 && !d.gone_import_id) {
        var rq = el("input", { type: "text", placeholder: "なぜ書き出すか（例: 管理画面での試しの1件）", "aria-label": "書き出す理由" });
        var rb = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "この出品の書き出しを頼む" });
        var rmsg = el("p", { "class": "np-status", role: "status" });
        rb.addEventListener("click", function () {
          rb.disabled = true;
          post("/api/exports", { shop: d.shop, ext_ids: d.ext_id, reason: rq.value }).then(function (r) { location.hash = "#/exports/" + r.id; })
            .catch(function (e) { rb.disabled = false; rmsg.textContent = e.message; rmsg.className = "np-err"; });
        });
        b.appendChild(el("div", { "class": "np-card" }, [el("h2", { text: "店への書き出し" }),
          el("p", { "class": "np-sub", text: "書き出す前に検査し、承認者（設定）が中身を見て承認するとファイルができます。FutureShop の取り込みの形はまだ確かめていません。" }),
          el("p", null, [rq, txt(" "), rb]), rmsg]));
      }
      b.appendChild(el("h2", { text: "CIP の商品（作るもの）との結び付け（" + d.cip_links.length + " 行）" }));
      if (!d.cip_links.length) b.appendChild(el("p", { "class": "np-note", text: "CIP の店コードの対応表に、この出品の識別子がありません（結べていません）。" }));
      else b.appendChild(table(["共通商品コード", "分類", "形・サイズ・入数", "CIP の店コード", "当たった所"], d.cip_links.map(function (k) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/listings?code=" + encodeURIComponent(k.product_code), text: k.product_code })]),
          el("td", { text: [k.cat1, k.cat2, k.cat3].filter(Boolean).join(" / ") || "—" }),
          el("td", { text: [k.shape, k.size, k.pack_qty ? k.pack_qty + "個入" : ""].filter(Boolean).join("・") || "—" }),
          el("td", { text: k.cip_store + "：" + k.store_code }),
          el("td", { text: k.matched_by === "option" ? "SKU・規格（" + (k.option_value || "—") + "）" : k.matched_by === "ext_sub" ? "2つ目の識別子" : "識別子" })]);
      })));
      b.appendChild(el("h2", { text: "付いている選択肢（" + d.options.length + " 行）" }));
      if (!d.options.length) b.appendChild(el("p", { "class": "np-note", text: "選択肢はありません。" }));
      else b.appendChild(table(["元のファイル", "項目名", "値", "コード", "価格"], d.options.map(function (o) {
        return el("tr", null, [el("td", { text: o.src }), el("td", { text: o.item_name || "—" }), el("td", { text: o.value || "—" }),
          el("td", { text: o.code || "—" }), el("td", { text: yen(o.price, "—") })]);
      })));
      var raw = el("details", { "class": "np-card" }, [el("summary", { text: "取り込んだ元の値（空でない列だけ。説明文・画像・在庫の列は落としてあります）" })]);
      raw.appendChild(table(["列", "値"], Object.keys(d.raw).map(function (k) { return el("tr", null, [el("th", { scope: "row", text: k }), el("td", { text: String(d.raw[k]) })]); })));
      b.appendChild(raw);
      b.appendChild(el("p", { "class": "np-sub", text: "取り込み: " + d.imports.map(function (i) { return "#" + i.id + " " + i.at.slice(0, 16) + "（" + i.state + "）"; }).join("・") }));
    }).catch(fail);
  }

  function viewSkinReport() {
    loading();
    var sel = (hashQuery().get("d") || "").replace(/[^0-9]/g, "");
    api("/api/skin-report" + (sel ? "?d=" + encodeURIComponent(sel) : "")).then(function (d) {
      var b = clear();
      setTitle("スキンシール展開判断レポート", d.cur ? d.cur.ja : "");
      b.appendChild(btnRow([navBtn("#/ideas", "アイデアへ戻る"), navBtn("#/devices", "新機種調査（月次）")]));
      b.appendChild(el("p", { "class": "np-note", text: "毎週月曜 8:00 に、加熱式たばこ・スマホ・ゲーム機・ペンライトの12シリーズについて「新発売があったか」「カットデータをどこで調達できるか」を AI が調べ、BUY／ALT／REAL／WAIT の4つで判定したレポートです。ChatWork「FUN 商品開発」へ添付で届きます。この画面は届いたものを見るところで、ここから配ることはしません。判定は AI が書いたもので、確かめるのは人です。" }));
      if (d.timer_enabled === false) b.appendChild(el("p", { "class": "np-sub", text: "いまの配信は Auto GROWTH から届いています（NEW PRODUCT からの配信への切り替え前）。ここには届いたものの写しが並びます。" }));
      if (d.missing) b.appendChild(el("p", { "class": "np-warn", role: "alert", text: d.missing }));
      if (d.error) { b.appendChild(el("p", { "class": "np-warn", text: "レポートの置き場を読めません: " + d.error })); return; }
      if (!d.reports.length) { b.appendChild(el("p", { "class": "np-note", text: "まだ1本もありません。" })); return; }
      var c = d.cur;
      if (c.counts) b.appendChild(kpiRow(c.counts.map(function (x) { return kpi(x.label, x.n + " 件"); })
        .concat([kpi("新発売", c.n_new + " 件", "型の新設が要らないものは数えない")])));
      else b.appendChild(el("p", { "class": "np-sub", text: c.meta_err ? "根拠の JSON を読めません（" + c.meta_err + "）。本文は下に出しています。" : "この回は根拠の JSON が残っていません（判定の内訳と到達確認は出せません）。" }));
      if (c.mention_missing) b.appendChild(el("p", { "class": "np-warn", text: "この回は宛先（TO）が付いていません。" }));
      if (c.unverified) b.appendChild(el("p", { "class": "np-sub", text: "調べたが確定できなかった事項が " + c.unverified + " 件あります（レポート本文の冒頭に一覧）。" }));
      var card = el("div", { "class": "np-card" });
      card.appendChild(el("h2", { text: "レポート " + c.ja }));
      var src = "/api/skin-report/file?d=" + encodeURIComponent(c.date);
      card.appendChild(el("p", null, [el("a", { href: src, target: "_blank", rel: "noopener", text: "別のタブで開く" })]));
      // 切り離しはサーバーの応答（CSP sandbox）でかける。iframe の sandbox 属性は付けない（付けると読み込みを止める
      // ブラウザがあった・2026-11-12 プレビュー。応答の sandbox だけで、この画面のクッキーと API には触れない）
      card.appendChild(el("iframe", { src: src, title: "スキンシール展開判断レポート " + c.ja, loading: "lazy", "class": "np-skin-frame" }));
      b.appendChild(card);
      if (c.reach.length) {
        var ng = c.reach.filter(function (r) { return !r.ok; }).length;
        var rc = el("div", { "class": "np-card" });
        rc.appendChild(el("h2", { text: "調達先6サイトの到達確認（" + (c.reach.length - ng) + "/" + c.reach.length + "）" }));
        if (ng) rc.appendChild(el("p", { "class": "np-sub", text: "到達できなかった " + ng + " サイトについては判定を作っていません（本文にも書いてあります）。" }));
        rc.appendChild(el("table", { "class": "np-table" }, [el("tbody", null, c.reach.map(function (r) {
          return el("tr", null, [el("th", { scope: "row", text: r.name || "" }), el("td", { text: r.ok ? "到達OK" : "確認できず" }), el("td", { "class": "np-sub", text: r.reason || "" })]);
        }))]));
        b.appendChild(rc);
      }
      var hc = el("div", { "class": "np-card" });
      hc.appendChild(el("h2", { text: "過去のレポート（" + d.reports.length + " 回）" }));
      hc.appendChild(el("table", { "class": "np-table" }, [el("tbody", null, d.reports.map(function (r) {
        return el("tr", null, [el("td", null, [r.date === c.date ? el("span", { text: r.ja + "（表示中）" }) : el("a", { href: "#/skin-report?d=" + r.date, text: r.ja })]),
          el("td", { "class": "np-sub", text: Math.round(r.size / 1000) + " KB" }),
          el("td", null, [el("a", { href: "/api/skin-report/file?d=" + r.date, target: "_blank", rel: "noopener", text: "別のタブで開く" })])]);
      }))]));
      b.appendChild(hc);
    }).catch(fail);
  }

  function viewDevices() {
    loading();
    api("/api/devices").then(function (d) {
      var b = clear();
      setTitle("新機種調査（スキンシール）");
      b.appendChild(btnRow([navBtn("#/ideas", "アイデアへ戻る")]));
      b.appendChild(el("p", { "class": "np-note", text: "毎月、AI がウェブで対象12シリーズの新機種（直近3か月に発売・半年以内に発売予定）を探し、展開の表に無いものだけを候補に出します。候補を「案件にする」と ④ニューモデル追加の案件ができ、「展開済み」は表に入ります。発売日や内容は AI が書いたもので、確かめるのは人です。" }));
      var c0 = d.counts || {};
      b.appendChild(kpiRow([kpi("確認待ちの候補", (c0["提案"] || 0) + " 件"), kpi("案件にした", (c0["案件にした"] || 0) + " 件"),
        kpi("展開済みにした", (c0["展開済み"] || 0) + " 件"), kpi("展開の表", d.models.length + " 行", d.sheets.length + " シート")]));
      // 調べさせる
      var rc = el("div", { "class": "np-card" });
      rc.appendChild(el("h2", { text: "AI に調べさせる" }));
      var ai = d.ai || {};
      if (d.last) rc.appendChild(el("p", { "class": "np-sub", text: "最後の回: " + d.last.created_at + "・" + d.last.model + "・候補 " + ((d.last.body || {}).rows || []).length + " 件・該当なし " + (((d.last.body || {}).none) || []).join("・") + "・既知として落とした " + ((d.last.body || {}).dropped || 0) + " 件" }));
      else rc.appendChild(el("p", { "class": "np-note", text: "まだ1回も調べていません。毎月2日の自動実行でも走ります。" }));
      if (d.can_edit && ai.can_run) {
        var btn = el("button", { type: "button", "class": "np-btn", text: "いま AI に調べさせる（1回 $1.2 まで）" });
        if (!ai.enabled) btn.setAttribute("disabled", "disabled");
        var m2 = el("p", { "class": "np-note", role: "status" });
        btn.addEventListener("click", function () {
          btn.setAttribute("disabled", "disabled");
          post("/api/devices/run", {}).then(function (r) {
            if (!r.started) { m2.textContent = r.reason; btn.removeAttribute("disabled"); return; }
            pollRun(r.run_id, m2, go);
          }).catch(function (e) { m2.textContent = "できませんでした: " + e.message; btn.removeAttribute("disabled"); });
        });
        if (!ai.enabled) rc.appendChild(el("p", { "class": "np-warn", text: ai.reason }));
        rc.appendChild(btnRow([btn])); rc.appendChild(m2);
      }
      if (d.last && d.last.trace) {
        var det = el("details", { "class": "np-more" });
        det.appendChild(el("summary", { text: "AI が検索した言葉・開いたページ（最後の回）" }));
        var tr = d.last.trace;
        det.appendChild(el("p", { "class": "np-sub", text: "検索 " + (tr.calls || []).filter(function (x) { return x.tool === "検索" || x.tool === "WebSearch"; }).length + " 回・開いたページ " + (tr.opened || []).length + " 件" }));
        det.appendChild(el("ul", null, (tr.calls || []).map(function (x) { return el("li", { text: x.tool + ": " + x.what }); })));
        if ((d.last.unverified || []).length) { det.appendChild(el("p", { "class": "np-sub", text: "未確認:" })); det.appendChild(el("ul", null, d.last.unverified.map(function (u) { return el("li", { text: u }); }))); }
        rc.appendChild(det);
      }
      b.appendChild(rc);
      // 候補
      var cc = el("div", { "class": "np-card" });
      cc.appendChild(el("h2", { text: "候補（AI が出したもの）" }));
      var pend = d.candidates.filter(function (c) { return c.state === "提案"; });
      if (!pend.length) cc.appendChild(el("p", { "class": "np-note", text: "確認待ちの候補はありません。" }));
      else cc.appendChild(el("div", { "class": "np-tablewrap" }, [table(["シリーズ", "機種", "発売日（AI）", "国内", "確からしさ", "概要", "出典", ""], pend.map(function (c) {
        var act = el("td", { "class": "np-nowrap" });
        if (d.can_edit) {
          [["案件にした", "案件にする"], ["展開済み", "展開済み"], ["見送り", "見送る"]].forEach(function (x) {
            var bt = el("button", { type: "button", text: x[1] });
            bt.addEventListener("click", function () {
              if (x[0] === "案件にした" && !window.confirm("「" + c.model + " スキンシール」を ④ニューモデル追加の案件として作ります。よろしいですか")) return;
              post("/api/devices/candidates/" + c.id + "/decide", { state: x[0] }).then(function () { go(); })
                .catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            act.appendChild(bt); act.appendChild(txt(" "));
          });
        }
        return el("tr", null, [el("td", { text: c.series_label }), el("td", { text: c.model }), el("td", { "class": "np-nowrap", text: dash(c.release_date) }),
          el("td", { text: dash(c.jp_released) }), el("td", { text: dash(c.confidence) }), el("td", { text: dash(c.summary) }),
          el("td", null, [c.url && /^https?:\/\//i.test(c.url) ? el("a", { href: c.url, rel: "noopener noreferrer", target: "_blank", text: c.seen }) : txt(c.seen || "—")]), act]);
      }))]));
      var done = d.candidates.filter(function (c) { return c.state !== "提案"; });
      if (done.length) {
        var dd = el("details", { "class": "np-more" });
        dd.appendChild(el("summary", { text: "決めた候補（" + done.length + " 件）" }));
        dd.appendChild(table(["シリーズ", "機種", "判断", "誰が", "いつ", "案件"], done.map(function (c) {
          return el("tr", null, [el("td", { text: c.series_label }), el("td", { text: c.model }), el("td", { text: c.state }), el("td", { text: dash(c.decided_by) }),
            el("td", { "class": "np-nowrap", text: dash(c.decided_at) }), el("td", null, [c.project_id ? el("a", { href: "#/projects/" + c.project_id, text: c.project_id }) : txt("—")])]);
        })));
        cc.appendChild(dd);
      }
      b.appendChild(cc);
      // 展開の表
      var mc = el("div", { "class": "np-card" });
      mc.appendChild(el("h2", { text: "展開の表（本体モデル × スキンシール展開）" }));
      mc.appendChild(el("p", { "class": "np-sub", text: "元の Google シートの写しです。正本はここに移しました（取り込みは画面で直した行を上書きしません）。" }));
      var bySheet = {};
      d.models.forEach(function (m) { (bySheet[m.sheet] = bySheet[m.sheet] || []).push(m); });
      mc.appendChild(chartCard("シートごとの行数（○＝展開あり）", hbars(d.sheets.map(function (sh) {
        var ms = bySheet[sh] || [];
        return { label: sh, value: ms.length, valueText: ms.length + " 行（○ " + ms.filter(function (m) { return (m.deploy || "").indexOf("○") === 0; }).length + "）" };
      }), { unit: "行" }), {}));
      var slot = el("div");
      function form(m) {
        var f = el("form", { "class": "np-field" });
        f.appendChild(el("h3", { text: m ? "直す: " + m.model : "行を足す" }));
        var sh = el("select", { name: "sheet", "aria-label": "シート" });
        d.sheets.forEach(function (x) { var o = el("option", { value: x, text: x }); if (m && m.sheet === x) o.setAttribute("selected", "selected"); sh.appendChild(o); });
        function inp(name, label, size, val) { return el("label", null, [label + " ", el("input", { name: name, size: size, value: val === null || val === undefined ? "" : String(val) })]); }
        var p1 = el("p", null, [txt("シート "), sh, txt(" "), inp("model", "本体モデル（必須）", 22, m && m.model), txt(" "), inp("model_no", "モデル番号", 10, m && m.model_no)]);
        var p2 = el("p", null, [inp("deploy", "展開（○／互換性あり／しない／掲載終了）", 12, m && m.deploy), txt(" "), inp("release", "発売日", 10, m && m.release), txt(" "), inp("ended", "掲載終了", 10, m && m.ended), txt(" "), inp("url", "URL", 28, m && m.url), txt(" "), inp("note", "メモ", 20, m && m.note)]);
        var bar = el("p", null, [el("button", { type: "submit", text: m ? "直す" : "足す" })]);
        f.appendChild(p1); f.appendChild(p2); f.appendChild(bar);
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var o = { id: m ? String(m.id) : "", sheet: sh.value };
          ["model", "model_no", "deploy", "release", "ended", "url", "note"].forEach(function (k) { o[k] = f.elements[k].value; });
          post("/api/devices/model", o).then(function () { go(); }).catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        return f;
      }
      d.sheets.forEach(function (sh) {
        var ms = bySheet[sh] || [];
        var det = el("details", { "class": "np-more" });
        det.appendChild(el("summary", { text: sh + "（" + ms.length + " 行）" }));
        det.appendChild(el("div", { "class": "np-tablewrap" }, [table(["本体モデル", "モデル番号", "展開", "発売日", "掲載終了", "URL", "メモ", "出どころ", ""], ms.map(function (m) {
          var act = el("td");
          if (d.can_edit) { var e1 = el("button", { type: "button", text: "直す" }); e1.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(m)); slot.scrollIntoView({ block: "nearest" }); }); act.appendChild(e1); }
          return el("tr", null, [el("td", { text: m.model }), el("td", { text: dash(m.model_no) }), el("td", { text: dash(m.deploy) }), el("td", { text: dash(m.release) }), el("td", { text: dash(m.ended) }),
            el("td", null, [m.url && /^https?:\/\//i.test(m.url) ? el("a", { href: m.url, rel: "noopener noreferrer", target: "_blank", text: "開く" }) : txt(dash(m.url))]),
            el("td", { text: dash(m.note) }), el("td", { text: m.edited_at ? "画面で " + (m.edited_by || "") + " " + m.edited_at : (m.source_row !== null ? "取り込み 行" + m.source_row : "—") }), act]);
        }))]));
        mc.appendChild(det);
      });
      mc.appendChild(slot);
      if (d.can_edit) { var add = el("button", { type: "button", "class": "np-btn", text: "行を足す" }); add.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(null)); }); mc.appendChild(el("p", { "class": "np-btnrow" }, [add])); }
      b.appendChild(mc);
    }).catch(fail);
  }

  /** 採点の校正（FR-111・ADR-101）。発売から12か月の売上と、採点時の軸の点を突き合わせる。
   *  **当たった・外したを決めるのは人**（記録を rubric に残す）。件数が足りなければ「未計測」 */
  function viewCalibration() {
    loading();
    api("/api/calibration").then(function (d) {
      var b = clear();
      setTitle("採点の校正");
      b.appendChild(btnRow([navBtn("#/ideas", "アイデアへ戻る")]));
      b.appendChild(el("p", { "class": "np-note", text: "発売した案件について、アイデアの採点時の軸の点と、発売から12か月の売上（税込・CIP の商品コードから売上フィードで集計。Amazon は入っていません）を突き合わせます。軸ごとに「点が高いほど売れたか」（順位相関）を出し、当たった軸・外した軸は人が判断して記録します。アプリは重みを変えません。" }));
      var pr = d.pairs, sk = pr.skipped || {};
      b.appendChild(kpiRow([
        kpi("発売済みの案件", pr.launched + " 件"),
        kpi("突き合わせられる（12か月そろった）", pr.usable + " 件", "相関を出すには " + d.check.min_n + " 件要ります"),
        kpi("発売日なし／アイデアにつながっていない", (sk["発売日なし"] || 0) + " / " + (sk["アイデアにつながっていない"] || 0) + " 件", "移行した案件は発売日やアイデアの記録が無い"),
        kpi("売上が未計測／12か月に満たない", (sk["売上が未計測"] || 0) + " / " + (sk["12か月に満たない"] || 0) + " 件")]));
      // 版ごとの軸の相関
      var cc = el("div", { "class": "np-card" });
      cc.appendChild(el("h2", { text: "軸ごとの当たり外れ（順位相関）" }));
      if (!d.check.versions.length) {
        cc.appendChild(el("p", { "class": "np-note", text: "未計測: 突き合わせられる案件がまだありません（発売済みで、アイデアにつながっていて、点があり、12か月の売上がそろったもの）。" }));
      }
      d.check.versions.forEach(function (v) {
        cc.appendChild(el("h3", { text: "版 " + v.version + "（" + v.n + " 件・" + v.state + "）" }));
        if (v.why) cc.appendChild(el("p", { "class": "np-note", text: v.why }));
        cc.appendChild(table(["軸", "順位相関 ρ", "読み方"], v.axes.map(function (a) {
          return el("tr", null, [el("td", { text: a.label }), el("td", { "class": "np-num", text: isNum(a.rho) ? String(a.rho) : "—" }), el("td", { text: a.word })]);
        })));
      });
      cc.appendChild(el("p", { "class": "np-sub", text: "ρ は −1〜1。0.5 以上なら「点が高いほど売れた」、0 付近は関係が見えない、負なら逆です。同点が多い軸は並べられないことがあります。" }));
      b.appendChild(cc);
      // 突き合わせの表
      var pc = el("div", { "class": "np-card" });
      pc.appendChild(el("h2", { text: "突き合わせ（案件ごと）" }));
      if (!pr.rows.length) pc.appendChild(el("p", { "class": "np-note", text: "対象なし（アイデアにつながった発売済みの案件がありません）。" }));
      else pc.appendChild(el("div", { "class": "np-tablewrap" }, [table(["案件", "アイデア", "発売日", "版", "総合", "ランク", "軸の点", "12か月の売上", ""], pr.rows.map(function (r) {
        return el("tr", null, [
          el("td", null, [el("a", { href: "#/projects/" + encodeURIComponent(r.project_id), text: r.name })]),
          el("td", null, [el("a", { href: "#/ideas/" + encodeURIComponent(r.idea_id), text: r.idea_title || r.idea_id })]),
          el("td", { "class": "np-nowrap", text: r.launch_date }), el("td", { text: r.version }),
          el("td", { "class": "np-num", text: isNum(r.total) ? String(r.total) : "—" }), el("td", { text: dash(r.rank) }),
          el("td", { text: Object.keys(r.axes).map(function (k) { return k + " " + r.axes[k]; }).join("・") }),
          el("td", { "class": "np-num", text: r.actual ? yen(r.actual.yen) + (r.actual.complete ? "" : "（途中）") : "未計測" }),
          el("td", { text: dash(r.why) })]);
      }))]));
      b.appendChild(pc);
      // 判断の記録
      var nc = el("div", { "class": "np-card" });
      nc.appendChild(el("h2", { text: "当たった軸・外した軸の記録（rubric へのフィードバック）" }));
      nc.appendChild(el("p", { "class": "np-sub", text: "判断は人が書きます。重みを変えるときは新しい版の採点基準を作ります（記録はその根拠になります）。" }));
      if (d.notes.length) nc.appendChild(table(["日時", "誰が", "版", "軸", "判断", "理由", "件数", "ρ"], d.notes.map(function (n) {
        return el("tr", null, [el("td", { "class": "np-nowrap", text: n.noted_at }), el("td", { text: n.noted_by }), el("td", { text: n.rubric_version }),
          el("td", { text: n.axis }), el("td", { text: n.verdict }), el("td", { text: n.reason }),
          el("td", { "class": "np-num", text: dash(n.n_pairs) }), el("td", { "class": "np-num", text: isNum(n.rho) ? String(n.rho) : "—" })]);
      })));
      else nc.appendChild(el("p", { "class": "np-note", text: "まだ記録がありません。" }));
      if (d.can_note) {
        var f = el("form", { "class": "np-field" });
        var ver = el("select", { name: "rubric_version", "aria-label": "版" });
        var axis = el("select", { name: "axis", "aria-label": "軸" });
        api("/api/rubrics").then(function (rb) {
          rb.rows.forEach(function (r) {
            var o = el("option", { value: r.version, text: r.version });
            if (r.version === "v2") o.setAttribute("selected", "selected");      // いま採点に使う版を先に
            ver.appendChild(o);
          });
          function fillAxes() {
            while (axis.firstChild) axis.removeChild(axis.firstChild);
            var r = rb.rows.filter(function (x) { return x.version === ver.value; })[0];
            ((r && r.axes) || []).forEach(function (a) { axis.appendChild(el("option", { value: a.code, text: a.label })); });
            axis.appendChild(el("option", { value: "total", text: "総合点" }));
          }
          ver.addEventListener("change", fillAxes); fillAxes();
        });
        var vd = el("select", { name: "verdict", "aria-label": "判断" });
        d.verdicts.forEach(function (v) { vd.appendChild(el("option", { value: v, text: v })); });
        var reason = el("input", { name: "reason", size: "40", "aria-label": "理由", placeholder: "理由（必須）" });
        var bar = el("p", null, [txt("版 "), ver, txt(" 軸 "), axis, txt(" 判断 "), vd, txt(" "), reason, txt(" "), el("button", { type: "submit", text: "記録する" })]);
        f.appendChild(bar);
        f.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var chk = (d.check.versions.filter(function (v) { return v.version === ver.value; })[0] || {});
          var ax = ((chk.axes || []).filter(function (a) { return a.code === axis.value; })[0] || {});
          post("/api/calibration/note", { rubric_version: ver.value, axis: axis.value, verdict: vd.value, reason: reason.value,
            n_pairs: chk.n === undefined ? "" : String(chk.n), rho: isNum(ax.rho) ? String(ax.rho) : "" })
            .then(function () { go(); }).catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        nc.appendChild(f);
      }
      b.appendChild(nc);
    }).catch(fail);
  }

  function viewAiScore() {   // 採点の案の一覧。商品名の案の回もここの「最近の回」に並ぶ
    loading();
    api("/api/ai/score").then(function (a) {
      var b = clear();
      setTitle("AI採点の案");
      b.appendChild(btnRow([navBtn("#/ideas", "アイデアへ戻る")]));
      b.appendChild(el("p", { "class": "np-note",
        text: "これまで claude.ai に貼って採点していた作業を、ここで行います。AI は点の案と根拠を出すだけで、"
            + "点になるのは各アイデアで人が「採用」を押したときです（rubric版・日時・モデル名・渡した項目を残します）。" }));

      var st = el("div", { "class": "np-card" });
      st.appendChild(el("h3", { text: "使える状態か" }));
      st.appendChild(el("p", { "class": a.enabled ? "np-note" : "np-warn", text: a.enabled ? "使えます。" : a.reason }));
      (a.preflight.ng || []).forEach(function (n) {
        st.appendChild(el("p", { "class": "np-sub", text: n.label + (n.who ? "（" + n.who + "）" : "") + ": " + n.why }));
        if (n.how) st.appendChild(el("pre", { "class": "np-pre", text: n.how }));
      });
      // 資格情報の種類と長期トークンの期限（ADR-175）。期限の30日前・トークン無しは注意を出す
      if (a.preflight.label) st.appendChild(el("p", { "class": "np-sub", text: "資格情報: " + a.preflight.label }));
      if (a.preflight.warn) {
        st.appendChild(el("p", { "class": "np-warn", text: a.preflight.warn }));
        if (a.preflight.how) st.appendChild(el("pre", { "class": "np-pre", text: a.preflight.how }));
      }
      var bu = a.budget || {};
      if (bu.state === "ok" && bu.cap) st.appendChild(meter(bu.spent, bu.cap, { unit: "$", label: "AI予算の使用",
        valueText: "$" + bu.spent + " / 上限 $" + bu.cap, marks: [] }));
      st.appendChild(el("p", { "class": "np-sub", text: bu.state === "ok"
        ? (bu.spent_label + ": " + bu.spent + " / 上限 " + bu.cap + "（残り " + bu.remaining + "）")
        : ("AI予算: " + ({ unavailable: "確かめられません", over_cap: "使い切りました", no_cap: "枠がありません",
                          bad_job: "設定の誤り", refused: "断られました" }[bu.state] || bu.state) + "。" + (bu.why || "")) }));
      if (a.cost_note) st.appendChild(el("p", { "class": "np-sub", text: a.cost_note }));
      b.appendChild(st);

      var run = el("div", { "class": "np-card" });
      run.appendChild(el("h3", { text: "まとめて出させる" }));
      run.appendChild(el("p", { "class": "np-note",
        text: "対象は、起票のままで一度も採点していないアイデアです（いま " + a.candidates + " 件）。1回に " + a.max_per_run
            + " 件まで。移行した v1 の点を持つアイデアは対象にしません（個別のアイデアからは1件ずつ出せます）。" }));
      if (a.can_run) {
        var btn = el("button", { type: "button", "class": "np-btn", text: "起票のまま " + a.candidates + " 件に案を出させる" });
        if (!a.enabled || !a.candidates || a.running) btn.setAttribute("disabled", "disabled");
        var msg = el("p", { "class": "np-note", role: "status" });
        btn.addEventListener("click", function () {
          btn.setAttribute("disabled", "disabled");
          post("/api/ai/score-runs", {}).then(function (r) {
            if (!r.started) { msg.textContent = r.reason; return; }
            pollRun(r.run_id, msg, viewAiScore);
          }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        run.appendChild(btnRow([btn])); run.appendChild(msg);
      } else {
        run.appendChild(el("p", { "class": "np-note", text: "出させられるのは、" + a.runners_label + "です。" }));
      }
      b.appendChild(run);

      b.appendChild(el("h2", { text: "確認待ちの案（" + a.pending + " 件）" }));
      if (!a.pending_rows.length) b.appendChild(el("p", { "class": "np-note", text: "確認待ちの案はありません。" }));
      else b.appendChild(el("div", { "class": "np-tablewrap" }, [table(["アイデア", "購買意欲", "規模", "優位性", "テーマ適合", "未確認", "出した日時"],
        a.pending_rows.map(function (p) {
          function v(code) { var x = p.axes[code]; return x == null ? "点なし" : String(x); }
          return el("tr", null, [el("td", null, [el("a", { href: "#/ideas/" + p.idea_id, text: p.idea_title })]),
            el("td", { text: v("demand") }), el("td", { text: v("market_size") }), el("td", { text: v("advantage") }),
            el("td", { text: v("theme_fit") }), el("td", { text: p.unverified.length + " 件" }), el("td", { text: p.created_at })]);
        }))]));

      b.appendChild(el("h2", { text: "最近の回" }));
      if (!a.runs.length) b.appendChild(el("p", { "class": "np-note", text: "まだ一度も走らせていません。" }));
      else b.appendChild(el("div", { "class": "np-tablewrap" }, [table(["回", "種類", "依頼した人", "依頼日時", "状態", "案／出せず", "モデル", a.cost_label, "止まった理由"],
        a.runs.map(function (r) {
          return el("tr", null, [el("td", { text: String(r.id) }),
            el("td", { text: ({ idea_score: "採点", name: "商品名", lp: "LP依頼書", competitor: "競合調査", concept: "コンセプト", diff: "差別化", quality: "品質", share: "共有文", price: "価格", goal: "目標", web_competitor: "競合（ウェブ）", web_demand: "需要（ウェブ）" })[r.kind] || r.kind }), el("td", { text: r.requested_by }),
            el("td", { text: r.requested_at }), el("td", { text: r.stage }),
            el("td", { text: r.n_ok + "／" + r.n_ng }), el("td", { text: dash(r.model) }),
            el("td", { text: r.cost_usd == null ? "—" : "$" + r.cost_usd }), el("td", { text: dash(r.error) })]);
        }))]));
    }).catch(fail);
  }

  function ideaFieldsForm(d, meta) {
    var box = el("details", { "class": "np-card", id: "np-ideafields" });
    box.appendChild(el("summary", { text: "項目を足す・直す（商品案名・概要・ターゲット・参考URL・エリア・採点の項目）" }));
    var f = el("form", { "class": "np-form" });
    // 文の項目も足す・直せるように（サーバーは以前から受けていた。画面に欄が無かった・2026-10-19）
    function area(name, label, cur, rows) {
      var t = el("textarea", { name: name, rows: String(rows || 3), "aria-label": label });
      t.value = cur || "";
      return el("label", { "class": "np-label" }, [el("span", { text: label }), t]);
    }
    function line(name, label, cur, ph) {
      var i = el("input", { name: name, "aria-label": label, placeholder: ph || "" });
      i.value = cur || "";
      return el("label", { "class": "np-label" }, [el("span", { text: label }), i]);
    }
    f.appendChild(line("title", "商品案名", d.title));
    f.appendChild(area("summary", "概要・仕様", d.summary, 4));
    f.appendChild(area("target_scene", "想定ターゲットと使用シーン", d.target_scene, 3));
    f.appendChild(line("ref_url1", "参考商品1（URL）", d.ref_url1, "https://"));
    f.appendChild(line("ref_url2", "参考商品2（URL）", d.ref_url2, "https://"));
    f.appendChild(line("area1", "エリア候補1", d.area1));
    f.appendChild(line("area2", "エリア候補2", d.area2));
    f.appendChild(area("note", "メモ", d.note, 2));
    function sel(name, label, opts, cur, blank) {
      var s = el("select", { name: name, "aria-label": label });
      s.appendChild(el("option", { value: "", text: blank }));
      opts.forEach(function (o) {
        var v = typeof o === "string" ? o : (o.code || o.id);
        var t = typeof o === "string" ? o : o.label;
        var op = el("option", { value: v, text: t });
        if (cur === v) op.setAttribute("selected", "selected");
        s.appendChild(op);
      });
      return s;
    }
    function num(name, label, cur, min, max) {
      var i = el("input", { type: "number", name: name, min: String(min), max: String(max), "aria-label": label, placeholder: label });
      if (cur !== null && cur !== undefined) i.setAttribute("value", String(cur));
      return el("label", { "class": "np-label" }, [el("span", { text: label }), i]);
    }
    f.appendChild(el("label", { "class": "np-label" }, [el("span", { text: "テーマ" }),
      sel("theme_id", "テーマ", meta.idea.themes, d.theme_id, "未選択")]));
    f.appendChild(el("label", { "class": "np-label" }, [el("span", { text: "起票経路" }),
      sel("origin", "起票経路", meta.idea.origins, d.origin, "不明のまま")]));
    f.appendChild(el("label", { "class": "np-label" }, [el("span", { text: "ステージ" }),
      sel("stage", "ステージ", meta.idea.stages, d.stage, "変えない")]));
    f.appendChild(el("label", { "class": "np-label" }, [el("span", { text: "需要発生（通年／季節／単発）" }),
      sel("demand_cycle", "需要発生", meta.idea.demand_cycles, d.demand_cycle, "未入力のまま")]));
    f.appendChild(num("design_freedom", "デザイン自由度(1-5)", d.design_freedom, 1, 5));
    f.appendChild(num("production_feasibility", "生産方法(1-5)", d.production_feasibility, 1, 5));
    f.appendChild(num("expected_margin_yen", "想定粗利額（円・1個あたり）", d.expected_margin_yen, 0, 10000000));
    f.appendChild(el("button", { type: "submit", text: "保存する" }));
    var msg = el("p", { "class": "np-note" });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      Array.prototype.forEach.call(f.elements, function (x) {
        if (!x.name) return;
        if (x.name === "stage" && !x.value) return;      // 「変えない」
        o[x.name] = x.value;
      });
      post("/api/ideas/" + encodeURIComponent(d.id) + "/fields", o).then(function () {
        go();
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }


  // ChatWork へ渡す（F-15-6）。
  // **自動では送らない。**送る文面をそのまま見せて、押されたときだけ送る。
  // ChatWork は取り消せない。lpscope も同じ部屋に対して同じ規約にしている。
  function autoChatwork(id) {
    var box = el("div", { "class": "np-card" });
    var msg = el("p", { "class": "np-note" });
    box.appendChild(el("h3", { text: "ChatWork へ渡す" }));
    api("/api/automation/" + encodeURIComponent(id) + "/chatwork").then(function (s) {
      box.appendChild(el("p", { "class": "np-note", text: s.note }));
      if (s.sent_count) {
        box.appendChild(el("p", { "class": "np-warn",
          text: "この依頼は " + s.sent_at + " に既に送っています（"
            + s.sent_count + " 回・部屋 " + dash(s.sent_room) + "）。" }));
      }
      if (!s.ready) {
        // **送れない理由を言葉で出す。**ボタンだけ出して押させない
        box.appendChild(el("p", { "class": "np-warn", text: "いまは送れません。" }));
        (s.blockers || []).forEach(function (x) {
          if (x) box.appendChild(el("p", { "class": "np-sub", text: "・" + x }));
        });
      }
      box.appendChild(el("p", { "class": "np-sub", text: "送り先: 部屋 " + dash(s.config && s.config.room_id) + "（" + ((s.config && s.config.basis) || "—") + "）" }));
      box.appendChild(el("p", { "class": "np-sub", text: "送る文面（このまま出ます）" }));
      box.appendChild(el("div", { "class": "np-raw", text: s.preview }));
      if (s.ready) {
        var btn = el("button", { type: "button",
          text: s.sent_count ? "同じ内容をもう一度送る" : "この内容で送る" });
        btn.addEventListener("click", function () {
          // **取り消せないので、押す前にもう一度聞く**
          if (!window.confirm("ChatWork の部屋 " + s.config.room_id
              + " へ送ります。送ったあと取り消せません。よろしいですか？")) return;
          btn.disabled = true;
          post("/api/automation/" + encodeURIComponent(id) + "/chatwork",
               s.sent_count ? { resend: "1" } : {})
            .then(function (r) {
              msg.textContent = "送りました（部屋 " + r.room + " ／ "
                + r.sent_count + " 回目）。";
              setTimeout(go, 2500);
            })
            .catch(function (e) {
              btn.disabled = false;
              msg.textContent = "送れませんでした: " + e.message;
            });
        });
        box.appendChild(el("p", { "class": "np-actions" }, [btn]));
      }
      box.appendChild(msg);
    }).catch(function (e) {
      box.appendChild(el("p", { "class": "np-sub", text: "状態を取れません: " + e.message }));
    });
    return box;
  }

  // ══════════════════════════════════════════════════════
  // 年間プラン（F-3 ／ FR-82〜FR-86）
  //
  // **警告は出すが、保存は止めない**（F-3-3）。止めると表計算に戻る。
  // **判定は色ではなく語で出す**（N-11）。「適合 / 警告 / 未計測」。
  // **未計測を「適合」に混ぜない。**数えられないものを OK と書くと、
  // 検査したことになってしまう。
  // ══════════════════════════════════════════════════════
  var RULE_LABEL = { ratio: "比率 3:1", effort: "月間工数ポイント",
                     count: "月あたりの本数", holiday: "長期連休の月" };
  var LEVEL_WORD = { ok: "適合", warn: "警告", unavailable: "未計測" };

  function viewPlan() {
    loading();
    var q = hashQuery();
    var fy = q.get("fy") || "", pv = q.get("v") || "";
    var pq = [fy ? "fy=" + encodeURIComponent(fy) : "", pv ? "v=" + encodeURIComponent(pv) : ""].filter(Boolean).join("&");
    Promise.all([api("/api/plan" + (pq ? "?" + pq : "")),
                 api("/api/meta")]).then(function (r) {
      var d = r[0], meta = r[1];
      var b = clear();
      var vbar = planVersionBar(d);
      b.appendChild(vbar);
      if (!d.current) {
        b.appendChild(el("p", { "class": "np-note", text: d.empty_note ||
          "この年度の版がまだありません。" }));
        return;
      }
      setTitle("年間プラン", d.current.version.label);
      // 並び（点検 M-7）: 毎回使う「月ごとの枠」を先に。版の管理・見通し・挿入ルールは後ろでたたむ
      var cv = d.current.version;
      var vdet = el("details", { "class": "np-card np-fold-plain" }, [el("summary", { text: "版の管理（いま見ている版: " + cv.label + "・" + cv.state + "）— プランを変えたいとき・版を作る・承認" })]);
      vdet.appendChild(vbar);
      // 機会カレンダー・販売計画シミュレーションへは上の「この中の画面」から
      b.appendChild(el("p", { "class": "np-sub", text: "上の「機会カレンダー」では、イベントの2か月前を発売の目安にして枠を足せます。プランを変えたいときは、いちばん下の「版の管理」を開きます。" }));
      d.current._can_link = d.can_link;
      if ((d.unlinked_projects || []).length) b.appendChild(planUnlinked(d));
      b.appendChild(planMonths(d.current, meta));
      if (d.current.editable && d.can_link) b.appendChild(planAddSlot(d.current, meta));
      var adet = el("details", { "class": "np-card np-fold-plain" }, [el("summary", { text: "見通しと挿入ルールの検査（月ごとの本数・工数・比率）" })]);
      if (d.current.editable) adet.open = true;          // 策定中は検査を見ながら直す
      adet.appendChild(planCharts(d.current));
      adet.appendChild(planRules(d.current));
      b.appendChild(adet);
      b.appendChild(vdet);
      if (cv.state === "策定中") vdet.open = true;        // 下書きを開いたときは承認・消すがすぐ見える
    }).catch(fail);
  }

  function planVersionBar(d) {
    var box = el("div", { "class": "np-card" });
    var cur = d.current && d.current.version;
    box.appendChild(el("h2", { text: "年間プランの版" }));
    box.appendChild(planHowToChange(d));
    if (d.versions.length) {
      var rows = d.versions.map(function (v) {
        return el("tr", null, [
          el("td", null, [el("a", { href: "#/plan?v=" + v.id, text: v.label })]),
          el("td", { text: String(v.fiscal_year) }),
          // **状態は語で出す。**色だけにしない（N-11）
          el("td", { text: v.state }),
          el("td", { text: String(v.slot_n) + " 枠" }),
          el("td", { text: dash(v.approved_at) })
        ]);
      });
      box.appendChild(table(["版", "年度", "状態", "枠", "承認"], rows));
      box.appendChild(el("p", { "class": "np-note",
        text: "承認済みは年度に1つだけです。承認済みの版は編集できません。"
              + "期中に直すときは「改訂版を作る」で写してから直します。" }));
    }
    var msg = el("p", { "class": "np-note" });
    var f = el("form", { "class": "np-form" });
    f.appendChild(el("label", { text: "年度" }));
    f.appendChild(el("input", { name: "fiscal_year", inputmode: "numeric",
                                placeholder: "2026", required: "required" }));
    f.appendChild(el("label", { text: "呼び名（任意）" }));
    f.appendChild(el("input", { name: "label", placeholder: "2026年度 年間プラン" }));
    f.appendChild(el("button", { type: "submit", text: "版を作る" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/plan/versions", { fiscal_year: f.elements.fiscal_year.value,
                                   label: f.elements.label.value })
        .then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    // 版を作るのは商品開発部・管理者・社長（点検 L-11）。権限の無い人には欄を出さず、理由を書く
    if (d.can_link === false) box.appendChild(el("p", { "class": "np-sub", text: "版を作る・直すのは、商品開発部・管理者・社長の業務ロールの人です。" }));
    else box.appendChild(f);
    if (cur) {
      var acts = el("p", { "class": "np-actions" });
      if (cur.state === "策定中" && !d.can_approve) {
        acts.appendChild(el("span", { "class": "np-sub", text: "承認は社長の業務ロールの人が行います。" }));
        acts.appendChild(txt(" "));
        acts.appendChild(askBtn("plan", cur.id, "", "ChatWork で社長に承認依頼する", "承認"));
      } else if (cur.state === "策定中") {
        var ap = el("button", { type: "button", text: "この版を承認する" });
        ap.addEventListener("click", function () {
          post("/api/plan/versions/" + encodeURIComponent(cur.id) + "/approve", {})
            .then(function () { go(); })
            .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        acts.appendChild(ap);
      } else if (cur.state !== "策定中" && d.can_link !== false) {
        var rv = el("button", { type: "button", text: "改訂版を作る（枠ごと写す）" });
        rv.addEventListener("click", function () {
          post("/api/plan/versions/" + encodeURIComponent(cur.id) + "/revise", {})
            .then(function () { go(); })
            .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
        });
        acts.appendChild(rv);
      }
      // 策定中の版を消す（ADR-064）。承認済み・失効は記録なので消さない。案件になった枠がある版はサーバーが断る
      if (cur.state === "策定中" && d.can_delete) {
        var n = (d.versions.filter(function (v) { return v.id === cur.id; })[0] || {}).slot_n || 0;
        var del = el("button", { type: "button", text: "この版を消す" });
        del.addEventListener("click", function () {
          if (!window.confirm("「" + cur.label + "」を消します（枠 " + n + " 本も一緒に消えます）。元に戻せません。よろしいですか")) return;
          post("/api/plan/versions/" + encodeURIComponent(cur.id) + "/delete", {})
            .then(function () { location.hash = "#/plan"; go(); })
            .catch(function (e) { msg.textContent = "消せませんでした: " + e.message; });
        });
        acts.appendChild(txt(" "));
        acts.appendChild(del);
      }
      box.appendChild(acts);
    }
    box.appendChild(msg);
    return box;
  }

  // 年間プランのグラフ（2026-10-09 点検 §6 年間プラン）。工数ポイント（目安の帯）・発売本数（目標の線）・うちわの比率
  function planCharts(cur) {
    var box = el("div", { "class": "np-card" });
    box.appendChild(el("h2", { text: "月ごとの見通し" }));
    var fy = cur.version.fiscal_year, by = {};
    cur.months.forEach(function (m) { by[m.month] = m; });
    var res = cur.rules.results;
    var eff = res.filter(function (r) { return r.rule === "effort" && r.min !== undefined; })[0];
    var cnt = res.filter(function (r) { return r.rule === "count" && r.want !== undefined; })[0];
    var ratio = res.filter(function (r) { return r.rule === "ratio"; })[0];
    var months = [];
    for (var k = 0; k < 12; k++) {
      var y = fy + Math.floor((4 + k) / 12), mo = (4 + k) % 12 + 1;
      months.push(y + "-" + (mo < 10 ? "0" : "") + mo);
    }
    var effPts = months.map(function (m) {
      var x = by[m];
      if (!x) return { x: m, y: 0, note: "枠なし" };
      var lv = eff ? (x.effort < eff.min ? "下限未満" : (x.effort > eff.max ? "上限超え" : null)) : null;
      return { x: m, y: x.effort, note: x.effort_unknown ? "未確定" + x.effort_unknown : lv };
    });
    var cntPts = months.map(function (m) {
      var x = by[m];
      return x ? { x: m, y: x.launch_n, note: (x.n - x.launch_n) ? "他" + (x.n - x.launch_n) : null } : { x: m, y: 0, note: "枠なし" };
    });
    var grid = [];
    grid.push(chartCard("工数ポイント（月の合計）", columns(effPts, { unit: "点", title: "月ごとの工数ポイント",
      band: eff ? { min: eff.min, max: eff.max, label: "目安 " + eff.min + "〜" + eff.max + " 点" } : null }), {
      note: "帯は目安の幅。棒の下の語: 下限未満・上限超え・未確定n（工数ポイント未確定の枠。合計に入れていない）・枠なし。",
      headers: ["月", "工数ポイント", "未確定の枠"], rows: months.map(function (m) { var x = by[m]; return [m, x ? x.effort + " 点" : "枠なし", x ? x.effort_unknown + " 本" : "—"]; }) }));
    grid.push(chartCard("発売本数（月の枠）", columns(cntPts, { unit: "本", title: "月ごとの発売本数",
      target: cnt ? { y: cnt.want, label: "目標 " + cnt.want + " 本" } : null }), {
      note: "ページリニューアル等の本数に数えない枠は棒に積まず、棒の下に「他n」と書いています。",
      headers: ["月", "発売本数", "数えない枠"], rows: months.map(function (m) { var x = by[m]; return [m, x ? x.launch_n + " 本" : "枠なし", x ? (x.n - x.launch_n) + " 本" : "—"]; }) }));
    box.appendChild(chartGrid(grid));
    if (ratio && ratio.original !== undefined) {
      box.appendChild(chartCard("うちわとそれ以外の比率（年度）", stackbar([
        { label: "うちわ以外", value: ratio.original }, { label: "うちわ", value: ratio.uchiwa }], { unit: "本" }), {
        lead: ratio.target_uchiwa !== undefined ? "目標の比なら うちわ " + ratio.target_uchiwa + " 本。いまとの差 " + ratio.gap + " 本（" + (ratio.level === "ok" ? "許容の内" : "許容の外") + "）" : ratio.message }));
    }
    return box;
  }

  function planRules(cur) {
    var box = el("div", { "class": "np-card" });
    var c = cur.rules.counts;
    box.appendChild(el("h2", { text: "挿入ルールの検査" }));
    box.appendChild(el("p", { "class": "np-sub",
      text: "適合 " + (c.ok || 0) + " ／ 警告 " + (c.warn || 0)
            + "（うち理由未記入 " + cur.rules.warn_unacked + "） ／ 未計測 "
            + (c.unavailable || 0) }));
    // 判定の基準（ADR-069）。承認済みの版は承認した時点の値で判定する。いまの設定と違えば並べて出す
    var bs = cur.rules.basis;
    if (bs && bs.mode === "承認時の値") {
      box.appendChild(el("p", { "class": bs.diff.length ? "np-warn" : "np-note",
        text: "この版は承認した時点（" + bs.approved_at + "）の値で判定しています。"
          + (bs.diff.length ? "いまの設定と違うもの: " + bs.diff.map(function (x) {
              return x.label + " 承認時 " + dash(x.approved) + " → いま " + dash(x.now); }).join("、")
              + "。いまの値で直したいときは「改訂版を作る」で写してから見直します。" : "いまの設定とも同じです。") }));
    } else if (bs && bs.mode === "いまの設定（承認時の値なし）") {
      box.appendChild(el("p", { "class": "np-warn", text: "この版は承認済みですが、承認した時点の値が残っていません（その仕組みより前に承認した版）。いまの設定の値で判定しています。" }));
    } else if (bs) {
      box.appendChild(el("p", { "class": "np-note", text: "策定中なので、いまの設定（設定ページ）の値で判定しています。承認すると、その時点の値がこの版に残ります。" }));
    }
    box.appendChild(el("p", { "class": "np-note", text: cur.rules.note }));
    box.appendChild(el("p", { "class": "np-note", text: cur.rules.effort_unit_note }));
    var rows = cur.rules.results.map(function (r) {
      var last = el("td");
      if (r.acked) {
        last.appendChild(el("span", { text: "承知: " + r.acked.reason }));
        last.appendChild(el("span", { "class": "np-sub",
          text: "（" + dash(r.acked.by) + " " + dash(r.acked.at) + "）" }));
      } else if (r.level === "warn" && cur.editable) {
        last.appendChild(ackForm(cur.version.id, r));
      } else {
        last.appendChild(txt("—"));
      }
      return el("tr", { "data-level": r.level }, [
        el("td", { text: RULE_LABEL[r.rule] || r.rule }),
        el("td", { text: r.scope === "FY" ? "年度" : r.scope }),
        // **語で出す**（N-11）
        el("td", null, [r.level === "ok" ? tag(LEVEL_WORD.ok, "ok", "✓") : r.level === "warn" ? tag(LEVEL_WORD.warn, "caution") : txt(LEVEL_WORD[r.level] || r.level)]),
        el("td", { text: r.message }),
        last
      ]);
    });
    box.appendChild(table(["ルール", "対象", "判定", "内容", "例外の理由"], rows));
    return box;
  }

  function ackForm(vid, r) {
    var f = el("form", { "class": "np-form np-form-inline" });
    var msg = el("span", { "class": "np-sub" });
    f.appendChild(el("input", { name: "reason", required: "required",
                                placeholder: "なぜこの月はこうするのか" }));
    f.appendChild(el("button", { type: "submit", text: "理由をつけて承知" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/plan/versions/" + encodeURIComponent(vid) + "/ack",
           { rule: r.rule, scope: r.scope, reason: f.elements.reason.value })
        .then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    f.appendChild(msg);
    return f;
  }

  function planMonths(cur, meta) {
    var box = el("div");
    box.appendChild(el("h2", { text: "月ごとの枠（" + cur.slot_n + " 枠）" }));
    if (!cur.months.length) {
      box.appendChild(el("p", { "class": "np-note",
        text: "枠がまだ1つもありません。下の「枠を足す」から始めます。" }));
      return box;
    }
    // 終わった月（今月より前）は最初から閉じて出す。押せば開く（2026-12-11 石原さんの依頼 ②・FR-346）
    var nowYm = new Date().getFullYear() + "-" + ("0" + (new Date().getMonth() + 1)).slice(-2);
    var pastN = cur.months.filter(function (m) { return String(m.month).slice(0, 7) < nowYm; }).length;
    if (pastN) box.appendChild(el("p", { "class": "np-sub", text: "終わった月（" + pastN + " か月）は閉じています。月の名前を押すと開きます。" }));
    cur.months.forEach(function (m) {
      var past = String(m.month).slice(0, 7) < nowYm;
      var s = past ? el("details", { "class": "np-card np-plan-past" }) : el("section", { "class": "np-card" });
      s.appendChild(past ? el("summary", null, [el("h3", { "class": "np-inline", text: m.month + "（終わった月・" + m.slots.length + " 枠）" })])
        : el("h3", { text: m.month }));
      s.appendChild(el("p", { "class": "np-sub",
        text: "発売に数える " + m.launch_n + " 本 ／ 工数ポイント " + m.effort
              + " 点" + (m.effort_unknown
                ? "（未確定 " + m.effort_unknown + " 本を含みません）" : "")
              + " ／ 案件化済 " + m.converted_n + " 件" }));
      var rows = m.slots.map(function (x) { return planSlotRow(cur, x, meta); });
      s.appendChild(table(["発売日", "発売する商品", "商品タイプ", "開発タイプ", "作成エリア",
                           "工数", "担当", "アイデア", "機会", "案件"], rows));
      box.appendChild(s);
    });
    return box;
  }

  /** 「このプランを変えたいとき」（2026-10-19 目視チェック「プランを変更したいときに操作方法がわからない」）。
   *  いま見ている版の状態から、次に押すものを1つだけ出す */
  function planHowToChange(d) {
    var w = el("div", { "class": "np-how" });
    w.appendChild(el("h3", { text: "このプランを変えたいとき" }));
    var cur = d.current && d.current.version;
    if (!cur) { w.appendChild(el("p", { "class": "np-note", text: "まだ版がありません。下の「版を作る」で年度の版を作ると、枠を足せます。" })); return w; }
    if (cur.state === "策定中" && d.current.editable) {
      w.appendChild(el("p", null, [txt("この版は「策定中」なので、そのまま直せます。月ごとの表の各枠の「直す」「消す」、いちばん下の「枠を足す」で変えます。直し終わったら、社長が「この版を承認する」を押します。")]));
      var go2 = el("button", { type: "button", "class": "np-btn", text: "枠を足すところへ移る" });
      go2.addEventListener("click", function () { var t = document.getElementById("np-plan-add"); if (t) t.scrollIntoView({ block: "start" }); });
      w.appendChild(btnRow([go2]));
      return w;
    }
    var draft = d.versions.filter(function (v) { return v.fiscal_year === cur.fiscal_year && v.state === "策定中"; })[0];
    if (draft) {
      w.appendChild(el("p", null, [txt("この版は「" + cur.state + "」なので、そのままは直せません。直すための下書き（策定中の版「" + draft.label + "」）がもうあります。そちらを開いて直してください。")]));
      w.appendChild(btnRow([navBtn("#/plan?v=" + encodeURIComponent(draft.id), "下書きの版を開く")]));
      return w;
    }
    w.appendChild(el("p", null, [txt("この版は「" + cur.state + "」なので、そのままは直せません。下の「改訂版を作る（枠ごと写す）」を押すと、同じ枠を写した下書き（策定中）ができます。そこで枠を直す・消す・足すをして、社長が承認すると、新しい版が正になります（前の版は記録として残ります）。")]));
    return w;
  }

  // 枠を直す・消す（策定中の版・案件にしていない枠だけ。サーバー側の update_slot / delete_slot は前からあった）
  function slotEditRow(x, meta, ncol) {
    var f = el("form", { "class": "np-form np-inline" });
    var msg = el("span", { "class": "np-sub", role: "status" });
    function inp(name, label, val, type) {
      // 工数ポイントは 1.5 のような小数がある（step を付けないと整数以外で保存が止まる）
      var i = el("input", { name: name, "aria-label": label, placeholder: label, type: type || "text", step: type === "number" ? "any" : null, min: type === "number" ? "0" : null });
      if (val !== null && val !== undefined) i.value = String(val);
      return el("label", { "class": "np-label" }, [el("span", { text: label }), i]);
    }
    function sel(name, label, opts, cur, fmt) {
      var s2 = el("select", { name: name, "aria-label": label });
      s2.appendChild(el("option", { value: "", text: "（未設定）" }));
      opts.forEach(function (o) { var op = el("option", { value: o.code, text: fmt ? fmt(o) : o.label }); if (o.code === cur) op.setAttribute("selected", "selected"); s2.appendChild(op); });
      return el("label", { "class": "np-label" }, [el("span", { text: label }), s2]);
    }
    f.appendChild(inp("product", "発売する商品", x.product));
    f.appendChild(inp("launch_month", "発売月（YYYY-MM）", x.launch_month));
    f.appendChild(inp("launch_date", "発売日（決まっていれば）", x.launch_date, "date"));
    f.appendChild(sel("product_kind", "商品タイプ", (meta.plan || {}).kinds || [], x.product_kind));
    f.appendChild(sel("flow_type", "開発タイプ", meta.flow_types || [], x.flow_type));
    f.appendChild(inp("area", "作成エリア", x.area));
    f.appendChild(inp("effort_point", "工数ポイント（空なら開発タイプから）", x.effort_point, "number"));
    f.appendChild(inp("owner", "担当", x.owner));
    f.appendChild(inp("occasion", "機会（なぜその月か）", x.occasion));
    var save = el("button", { type: "submit", text: "保存する" });
    var cancel = el("button", { type: "button", text: "やめる" });
    // 案件と結んだ枠は消せない（サーバも止める）。消すボタンは出さず、先に結びを外すよう書く
    var del = x.project_id ? null : el("button", { type: "button", text: "この枠を消す" });
    f.appendChild(el("p", null, del ? [save, txt(" "), cancel, txt(" "), del, txt(" "), msg]
      : [save, txt(" "), cancel, txt(" "), el("span", { "class": "np-sub", text: "（案件と結んだまま直します。消すときは先に「結びを外す」）" }), txt(" "), msg]));
    var tr = el("tr", { "class": "np-edit-row" }, [el("td", { colspan: String(ncol) }, [f])]);
    cancel.addEventListener("click", function () { tr.remove(); });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      ["product", "launch_month", "launch_date", "product_kind", "flow_type", "area", "effort_point", "owner", "occasion"].forEach(function (k) { o[k] = f.elements[k].value; });
      post("/api/plan/slots/" + encodeURIComponent(x.id) + "/update", o).then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    var armed = false;
    if (del) del.addEventListener("click", function () {
      // 確かめてから消す（window.confirm が出ない環境があるので、2回押しにする）
      if (!armed) { armed = true; del.textContent = "もう一度押すと消えます"; return; }
      post("/api/plan/slots/" + encodeURIComponent(x.id) + "/delete", {}).then(function () { go(); })
        .catch(function (e) { msg.textContent = "消せませんでした: " + e.message; });
    });
    return tr;
  }

  /** どの枠とも結ばれていない案件の数（FR-203）。移行した案件は枠を通さずに入っていた */
  function planUnlinked(d) {
    var u = d.unlinked_projects || [];
    var w = el("div", { "class": "np-card" });
    w.appendChild(el("h2", { text: "枠と結ばれていない案件（" + u.length + " 件）" }));
    w.appendChild(el("p", { "class": "np-sub", text: u.length
      ? "移行した案件は年間プランの枠を通さずに入ったため、どの枠とも結ばれていません。結ばないと「今月の枠の消化」に数えられません。月ごとの表の枠の「既にある案件と結ぶ」で、合う案件を選んでください（候補は発売予定日の月が近い順に出ます）。"
      : "どの案件も枠と結ばれています。" }));
    if (u.length) {
      var det = el("details");
      det.appendChild(el("summary", { text: "一覧を開く" }));
      det.appendChild(table(["案件", "ステージ", "発売予定日"], u.map(function (p) {
        return el("tr", null, [el("td", null, [el("a", { href: "#/projects/" + encodeURIComponent(p.id), text: p.internal_name || p.id })]),
          el("td", { text: p.stage }), el("td", { text: dash(p.launch_date) })]);
      })));
      w.appendChild(det);
    }
    return w;
  }

  // 既にある案件と結ぶ（FR-203）。候補はサーバーが「同じ月 → 前後1か月 → その他」の順に返す。結ぶのは人
  function slotLinkButton(x) {
    var w = el("span");
    var bt = el("button", { type: "button", text: "既にある案件と結ぶ" });
    var msg = el("span", { "class": "np-sub" });
    bt.addEventListener("click", function () {
      bt.setAttribute("disabled", "disabled");
      post("/api/plan/slots/" + encodeURIComponent(x.id) + "/link-candidates", {}).then(function (r) {
        if (!r.rows.length) { msg.textContent = " 結べる案件がありません（全部どこかの枠と結ばれています）"; return; }
        var sel = el("select", { "aria-label": "結ぶ案件" });
        r.rows.forEach(function (p) { sel.appendChild(el("option", { value: p.id, text: "［" + p.fit + "］" + (p.internal_name || p.id) + "（" + dash(p.launch_date) + "・" + p.stage + "）" })); });
        var ok = el("button", { type: "button", text: "結ぶ" });
        ok.addEventListener("click", function () {
          post("/api/plan/slots/" + encodeURIComponent(x.id) + "/link", { project_id: sel.value }).then(function () { go(); })
            .catch(function (e) { msg.textContent = " できませんでした: " + e.message; });
        });
        w.appendChild(txt(" ")); w.appendChild(sel); w.appendChild(txt(" ")); w.appendChild(ok);
      }).catch(function (e) { msg.textContent = " " + e.message; bt.removeAttribute("disabled"); });
    });
    w.appendChild(bt); w.appendChild(msg);
    return w;
  }

  function planSlotRow(cur, x, meta) {
    var last = el("td");
    if (x.project_id) {
      last.appendChild(el("a", { href: "#/projects/" + x.project_id,
                                 text: "案件 " + x.project_id }));
      last.appendChild(el("span", { "class": "np-sub",
        text: "（" + dash(x.project_stage) + (x.link_kind === "link" ? "・あとから結んだ" : "") + "）" }));
      if (x.link_kind === "link" && cur._can_link) {
        var ul = el("button", { type: "button", text: "結びを外す" });
        ul.addEventListener("click", function () {
          post("/api/plan/slots/" + encodeURIComponent(x.id) + "/unlink", {}).then(function () { go(); })
            .catch(function (e) { last.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        last.appendChild(txt(" ")); last.appendChild(ul);
      }
      // あとから結んだ枠は、結んだまま直せる（2026-11-27・FR-338）。ボタンが無く、直すために結びを外して
      // そのまま承認された枠が3本あった。「案件にする」で起こした枠は従来どおり案件の側で直す
      if (x.link_kind === "link" && cur.editable) {
        var ed2 = el("button", { type: "button", text: "直す" });
        ed2.addEventListener("click", function () {
          var tr1 = ed2.closest("tr");
          if (tr1.nextSibling && tr1.nextSibling.classList && tr1.nextSibling.classList.contains("np-edit-row")) return;
          tr1.parentNode.insertBefore(slotEditRow(x, meta || {}, 10), tr1.nextSibling);
        });
        last.appendChild(txt(" ")); last.appendChild(ed2);
      }
    } else if (!cur._can_link) {
      last.appendChild(el("span", { "class": "np-sub", text: "（案件にするのは商品開発部・管理者・社長）" }));
    } else if (cur.version && cur.version.state !== "失効" && !cur.editable) {
      // 承認済みの版でも新しい案件を起こせる（点検 H-4。枠の中身は変わらない）
      last.appendChild(convertButton(x));
      last.appendChild(txt(" ")); last.appendChild(slotLinkButton(x));
    } else if (cur.editable) {
      last.appendChild(convertButton(x));
      if (cur._can_link) { last.appendChild(txt(" ")); last.appendChild(slotLinkButton(x)); }
      var ed = el("button", { type: "button", text: "直す・消す" });
      ed.addEventListener("click", function () {
        var tr0 = ed.closest("tr");
        if (tr0.nextSibling && tr0.nextSibling.classList && tr0.nextSibling.classList.contains("np-edit-row")) return;
        tr0.parentNode.insertBefore(slotEditRow(x, meta || {}, 10), tr0.nextSibling);
      });
      last.appendChild(txt(" "));
      last.appendChild(ed);
    } else {
      last.appendChild(txt("—"));
    }
    return el("tr", null, [
      // 日が未定なら「月まで」と書く。**仮の日付を置かない**
      el("td", { text: x.launch_date || (x.launch_month + "（日は未定）") }),
      el("td", { "class": "np-what", text: dash(x.product) }),
      el("td", { text: dash(x.kind_label) }),
      el("td", { text: dash(x.flow_label) }),
      el("td", { text: dash(x.area) }),
      // **未確定と 0 を区別する**（N-10）
      el("td", { text: x.effort_point === null || x.effort_point === undefined
                       ? "未確定" : String(x.effort_point) }),
      el("td", { text: dash(x.owner) }),
      el("td", null, [x.idea_id
        ? el("a", { href: "#/ideas/" + x.idea_id, text: dash(x.idea_title) })
        : txt("—")]),
      el("td", { text: dash(x.occasion) }),
      last
    ]);
  }

  /** 枠を案件にする。押すと社内呼称を聞く（初期値＝枠の「発売する商品」。点検 H-3/H-4: 空の名前の案件ができていた） */
  function convertButton(x) {
    var w = el("span");
    var msg = el("span", { "class": "np-sub", role: "status" });
    var btn = el("button", { type: "button", text: "案件にする" });
    var form = el("span", { hidden: "hidden" });
    var nm = el("input", { size: "24", value: x.product || "", "aria-label": "案件の社内呼称", placeholder: "社内呼称（必須）" });
    var ok = el("button", { type: "button", text: "この名前で案件にする" });
    var no = el("button", { type: "button", text: "やめる" });
    form.appendChild(txt(" 社内呼称 ")); form.appendChild(nm); form.appendChild(txt(" ")); form.appendChild(ok); form.appendChild(txt(" ")); form.appendChild(no);
    btn.addEventListener("click", function () { btn.hidden = true; form.hidden = false; nm.focus(); });
    no.addEventListener("click", function () { btn.hidden = false; form.hidden = true; msg.textContent = ""; });
    ok.addEventListener("click", function () {
      if (!nm.value.trim()) { msg.textContent = " 社内呼称を入れてください（一覧で案件を見分ける名前です）"; return; }
      ok.disabled = true;
      post("/api/plan/slots/" + encodeURIComponent(x.id) + "/convert", { internal_name: nm.value.trim() })
        .then(function (r) {
          // **期限をその場で出し、消さない**（FR-86・点検 M-7: 4秒で消えていた）。開くかどうかは人が選ぶ
          form.hidden = true;
          while (msg.firstChild) msg.removeChild(msg.firstChild);
          msg.appendChild(txt(" " + r.message + " "));
          msg.appendChild(el("a", { href: "#/projects/" + encodeURIComponent(r.project_id), text: "案件を開く →" }));
        })
        .catch(function (e) { ok.disabled = false; msg.textContent = " できませんでした: " + e.message; });
    });
    w.appendChild(btn); w.appendChild(form); w.appendChild(msg);
    return w;
  }

  function planAddSlot(cur, meta) {
    var box = el("div", { "class": "np-card", id: "np-plan-add" });
    var msg = el("p", { "class": "np-note" });
    box.appendChild(el("h2", { text: "枠を足す" }));
    box.appendChild(el("p", { "class": "np-note",
      text: "発売月だけで作れます。日は決まってから入れます。"
            + "仮の日付を置くと、そこから逆算した期限が動き出します。" }));
    var f = el("form", { "class": "np-form" });
    f.appendChild(el("label", { text: "発売する商品（社内の呼び名）" }));
    f.appendChild(el("input", { name: "product", placeholder: "例 推し色アクスタ" }));
    f.appendChild(el("label", { text: "発売月（YYYY-MM）" }));
    f.appendChild(el("input", { name: "launch_month", required: "required",
                                placeholder: "2026-05" }));
    f.appendChild(el("label", { text: "発売日（決まっていれば）" }));
    f.appendChild(el("input", { name: "launch_date", type: "date" }));
    f.appendChild(el("label", { text: "商品タイプ" }));
    var k = el("select", { name: "product_kind" });
    k.appendChild(el("option", { value: "", text: "（未設定）" }));
    (meta.plan.kinds || []).forEach(function (x) {
      k.appendChild(el("option", { value: x.code, text: x.label }));
    });
    f.appendChild(k);
    f.appendChild(el("label", { text: "開発タイプ（工数ポイントの出どころ）" }));
    var ft = el("select", { name: "flow_type" });
    ft.appendChild(el("option", { value: "", text: "（未設定）" }));
    (meta.flow_types || []).forEach(function (x) {
      ft.appendChild(el("option", { value: x.code,
        text: x.label + (x.effort_point === null ? "（係数 未実測）"
                                                 : "（" + x.effort_point + " 点）") }));
    });
    f.appendChild(ft);
    f.appendChild(el("label", { text: "作成エリア" }));
    f.appendChild(el("input", { name: "area" }));
    f.appendChild(el("label", { text: "担当" }));
    f.appendChild(el("input", { name: "owner" }));
    f.appendChild(el("label", { text: "機会（なぜその月か）" }));
    f.appendChild(el("input", { name: "occasion", placeholder: "母の日 / 卒団 など" }));
    f.appendChild(el("button", { type: "submit", text: "枠を足す" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = { version_id: cur.version.id };
      Array.prototype.forEach.call(f.elements, function (x) {
        if (x.name && x.value) o[x.name] = x.value;
      });
      post("/api/plan/slots", o).then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  // ══════════════════════════════════════════════════════
  // 自動化依頼（F-15 ／ FR-159〜）
  //
  // **このアプリは実装しない。**答えが揃ったら要件として書き出し、
  // 作る人へ渡すところまで。画面にもそう書く。
  // **未回答と「無いという答え」を区別する**（N-10）。語で出す。
  // ══════════════════════════════════════════════════════
  function viewAutomation() {
    loading();
    var q = hashQuery();
    var p = [];
    if (q.get("stage")) p.push("stage=" + encodeURIComponent(q.get("stage")));
    if (q.get("only")) p.push("only=" + encodeURIComponent(q.get("only")));
    api("/api/automation" + (p.length ? "?" + p.join("&") : "")).then(function (d) {
      var b = clear();
      b.appendChild(el("p", { "class": "np-note",
        text: "手でやっている作業のうち、自動化したいものを集める画面です。"
          + "出したあと、8つの質問に答えると要件になります。"
          + "このアプリが実装するわけではありません。要件を書き出して、作る人へ渡します。" }));

      // 後追い（FR-169）。実装済から30日たっても、実装後の手間が記録されていないもの
      if (d.followups && d.followups.length) {
        var fu = el("div", { "class": "np-card" });
        fu.appendChild(el("h2", { text: "後追い待ち（実装済から30日・" + d.followups.length + "件）" }));
        fu.appendChild(el("p", { "class": "np-sub", text: "自動化したのに作業が残っていたら、実装が足りていません。依頼を開いて、実装後の手間を記録してください。" }));
        fu.appendChild(table(["依頼", "実装済にした日", "実装前の手間"], d.followups.map(function (x) {
          return el("tr", null, [el("td", null, [el("a", { href: "#/automation/" + encodeURIComponent(x.id), text: x.title })]),
            el("td", { text: (x.done_at || "").slice(0, 10) }),
            el("td", { "class": "np-num", text: x.hours_per_month === null ? "未計測" : "月 " + x.hours_per_month + "h" })]);
        })));
        b.appendChild(fu);
      }

      // 数の段。**測れていない件数を必ず出す**
      var g = el("div", { "class": "np-grid np-grid-3" });
      function card(label, n, sub, link) {
        var c = el("div", { "class": "np-card" });
        c.appendChild(el("h3", { text: label }));
        c.appendChild(link ? el("a", { "class": "np-big", href: link, text: String(n) })
                           : el("span", { "class": "np-big", text: String(n) }));
        if (sub) c.appendChild(el("p", { "class": "np-sub", text: sub }));
        return c;
      }
      g.appendChild(card("依頼", d.total, "状態別は下の表", "#/automation"));
      g.appendChild(card("標準タスクに無い", d.not_in_template,
        "「やっていない」ではなく、表が現場に追いついていないという意味です",
        "#/automation?only=not_in_template"));
      g.appendChild(d.hours_per_month === null
        ? card("月あたりの時間", "未計測", d.hours_note)
        : card("月あたりの時間", d.hours_per_month + "h", d.hours_note));
      b.appendChild(g);
      if (d.template_note)
        b.appendChild(el("p", { "class": "np-warn", text: d.template_note }));

      // 状態の段の帯。箱を押すとその状態に絞れる。**0 の段も 0 と出す**（2026-10-09 点検 §6 自動化依頼）
      b.appendChild(chartCard("依頼の進み（状態ごとの件数）", steps(d.stages.map(function (s) {
        return { label: s, n: d.by_stage[s] || 0, href: "#/automation?stage=" + encodeURIComponent(s) };
      })), { sub: "箱を押すと、その状態の依頼だけに絞れます。" }));
      b.appendChild(btnRow([navBtn("#/automation", "すべての状態を見る", "sm")]));

      if (!d.rows.length) {
        b.appendChild(el("p", { "class": "np-note", text: "該当する依頼はありません。" }));
      } else {
        b.appendChild(table(["作業", "出した人", "状態", "答え", "標準タスク", "月あたり"],
          d.rows.map(function (r) {
            return el("tr", null, [
              el("td", null, [el("a", { href: "#/automation/" + r.id, text: r.title })]),
              el("td", { text: dash(r.requester) }),
              el("td", { text: r.stage }),
              el("td", null, [fillDots(r.answered, r.required, "答え")]),
              el("td", { text: r.in_template ? "あり" : "無し" }),
              el("td", { "class": "np-num",
                text: r.hours_per_month === null ? "未計測" : r.hours_per_month + "h" })]);
          })));
      }
      b.appendChild(autoAddForm());
    }).catch(fail);
  }

  function autoAddForm() {
    var box = el("div", { "class": "np-card" });
    var msg = el("p", { "class": "np-note" });
    box.appendChild(el("h2", { text: "自動化してほしい作業を出す" }));
    box.appendChild(el("p", { "class": "np-note",
      text: "作業名だけで出して構いません。細かいことは、このあと質問でうかがいます。" }));
    var f = el("form", { "class": "np-form" });
    f.appendChild(el("label", { text: "作業名" }));
    f.appendChild(el("input", { name: "title", required: "required",
      placeholder: "例: スタンプ登録" }));
    f.appendChild(el("label", { text: "いまの困りごと・どうなってほしいか（任意）" }));
    f.appendChild(el("textarea", { name: "raw_request", rows: "3",
      placeholder: "元となる画像を作成したら、あとは各サイズ作って登録もしてほしい" }));
    f.appendChild(el("label", { text: "出した人" }));
    f.appendChild(el("input", { name: "requester" }));
    f.appendChild(el("button", { type: "submit", text: "出す" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      Array.prototype.forEach.call(f.elements, function (x) {
        if (x.name && x.value) o[x.name] = x.value;
      });
      post("/api/automation", o).then(function (r) {
        location.hash = "#/automation/" + r.id;
      }).catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  /** 実装後の手間（FR-169）。前と並べ、手作業が残っていれば「実装が足りていない可能性」と出す */
  function autoAfter(id, d) {
    var a = d.after, c = el("div", { "class": "np-card" });
    c.appendChild(el("h3", { text: "実装後の手間（作業が実際に減ったか）" }));
    c.appendChild(table(["", "月あたり"], [
      el("tr", null, [el("td", { text: "実装前" }), el("td", { "class": "np-num", text: a.before === null ? "未計測" : a.before + " h" })]),
      el("tr", null, [el("td", { text: "実装後" }), el("td", { "class": "np-num", text: a.after === null ? "未計測" : a.after + " h" })]),
      el("tr", null, [el("td", { text: "減った量" }), el("td", { "class": "np-num", text: a.saved === null ? "—" : a.saved + " h" + (a.rate === null ? "" : "（" + a.rate + "%）") })])
    ]));
    if (a.verdict) c.appendChild(el("p", { "class": a.after !== null && a.after > 0 ? "np-warn" : "np-note", text: a.verdict }));
    if (a.checked_at) c.appendChild(el("p", { "class": "np-sub", text: "記録: " + a.checked_at + " " + dash(a.checked_by) + (a.note ? "　" + a.note : "") }));
    var f = el("form", { "class": "np-inline" });
    var mi = el("input", { size: "5", "aria-label": "実装後の1回あたりの分", value: a.after_minutes_each === null ? "" : String(a.after_minutes_each) });
    var ti = el("input", { size: "5", "aria-label": "実装後の月の回数", value: a.after_times_per_month === null ? "" : String(a.after_times_per_month) });
    var ni = el("input", { size: "24", "aria-label": "メモ", placeholder: "残っている手作業など" });
    [txt("1回 "), mi, txt(" 分 × 月 "), ti, txt(" 回 "), ni, el("button", { type: "submit", text: "記録する" })].forEach(function (x) { f.appendChild(x); });
    var st = el("p", { "class": "np-status", role: "status", "aria-live": "polite", text: "手作業が無くなったら 1回 0 分で記録します。" });
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/automation/" + encodeURIComponent(id) + "/after", { minutes_each: mi.value, times_per_month: ti.value, note: ni.value })
        .then(function () { go(); }).catch(function (e) { st.textContent = "記録できませんでした: " + e.message; });
    });
    c.appendChild(f); c.appendChild(st);
    return c;
  }

  function viewAutomationOne(id) {
    loading();
    api("/api/automation/" + encodeURIComponent(id)).then(function (d) {
      var b = clear();
      var r = d.request;
      setTitle("自動化依頼", r.title);
      b.appendChild(el("h2", { text: r.title }));
      b.appendChild(el("p", { "class": "np-sub",
        text: "出した人: " + dash(r.requester) + "（" + dash(r.dept) + "） ／ 状態: "
          + r.stage + " ／ " + d.progress.note }));
      b.appendChild(el("p", { "class": "np-note", text: d.handoff_note }));

      if (r.raw_request) {
        var o = el("div", { "class": "np-card" });
        o.appendChild(el("h3", { text: "元の言葉（書き換えていません）" }));
        o.appendChild(el("div", { "class": "np-raw", text: r.raw_request }));
        b.appendChild(o);
      }
      // 標準タスクに当たるか。**無いことにも意味がある**
      var t = el("p", { "class": d.template ? "np-note" : "np-warn" });
      t.textContent = d.template
        ? "標準タスク「" + d.template.title + "」（" + dash(d.template.flow_label) + "）に当たります。"
        : "標準タスク178行のどれにも当たりません。「やっていない」のではなく、表のほうが現場に追いついていないという意味です。";
      b.appendChild(t);
      // FR-168。標準タスクに無い作業を、ひな形の下書きか案件外の仕事へ。**どちらかは商品開発部の判断**
      if (!d.template && d.promote && d.promote.can) {
        var pc = el("div", { "class": "np-card" });
        pc.appendChild(el("h3", { text: "この作業をどこに入れるか" }));
        pc.appendChild(el("p", { "class": "np-sub", text: "案件ごとに毎回やる作業なら標準タスクのひな形へ（下書きに入り、ひな形の画面で差を見てから使い始めます）。案件にぶら下がらない定常の作業なら案件外の仕事へ。" }));
        var pf = el("form", { "class": "np-inline" });
        var fsel = el("select", { "aria-label": "開発タイプ" });
        d.promote.flows.forEach(function (f) { fsel.appendChild(el("option", { value: f.code, text: f.label })); });
        var rsel = el("select", { "aria-label": "担当の業務ロール" });
        d.promote.roles.forEach(function (x) { rsel.appendChild(el("option", { value: x.code, text: x.label })); });
        var hin = el("input", { size: "5", "aria-label": "標準時間（h）", placeholder: "h（後でも可）" });
        [txt("開発タイプ "), fsel, txt(" 担当 "), rsel, txt(" 標準時間 "), hin, el("button", { type: "submit", text: "ひな形の下書きに入れる" })]
          .forEach(function (x) { pf.appendChild(x); });
        var pmsg = el("p", { "class": "np-status", role: "status", "aria-live": "polite" });
        pf.addEventListener("submit", function (ev) {
          ev.preventDefault();
          post("/api/automation/" + encodeURIComponent(id) + "/promote", { flow: fsel.value, role: rsel.value, hours: hin.value })
            .then(function (res) { pmsg.textContent = "ひな形の下書き（版" + res.version + "）に入れました。"; })
            .catch(function (e) { pmsg.textContent = "入れられませんでした: " + e.message; });
        });
        var wb = el("button", { type: "button", text: "案件外の仕事として記録する" });
        wb.addEventListener("click", function () {
          if (!window.confirm("「" + r.title + "」を案件外の仕事として記録します。よろしいですか")) return;
          post("/api/automation/" + encodeURIComponent(id) + "/promote", { to: "work", role: rsel.value })
            .then(function () { pmsg.textContent = "案件外の仕事として記録しました（タスク → 案件外の仕事）。"; })
            .catch(function (e) { pmsg.textContent = "記録できませんでした: " + e.message; });
        });
        pc.appendChild(pf);
        pc.appendChild(el("p", { "class": "np-btnrow" }, [wb, navBtn("#/settings/templates", "ひな形の画面を開く", "back")]));
        pc.appendChild(pmsg);
        b.appendChild(pc);
      }
      if (r.note) b.appendChild(el("p", { "class": "np-sub", text: r.note }));

      b.appendChild(autoEffort(d));
      b.appendChild(el("h2", { text: "質問（答えが揃うと要件になります）" }));
      d.questions.forEach(function (q) { b.appendChild(autoQ(id, q)); });
      b.appendChild(autoStage(d));
      if (d.request.stage === "実装済") b.appendChild(autoAfter(id, d));
      b.appendChild(autoChatwork(d.request.id));
    }).catch(fail);
  }

  function autoQ(id, q) {
    var box = el("div", { "class": "np-card" });
    var msg = el("p", { "class": "np-sub" });
    box.appendChild(el("h3", { text: q.text + (q.required ? "" : "（任意）") }));
    // **なぜ聞くかを必ず出す。**理由が無いと、答える側が埋めるだけになる
    box.appendChild(el("p", { "class": "np-sub", text: q.why }));
    if (q.example) box.appendChild(el("p", { "class": "np-sub", text: "例: " + q.example }));
    // **未回答と「無いという答え」を語で区別する**（N-10）
    box.appendChild(el("p", { "class": "np-sub", text: "状態: " + q.state
      + (q.answered_by ? "（" + q.answered_by + " " + q.answered_at + "）" : "") }));
    var f = el("form", { "class": "np-form" });
    var ta = el("textarea", { name: "answer", rows: "2" });
    ta.value = q.answer || "";
    f.appendChild(ta);
    f.appendChild(el("button", { type: "submit", text: "答えを保存" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/automation/" + encodeURIComponent(id) + "/answer",
           { q_key: q.key, answer: ta.value })
        .then(function () { go(); })
        .catch(function (e) { msg.textContent = "できませんでした: " + e.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  function autoEffort(d) {
    var box = el("div", { "class": "np-card" });
    var msg = el("p", { "class": "np-note" });
    var r = d.request, e = d.effort;
    box.appendChild(el("h3", { text: "効果の見積り" }));
    if (e.hours_per_month === null) {
      // **未計測と 0 を区別する**（N-10）
      box.appendChild(el("span", { "class": "np-big np-big-unmeasured", text: "未計測" }));
      box.appendChild(el("p", { "class": "np-sub", text: e.why }));
    } else {
      box.appendChild(el("span", { "class": "np-big", text: e.hours_per_month + "h / 月" }));
      box.appendChild(el("p", { "class": "np-sub", text: "年 " + e.per_year + "h" }));
      box.appendChild(el("p", { "class": "np-sub", text: e.note }));
    }
    var f = el("form", { "class": "np-form" });
    f.appendChild(el("label", { text: "1回あたり（分）" }));
    var a = el("input", { name: "minutes_each", inputmode: "decimal" });
    a.value = r.minutes_each === null ? "" : r.minutes_each;
    f.appendChild(a);
    f.appendChild(el("label", { text: "月あたりの回数" }));
    var c = el("input", { name: "times_per_month", inputmode: "decimal" });
    c.value = r.times_per_month === null ? "" : r.times_per_month;
    f.appendChild(c);
    f.appendChild(el("button", { type: "submit", text: "保存" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/automation/" + encodeURIComponent(r.id) + "/effort",
           { minutes_each: a.value, times_per_month: c.value })
        .then(function () { go(); })
        .catch(function (x) { msg.textContent = "できませんでした: " + x.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    return box;
  }

  function autoStage(d) {
    var box = el("div", { "class": "np-card" });
    var msg = el("p", { "class": "np-note" });
    var r = d.request;
    box.appendChild(el("h3", { text: "状態を変える" }));
    box.appendChild(el("p", { "class": "np-note",
      text: "答えが揃う前に「要件確定」から先へは進めません。"
        + "揃わないまま渡すと、作る側が想像で埋めることになります。" }));
    var f = el("form", { "class": "np-form" });
    var sel = el("select", { name: "stage" });
    d.stages.forEach(function (s) {
      var o = el("option", { value: s, text: s });
      if (s === r.stage) o.setAttribute("selected", "selected");
      sel.appendChild(o);
    });
    f.appendChild(sel);
    f.appendChild(el("label", { text: "渡す相手（任意）" }));
    var h = el("input", { name: "handoff_to" });
    h.value = r.handoff_to || "";
    f.appendChild(h);
    f.appendChild(el("button", { type: "submit", text: "変える" }));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      post("/api/automation/" + encodeURIComponent(r.id) + "/stage",
           { stage: sel.value, handoff_to: h.value })
        .then(function () { go(); })
        .catch(function (x) { msg.textContent = "できませんでした: " + x.message; });
    });
    box.appendChild(f); box.appendChild(msg);
    // **アプリの外（生の Markdown）へ出さない。**画面の中に出し、そのまま写せるようにする（2026-10-06 点検）
    var rq = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "要件として書き出す（作る人へ渡す）" });
    var rqBox = el("div", { "class": "np-field" });
    rq.addEventListener("click", function () {
      fetch("/api/automation/" + encodeURIComponent(r.id) + "/requirement", { credentials: "same-origin" })
        .then(function (res) { if (!res.ok) throw new Error("HTTP " + res.status); return res.text(); })
        .then(function (md) {
          rqBox.textContent = "";
          var ta = el("textarea", { rows: "14", readonly: "readonly", "aria-label": "要件（作る人へ渡す文）" });
          ta.value = md;
          var cp = el("button", { type: "button", text: "写す" });
          cp.addEventListener("click", function () {
            ta.select();
            (navigator.clipboard ? navigator.clipboard.writeText(md) : Promise.reject()).then(function () { cp.textContent = "写しました"; })
              .catch(function () { cp.textContent = "選んであります。⌘C / Ctrl+C で写してください"; });
          });
          rqBox.appendChild(ta); rqBox.appendChild(el("p", null, [cp]));
        }).catch(function (e) { rqBox.appendChild(el("p", { "class": "np-err", text: e.message })); });
    });
    box.appendChild(el("p", { "class": "np-btnrow" }, [rq]));
    box.appendChild(rqBox);
    return box;
  }

  // ══════════════════════════════════════════════════════
  // 売上実績（2026-10-01 十文字さん決定）
  // **何が売れているか（構成）を見る画面。**正式な売上は経営管理。
  // 金額は税込（決定）。前年比は丸1か月どうしのときだけ。未計測は「未計測」と書く（0 にしない）
  // ══════════════════════════════════════════════════════
  function pct(v) { return (v === null || v === undefined) ? "—" : v.toFixed(1) + "%"; }
  function yoy(v) { return (v === null || v === undefined) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(1) + "%"; }
  /** 構成比の棒。**1色。**長さだけで見せ、数字を必ず横に添える（色に意味を持たせない） */
  function shareBar(v) {
    var w = el("span", { "class": "np-share" });
    if (v !== null && v !== undefined)
      w.appendChild(el("span", { "class": "np-share-fill", style: "width:" + Math.max(0, Math.min(100, v)) + "%" }));
    return el("span", null, [w, " " + pct(v)]);
  }

  /** 自社側70点（FR-138）。**基準は商品開発部が決める。**4軸がそろうまで合計は出さない */
  function selfCell(t, axes, canScore, prop) {
    var td = el("td"), ss = t.self || {};
    td.appendChild(txt(axes.map(function (a) { return a.label + " " + (ss[a.key] === null || ss[a.key] === undefined ? "未" : ss[a.key]); }).join("・")));
    if (prop) td.appendChild(aiSelfProposal(prop, canScore));
    if (!canScore) return td;
    var bt = el("button", { type: "button", text: "点を付ける" });
    bt.addEventListener("click", function () {
      var f = el("form", { "class": "np-inline" });
      axes.forEach(function (a) {
        var i = el("input", { name: a.key, size: "3", "aria-label": a.label + "（0〜" + a.max + "）" });
        if (ss[a.key] !== null && ss[a.key] !== undefined) i.value = ss[a.key];
        f.appendChild(txt(" " + a.label + "（〜" + a.max + "） ")); f.appendChild(i);
      });
      f.appendChild(txt(" ")); f.appendChild(el("button", { type: "submit", text: "保存" }));
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var o = { theme_id: t.theme_id };
        axes.forEach(function (a) { o[a.key] = f.elements[a.key].value; });
        post("/api/fctr/self", o).then(function () { go(); }).catch(function (e) { f.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
      });
      td.appendChild(f); bt.setAttribute("disabled", "disabled");
    });
    td.appendChild(txt(" ")); td.appendChild(bt);
    return td;
  }

  /** 自社側70点の AI 案（FR-200）。**案は点ではない。**「採る」（直してもよい）を押したときだけ点になる */
  function aiSelfProposal(p, canScore) {
    var box = el("div", { "class": "np-aiprop" });
    box.appendChild(el("p", null, [tag("AI の案", "info"), txt(" " + p.axes_view.map(function (a) {
      return a.label + " " + (a.value === null || a.value === undefined ? "—" : a.value) + "／" + a.max; }).join("・"))]));
    var why = el("details");
    why.appendChild(el("summary", { text: "根拠と未確認（" + dash(p.model) + "・" + dash(p.created_at) + "）" }));
    why.appendChild(el("ul", null, p.axes_view.filter(function (a) { return a.reason; }).map(function (a) {
      return el("li", { text: a.label + ": " + a.reason }); })));
    if (p.unverified.length) why.appendChild(el("p", { "class": "np-sub", text: "未確認: " + p.unverified.join("／") }));
    box.appendChild(why);
    if (!canScore) return box;
    var f = el("form", { "class": "np-inline" });
    p.axes_view.forEach(function (a) {
      var i = el("input", { name: a.key, size: "3", inputmode: "decimal", "aria-label": a.label + "（0〜" + a.max + "）" });
      if (a.value !== null && a.value !== undefined) i.value = a.value;
      f.appendChild(txt(" " + a.label + " ")); f.appendChild(i);
    });
    var st = el("span", { "class": "np-sub", role: "status" });
    var rj = el("button", { type: "button", text: "見送る" });
    f.appendChild(txt(" ")); f.appendChild(el("button", { type: "submit", text: "この点で採る" })); f.appendChild(txt(" ")); f.appendChild(rj); f.appendChild(st);
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = {};
      p.axes_view.forEach(function (a) { o[a.key] = f.elements[a.key].value; });
      post("/api/fctr/ai-self/" + p.id + "/adopt", o).then(function () { go(); }).catch(function (e) { st.textContent = " できませんでした: " + e.message; });
    });
    rj.addEventListener("click", function () {
      post("/api/fctr/ai-self/" + p.id + "/reject", {}).then(function () { go(); }).catch(function (e) { st.textContent = " できませんでした: " + e.message; });
    });
    box.appendChild(f);
    return box;
  }

  /** トレンドの上の「AI に自社側の点の案を出させる」。走らせたら終わるまで様子を見て、終わったら描き直す */
  function aiSelfRunCard(ai) {
    return aiRunCard(ai, { title: "自社側70点の AI 案", endpoint: "/api/fctr/ai-self", what: "自社側の点が無いテーマ",
      desc: "AI が、同社の作れるもの（開発タイプ・商品タイプ）とテーマの情報から、4軸の点の案を根拠つきで出します。点にするかは、各テーマの「この点で採る」（直してもよい）か「見送る」で人が決めます。基準を決めるのは商品開発部です。"
        + (ai.pending ? " いま採るか決めていない案: " + ai.pending + " 件。" : "") });
  }

  /** 繰り返しの仕事の自動化の AI 案（FR-201）。**案は依頼ではない。**「自動化依頼にする」で下書きができる（送らない） */
  function routineAiProp(p, canEdit) {
    if (!p) return null;
    var box = el("div", { "class": "np-aiprop" });
    box.appendChild(el("p", null, [tag("AI の案", "info"), txt(" 自動化: " + p.verdict + "・効果: " + p.impact
      + (p.state !== "提案" ? "（" + p.state + "）" : ""))]));
    box.appendChild(el("p", { "class": "np-sub", text: "どうやって: " + p.how }));
    if (p.keep_human) box.appendChild(el("p", { "class": "np-sub", text: "人が残すところ: " + p.keep_human }));
    var why = el("details");
    why.appendChild(el("summary", { text: "効果の理由と未確認（" + dash(p.model) + "・" + dash(p.created_at) + "）" }));
    if (p.reason) why.appendChild(el("p", { "class": "np-sub", text: p.reason }));
    if (p.unverified.length) why.appendChild(el("p", { "class": "np-sub", text: "未確認: " + p.unverified.join("／") }));
    box.appendChild(why);
    if (p.state === "依頼にした" && p.request_id) box.appendChild(btnRow([navBtn("#/automation/" + encodeURIComponent(p.request_id), "自動化依頼を開く", "sm")]));
    if (p.state !== "提案" || !canEdit) return box;
    var st = el("span", { "class": "np-sub", role: "status" });
    var rq = el("button", { type: "button", text: "自動化依頼にする" }), rj = el("button", { type: "button", text: "見送る" });
    rq.addEventListener("click", function () {
      post("/api/routines/ai/" + p.id + "/request", {}).then(function (r) { location.hash = "#/automation/" + encodeURIComponent(r.request_id); })
        .catch(function (e) { st.textContent = " できませんでした: " + e.message; });
    });
    rj.addEventListener("click", function () {
      post("/api/routines/ai/" + p.id + "/reject", {}).then(function () { go(); }).catch(function (e) { st.textContent = " できませんでした: " + e.message; });
    });
    box.appendChild(el("p", null, [rq, txt(" "), rj, st]));
    return box;
  }

  /** 「AI に案を出させる」の箱（FR-200・201 で共通）。o = {title, desc, endpoint, what} */
  function aiRunCard(ai, o) {
    var c = el("div", { "class": "np-how" });
    c.appendChild(el("h3", { text: o.title }));
    c.appendChild(el("p", { "class": "np-sub", text: o.desc }));
    if (ai.last_run) c.appendChild(el("p", { "class": "np-sub", text: "前の回: " + ai.last_run.stage + "（" + dash(ai.last_run.requested_at) + "・案 " + (ai.last_run.n_ok || 0) + " 件"
      + (ai.last_run.error ? "・" + ai.last_run.error : "") + "）" }));
    if (!ai.can_run) return c;
    if (!ai.enabled) { c.appendChild(el("p", { "class": "np-warn", text: ai.reason })); return c; }
    var bt = el("button", { type: "button", "class": "np-btn", text: "AI に案を出させる（" + o.what + " " + ai.candidates + " 件）" });
    var st = el("p", { "class": "np-sub", role: "status" });
    if (!ai.candidates) bt.setAttribute("disabled", "disabled");
    bt.addEventListener("click", function () {
      bt.setAttribute("disabled", "disabled");
      post(o.endpoint, {}).then(function (r) {
        if (!r.started) { st.textContent = r.reason; bt.removeAttribute("disabled"); return; }
        st.textContent = r.n + " 件の案を出しています（1〜2分かかります）。";
        var tries = 0;
        (function poll() {
          api("/api/ai/score-runs/" + r.run_id).then(function (x) {
            if (x.stage === "待ち" || x.stage === "実行中") { if (++tries < 60) return setTimeout(poll, 3000); st.textContent = "まだ終わりません。少したってから開き直してください。"; return; }
            go();
          }).catch(function (e) { st.textContent = e.message; });
        })();
      }).catch(function (e) { st.textContent = "できませんでした: " + e.message; bt.removeAttribute("disabled"); });
    });
    c.appendChild(btnRow([bt])); c.appendChild(st);
    return c;
  }

  /** 月次レポート（FR-116）。**Markdown を安全に描く**（textContent だけ。HTML を混ぜない） */
  function mdRender(md) {
    var box = el("div", { "class": "np-report" }), tbl = null, ul = null, sub = null;
    function flush() { tbl = null; ul = null; sub = null; }
    // 太字 `**…**` だけを読む（2026-10-18: 操作マニュアルで「**」がそのまま出ていた）。中身は textContent のまま
    function rich(tag, text, attrs) {
      var n = el(tag, attrs || null);
      String(text).split(/\*\*(.+?)\*\*/).forEach(function (part, i) {
        if (part) n.appendChild(i % 2 ? el("strong", { text: part }) : txt(part));
      });
      return n;
    }
    md.split("\n").forEach(function (ln) {
      if (/^\|/.test(ln)) {
        if (/^\|[-| ]+\|$/.test(ln)) return;                 // 区切り行
        var cells = ln.replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); });
        if (!tbl) { tbl = el("table", { "class": "np" }); box.appendChild(tbl);
          var tr0 = el("tr"); cells.forEach(function (c) { tr0.appendChild(el("th", { text: c })); }); tbl.appendChild(el("thead", null, [tr0])); return; }
        // 円・%・件・本・h で終わるセルは右寄せ（数字の列をそろえる・点検 §6 月次レポート）
        var tr = el("tr"); cells.forEach(function (c) { tr.appendChild(rich("td", c, { "class": /^[+−±\-]?[\d,.]+\s*(円|%|件|本|h|か月)?$|^—$/.test(c.trim()) ? "np-num" : null })); }); tbl.appendChild(tr); return;
      }
      if (/^- /.test(ln)) { if (!ul) { ul = el("ul"); box.appendChild(ul); } sub = null; ul.appendChild(rich("li", ln.slice(2))); return; }
      // 字下げした「  - 」は、直前の項目の下の箇条書き（2026-10-18: 段落になっていた）
      if (/^\s+- /.test(ln) && ul && ul.lastChild) {
        if (!sub) { sub = el("ul"); ul.lastChild.appendChild(sub); }
        sub.appendChild(rich("li", ln.replace(/^\s+- /, ""))); return;
      }
      flush();
      if (/^### /.test(ln)) box.appendChild(el("h4", { text: ln.slice(4) }));
      else if (/^## /.test(ln)) box.appendChild(el("h3", { text: ln.slice(3) }));
      else if (/^# /.test(ln)) box.appendChild(el("h2", { text: ln.slice(2) }));
      else if (ln.trim()) box.appendChild(rich("p", ln));
    });
    return box;
  }

  function viewReports() {
    loading();
    var q = hashQuery();
    api("/api/reports").then(function (d) {
      var b = clear();
      setTitle("月次レポート");
      b.appendChild(btnRow([navBtn("#/", "← ダッシュボードへ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-note", text: "毎月2日 10:00 に前の月の分を作ります（売上・商品ABC・新商品・開発の進み・年間プラン・トレンド）。事実の数字だけで、AI の文章は入れていません。送りはしません。" }));
      // 同じ数字をグラフで見られる画面（レポートの表を読み取ってグラフにはしない・点検 §4）
      b.appendChild(btnRow([navBtn("#/sales", "売上実績（グラフ）", "sm"), navBtn("#/abc", "商品ABC（グラフ）", "sm"),
        navBtn("#/plan", "年間プラン（グラフ）", "sm"), navBtn("#/trends", "トレンド", "sm")]));
      var nav = el("div", { "class": "np-filters" });
      var month = q.get("month") || (d.rows[0] && d.rows[0].month) || d.default;
      d.rows.forEach(function (r) {
        nav.appendChild(el("a", { href: "#/reports?month=" + r.month, text: r.month + (r.problems ? "（一部作れず）" : ""), "aria-current": r.month === month ? "true" : null }));
      });
      var bt = el("button", { type: "button", text: month + " を作り直す" });
      bt.addEventListener("click", function () {
        bt.setAttribute("disabled", "disabled");
        post("/api/reports/" + month + "/build", {}).then(function () { go(); }).catch(function (e) { alert(e.message); });
      });
      nav.appendChild(bt);
      b.appendChild(nav);
      var card = el("div");
      b.appendChild(card);
      api("/api/reports/" + encodeURIComponent(month)).then(function (r) {
        card.appendChild(el("p", { "class": "np-sub", text: "作成 " + r.generated_at + "（" + r.generated_by + "）。金額は税込の商品代（取消・返金を除く）。会社の正式な売上（税抜・請求金額）とは一致しません。" }));
        if (r.data) reportVisual(card, r.data);
        else card.appendChild(el("p", { "class": "np-warn", text: "このレポートは図にするデータを持っていない古い形です。上の「作り直す」を押すと図で見られます（作り直した時点の数字になります）。" }));
        var det = el("details", { "class": "np-more np-card" });
        det.appendChild(el("summary", { text: "文章で見る（元のレポート）" }));
        det.appendChild(mdRender(r.body_md));
        if (!r.data) det.setAttribute("open", "open");
        card.appendChild(det);
      }).catch(function (e) { card.appendChild(el("p", { "class": "np-note", text: e.message + "。上の「作り直す」で作れます。" })); });
    }).catch(fail);
  }

  /** 月次レポートを図で（2026-11-09 十文字さん「テキストが多く視覚的に見にくい」・ADR-134）。
   *  数字はレポートを作ったときに保存したデータ（report.build_all）だけを使う。表を読み取って図にはしない */
  function reportVisual(root, D) {
    function yoyTag(p) {
      if (p === null || p === undefined) return null;
      return { word: (p > 0 ? "+" : p < 0 ? "−" : "±") + Math.abs(p) + "%", tone: p >= 0 ? "ok" : "alert" };
    }
    function sec(title, sub) {
      var c = el("section", { "class": "np-card np-report-sec" });
      c.appendChild(el("h2", { text: title }));
      if (sub) c.appendChild(el("p", { "class": "np-sub", text: sub }));
      root.appendChild(c);
      return c;
    }
    var S = D.sales || {}, N = D.newprod || {}, V = D.dev || {}, P = D.plan || {}, T = D.trends || {};
    // 店の商品名は【】や［］の飾りが長い。図では外して短くする（全文は「文章で見る」にある）
    function shortName(s) {
      var t = String(s || "").replace(/【[^】]*】|\[[^\]]*\]|［[^］]*］|＜[^＞]*＞/g, " ").replace(/\s+/g, " ").trim();
      return t.length > 22 ? t.slice(0, 22) + "…" : (t || String(s || "").slice(0, 22));
    }
    // ── 要点 ──
    var tt = S.total || {};
    var tg = yoyTag(tt.yoy);
    root.appendChild(kpiRow([
      kpi(D.month + " の売上（3店）", isNum(tt.cur) ? fmtShort(tt.cur, "円") : null, tt.prev ? "前年同月 " + fmtShort(tt.prev, "円") : "前年同月 —", "#/sales", isNum(tt.cur) ? null : "未計測",
        { tag: tg ? tg.word : null, tone: tg ? (tg.tone === "ok" ? "ok" : "alert") : null }),
      kpi("新商品（発売1年以内）", isNum(N.count) ? String(N.count) : null, N.weekly ? "週次の売上 " + fmtShort(N.weekly.sales, "円") : null, "#/sales", isNum(N.count) ? null : "未計測", { unit: "本" }),
      kpi("60日以内の発売", V.upcoming ? String(V.upcoming.length) : null, V.as_of ? V.as_of + " 時点" : null, "#/projects", V.upcoming ? null : "未計測", { unit: "件" }),
      kpi("期限切れのタスク", isNum(V.overdue) ? String(V.overdue) : null, V.as_of ? V.as_of + " 時点" : null, "#/tasks?when=overdue", isNum(V.overdue) ? null : "未計測",
        { unit: "件", tone: V.overdue > 0 ? "alert" : null })]));

    // ── 1. 売上 ──
    var s1 = sec("1. 売上（3店・売上フィード）", "Amazon（会社出荷・FBA）は売上フィードに入っていないため、ここには出ません。");
    var g1 = el("div", { "class": "np-report-grid" });
    if ((S.trend || []).length) g1.appendChild(chartCard("3店の合計の推移（12か月）", lines([
      { name: "今年", mark: "●", points: S.trend.map(function (x) { return { x: x.month, y: x.cur }; }) },
      { name: "前年", mark: "▲", dash: true, points: S.trend.map(function (x) { return { x: x.month, y: x.prev }; }) }],
      { unit: "円", title: "3店の合計の売上", desc: "今年と前年同月" }), {
      legend: [{ mark: "●", label: "今年（実線）" }, { mark: "▲", label: "前年同月（破線）" }],
      note: "前年の売上フィードが無い月は線を引いていません。",
      headers: ["月", "今年", "前年同月"], rows: S.trend.map(function (x) { return [x.month, yen(x.cur), yen(x.prev, "—")]; }) }));
    if ((S.sites || []).length) g1.appendChild(chartCard(D.month + " の店ごとの売上", hbars(S.sites.map(function (x) {
      return { label: x.label, value: x.cur, valueText: fmtShort(x.cur, "円"), tag: yoyTag(x.yoy) };
    }), { unit: "円" }), { sub: "右の札は前年同月比",
      headers: ["店", "今月", "前年同月", "前年比"], rows: S.sites.map(function (x) {
        return [x.label, yen(x.cur), yen(x.prev, "—"), x.yoy === null ? "—" : (x.yoy > 0 ? "+" : "") + x.yoy + "%"]; }) }));
    s1.appendChild(g1);

    // ── 2. 商品ABC ──
    var s2 = sec("2. 商品ABC（前年同月と比較）", "A＝売上の上位7割を作る商品、B＝次の2割、C＝残り1割。");
    var g2 = el("div", { "class": "np-report-grid" });
    (D.abc || []).forEach(function (a) {
      var box = el("div", { "class": "np-report-sub" });
      box.appendChild(el("h3", { text: a.label + (a.error ? "" : "（" + a.count + " 商品・" + fmtShort(a.total, "円") + "）") }));
      if (a.error) { box.appendChild(el("p", { "class": "np-warn", text: "作れませんでした: " + a.error })); g2.appendChild(box); return; }
      // A・B・C の構成（売上の割合と商品数）
      var stack = el("div", { "class": "np-stack", role: "img", "aria-label": "A・B・C の売上の割合" });
      "ABC".split("").forEach(function (k) {
        var c = a.classes[k] || {};
        var seg = el("div", { "class": "np-stack-seg np-stack-" + k, title: k + " " + c.share + "%・" + c.count + " 商品" });
        seg.style.width = Math.max(0, c.share || 0) + "%";
        seg.appendChild(txt(k + " " + (c.share || 0) + "%"));
        stack.appendChild(seg);
      });
      box.appendChild(stack);
      box.appendChild(el("p", { "class": "np-sub", text: "商品数: " + "ABC".split("").map(function (k) { return k + " " + ((a.classes[k] || {}).count || 0); }).join("・") }));
      if ((a.top || []).length) box.appendChild(chartCard("A の上位5", hbars(a.top.map(function (x) {
        return { label: shortName(x.name || x.key), value: x.revenue, valueText: fmtShort(x.revenue, "円") };
      }), { unit: "円" })));
      if (a.changes) {
        var ch = a.changes;
        box.appendChild(el("div", { "class": "np-chips" }, ["増加", "新規", "減少", "消滅"].map(function (k) {
          var c = ch[k] || {};
          return el("span", { "class": "np-chip", "data-tone": (k === "増加" || k === "新規") ? "ok" : "alert" },
            [el("b", { text: k }), txt(" " + (c.count || 0) + " 商品・" + (c.diff > 0 ? "+" : "") + fmtShort(c.diff || 0, "円"))]);
        })));
        ["増加", "減少"].forEach(function (k) {
          var xs = (a.movers || {})[k] || [];
          if (xs.length) box.appendChild(chartCard(k + "の大きい3（前年同月との差）", hbars(xs.map(function (x) {
            return { label: shortName(x.name), value: Math.abs(x.diff), alt: k === "減少",
              valueText: (x.diff > 0 ? "+" : "−") + fmtShort(Math.abs(x.diff), "円") };
          }), { unit: "円" })));
        });
      } else if (a.why) box.appendChild(el("p", { "class": "np-sub", text: a.why }));
      g2.appendChild(box);
    });
    s2.appendChild(g2);

    // ── 3. 新商品 ──
    var s3 = sec("3. 新商品（NEW PRODUCT から出した商品）");
    var g3 = el("div", { "class": "np-report-grid" });
    if (N.by_flow && Object.keys(N.by_flow).length) g3.appendChild(chartCard("発売1年以内の本数（開発タイプ別）", hbars(Object.keys(N.by_flow).map(function (k) {
      return { label: k, value: N.by_flow[k] };
    }), { unit: "本" })));
    if (N.weekly) g3.appendChild(chartCard("新商品の売上（週次レポート " + N.weekly.period_from + "〜" + N.weekly.period_to + "）", hbars(N.weekly.top.map(function (x) {
      var rate = x.target ? Math.round(x.sales / x.target * 100) : null;
      return { label: x.label, value: x.sales, valueText: fmtShort(x.sales, "円"), note: x.target ? "目標 " + fmtShort(x.target, "円") : "",
        tag: rate === null ? null : { word: rate + "%", tone: rate >= 100 ? "ok" : "alert" } };
    }), { unit: "円" }), { sub: "期間の合計 " + yen(N.weekly.sales) + "／期間目標 " + yen(N.weekly.target) + "（上位8商品）。札は期間目標に対する達成率" }));
    if (!g3.children.length) g3.appendChild(el("p", { "class": "np-note", text: "まだ数えられる新商品がありません。" }));
    s3.appendChild(g3);

    // ── 4. 開発の進み ──
    var s4 = sec("4. 開発の進み", V.as_of ? V.as_of + " 時点（レポートを作った日）" : null);
    var g4 = el("div", { "class": "np-report-grid" });
    if ((V.stages || []).length) g4.appendChild(chartCard("ステージ別の案件", hbars(V.stages.map(function (x) {
      return { label: x.stage, value: x.n, href: "#/projects?stage=" + encodeURIComponent(x.stage) };
    }), { unit: "件" })));
    var up = el("div", { "class": "np-report-sub" });
    up.appendChild(el("h3", { text: "60日以内に発売予定" }));
    if ((V.upcoming || []).length) {
      var ol = el("ol", { "class": "np-timeline" });
      V.upcoming.forEach(function (x) {
        ol.appendChild(el("li", null, [el("span", { "class": "np-timeline-date", text: x.date }), el("a", { href: "#/projects/" + encodeURIComponent(x.id), text: x.name })]));
      });
      up.appendChild(ol);
    } else up.appendChild(el("p", { "class": "np-note", text: "なし" }));
    up.appendChild(el("p", { "class": "np-sub", text: "この月の関門の判定: " + ((V.gates || []).length ? V.gates.map(function (g) { return g.gate + " " + g.result + " " + g.n; }).join("・") : "なし")
      + "　／　発売後チェックの未処理: " + (V.post_launch || "—") }));
    g4.appendChild(up);
    s4.appendChild(g4);

    // ── 5. 年間プラン ──
    var s5 = sec("5. 年間プラン");
    var c5 = P.consumption || {};
    if (isNum(c5.slots) && c5.slots > 0) {
      s5.appendChild(chartCard((c5.month || "") + " の枠の消化（案件にした枠）", meter(c5.converted, c5.slots, { label: "枠の消化", valueText: c5.value, unit: "本" }),
        { lead: (c5.value || "") + "（" + (c5.state || "") + "）", note: c5.why || "この月の枠はすべて案件になっています。" }));
    } else s5.appendChild(el("p", { "class": "np-note", text: "枠の消化: " + (c5.value || c5.state || "—") + (c5.why ? "。" + c5.why : "") }));
    if ((P.versions || []).length) s5.appendChild(el("p", { "class": "np-sub", text: "版: " + P.versions.map(function (v) { return v.fiscal_year + "年度 " + v.label + "（" + v.state + "）"; }).join("・") }));

    // ── 6. トレンド ──
    var s6 = sec("6. トレンド上位（FCTR・" + (T.week || "—") + "）", T.why || null);
    var g6 = el("div", { "class": "np-report-grid" });
    (T.segments || []).forEach(function (sg) {
      if (!sg.themes.length) return;
      g6.appendChild(chartCard(sg.name, hbars(sg.themes.map(function (t) { return { label: t.label, value: t.score }; }), { unit: "点" })));
    });
    if (!g6.children.length) g6.appendChild(el("p", { "class": "np-note", text: "トレンドのデータがありません。" }));
    s6.appendChild(g6);

    if ((D.problems || []).length) root.appendChild(el("p", { "class": "np-warn", text: "作れなかった節: " + D.problems.join("・") }));
  }

  /** 機会カレンダー（F-2・FR-78〜81）。**発売の目安はイベントの2か月前。**枠は人が押して作る */
  function viewOpportunities() {
    loading();
    api("/api/opportunities").then(function (d) {
      var b = clear();
      setTitle("機会カレンダー");
      b.appendChild(btnRow([navBtn("#/plan", "← プランへ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-note", text: "発売の目安は、イベントの " + d.lead_months + " か月前です。「枠にする」で、策定中の年間プラン"
        + (d.version ? "（" + d.version.fiscal_year + "年度）" : "") + "にその月の枠を足します（自動では足しません）。日付は元表の書き方のままです。" }));
      if (!d.version) b.appendChild(el("p", { "class": "np-warn", text: "策定中の年間プランがありません。枠を足すには、プランの画面で版を作ってください。" }));
      function slotBtn(x, cell) {
        if (x.in_plan) { cell.appendChild(txt("枠あり")); return; }
        if (!d.version) { cell.appendChild(txt("—")); return; }
        var bt = el("button", { type: "button", text: "枠にする" });
        bt.addEventListener("click", function () {
          post("/api/opportunities/slot", { theme_id: x.id }).then(function () { go(); })
            .catch(function (e) { cell.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        });
        cell.appendChild(bt);
      }

      // 今週のトレンド（FR-81）
      var tc = el("div", { "class": "np-card" });
      tc.appendChild(el("h2", { text: "今週のトレンド上位（FCTR・" + dash(d.trends.week) + "）" }));
      if (d.trends.why) tc.appendChild(el("p", { "class": "np-warn", text: d.trends.why }));
      d.trends.segments.forEach(function (sg) {
        tc.appendChild(el("p", null, [el("strong", { text: sg.name + "：" }),
          txt(sg.top.map(function (t) { return t.label + "（" + t.decayed + "）"; }).join("、") || "なし")]));
      });
      tc.appendChild(btnRow([navBtn("#/trends", "トレンドの一覧を開く・アイデアにする")]));
      b.appendChild(tc);

      // 年間イベント（FR-78・FR-80）
      var ac = el("div", { "class": "np-card" });
      ac.appendChild(el("h2", { text: "年間イベント（" + d.annual.length + "件）" }));
      // 発売の目安の月ごとに並べる（2026-10-09 点検 §6 機会カレンダー）。★は販売可能性が高い
      var lmBy = {};
      d.annual.forEach(function (x) { if (x.launch_month) (lmBy[x.launch_month] = lmBy[x.launch_month] || []).push(x); });
      var lms = Object.keys(lmBy).sort().slice(0, 12);
      if (lms.length) {
        var grid = el("div", { "class": "np-mgrid" });
        lms.forEach(function (m) {
          grid.appendChild(el("div", { "class": "np-mcell" }, [
            el("div", { "class": "np-mcell-h", text: m.slice(0, 4) + "年" + (+m.slice(5, 7)) + "月に発売（" + lmBy[m].length + "）" }),
            el("ul", null, lmBy[m].map(function (x) { return el("li", { text: (x.sellable ? "★" : "") + x.label + (x.event_month ? "（" + (+x.event_month.slice(5, 7)) + "月）" : "") }); }))]));
        });
        ac.appendChild(chartCard("発売の目安の月ごとのイベント（イベントの2か月前）", grid, { sub: "★は販売可能性が高いイベント。括弧はイベントの月です。" }));
      }
      // 点（ライフイベントと同じ軸・FR-176）。点の無いものは「未設定」で、0 として並べない
      var scoredA = d.annual.filter(function (x) { return isNum(x.total); }).sort(function (a, b) { return b.total - a.total; });
      if (scoredA.length) {
        ac.appendChild(chartCard("点数のある年間イベント（総合点・上位" + Math.min(10, scoredA.length) + "）", hbars(scoredA.slice(0, 10).map(function (x) {
          return { label: x.label + (x.month ? "（" + x.month + "月）" : ""), value: x.total, valueText: x.total + " 点" };
        }), { max: 40, label: "年間イベントの総合点" }), { sub: "満点40（購買意欲×2 ＋ 写真親和性 ＋ 発生頻度×2）。点のある " + scoredA.length + " 件だけです。未設定の " + (d.annual.length - scoredA.length) + " 件は並べていません。" }));
      } else {
        ac.appendChild(el("p", { "class": "np-note", text: "年間イベントの点はまだ1件も入っていません（設定の「年間イベント・ライフイベント」で、ライフイベントと同じ軸で入れられます）。" }));
      }
      var adet = el("details", { "class": "np-more" });
      adet.appendChild(el("summary", { text: "年間イベントの表を開く（枠を足すボタンはこちら）" }));
      ac.appendChild(adet);
      adet.appendChild(table(["月", "日", "イベント", "総合", "優先", "販売可能性が高い", "次の回", "発売の目安", "年間プラン"], d.annual.map(function (x) {
        var c = el("td"); slotBtn(x, c);
        return el("tr", null, [el("td", { "class": "np-num", text: x.month ? x.month + "月" : "—" }), el("td", { text: dash(x.day) }),
          el("td", { text: x.label }), el("td", { "class": "np-num", text: isNum(x.total) ? String(x.total) : "未設定" }),
          el("td", { "class": "np-num", text: dash(x.priority) }), el("td", { text: x.sellable ? "印あり" : "" }),
          el("td", { text: dash(x.event_month) }), el("td", { text: dash(x.launch_month) }), c]);
      })));
      b.appendChild(ac);

      // ライフイベント（FR-79）
      var lc = el("div", { "class": "np-card" });
      lc.appendChild(el("h2", { text: "ライフイベント（" + d.life.length + "件）" }));
      lc.appendChild(el("p", { "class": "np-sub", text: "総合＝購買意欲×2＋写真親和性＋発生頻度×2（満点40）。月が決まっていないので、枠はプランの画面で発売月を決めて作ってください。" }));
      var top = d.life.filter(function (x) { return x.total !== null && x.total !== undefined; })
        .sort(function (a, c) { return c.total - a.total; }).slice(0, 10);
      lc.appendChild(chartCard("総合点の上位10（満点40）", hbars(top.map(function (x) {
        return { label: x.label, value: x.total, valueText: x.total + " / 40", note: x.product_gap ? "商品が作れていない" : null };
      }), { max: 40 }), { sub: "採点していないライフイベントは、この棒には出していません（表にはあります）。" }));
      var ldet = el("details", { "class": "np-more" });
      ldet.appendChild(el("summary", { text: "ライフイベントの表を開く（全 " + d.life.length + " 件）" }));
      lc.appendChild(ldet);
      ldet.appendChild(table(["ライフイベント", "総合", "購買意欲", "写真親和性", "発生頻度", "優先", "商品が作れていない", "商品例", "年間プラン"], d.life.map(function (x) {
        return el("tr", null, [el("td", { text: x.label }), el("td", { "class": "np-num", text: dash(x.total) }),
          el("td", { "class": "np-num", text: dash(x.gift_intent) }), el("td", { "class": "np-num", text: dash(x.photo_fit) }),
          el("td", { "class": "np-num", text: dash(x.frequency) }), el("td", { "class": "np-num", text: dash(x.priority) }),
          el("td", { text: x.product_gap ? "印あり" : "" }), el("td", { text: dash(x.product_ideas) }),
          el("td", { text: x.in_plan ? "枠あり" : "—" })]);
      })));
      b.appendChild(lc);
    }).catch(fail);
  }

  /** FCTR の週次トレンド（FR-135〜137）。**市場性（30点）だけ**を Auto GROWTH から受け取る。
   *  時限スコアなので恒久の採点とは足さない。**減衰は上流がかけ済み**（こちらでは下げない・ADR-055）。 */
  function viewTrends() {
    loading();
    api("/api/fctr").then(function (d) {
      var b = clear();
      setTitle("トレンド（FCTR）", d.latest_week ? "／ " + d.latest_week : "");
      b.appendChild(btnRow([navBtn("#/ideas", "← アイデアへ戻る", "back"), navBtn("#/settings", "見せ方を変える（設定）", "back")]));
      if (d.why) b.appendChild(el("p", { "class": "np-warn", text: d.why }));
      var m = d.meta || {};
      // 説明は1行だけ。詳しい中身はたたむ（2026-10-06 点検「表の前が長い・内部の言葉が出ている」）
      b.appendChild(el("p", { "class": "np-note", text: d.latest_week + " の需要テーマです（市場性・30点満点）。客層ごとに上位 " + d.top_n + " つに印。気になるテーマは「アイデアにする」で起票できます。" }));
      if (d.stale) b.appendChild(el("p", { "class": "np-warn", text: d.stale }));
      var more = el("details", { "class": "np-more" });
      more.appendChild(el("summary", { text: "点の出し方と出どころ" }));
      more.appendChild(el("p", { "class": "np-sub", text: "Auto GROWTH が毎週月曜に出します。今週観測されなかったテーマは、最後に観測した週から半減期8週で下げた点で届きます（こちらでは重ねて下げていません）。一過性の高得点を恒久の採点と混ぜないため、アイデアの点とは足しません。" }));
      if (m.sources_ok) more.appendChild(el("p", { "class": "np-sub", text: "今週使えた出どころ: " + (m.sources_ok.join("、") || "なし")
        + (m.sources_disabled && m.sources_disabled.length ? "／止めている出どころ: " + m.sources_disabled.length + " 種" : "") }));
      b.appendChild(more);
      if (d.ai) b.appendChild(aiSelfRunCard(d.ai));
      if (!d.segments.length) { b.appendChild(el("p", { "class": "np-note", text: "表示できるテーマがありません。" })); return; }
      d.segments.forEach(function (sg) {
        var c = el("div", { "class": "np-card" });
        c.appendChild(el("h2", { text: sg.name }));
        // 市場性を30点の物差しで（2026-10-09 点検 §6 トレンド）。上限が30より小さいのは「方向」などが未計測のため。黙って縮めない
        c.appendChild(hbars(sg.themes.map(function (t) {
          var gap = t.score_max !== null && t.score_max !== undefined ? Math.max(0, 30 - t.score_max) : null;
          return { label: (t.top ? "★" : "") + t.label, value: t.decayed,
            valueText: t.decayed + " / 30" + (gap ? "（うち " + gap + " 点は未計測）" : "") };
        }), { max: 30, label: sg.name + " の市場性" }));
        c.appendChild(el("p", { "class": "np-sub", text: "★は上位 " + d.top_n + "。物差しは30点（強さ12・継続10・方向5・季節性3）。" }));
        c.appendChild(table(["", "テーマ", "", "市場性（点／上限）", "連続", "根拠", "自社側70点", "合計100"], sg.themes.map(function (t) {
          var act = el("td");
          if (t.idea_id) act.appendChild(el("a", { href: "#/ideas/" + encodeURIComponent(t.idea_id), text: "アイデア " + t.idea_id }));
          else {
            var bt = el("button", { type: "button", "class": "np-btn np-btn-sm", text: "アイデアにする" });
            bt.addEventListener("click", function () {
              post("/api/fctr/idea", { theme_id: t.theme_id, segment: sg.segment }).then(function (r) {
                location.hash = "#/ideas/" + encodeURIComponent(r.id);
              }).catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            act.appendChild(bt);
          }
          return el("tr", null, [el("td", { text: t.top ? "上位" + d.top_n : "" }), el("td", { text: t.label }), act,
            el("td", { "class": "np-num", text: t.decayed + "／" + dash(t.score_max) + (t.age_weeks ? "（最後の観測 " + t.age_weeks + "週前）" : "") }),
            el("td", { "class": "np-num", text: dash(t.consecutive) + "週" }),
            el("td", { text: dash(t.evidence) }), selfCell(t, d.self_axes, d.can_score, (d.ai_pending || {})[t.theme_id]), el("td", { "class": "np-num", text: t.total100 === null ? "—" : String(t.total100) })]);
        })));
        b.appendChild(c);
      });
    }).catch(fail);
  }

  /** 商品ABC分析と比較ABC分析（ADR-050）。A 70%・B 90%・C 残り。サイトごとに店の商品番号で数える。
   *  比較は 増加・減少・同額・消滅・新規。**比べる期間にデータが無ければ比較しない。** */
  function viewAbc() {
    loading();
    var q = hashQuery();
    var params = ["site", "from", "to", "compare", "cfrom", "cto"].map(function (k) {
      return q.get(k) ? k + "=" + encodeURIComponent(q.get(k)) : null; }).filter(Boolean);
    api("/api/abc" + (params.length ? "?" + params.join("&") : "")).then(function (d) {
      var b = clear();
      setTitle("商品ABC", "／ " + d.site_label + " " + d.period.from + "〜" + d.period.to);
      b.appendChild(salesSubnav("#/abc"));

      // 条件
      var f = el("form", { "class": "np-filters" });
      function sel(name, label, opts, cur) {
        var s2 = el("select", { name: name, "aria-label": label });
        opts.forEach(function (o) { s2.appendChild(el("option", { value: o[0], text: o[1] })); });
        s2.value = cur || "";
        return el("label", null, [label + " ", s2]);
      }
      var mo = d.months.map(function (m) { return [m, m]; });
      f.appendChild(sel("site", "サイト", d.sites.map(function (x) { return [x.key, x.label]; }), d.site));
      f.appendChild(sel("from", "はじめ", mo, d.period.from.slice(0, 7)));
      f.appendChild(sel("to", "おわり", mo, d.period.to.slice(0, 7)));
      f.appendChild(sel("compare", "比べる", [["yoy", "前年の同じ期間"], ["custom", "期間を選ぶ"], ["none", "比べない"]], d.compare_mode));
      f.appendChild(sel("cfrom", "比べる期間のはじめ", [["", "—"]].concat(mo), q.get("cfrom") || ""));
      f.appendChild(sel("cto", "比べる期間のおわり", [["", "—"]].concat(mo), q.get("cto") || ""));
      f.appendChild(el("button", { type: "submit", text: "表示" }));
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var o = ["site", "from", "to", "compare", "cfrom", "cto"].map(function (k) {
          var v = f.elements[k].value; return v ? k + "=" + encodeURIComponent(v) : null; }).filter(Boolean);
        location.hash = "#/abc?" + o.join("&");
      });
      b.appendChild(f);
      d.notes.forEach(function (n) { b.appendChild(el("p", { "class": "np-warn", text: n })); });
      b.appendChild(el("p", { "class": "np-note", text: "金額は" + d.tax + "の商品代（取消・返金を除く・売上フィード）。区切りは A " + d.limits.A + "%・B " + d.limits.B
        + "%・C 残り（その商品の手前までの累計で決めます）。商品はサイトごとの店の商品番号です。" }));

      // ABC の集計
      function abcSummary(title, x) {
        var c = el("div", { "class": "np-card" });
        c.appendChild(el("h2", { text: title }));
        c.appendChild(table(["区分", "商品数", "売上", "構成比"], ["A", "B", "C"].map(function (k) {
          var v = x.classes[k];
          return el("tr", null, [el("td", { text: k }), el("td", { "class": "np-num", text: String(v.count) }),
            el("td", { "class": "np-num", text: yen(v.revenue) }), el("td", null, [shareBar(v.share)])]);
        }).concat([el("tr", null, [el("th", { text: "合計" }), el("td", { "class": "np-num", text: String(x.count) }),
          el("td", { "class": "np-num", text: yen(x.total) }), el("td", { text: "" })])])));
        return c;
      }
      // 累計の曲線（パレート）と、商品数と売上の割合の比べ（2026-10-09 点検 §6 商品ABC）
      var cur = d.rows.filter(function (x) { return x.cum !== null && x.cum !== undefined; }).sort(function (a, c) { return a.rank - c.rank; });
      if (cur.length >= 3) {
        var aN = d.current.classes.A.count;
        b.appendChild(chartCard("売上の累計（商品を売上の多い順に並べたとき）", lines([{ name: "累計", mark: "●",
          points: cur.map(function (x) { return { x: String(x.rank), y: x.cum }; }) }], { unit: "%", max: 100, height: 200,
          hlines: [{ y: d.limits.A, label: "A " + d.limits.A + "%" }, { y: d.limits.B, label: "B " + d.limits.B + "%" }],
          xfmt: function (x) { return x + "位"; }, title: "売上の累計構成比", desc: "上位 " + aN + " 商品で売上の " + d.limits.A + "% 前後" }), {
          lead: "上位 " + aN + " 商品（全 " + d.current.count + " のうち " + Math.round(aN / Math.max(1, d.current.count) * 1000) / 10 + "%）で、売上の " + d.current.classes.A.share + "%",
          note: "横の破線が A・B の区切りです。横の目盛りは順位です。" }));
        b.appendChild(chartCard("商品数の割合と売上の割合（A・B・C）", el("div", null, [
          el("p", { "class": "np-sub", text: "商品数の割合" }),
          stackbar(["A", "B", "C"].map(function (k) { return { label: k, value: d.current.classes[k].count }; }), { unit: " 商品" }),
          el("p", { "class": "np-sub", text: "売上の割合" }),
          stackbar(["A", "B", "C"].map(function (k) { return { label: k, value: d.current.classes[k].revenue }; }), { unit: "円" })])));
      }
      var g = el("div", { "class": "np-grid np-grid-2" });
      g.appendChild(abcSummary("選んだ期間 " + d.period.from + "〜" + d.period.to, d.current));
      if (d.compare) g.appendChild(abcSummary("比べる期間 " + d.compare.period.from + "〜" + d.compare.period.to, d.compare));
      b.appendChild(g);
      if (d.why_compare) b.appendChild(el("p", { "class": "np-warn", text: d.why_compare }));

      function nameCell(x) { return el("td", { text: x.name || x.name_label || "—" }); }

      // 比較（増加・減少・同額・消滅・新規）
      if (d.changes) {
        var cc = el("div", { "class": "np-card" });
        cc.appendChild(el("h2", { text: "比較（増加・減少・消滅・新規）" }));
        var kinds = ["増加", "減少", "消滅", "新規", "同額"];
        cc.appendChild(table(["区分", "商品数", "選んだ期間の売上", "比べる期間の売上", "差額"], kinds.map(function (k) {
          var v = d.changes[k];
          return el("tr", null, [el("td", { text: k }), el("td", { "class": "np-num", text: String(v.count) }),
            el("td", { "class": "np-num", text: yen(v.current) }), el("td", { "class": "np-num", text: yen(v.previous) }),
            el("td", { "class": "np-num", text: (v.diff > 0 ? "+" : v.diff < 0 ? "−" : "±") + yen(Math.abs(v.diff)) })]);
        })));
        kinds.forEach(function (k) {
          var v = d.changes[k];
          if (!v.count) return;
          var det = el("details");
          det.appendChild(el("summary", { text: k + "の商品（" + v.count + "）— 差額の大きい順" }));
          det.appendChild(table(["店の商品番号", "表示名", "分類", "選んだ期間", "比べる期間", "差額", "ABC（前→今）"], v.rows.map(function (x) {
            return el("tr", null, [el("td", { text: x.key }), nameCell(x), el("td", { text: x.path }),
              el("td", { "class": "np-num", text: yen(x.current) }), el("td", { "class": "np-num", text: yen(x.previous) }),
              el("td", { "class": "np-num", text: (x.diff > 0 ? "+" : x.diff < 0 ? "−" : "±") + yen(Math.abs(x.diff)) }),
              el("td", { text: (x.class_before || "—") + " → " + (x.class_now || "—") })]);
          })));
          cc.appendChild(det);
        });
        b.appendChild(cc);
      }

      // ABC の一覧
      var lc = el("div", { "class": "np-card" });
      lc.appendChild(el("h2", { text: "ABC の一覧（" + d.rows.length + " 商品番号）" }));
      ["A", "B", "C"].forEach(function (k) {
        var rs = d.rows.filter(function (x) { return x.class === k; });
        if (!rs.length) return;
        var det = el("details", k === "A" ? { open: "open" } : null);
        det.appendChild(el("summary", { text: k + "（" + rs.length + " 商品番号・" + yen(d.current.classes[k].revenue) + "）" }));
        det.appendChild(table(["順位", "店の商品番号", "表示名", "分類", "売上", "数量", "構成比", "累計", "比べる期間のABC"], rs.map(function (x) {
          return el("tr", null, [el("td", { "class": "np-num", text: String(x.rank) }), el("td", { text: x.key }), nameCell(x),
            el("td", { text: x.path }), el("td", { "class": "np-num", text: yen(x.revenue) }),
            el("td", { "class": "np-num", text: Math.round(x.qty).toLocaleString("ja-JP") }),
            el("td", { "class": "np-num", text: pct(x.share) }), el("td", { "class": "np-num", text: pct(x.cum) }),
            el("td", { text: d.compare ? (x.prev_class || "なし") : "—" })]);
        })));
        lc.appendChild(det);
      });
      b.appendChild(lc);
    }).catch(fail);
  }

  /** 原価・調達の一覧（案件をまたぐ）。**締切に間に合わない案件を一番上に。**中身は各案件の画面で入れる */
  function viewCost() {
    loading();
    Promise.all([api("/api/cost"), api("/api/cost/check").catch(function (e) { return { error: e.message }; })]).then(function (res) {
      var d = res[0], cc = res[1];
      var b = clear();
      setTitle("原価・調達");
      b.appendChild(salesSubnav("#/cost"));
      b.appendChild(el("p", { "class": "np-note" }, [el("strong", { text: "この画面は見るだけです。" }),
        txt("相見積の候補と試算原価は、各案件の「原価・調達」で入れます（表の「原価・調達を開く →」からその節へ移れます）。発売前の案件の締切と試算、発売後の「試算と確定」の突き合わせを出します。外注先・仕入先・原材料の一覧は CIP が持ちます。")]));
      b.appendChild(el("h2", { text: "発売前" }));
      costBoard(b, d);
      b.appendChild(el("h2", { text: "発売後：試算と確定" }));
      costCheckBoard(b, cc);
    }).catch(fail);
  }

  /** 発売後の一覧（FR-93）。**比率の大きい順。**「外れすぎ」の線は引かない（基準が決まっていない） */
  function costCheckBoard(b, cc) {
    if (cc.error) { b.appendChild(el("p", { "class": "np-err", text: cc.error })); return; }
    b.appendChild(el("p", { "class": "np-sub", text: "発売済みの案件ごとに、試算原価の最新の版と CIP の確定原価（発売日から" + cc.window_days + "日の受注）を1個あたり・税抜の直接費で比べます。60日が締まった値は1回だけ残します。" }));
    if (!cc.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "発売済みの案件はありません。" })); return; }
    var order = ["60日分", "途中経過", "CIP の口なし", "試算なし", "コード未登録", "発売日なし"];
    b.appendChild(kpiRow(order.filter(function (k) { return cc.counts[k]; }).map(function (k) { return kpi(k, cc.counts[k] + " 件"); })));
    var cmp = cc.rows.filter(function (r) { return isNum(r.max_abs_pct); });
    if (cmp.length) {
      b.appendChild(chartCard("試算からの外れ（直接費・比率の大きさ）", hbars(cmp.map(function (r) {
        return { label: r.internal_name || r.product, href: "#/projects/" + encodeURIComponent(r.id), value: r.max_abs_pct, valueText: r.max_abs_pct + "%" };
      }), { label: "試算からの外れ" }), { source: "CIP（受注時点の原価）と各案件の試算原価", sub: "高い・低いの向きは表で見てください" }));
    }
    var rows = [];
    cc.rows.forEach(function (r) {
      var its = [];
      r.items.forEach(function (it) { its = its.concat(ccRows(it, r.estimate)); });
      var head = [el("a", { href: "#/projects/" + encodeURIComponent(r.id), text: r.id }), txt(" " + (r.internal_name || r.product))];
      if (!its.length) {
        rows.push(el("tr", null, [el("td", null, head), el("td", { text: dash(r.launch_date) }), el("td", { text: r.state }), el("td", { colspan: "6", text: dash(r.why) })]));
        return;
      }
      its.forEach(function (c, k) {
        rows.push(el("tr", null, [el("td", null, k ? [] : head), el("td", { text: k ? "" : dash(r.launch_date) }), el("td", { text: k ? "" : r.state }),
          el("td", { text: c[0] + "　" + c[1] }), el("td", { "class": "np-num", text: c[2] }), el("td", { "class": "np-num", text: c[3] }),
          el("td", { "class": "np-num", text: c[4] + "（" + c[5] + "）" }), el("td", { text: c[6] }), el("td", { text: c[7] })]));
      });
    });
    b.appendChild(table(["案件", "発売日", "状態", "コード・期間", "試算", "確定", "差（比率）", "", "確定の出どころ"], rows));
  }

  function costBoard(b, d) {
      if (!d.rows.length) { b.appendChild(el("p", { "class": "np-note", text: "発売前の案件はありません。" })); return; }
      var nR = d.rows.length;
      b.appendChild(kpiRow([
        kpi("締切が決まっている案件", d.rows.filter(function (r) { return r.deadline && r.deadline.due; }).length + " / " + nR, "発売予定日が入ると、本番発注の締切が出ます"),
        kpi("採用した見積がある案件", d.rows.filter(function (r) { return r.adopted > 0; }).length + " / " + nR),
        kpi("試算原価がある案件", d.rows.filter(function (r) { return r.version; }).length + " / " + nR),
        kpi("CIP 未登録の候補", d.rows.reduce(function (a, r) { return a + (r.unregistered || 0); }, 0) + " 行")]));
      b.appendChild(table(["案件", "発売予定日", "本番発注の締切", "候補（採用／未判断）", "CIP 未登録", "試算", "直接費", "想定粗利"],
        d.rows.map(function (r) {
          var dl = r.deadline;
          return el("tr", null, [
            el("td", null, [el("a", { href: "#/projects/" + encodeURIComponent(r.id), text: r.id }),
              txt(" " + (r.internal_name || r.product)),
              el("div", null, [el("a", { href: "#/projects/" + encodeURIComponent(r.id) + "?sec=cost", text: "原価・調達を開く →" })])]),
            el("td", { text: dash(r.launch_date) }),
            el("td", { text: dl.state + (dl.due ? "（" + dl.due + (dl.days_left >= 0 ? "・あと" + dl.days_left + "日" : "・" + (-dl.days_left) + "日超過") + "）" : "") }),
            el("td", { "class": "np-num", text: r.candidates + "（" + r.adopted + "／" + r.undecided + "）" }),
            el("td", { "class": "np-num", text: String(r.unregistered) }),
            el("td", { text: r.version ? "v" + r.version : "なし" }),
            el("td", { "class": "np-num", text: r.direct ? cyen(r.direct.yen) + (r.direct.unknown ? "＋未確定" + r.direct.unknown + "行" : "") : "—" }),
            el("td", { "class": "np-num", text: r.gross && r.gross.yen !== null ? cyen(r.gross.yen) + (r.gross.rate !== null ? "（" + r.gross.rate + "%）" : "") + (r.gross.overstated ? "　未確定の行あり・実際より高く出ています" : "") : "—" })
          ]);
        })));
  }

  function salesSubnav(cur) {
    var n = el("div", { "class": "np-filters", role: "tablist", "aria-label": "売上・原価" });
    [["#/sales", "売上実績"], ["#/abc", "商品ABC"], ["#/cost", "原価・調達"]].forEach(function (x) {
      n.appendChild(el("a", { href: x[0], text: x[1], "aria-current": x[0] === cur ? "true" : null }));
    });
    return n;
  }

  /** 新商品の売上（週次レポートから取り込む・2026-11-09 修正依頼書 H06 段階1・ADR-131）。
   *  集計の正は週次レポート（社内の Windows・毎週月曜）。分析 Excel の「新商品」シートの集計だけを読む（明細は読まない・ファイルは保存しない） */
  /** 週次レポートの新商品マスタ（キーワード方式）へ1行足す（2026-11-10 依頼書 4-4・ADR-139）。
   *  つなぎ（本来は CIP の共通商品コードで数える）。押すと次の月曜 8:30 にアシロボの PC が sales.csv で当たりを数えてから足す */
  function masterRowForm(p, reload) {
    var m = p.master || {}, pr = p.master_proposal || {};
    var w = el("details", { "class": "np-fold-plain" });
    var head = "週次レポートの新商品マスタに自動で載せる" + (m.state ? "（" + m.state + "）" : "");
    w.appendChild(el("summary", { text: head }));
    if (m.state) w.appendChild(el("p", { "class": m.state === "要確認" || m.state === "失敗" ? "np-warn" : "np-sub",
      text: m.state + (m.note ? "：" + m.note : "") + (m.matches !== null && m.matches !== undefined ? "（sales.csv で " + m.matches + " 件）" : "")
        + (m.overlaps && m.overlaps.length ? "。同じ明細に当たる既存の行: " + m.overlaps.join("、") + "（二重に数えるので足していません。除外キーワードで分けてください）" : "")
        + (m.requested_at ? "。頼んだ: " + m.requested_at + (m.checked_at ? "・最後に確かめた: " + m.checked_at : "") : "") }));
    var f = el("form", { "class": "np-edit-area" });
    function fld(name, label, val, hint, size) {
      var i = el("input", { name: name, size: size || "40", "aria-label": label });
      if (val !== null && val !== undefined) i.value = String(val);
      f.appendChild(el("label", { "class": "np-block" }, [txt(label + " "), i, hint ? el("span", { "class": "np-sub", text: " " + hint }) : txt("")]));
    }
    fld("label", "商品ラベル", m.label || pr.label, "週次レポートに出る名前");
    fld("include", "含むキーワード", m.include || pr.include, "sales.csv の商品名に含まれる文言。; で区切ると全部を含む・(A|B) でどれか");
    fld("exclude", "除外キーワード", m.exclude || pr.exclude, "巻き込みたくない別の商品があれば");
    fld("month_sales", "月間目標売上（円）", m.month_sales !== null && m.month_sales !== undefined ? m.month_sales : pr.month_sales, "12か月同じ値。空は 0（実績だけ）", "10");
    fld("month_qty", "月間目標数量（個）", m.month_qty, "空は 0", "10");
    f.appendChild(el("p", { "class": "np-sub", text: (pr.note || "") + "。押すと、次の月曜 8:30 にアシロボの PC が sales.csv で当たる件数と、既存の行との重なりを確かめてから、新商品マスタに1行足します（重なりがあれば足さずに「要確認」）。" }));
    var st = el("span", { "class": "np-status", role: "status" });
    var btn = el("button", { type: "submit", text: m.state === "要確認" || m.state === "失敗" ? "直して、もう一度載せる" : "週次レポートに載せる" });
    if (m.state === "追加済み") btn.disabled = true;
    f.appendChild(el("p", { "class": "np-btnrow" }, [btn, txt(" "), st]));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var o = { project_id: p.id };
      ["label", "include", "exclude", "month_sales", "month_qty"].forEach(function (k) { o[k] = f.elements[k].value; });
      st.textContent = "保存中…";
      post("/api/sales/weekly-newprod/master-request", o).then(function () { reload(); })
        .catch(function (e) { st.textContent = "できませんでした: " + e.message; });
    });
    w.appendChild(f);
    if (m.state === "書き込み待ち" || m.state === "要確認" || m.state === "失敗") w.setAttribute("open", "open");
    return w;
  }

  // タスクの並び（FR-333）。期限あり（期限の早い順）→ 期限なしで目安あり（目安の順）→ どちらも無い → 予備時間（998・999）。
  // 同じ日付の中は番号の順。**配列は並べ替えた写しを返す**（元の順は番号順のまま使う所がある）
  function sortTasks(tasks, order) {
    var list = tasks.slice();
    if (order === "seq") return list.sort(function (a, b) { return a.seq - b.seq; });
    function tier(t) {
      if (t.kind === "予備" || t.seq >= 998) return 3;
      if (t.due_on) return 0;
      if (t.plan_due) return 1;
      return 2;
    }
    function key(t) { var k = tier(t); return k === 0 ? t.due_on : (k === 1 ? t.plan_due : ""); }
    return list.sort(function (a, b) {
      var ta = tier(a), tb = tier(b);
      if (ta !== tb) return ta - tb;
      var ka = key(a), kb = key(b);
      if (ka !== kb) return ka < kb ? -1 : 1;
      return a.seq - b.seq;
    });
  }

  /** 年度累計の中身（R01）。実績の最後の日と取り込みの日時を分けて出し、暫定の理由とラベルごとの内訳をたたんで出す */
  function ytdDetail(y) {
    var w = el("div");
    w.appendChild(el("p", { "class": y.provisional ? "np-warn" : "np-sub", text: y.fy + "年度累計: "
      + (y.to ? "実績反映 " + y.to + " 分まで" : "まだ実績がありません") + (y.received_at ? "／最終取込 " + y.received_at : "")
      + "／出どころ " + (y.source === "daily" ? "ラベル×日の売上（日で区切って数えています）" : y.source === "monthly" ? "週次レポートの月別の表" : "—")
      + (y.provisional ? "。暫定です" : "") }));
    (y.notes || []).forEach(function (n) { w.appendChild(el("p", { "class": "np-sub", text: "・" + n })); });
    var d = el("details", { "class": "np-fold-plain" });
    d.appendChild(el("summary", { text: "年度累計の内訳（ラベルごと・" + (y.labels || []).length + " 件）" }));
    d.appendChild(el("p", { "class": "np-sub", text: "発売日から1年後の同じ日の前日までを、" + y.from + " からの年度と重なる分だけ数えます（2/29 発売は翌年 2/28 まで）。年度の途中で1年を過ぎても、それまでの分は残ります。" }));
    d.appendChild(table(["商品ラベル", "案件", "発売日", "数えた期間", "金額", "メモ"], (y.labels || []).map(function (r) {
      var memo = [];
      if (r.why) memo.push(r.why);
      (r.skipped || []).forEach(function (k) { memo.push(k.month + " は日で区切れないので入れていません" + (k.amount ? "（月の数字 " + yen(k.amount) + "）" : "")); });
      if ((r.basis || []).indexOf("増分") >= 0) memo.push("増分の案件（全額で入れています）");
      return el("tr", null, [el("td", { text: r.label }),
        el("td", null, (r.projects || []).map(function (p, i) { return el("span", null, [txt(i ? "、" : ""), el("a", { href: "#/projects/" + encodeURIComponent(p.id), text: p.name || p.id })]); })),
        el("td", { "class": "np-nowrap", text: dash(r.launch) }), el("td", { "class": "np-nowrap", text: r.from ? r.from + "〜" + r.to : "—" }),
        el("td", { "class": "np-num", text: r.amount === null ? "—" : yen(r.amount) }), el("td", { text: memo.join("。") })]);
    })));
    if ((y.unlinked || []).length) d.appendChild(table(["案件と結んでいないラベル（合計に入れていない）", "年度の金額"], y.unlinked.map(function (u) {
      return el("tr", null, [el("td", { text: u.label }), el("td", { "class": "np-num", text: yen(u.amount) })]);
    })));
    w.appendChild(d);
    return w;
  }
  function weeklyNewprodCard() {
    var c = el("div", { "class": "np-card" });
    c.appendChild(el("h2", { text: "新商品の売上（週次レポート）" }));
    var body = el("div");
    c.appendChild(body);
    function load() {
      body.textContent = "";
      api("/api/sales/weekly-newprod").then(function (v) {
        var s = v.snapshot;
        body.appendChild(el("p", { "class": "np-sub", text: s
          ? "出どころ: 週次レポート " + s.period_from + "〜" + s.period_to + "（" + s.file_name + "・取り込み " + s.received_at + "）。発売から1年以内（" + v.since + " より後の発売）の案件を出しています。1年を過ぎた案件は集計から外します（記録は消しません）"
          : "まだ取り込んでいません。月曜の「週次売上分析_….xlsx」を下で選んで取り込みます" }));
        // 自動送信（社内の Windows から・2026-11-10 依頼書 2-5・ADR-138）。最終成功・まだ直っていない失敗・直近の記録
        var fd = v.feed || {}, fb = el("details", { "class": "np-fold-plain" });
        var fl = fd.last_success;
        fb.appendChild(el("summary", { text: "自動送信（Windows から）: "
          + (fd.last_windows ? "最後に届いたのは " + fd.last_windows : "まだ届いていません")
          + (fl ? "・最終成功 " + fl.received_at + "（" + fl.file_name + "）" : "")
          + (fd.open_errors && fd.open_errors.length ? "・失敗 " + fd.open_errors.length + " 件" : "")
          + "・取り込んだ期間 " + (fd.periods || 0) + " 本" }));
        if (!fd.configured) fb.appendChild(el("p", { "class": "np-warn", text: "受け取る口の鍵がまだ置かれていません（サーバの config/weekly_feed_token）。" }));
        // ラベル×日の売上（月曜 8:30 の sync_newprod_master.ps1 から・ADR-161）。週次レポートの月別の表と月ごとの合計を比べた結果
        var dl = fd.daily;
        if (dl) {
          var ck = dl.check || {}, mm = ck.mismatch || [];
          fb.appendChild(el("p", { "class": mm.length ? "np-warn" : "np-sub", text: "ラベル×日の売上: " + dl.received_at + " に " + dl.day_from + "〜" + dl.day_to
            + (dl.data_to && dl.data_to !== dl.day_to ? "（売上の明細は " + dl.data_to + " まで。その後の日は数えていません）" : (dl.data_to ? "" : "（売上の明細が1行もありません）"))
            + "（" + (dl.labels || 0) + " ラベル・" + (dl.days || 0) + " 行・金額の列「" + (dl.amount_col || "?") + "」）。週次レポート（" + (ck.snapshot || "—") + "）の月別と "
            + (ck.pairs || 0) + " か所を比べ、" + (mm.length ? "合わないのが " + mm.length + " か所" : "すべて合いました") }));
          if (mm.length) fb.appendChild(table(["商品ラベル", "月", "週次レポート", "日ごとの合計"], mm.slice(0, 20).map(function (x) {
            return el("tr", null, [el("td", { text: x.label }), el("td", { "class": "np-nowrap", text: x.month }),
              el("td", { "class": "np-num", text: yen(x.weekly) }), el("td", { "class": "np-num", text: yen(x.daily) })]);
          })));
          // 見張り（ADR-166）: 送られなくなったのに残しているラベル・二重のおそれ・当たりが0件のラベル
          var hl = dl.health || {};
          if ((hl.double || []).length) {
            fb.appendChild(el("p", { "class": "np-warn", text: "二重に数えているおそれ: " + hl.double.length + " 組。同じ案件に結んだ2つの商品ラベルが同じ日に売上を持っていて、片方はもう送られていません。名前を変えた古いほうなら、案件の「新商品の売上」から古い名前を外してください（別の商品なら問題ありません）。" }));
            fb.appendChild(table(["送られなくなったラベル", "いま送られているラベル", "案件", "同じ日の数"], hl.double.map(function (x) {
              return el("tr", null, [el("td", { text: x.old }), el("td", { text: x.new }),
                el("td", null, [el("a", { href: "#/projects/" + x.project_id, text: x.project_id })]), el("td", { "class": "np-num", text: String(x.days) })]);
            })));
          }
          if ((hl.no_hits || []).length) {
            fb.appendChild(el("p", { "class": "np-warn", text: "当たりが0件の商品ラベル: " + hl.no_hits.length + " 件。案件に結んでいて発売日も過ぎているのに、5/1 から1行も売上がありません。新商品マスタのキーワードが当たっていないか、古い名前のおそれがあります。" }));
            fb.appendChild(table(["商品ラベル", "発売日"], hl.no_hits.slice(0, 40).map(function (x) {
              return el("tr", null, [el("td", { text: x.label }), el("td", { "class": "np-nowrap", text: x.launch })]);
            })));
          }
          var wo = (ck.only_weekly || []);
          if (wo.length) fb.appendChild(el("p", { "class": "np-sub", text: "週次レポートの月別の表にあるのに、日ごとの売上が1行も無い商品ラベル（" + wo.length + " 件）: " + wo.join("、") }));
          if ((hl.kept || []).length) fb.appendChild(el("p", { "class": "np-sub", text: "前回は送られなかったが、年度累計のために記録を残している商品ラベル（" + hl.kept.length + " 件。マスタで「有効」を外した・名前を変えた）: "
            + hl.kept.map(function (x) { return x.label + "（" + x.to + " まで・" + yen(x.amount) + "）"; }).join("、") }));
        } else {
          fb.appendChild(el("p", { "class": "np-sub", text: "ラベル×日の売上: まだ届いていません（月曜 8:30 にアシロボの PC から届きます）" }));
        }
        (fd.open_errors || []).forEach(function (e) {
          fb.appendChild(el("p", { "class": "np-warn", text: e.received_at + "　" + e.file_name + "：" + (e.error || "") + "（Windows の次の実行で送り直します。すぐなら Windows のタスクを「実行する」）" }));
        });
        if ((fd.recent || []).length) fb.appendChild(table(["受け取った日時", "ファイル", "期間", "結果", "どこから"], fd.recent.map(function (x) {
          return el("tr", null, [el("td", { "class": "np-nowrap", text: x.received_at }), el("td", { text: x.file_name }),
            el("td", { "class": "np-nowrap", text: x.period_from ? x.period_from + "〜" + x.period_to : "—" }),
            el("td", { text: x.result + (x.error ? "：" + x.error : "") }), el("td", { text: x.source })]);
        })));
        fb.appendChild(el("p", { "class": "np-sub", text: "同じファイルは2度取り込みません。同じ期間で中身が違うファイルは訂正版として入れ替えます（足し合わせません）。画面は最新の期間の1本だけを出します。" }));
        body.appendChild(fb);
        // 年度累計（R01・FR-329・ADR-164）。期間の売上の横に、操作なしで大きく出す。集計対象・実績の最後の日・取り込みを分けて出す
        var y = v.ytd || null;
        var ytdKpi = y ? kpi(y.fy + "年度累計売上（新商品の合計）", y.total === null ? "—" : yen(y.total),
          (y.to ? "集計対象 " + y.from + "〜" + y.to : "集計対象 " + y.from + "〜（実績なし）") + (y.provisional ? "・暫定" : ""), null, null,
          y.provisional ? { tone: "info", tag: "暫定" } : null) : null;
        if (s && s.total) body.appendChild(kpiRow([
          kpi("期間の売上（新商品の合計）", yen(s.total.sales), "週次レポートの合計行", null, null),
          ytdKpi,
          kpi("期間の目標", yen(s.total.target_sales), null, null, null),
          kpi("達成率", s.total.target_sales ? Math.round(s.total.sales / s.total.target_sales * 100) + "%" : "—", null, null, null),
          kpi("未紐付け", String(v.pending.length), "商品ラベルと結んでいない案件。売上は 0 ではなく未集計", null, null, { unit: "件", tone: v.pending.length ? "info" : null })]));
        if (y) body.appendChild(ytdDetail(y));
        if (v.rows.length) body.appendChild(table(["商品（案件）", "発売日", "経過", "期間の売上", "期間の目標", "達成率", "暦年の累計（1月〜）", "商品ラベル"], v.rows.map(function (r) {
          var p = r.period || {};
          return el("tr", null, [el("td", null, [el("a", { href: "#/projects/" + encodeURIComponent(r.id), text: r.internal_name || r.id })]),
            el("td", { "class": "np-nowrap", text: dash(r.launch_date) }), el("td", { "class": "np-num", text: r.elapsed_days === null ? "—" : r.elapsed_days + "日" }),
            el("td", { "class": "np-num", text: r.period ? yen(p.sales) : "週次に無い" }), el("td", { "class": "np-num", text: r.period ? yen(p.target_sales, "—") : "—" }),
            el("td", { "class": "np-num", text: p.rate === null || p.rate === undefined ? "—" : Math.round(p.rate * 100) + "%" }),
            el("td", { "class": "np-num", text: r.monthly ? yen(r.monthly.cumulative_sales) : "—" }), el("td", { text: r.labels.join("、") })]);
        })));
        if (v.pending.length) {
          body.appendChild(el("h3", { text: "未紐付け（週次レポートの商品ラベルと結んでいない案件・売上は 0 ではなく未集計）" }));
          body.appendChild(el("p", { "class": "np-sub", text: "新商品マスタに1行足したら、その商品ラベルを選んで「登録済みにする」を押します（案件の「新商品売上レポートに計上するよう設定」も完了になります）。キーワードは sales.csv の商品名の実表記と照合して決めます" }));
          v.pending.forEach(function (p) {
            var f = el("form", { "class": "np-inline" });
            var sel = el("select", { multiple: "multiple", size: "3", "aria-label": "週次レポートの商品ラベル" });
            v.all_labels.forEach(function (l) { var o = el("option", { value: l, text: l }); if (p.candidates.indexOf(l) >= 0) o.setAttribute("selected", "selected"); sel.appendChild(o); });
            var free = el("input", { size: "24", placeholder: "一覧に無ければ商品ラベルを入れる", "aria-label": "商品ラベル（手入力）" });
            var st = el("span", { "class": "np-status", role: "status" });
            var pr = p.proposal || {};
            f.appendChild(el("p", null, [el("a", { href: "#/projects/" + encodeURIComponent(p.id), text: p.internal_name || p.id }),
              txt("（発売日 " + dash(p.launch_date) + "）　マスタの1行の案: 商品ラベル「" + pr.label + "」・発売日 " + dash(pr.launch_date)
                + "・月の目標売上 " + (pr.monthly_target_sales ? yen(pr.monthly_target_sales) : "未設定（年間目標なし）"))]));
            f.appendChild(sel); f.appendChild(txt(" ")); f.appendChild(free);
            f.appendChild(el("button", { type: "submit", text: "登録済みにする" })); f.appendChild(txt(" ")); f.appendChild(st);
            f.addEventListener("submit", function (ev) {
              ev.preventDefault();
              var ls = Array.prototype.filter.call(sel.options, function (o) { return o.selected; }).map(function (o) { return o.value; });
              if (free.value.trim()) ls.push(free.value.trim());
              st.textContent = "保存中…";
              post("/api/sales/weekly-newprod/register", { project_id: p.id, labels: ls.join("\n") })
                .then(function () { load(); }).catch(function (e) { st.textContent = "できませんでした: " + e.message; });
            });
            body.appendChild(f);
            body.appendChild(masterRowForm(p, load));
          });
        }
        if ((v.expired || []).length) body.appendChild(el("p", { "class": "np-sub" }, [txt("発売から1年を過ぎて集計から外した案件（記録はカルテで見られます）: ")].concat(
          v.expired.map(function (p, i) { return el("span", null, [txt(i ? "、" : ""), el("a", { href: "#/projects/" + encodeURIComponent(p.id), text: (p.internal_name || p.id) + "（" + p.launch_date + "）" })]); }))));
        if (v.unlinked_labels.length) body.appendChild(el("p", { "class": "np-sub", text: "案件と結んでいない商品ラベル " + v.unlinked_labels.length
          + " 件（移行前からの新商品・LOVOT など）: " + v.unlinked_labels.map(function (r) { return r.label; }).join("、") }));
        // 取り込み
        var uf = el("form", { "class": "np-inline" });
        var file = el("input", { type: "file", accept: ".xlsx", "aria-label": "週次売上分析の Excel" });
        var ust = el("span", { "class": "np-status", role: "status" });
        uf.appendChild(txt("取り込む: ")); uf.appendChild(file); uf.appendChild(el("button", { type: "submit", text: "取り込む" })); uf.appendChild(txt(" ")); uf.appendChild(ust);
        uf.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var fl = file.files && file.files[0];
          if (!fl) { ust.textContent = "ファイルを選んでください"; return; }
          var rd = new FileReader();
          rd.onload = function () {
            var b64 = String(rd.result).split(",")[1] || "";
            ust.textContent = "取り込み中…";
            post("/api/sales/weekly-newprod/upload", { name: fl.name, data: b64 })
              .then(function (r) { ust.textContent = r.period_from + "〜" + r.period_to + "：" + r.result + (r.labels !== undefined ? "（" + r.labels + " 商品）" : ""); load(); })
              .catch(function (e) { ust.textContent = "できませんでした: " + e.message; });
          };
          rd.readAsDataURL(fl);
        });
        body.appendChild(uf);
        body.appendChild(el("p", { "class": "np-sub", text: "「週次売上分析_YYYYMMDD-YYYYMMDD.xlsx」（月曜に ChatWork に届くもの）を選びます。読むのは「新商品」シートの集計だけで、明細とファイルは残しません" }));
      }).catch(function (e) { body.appendChild(el("p", { "class": "np-err", text: e.message })); });
    }
    load();
    return c;
  }

  function viewSales() {
    loading();
    var q = hashQuery();
    var site = q.get("site") || "all", month = q.get("month") || "";
    api("/api/sales?site=" + encodeURIComponent(site) + (month ? "&month=" + encodeURIComponent(month) : ""))
      .then(function (d) {
        var b = clear();
        setTitle("売上実績", "／ " + d.site_label + (d.month ? " " + d.month : ""));
        b.appendChild(salesSubnav("#/sales"));
        function href(st, m) { return "#/sales?site=" + st + (m ? "&month=" + m : ""); }

        // サイトのタブ
        var tabs = el("div", { "class": "np-filters", role: "tablist", "aria-label": "サイト" });
        d.sites.forEach(function (s) {
          tabs.appendChild(el("a", { href: href(s.key, d.month), text: s.label,
            "aria-current": s.key === d.site ? "true" : null }));
        });
        b.appendChild(tabs);
        if (!d.month || d.why) {
          b.appendChild(el("p", { "class": "np-warn", text: d.why || "集計がありません。" }));
          return;
        }
        // 月
        var mf = el("div", { "class": "np-filters", "aria-label": "月" });
        d.months.forEach(function (m) {
          mf.appendChild(el("a", { href: href(d.site, m), text: m, "aria-current": m === d.month ? "true" : null }));
        });
        b.appendChild(mf);
        if (d.feed_why) b.appendChild(el("p", { "class": "np-warn",
          text: "売上フィードが読めないため、Auto GROWTH の月次集計で表示しています（" + d.feed_why + "）。" }));
        if (d.source_until) b.appendChild(el("p", { "class": "np-note",
          text: "売上フィードは " + d.source_until + " までの注文を取り込み済みです。" }));
        if (!d.complete) b.appendChild(el("p", { "class": "np-warn",
          text: d.month + " はまだ終わっていない月です。前年比は出しません（丸1か月の前年と比べると必ず低く出るため）。" }));

        // 1段目: 合計
        var t = d.total, top = el("div", { "class": "np-card" });
        top.appendChild(el("h2", { text: d.site_label + " " + d.month + "（" + d.tax + "・" + d.basis + "）" }));
        if (t.revenue === null) {
          top.appendChild(el("span", { "class": "np-big np-big-unmeasured", text: "未計測" }));
          if (t.why) top.appendChild(el("p", { "class": "np-note", text: t.why }));
        } else {
          top.appendChild(el("span", { "class": "np-big", text: yen(t.revenue) }));
          top.appendChild(el("p", { "class": "np-sub",
            text: "前年同月（" + (d.prev_year_month || "—") + "） " + yen(t.prev_revenue) + "　前年比 " + yoy(t.yoy) }));
        }
        // **出どころは数字のすぐ下に**（2026-10-09 点検 1-1。タブで出どころが違い、同じ店の前年比の符号が逆になる）
        top.appendChild(srcTag(d.source || d.basis, d.generated_at, d.basis));
        b.appendChild(top);

        // 2段目: 月ごとの推移
        var tr = el("div", { "class": "np-card" });
        tr.appendChild(el("h2", { text: "月ごとの推移" }));
        var maxv = d.trend.reduce(function (a, x) { return Math.max(a, x.revenue || 0, x.prev_revenue || 0); }, 0);
        if (d.trend.length >= 2) {
          tr.appendChild(chartCard(d.site_label + " の月ごとの売上（" + d.tax + "）", lines([
            { name: "今年", mark: "●", points: d.trend.map(function (x) { return { x: x.month, y: x.revenue, partial: !x.complete }; }) },
            { name: "前年", mark: "▲", dash: true, points: d.trend.map(function (x) { return { x: x.month, y: x.prev_revenue }; }) }],
            { unit: "円", title: d.site_label + " の月ごとの売上", desc: "今年と前年同月の売上の推移" }), {
            source: d.source || d.basis, at: d.generated_at,
            legend: [{ mark: "●", label: "今年（実線）" }, { mark: "▲", label: "前年同月（破線）" }],
            note: "白抜きの●は終わっていない月（途中）。前年の値が無い月は線を引いていません。" }));
        }
        var det0 = el("details", { "class": "np-more" });
        det0.appendChild(el("summary", { text: "月ごとの表を開く（最新の月が上）" }));
        tr.appendChild(det0);
        // **最新の月を上に**（2026-10-02 十文字さん）
        det0.appendChild(table(["月", "売上", "", "前年同月", "前年比"], d.trend.slice().reverse().map(function (x) {
          return el("tr", null, [el("td", { text: x.month + (x.complete ? "" : "（途中）") }),
            el("td", { "class": "np-num", text: yen(x.revenue) }),
            el("td", null, [shareBar(maxv && x.revenue !== null ? x.revenue / maxv * 100 : null)]),
            el("td", { "class": "np-num", text: yen(x.prev_revenue) }),
            el("td", { "class": "np-num", text: x.complete && x.revenue !== null && x.prev_revenue
              ? yoy((x.revenue - x.prev_revenue) / x.prev_revenue * 100) : "—" })]);
        })));
        det0.appendChild(el("p", { "class": "np-note", text: "棒は表の中の最大の月を100としています。いま見られるのは " + d.months.length + " か月分です。" }));
        b.appendChild(tr);

        // 全体のときだけ: 店別
        if (d.stores) {
          var sc = el("div", { "class": "np-card" });
          sc.appendChild(el("h2", { text: "店別" }));
          sc.appendChild(srcTag(d.source || d.basis, d.generated_at, "店のタブの数字（売上フィード）とは出どころが違うため、前年比が合わないことがあります"));
          sc.appendChild(hbars(d.stores.map(function (x) {
            return { label: x.store, value: x.revenue, valueText: yen(x.revenue), note: "前年比 " + yoy(x.yoy) };
          }), { label: "店別の売上" }));
          var det1 = el("details", { "class": "np-more" });
          det1.appendChild(el("summary", { text: "店別の表を開く" }));
          sc.appendChild(det1);
          det1.appendChild(table(["店", "売上", "構成比", "前年同月", "前年比"], d.stores.map(function (x) {
            return el("tr", null, [el("td", { text: x.store }), el("td", { "class": "np-num", text: yen(x.revenue) }),
              el("td", null, [shareBar(x.share)]), el("td", { "class": "np-num", text: yen(x.prev_revenue) }),
              el("td", { "class": "np-num", text: yoy(x.yoy) })]);
          })));
          b.appendChild(sc);
        }

        // 3段目: 構成（分類）
        var cc = el("div", { "class": "np-card" });
        cc.appendChild(el("h2", { text: "構成（分類）" }));
        var c = d.composition;
        if (!c.rows) {
          cc.appendChild(el("p", { "class": "np-big-unmeasured", text: "未計測" }));
          cc.appendChild(el("p", { "class": "np-note", text: c.why }));
        } else {
          cc.appendChild(el("p", { "class": "np-sub", text: "大分類の行を押すと中分類が開きます。分類済み " + pct(c.classified_share)
            + "（分類が付かない明細は「分類なし」に入れています）" }));
          var rows = [];
          c.rows.forEach(function (r, i) {
            var btn = el("button", { type: "button", "aria-expanded": "false", text: r.name });
            var head = el("tr", null, [el("td", null, [btn]), el("td", { "class": "np-num", text: yen(r.revenue) }),
              el("td", null, [shareBar(r.share)]), el("td", { "class": "np-num", text: yoy(r.yoy) })]);
            rows.push(head);
            var kids = r.children.map(function (k) {
              var tr2 = el("tr", { hidden: "hidden" }, [el("td", { text: "　└ " + k.name }),
                el("td", { "class": "np-num", text: yen(k.revenue) }), el("td", null, [shareBar(k.share)]),
                el("td", { "class": "np-num", text: yoy(k.yoy) })]);
              rows.push(tr2);
              return tr2;
            });
            btn.addEventListener("click", function () {
              var open = btn.getAttribute("aria-expanded") === "true";
              btn.setAttribute("aria-expanded", open ? "false" : "true");
              kids.forEach(function (k) { if (open) k.setAttribute("hidden", "hidden"); else k.removeAttribute("hidden"); });
            });
          });
          rows.push(el("tr", null, [el("td", { text: "分類なし（要確認・新商品など）" }),
            el("td", { "class": "np-num", text: yen(c.unclassified) }), el("td", null, [shareBar(c.unclassified_share)]),
            el("td", { "class": "np-num", text: "—" })]));
          cc.appendChild(table(["分類", "売上", "構成比", "前年比"], rows));
          if (d.site === "all") cc.appendChild(el("p", { "class": "np-note",
            text: "サイトごとの構成は、売上フィードと CIP の対応表が届いてから、各サイトのタブに出ます。" }));
        }
        b.appendChild(cc);

        // 新商品の売上（FR-112・115）。全体タブだけ
        if (d.site === "all") {
          var nc2 = el("div", { "class": "np-card" });
          nc2.appendChild(el("h2", { text: "新商品（NEW PRODUCT から出した商品）" }));
          b.appendChild(nc2);
          api("/api/sales/new-products").then(function (n) {
            nc2.appendChild(el("p", { "class": "np-sub", text: n.since + "〜" + n.until + "。" + n.note }));
            var flows = Object.keys(n.by_flow).map(function (k) { return k + " " + n.by_flow[k]; }).join("・");
            nc2.appendChild(table(["項目", "値"], [
              el("tr", null, [el("th", { text: "新商品の本数（発売から1年以内）" }), el("td", { text: n.count + " 本" + (flows ? "（" + flows + "）" : "") })]),
              el("tr", null, [el("th", { text: "売上として数える案件" }), el("td", { text: n.counted + " 件" })]),
              el("tr", null, [el("th", { text: "全額で数える分" }), el("td", { "class": "np-num", text: yen(n.totals["全額"], "対象なし（全額で数える案件 0 件）") })]),
              el("tr", null, [el("th", { text: "増分で数える分" }), el("td", { "class": "np-num", text: yen(n.totals["増分"], "対象なし（増分で数える案件 0 件）") })]),
              el("tr", null, [el("th", { text: "未計測・方式未選択" }), el("td", { text: n.totals["未計測"] + " 件・" + n.totals["方式未選択"] + " 件" })])
            ]));
            if (n.rows.length) nc2.appendChild(table(["案件", "発売日", "方式", "金額", "備考"], n.rows.map(function (r) {
              return el("tr", null, [el("td", null, [el("a", { href: "#/projects/" + encodeURIComponent(r.id), text: r.id }), txt(" " + (r.internal_name || r.product))]),
                el("td", { text: r.launch_date }), el("td", { text: dash(r.basis) }),
                el("td", { "class": "np-num", text: r.amount === null ? "未計測" : yen(r.amount) }), el("td", { text: dash(r.why) })]);
            })));
          }).catch(function (e) { nc2.appendChild(el("p", { "class": "np-err", text: e.message })); });
        }

        if (d.site === "all") b.appendChild(weeklyNewprodCard());

        // 4段目: 商品別
        var pc = el("div", { "class": "np-card" });
        var pr = d.products;
        pc.appendChild(el("h2", { text: "商品別" + (pr.rows ? "（上位 " + pr.rows.length + "／" + pr.count + " 商品番号）" : "") }));
        if (!pr.rows) {
          pc.appendChild(el("p", { "class": "np-big-unmeasured", text: "未計測" }));
          pc.appendChild(el("p", { "class": "np-note", text: pr.why }));
        } else {
          if (pr.name_note) pc.appendChild(el("p", { "class": "np-note", text: pr.name_note }));
          pc.appendChild(table(["店の商品番号", "表示名", "分類", "共通商品コード", "売上", "数量", "構成比", "前年比", "案件"],
            pr.rows.map(function (x) {
              return el("tr", null, [el("td", { text: x.store_code }), el("td", { text: x.name || x.name_label || "—" }),
                el("td", { text: x.path }),
                el("td", { text: x.product_codes.length ? x.product_codes.join("、") + (x.more_codes ? " ほか" + x.more_codes : "") : "—" }),
                el("td", { "class": "np-num", text: yen(x.revenue) }),
                el("td", { "class": "np-num", text: Math.round(x.qty).toLocaleString("ja-JP") }),
                el("td", null, [shareBar(x.share)]), el("td", { "class": "np-num", text: yoy(x.yoy) }),
                el("td", null, [x.project_id ? el("a", { href: "#/projects/" + encodeURIComponent(x.project_id), text: "新商品 " + x.project_id }) : txt("—")])]);
            })));
        }
        b.appendChild(pc);

        // 数え方
        var nc = el("div", { "class": "np-card" });
        nc.appendChild(el("h2", { text: "数え方と出どころ" }));
        var ul = el("ul", { "class": "np-miss" });
        [ "金額は" + d.tax + "の商品代です（送料・決済手数料・クーポンは含みません）。会社の正式な売上（経営管理）は税抜・注文ごとの請求金額なので、ここの数字とは一致しません。",
          "出どころ: " + (d.source || "—") + "（" + (d.generated_at || "—") + " 作成）" ]
          .concat(d.caveats).forEach(function (x) { ul.appendChild(el("li", { text: x })); });
        nc.appendChild(ul);
        b.appendChild(nc);
      }).catch(fail);
  }

  // ══════════════════════════════════════════════════════
  // 設定（2026-10-06 十文字さん指示・ADR-057）。**自分の見え方**はここで誰でも変えられる。
  // 変えたら画面にすぐ当てる（読み込み直さなくてよい）。サーバーにも保存し、別の端末でも同じにする
  // ══════════════════════════════════════════════════════
  /** after = { id: 戻る節の id, msg: 知らせる文 }。全体に効く保存の後、**画面の先頭へ戻さない**（2026-10-06 再点検） */
  function afterSave(after) {
    if (!after) return;
    var t = document.getElementById(after.id);
    if (!t) return;
    t.scrollIntoView({ block: "start" });
    var st = el("p", { "class": "np-status", role: "status", "aria-live": "polite", text: after.msg });
    var h = t.querySelector("h2");
    if (h && h.nextSibling) t.insertBefore(st, h.nextSibling); else t.appendChild(st);
  }

  function viewSettings(after) {
    loading();
    Promise.all([api("/api/me"), api("/api/settings")]).then(function (r) {
      var me = r[0], st = r[1], b = clear();
      setTitle("設定");
      var root = document.documentElement;

      // 保存の状態は節ごとの欄（aria-live）で知らせる。送信中は押せなくする（2026-10-06 点検「保存が伝わらない」）
      var seq = 0;
      function choice(cur, opts, onPick) {
        var hid = "np-set-h-" + (++seq);
        var row = el("div", { "class": "np-choice", role: "group", "aria-labelledby": hid });
        var st = el("span", { "class": "np-status", role: "status", "aria-live": "polite" });
        opts.forEach(function (o) {
          var bt = el("button", { type: "button", text: o.label, "aria-pressed": String(o.value === cur) });
          bt.addEventListener("click", function () {
            var all = row.querySelectorAll("button");
            Array.prototype.forEach.call(all, function (x) { x.setAttribute("disabled", "disabled"); });
            st.textContent = "保存しています…";
            onPick(o.value).then(function () {
              Array.prototype.forEach.call(all, function (x) { x.setAttribute("aria-pressed", String(x === bt)); });
              st.textContent = "保存しました";
            }).catch(function (e) { st.textContent = "保存できませんでした: " + e.message; })
              .then(function () { Array.prototype.forEach.call(all, function (x) { x.removeAttribute("disabled"); }); });
          });
          row.appendChild(bt);
        });
        return { row: row, status: st, id: hid };
      }
      function section(card, title, note, ch) {
        var w = el("div", { "class": "np-setting" });
        w.appendChild(el("h3", { id: ch.id, text: title }));
        if (note) w.appendChild(el("p", { "class": "np-sub", text: note }));
        w.appendChild(ch.row);
        w.appendChild(ch.status);
        card.appendChild(w);
      }
      function savePref(key) {
        return function (v) {
          var o = {}; o[key] = v;
          return post("/api/me/display", o).then(function () {
            if (key === "font") root.setAttribute("data-np-font", v);
            if (key === "density") root.setAttribute("data-np-density", v);
            if (key === "start") root.setAttribute("data-np-start", v);
          });
        };
      }
      var opt = {};
      me.pref_options.forEach(function (o) { opt[o.key] = o; });

      // 表示
      var disp = el("div", { "class": "np-card" });
      disp.appendChild(el("h2", { text: "表示（" + (me.name || me.user_id) + " さんの画面だけ）" }));
      disp.appendChild(el("p", { "class": "np-sub", text: "ほかの人の画面は変わりません。別の端末で開いても同じ見え方になります。" }));
      section(disp, "配色", "「端末に合わせる」は、パソコンやスマホの明るさの設定に従います。",
        choice(me.theme, me.themes.map(function (t) { return { value: t[0], label: t[1] }; }), function (v) {
          return post("/api/me/display", { theme: v }).then(function () {
            if (v === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", v);
          });
        }));
      ["font", "density"].forEach(function (k) {
        section(disp, opt[k].label, null, choice(me.prefs[k], opt[k].options, savePref(k)));
      });
      section(disp, opt.start.label, "アプリを開いたとき（アドレスに画面の指定が無いとき）に出す画面です。",
        choice(me.prefs.start, opt.start.options, savePref("start")));
      // ログインを保つ長さ（2026-10-13 全アプリをカレンダーと同じに）。選択肢はサーバーの一覧から出す
      if (me.session_choices) {
        var defLabel = (me.session_choices.filter(function (c) { return c[0] === me.session_default; })[0] || [])[1] || me.session_default;
        section(disp, "ログインを保つ", "既定は「" + defLabel + "」です。共用のパソコンや、席を離れることがある端末では短くしてください。"
          + "時間で選ぶと、操作しないままその時間がたったときに切れます。変えると、いまのログインにもすぐ効きます。",
          choice(me.session_keep, me.session_choices.map(function (c) { return { value: c[0], label: c[1] }; }), function (v) {
            return post("/api/me/session-keep", { keep: v });
          }));
      }
      b.appendChild(disp);

      // トレンドの見せ方
      var tr = el("div", { "class": "np-card" });
      tr.appendChild(el("h2", { text: "トレンド（FCTR）の見せ方" }));
      tr.appendChild(el("p", { "class": "np-sub", text: "トレンド画面の表示だけが変わります。月次レポートと機会カレンダーは、いつもの見せ方（上位3）のままです。" }));
      ["trend_top", "trend_order", "trend_faded"].forEach(function (k) {
        section(tr, opt[k].label, null, choice(me.prefs[k], opt[k].options, savePref(k)));
      });
      tr.appendChild(el("p", { "class": "np-sub", text: "変えた見せ方は、トレンド画面を開き直すと効きます。" }));
      tr.appendChild(btnRow([navBtn("#/trends", "トレンド画面を開く")]));
      b.appendChild(tr);

      // 操作マニュアル
      var mc = el("div", { "class": "np-card" });
      mc.appendChild(el("h2", { text: "操作マニュアル" }));
      mc.appendChild(el("p", { "class": "np-sub", text: "画面ごとに、何をするところか・よく使う操作を書いています。" }));
      mc.appendChild(btnRow([manualTabBtn("操作マニュアルを別のタブで開く"), navBtn("#/manual", "このタブで開く", "sm")]));
      mc.appendChild(el("p", { "class": "np-sub", text: "どの画面からでも、上の帯の右の「使い方 ↗」（狭い画面では「？」）で、その画面の説明を別のタブに開けます。" }));
      b.appendChild(mc);

      // カレンダーへのタスク（FR-121・ADR-100）
      var cc = el("div", { "class": "np-card" });
      cc.appendChild(el("h2", { text: "カレンダー（Calendar アプリ）へのタスク" }));
      cc.appendChild(el("p", { "class": "np-sub", text: "期限と担当の入ったタスク（案件のタスク・案件外の仕事）を、担当者のタスクとしてカレンダーへ送ります。正は NEW PRODUCT で、カレンダーで変えた題や期限は次の同期で戻ります。完了・未完了だけはカレンダーからも変えられます。" }));
      var ccs = el("p", { "class": "np-note", text: "読み込み中…" });
      cc.appendChild(ccs);
      api("/api/settings/calfc-tasks").then(function (c) {
        var sk = c.skipped || {};
        ccs.textContent = (c.configured ? "" : "鍵がありません（" + c.why + "）。 ")
          + "送る対象 " + c.target + " 件／送った " + c.sent + " 件（最後 " + (c.last_sent_at || "—") + "）／送らない: 期限なし " + (sk["期限なし"] || 0) + " 件・担当なし " + (sk["担当なし"] || 0) + " 件";
        if (c.last_sync) {
          var ls = c.last_sync;
          cc.appendChild(el("p", { "class": ls.error ? "np-alert" : "np-note", text: (ls.error ? "要対応: " : "") + "最後の同期（" + (c.last_sync_at || "—") + "）: "
            + (ls.error ? "止まりました: " + ls.error : "送った " + ls.sent + " 件・消した " + ls.deleted + " 件")
            + (ls.unsendable && Object.keys(ls.unsendable).length ? "／送れない " + Object.keys(ls.unsendable).length + " 件（" + Object.keys(ls.unsendable).map(function (k) { return ls.unsendable[k]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join("・") + "）" : "") }));
        }
        if (me.role === "admin") {
          var sb = el("button", { type: "button", "class": "np-btn", text: "いま送り直す" });
          var sm = el("p", { "class": "np-note", role: "status" });
          sb.addEventListener("click", function () {
            sb.setAttribute("disabled", "disabled"); sm.textContent = "送っています…";
            post("/api/settings/calfc-tasks/sync", {}).then(function (r) {
              sm.textContent = r.error ? "止まりました: " + r.error : "送った " + r.sent + " 件・消した " + r.deleted + " 件";
            }).catch(function (e) { sm.textContent = "できませんでした: " + e.message; }).then(function () { sb.removeAttribute("disabled"); });
          });
          cc.appendChild(btnRow([sb])); cc.appendChild(sm);
        }
      }).catch(function (e) { ccs.textContent = e.message; });
      b.appendChild(cc);

      // データの登録（ADR-060〜）。重い登録は別の画面に分ける
      var dc = el("div", { "class": "np-card" });
      dc.appendChild(el("h2", { text: "データの登録" }));
      dc.appendChild(el("p", { "class": "np-sub", text: "このアプリが正本として持つデータを、画面から足したり直したりします。外注先・原材料・商品は CIP、利用者はカレンダーで登録します。" }));
      dc.appendChild(btnRow([navBtn("#/settings/events", "年間イベント・ライフイベント"),
        navBtn("#/settings/templates", "標準タスクのひな形・工数ポイント係数"),
        navBtn("#/settings/ideas-import", "アイデアの一括登録")]));
      b.appendChild(dc);

      // シートとの同期（点検 H-1・ADR-119）。並行運用の間、前回の同期の後にアプリで変わった行を管理者が確かめる
      var syc = el("div", { "class": "np-card", id: "np-set-sheetsync" });
      syc.appendChild(el("h2", { text: "進捗管理シートとの同期" }));
      b.appendChild(syc);
      api("/api/sheet-sync").then(function (d) {
        syc.appendChild(el("p", { "class": "np-sub", text: (d.phase === "parallel"
          ? mdLabel(d.sheet_until) + " までは進捗管理シートが正です。11/3 から並行運用の終わりまで、毎朝 7:30 ごろにシートの内容をアプリへ写します（衝突があるときは写さずに確かめます）。"
            + "下の行は、前回写した後にアプリで進捗・期限などが変わった行で、次の同期ではシートの値が入りません。シートとアプリのどちらかに揃えてください。"
          : "アプリが正になりました。シートからは写しません（同期の道具も、切り替えの日からは動かないようにしてあります）。") }));
        syc.appendChild(el("p", null, [txt("前回の同期: "), el("strong", { text: d.last_sheet_date ? "シートの " + d.last_sheet_date + " の内容" : "まだありません" }),
          txt(d.last_applied_at ? "（" + d.last_applied_at.slice(0, 16).replace("T", " ") + " に写しました）" : "")]));
        if (d.phase !== "parallel") return;
        if (!d.rows.length) { syc.appendChild(el("p", { "class": "np-note", text: "シートと違う行はありません。" })); return; }
        syc.appendChild(el("p", null, [tag("シートと違う " + d.rows.length + " 件", "alert")]));
        syc.appendChild(table(["案件", "タスク", "いまの進捗", "期限"], d.rows.map(function (x) {
          return el("tr", null, [
            el("td", null, [x.project_id ? el("a", { href: "#/projects/" + encodeURIComponent(x.project_id), text: x.project }) : txt(x.project)]),
            el("td", { text: x.title }), el("td", { text: x.status }), el("td", { "class": "np-nowrap", text: dash(x.due_on) })]);
        })));
      }).catch(function (e) { syc.appendChild(el("p", { "class": "np-err", text: e.message })); });

      // 自動化依頼（2026-10-19 十文字さん「設定内に移動してほしい」。それまではタスクの画面の下にあった）
      var auc = el("div", { "class": "np-card", id: "np-set-automation" });
      auc.appendChild(el("h2", { text: "自動化依頼" }));
      auc.appendChild(el("p", { "class": "np-sub", text: "手でやっている作業を自動化したいときに出します。作業名だけで出せます（そのあと8つの質問で要件にします）。出した依頼の状態もここから見られます。" }));
      auc.appendChild(btnRow([navBtn("#/automation", "自動化依頼を開く")]));
      b.appendChild(auc);

      // アプリ全体の設定（ADR-059）。変えられる人にだけ「変える」を出す。**根拠が必須**、空欄は未設定に戻す
      var ac = el("div", { "class": "np-card", id: "np-set-app" });
      ac.appendChild(el("h2", { text: "アプリ全体の設定（全員に効くもの）" }));
      ac.appendChild(el("p", { "class": "np-sub", text: "数え方の基準になる値です。全員が見られます。「未設定」は 0 ではなく、まだ決まっていないという意味です。変えた記録は下の「変更の記録」に残ります。" }));
      var groups = {};
      st.rows.forEach(function (x) { (groups[x.group] = groups[x.group] || []).push(x); });
      var setRows = [];
      Object.keys(groups).forEach(function (gname) {
        setRows.push(el("tr", { "class": "np-sep" }, [el("td", { colspan: "5", text: gname })]));
        setRows = setRows.concat(groups[gname].map(function (x) {
          var v = (x.value === null || x.value === "") ? "未設定" : x.value + (x.unit ? " " + x.unit : "");
          if (x.kind === "bool" && x.value !== null) v = x.value === "1" ? "使う" : "使わない";
          var act = el("td");
          if (x.editable) {
            var bt = el("button", { type: "button", text: "変える" });
            bt.addEventListener("click", function () {
              if (act.querySelector("form")) return;
              var f = el("form", { "class": "np-inline" });
              var vi = el("input", { name: "value", size: x.key === "automation.chatwork_rooms_by_category" ? "40" : "8", "aria-label": x.label, value: x.value === null ? "" : String(x.value) });
              var ri = el("input", { name: "reason", size: "24", "aria-label": "根拠", placeholder: "根拠（必須）" });
              [vi, ri, el("button", { type: "submit", text: "保存" })].forEach(function (n) { f.appendChild(n); });
              f.appendChild(el("span", { "class": "np-sub", text: " 空欄で保存すると未設定に戻ります" }));
              f.addEventListener("submit", function (ev) {
                ev.preventDefault();
                post("/api/settings/value", { key: x.key, value: vi.value, reason: ri.value })
                  .then(function () { viewSettings({ id: "np-set-app", msg: "「" + x.label + "」を保存しました（変更の記録に残りました）" }); })
                  .catch(function (e) { f.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
              });
              act.appendChild(f);
            });
            act.appendChild(bt);
          } else {
            act.appendChild(el("span", { "class": "np-sub", text: x.locked_why || x.who }));
          }
          return el("tr", null, [el("td", { text: x.label }), el("td", { text: v }),
            el("td", { text: x.updated_at ? x.updated_at + " " + dash(x.updated_by) : "—" }),
            el("td", null, [txt(x.desc), x.note ? el("div", { "class": "np-sub", text: x.note }) : null]), act]);
        }));
      });
      ac.appendChild(table(["項目", "いまの値", "最終更新", "説明", ""], setRows));
      b.appendChild(ac);

      // 業務ロール（ADR-059）。全員に見せる。付け外しはアプリ権限 admin（十文字さんの選択）
      var rc = el("div", { "class": "np-card", id: "np-set-roles" });
      var R = st.roles;
      // 担当区分（誰の業務か）と、承認できる人（ゲート・年間プラン）を分けて出す（2026-10-23 石原さんの依頼書 §3・ADR-123）
      rc.appendChild(el("h2", { text: "担当区分と、承認できる人" }));
      rc.appendChild(el("p", { "class": "np-sub", text: "「担当区分」は、タスクが誰の業務かを表します（「自分のやること」に出るタスクが決まります）。"
        + "「承認できる人」は、ゲートや年間プランを承認できる資格です。どちらもアプリの管理者かどうかとは別です。"
        + (R.can_edit ? "印を押すと付け外しできます。" : "付け外しできるのは、アプリ権限が管理者（admin）の人です。")
        + "利用者そのものの追加は、カレンダーの ☰ →「人とアプリ」で行います。" }));
      function roleMatrix(title, note, cols, have, kind) {
        rc.appendChild(el("h3", { text: title }));
        if (note) rc.appendChild(el("p", { "class": "np-sub", text: note }));
        rc.appendChild(table(["利用者"].concat(cols.map(function (r) { return r.label; })), R.people.map(function (p) {
          var mine = have[p.user_id] || [];
          return el("tr", null, [el("td", { text: p.name + "（" + p.user_id + "）" })].concat(cols.map(function (r) {
            var has = mine.indexOf(r.code) >= 0, td = el("td");
            if (!R.can_edit) { td.appendChild(txt(has ? "あり" : "—")); return td; }
            var bt = el("button", { type: "button", text: has ? "あり" : "—", "aria-pressed": String(has),
              "aria-label": p.name + " の " + title + "「" + r.label + "」" + (has ? "を外す" : "を付ける") });
            bt.addEventListener("click", function () {
              if (!window.confirm(p.name + " さんの" + title + "「" + r.label + "」を" + (has ? "外します" : "付けます") + "。よろしいですか")) return;
              post("/api/settings/role", { user_id: p.user_id, role: r.code, on: has ? "0" : "1", kind: kind })
                .then(function () { viewSettings({ id: "np-set-roles", msg: p.name + " さんの" + title + "「" + r.label + "」を" + (has ? "外しました" : "付けました") }); })
                .catch(function (e) { td.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            td.appendChild(bt);
            return td;
          })));
        })));
      }
      roleMatrix("担当区分（誰の業務か）", "他部署パートさんはログインが無いので、ここには出ません（タスクの担当区分としてだけ使います）。",
        R.roles.filter(function (r) { return r.code !== "part"; }), R.members, "task");
      roleMatrix("承認できる人（ゲート・年間プラン）", "G1・G5・G6 は商品開発部管理者、G2 は商品開発部管理者か社長、G3 と年間プランの承認は社長、G4 は生産部か商品開発部管理者の資格で承認します。",
        R.approval_roles || [], R.approvals || {}, "approval");
      b.appendChild(rc);

      // 変更の記録（全員に見せる）
      var lc = el("div", { "class": "np-card", id: "np-set-log" });
      lc.appendChild(el("h2", { text: "変更の記録（全員に効くもの・新しい順）" }));
      if (!st.log.length) lc.appendChild(el("p", { "class": "np-note", text: "まだありません。" }));
      else lc.appendChild(table(["いつ", "誰が", "何を", "前 → 後", "根拠"], st.log.map(function (x) {
        var what = x.label || x.action_label || x.action;
        var ba = x.before !== undefined && x.before !== null || x.after !== undefined && x.after !== null
          ? (x.before === null || x.before === undefined ? "未設定" : x.before) + " → " + (x.after === null || x.after === undefined ? "未設定" : x.after)
          : (x.detail && x.detail.role ? x.target + " / " + x.detail.role : dash(x.target));
        return el("tr", null, [el("td", { text: x.at }), el("td", { text: dash(x.user_id) }), el("td", { text: what }),
          el("td", { text: ba }), el("td", { text: dash(x.reason) })]);
      })));
      b.appendChild(lc);
      afterSave(after);
    }).catch(fail);
  }

  /** 年間イベント・ライフイベントの登録（ADR-060）。**消さない**（使わない にする）。日付は原文のまま */
  function viewEvents(after) {
    loading();
    api("/api/settings/events").then(function (d) {
      var b = clear();
      setTitle("年間イベント・ライフイベント");
      b.appendChild(btnRow([navBtn("#/settings", "← 設定へ戻る", "back"), navBtn("#/opportunities", "機会カレンダーを開く", "back")]));
      b.appendChild(el("p", { "class": "np-sub", text: "機会カレンダーの元になる暦です。いま使っているのは 年間イベント " + d.count["年間イベント"]
        + "・ライフイベント " + d.count["ライフイベント"] + "（最終更新 " + (d.last ? d.last.edited_at + " " + d.last.edited_by : "—") + "）。"
        + "消さずに「使わない」にすると、機会カレンダーから外れます。名前を直すと、策定中の年間プランの枠の名前も付け替えます。" }));
      if (!d.can_edit) b.appendChild(el("p", { "class": "np-note", text: "登録・修正できるのは、商品開発部・管理者・社長の業務ロールの人です。" }));
      var editing = { row: null };

      function form(kind, r) {
        var f = el("form", { "class": "np-field" });
        r = r || {};
        f.appendChild(el("h3", { text: r.id ? "直す: " + r.label : kind + "を足す" }));
        function inp(name, label, size, val, extra) {
          var a = { name: name, size: size || "10", value: val === null || val === undefined ? "" : String(val) };
          if (extra) Object.keys(extra).forEach(function (k) { a[k] = extra[k]; });
          return el("label", null, [label + " ", el("input", a)]);
        }
        function chk(name, label, on) {
          var c = el("input", { type: "checkbox", name: name });
          if (on) c.setAttribute("checked", "checked");
          return el("label", null, [c, " " + label]);
        }
        var p1 = el("p", null, [inp("label", "名前（必須）", 18, r.label)]);
        if (kind === "年間イベント") {
          p1.appendChild(txt(" ")); p1.appendChild(inp("month", "月（必須）", 3, r.month, { inputmode: "numeric" }));
          p1.appendChild(txt(" ")); p1.appendChild(inp("day", "日付（書いたまま残します）", 16, r.day, { placeholder: "例: 11月15日前後の土日" }));
        }
        f.appendChild(p1);
        // 点は両方の種類で同じ軸（FR-176）。年間イベントは元表に点が無いので、入れるまで未設定
        var p2 = el("p");
        d.axes.forEach(function (a) { p2.appendChild(inp(a.key, a.label + "（0〜" + a.max + "）", 3, r[a.key], { inputmode: "numeric" })); p2.appendChild(txt(" ")); });
        p2.appendChild(inp("priority", "優先順位", 3, r.priority, { inputmode: "numeric" }));
        f.appendChild(p2);
        f.appendChild(el("p", { "class": "np-sub", text: "総合点は自動で計算します（購買意欲×2 ＋ 写真親和性 ＋ 発生頻度×2、満点40）。3つそろわないと未設定のままです。" + (kind === "年間イベント" ? "年間イベントもライフイベントと同じ軸で付けます（点の無いものは機会カレンダーで「未設定」）。" : "") }));
        if (kind === "年間イベント") {
          f.appendChild(el("p", null, [chk("sellable", "販売可能性が高い", r.sellable), txt(" "), inp("note", "メモ", 24, r.note)]));
        } else {
          f.appendChild(el("p", null, [chk("sellable", "販売可能性が高い", r.sellable), txt(" "), chk("product_gap", "商品が作れていない", r.product_gap), txt(" "),
            inp("product_ideas", "商品例", 24, r.product_ideas), txt(" "), inp("note", "メモ", 18, r.note)]));
        }
        var bar = el("p", null, [el("button", { type: "submit", text: r.id ? "直す" : "足す" })]);
        f.appendChild(bar);
        function send(confirm) {
          var o = { kind: kind, id: r.id || "", confirm: confirm ? "1" : "" };
          ["label", "month", "day", "note", "priority", "product_ideas"].concat(d.axes.map(function (a) { return a.key; })).forEach(function (k) {
            if (f.elements[k]) o[k] = f.elements[k].value; });
          ["sellable", "product_gap"].forEach(function (k) { if (f.elements[k]) o[k] = f.elements[k].checked ? "1" : ""; });
          post("/api/settings/events", o).then(function (res) {
            if (res.similar) {
              if (window.confirm("似た名前があります: " + res.similar.map(function (x) { return x.label; }).join("、") + "\n別のものとして保存しますか？")) send(true);
              return;
            }
            viewEvents({ id: kind === "年間イベント" ? "np-ev-annual" : "np-ev-life", msg: "「" + f.elements.label.value + "」を保存しました" });
          }).catch(function (e) { bar.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
        }
        f.addEventListener("submit", function (ev) { ev.preventDefault(); send(false); });
        return f;
      }

      ["年間イベント", "ライフイベント"].forEach(function (kind) {
        var c = el("div", { "class": "np-card", id: kind === "年間イベント" ? "np-ev-annual" : "np-ev-life" });
        c.appendChild(el("h2", { text: kind }));
        var rows = d.rows.filter(function (r) { return r.kind === kind; });
        var head = kind === "年間イベント" ? ["名前", "月", "日付（原文）", "総合", "購買意欲", "写真", "頻度", "優先", "販売可能性", "枠", "状態", "出どころ", ""]
          : ["名前", "総合", "購買意欲", "写真", "頻度", "優先", "商品が作れていない", "枠", "状態", "出どころ", ""];
        var slot = el("div");
        c.appendChild(table(head, rows.map(function (r) {
          var act = el("td");
          if (d.can_edit) {
            var e1 = el("button", { type: "button", text: "直す" });
            e1.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(kind, r)); slot.scrollIntoView({ block: "nearest" }); });
            var e2 = el("button", { type: "button", text: r.active ? "使わない" : "使う" });
            e2.addEventListener("click", function () {
              if (r.active && !window.confirm("「" + r.label + "」を使わないにします。機会カレンダーから外れます（既存の枠の記録は残ります）。よろしいですか")) return;
              post("/api/settings/events/active", { id: r.id, on: r.active ? "0" : "1" }).then(function () {
                viewEvents({ id: kind === "年間イベント" ? "np-ev-annual" : "np-ev-life", msg: "「" + r.label + "」を" + (r.active ? "使わないにしました" : "使うに戻しました") }); })
                .catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
            });
            act.appendChild(e1); act.appendChild(txt(" ")); act.appendChild(e2);
          }
          var common = [el("td", { text: r.slots ? r.slots + " 件" : "—" }), el("td", { text: r.active ? "使う" : "使わない" }), el("td", { text: r.origin }), act];
          var sc = [el("td", { "class": "np-num", text: r.total === null ? "未設定" : String(r.total) }),
            el("td", { "class": "np-num", text: dash(r.gift_intent) }), el("td", { "class": "np-num", text: dash(r.photo_fit) }),
            el("td", { "class": "np-num", text: dash(r.frequency) }), el("td", { "class": "np-num", text: dash(r.priority) })];
          if (kind === "年間イベント") return el("tr", null, [el("td", { text: r.label }), el("td", { "class": "np-num", text: dash(r.month) }),
            el("td", { text: dash(r.day) })].concat(sc, [el("td", { text: r.sellable ? "高い" : "—" })], common));
          return el("tr", null, [el("td", { text: r.label }), el("td", { "class": "np-num", text: r.total === null ? "未設定" : String(r.total) }),
            el("td", { "class": "np-num", text: dash(r.gift_intent) }), el("td", { "class": "np-num", text: dash(r.photo_fit) }),
            el("td", { "class": "np-num", text: dash(r.frequency) }), el("td", { "class": "np-num", text: dash(r.priority) }),
            el("td", { text: r.product_gap ? "印あり" : "—" })].concat(common));
        })));
        c.appendChild(slot);
        if (d.can_edit) {
          var add = el("button", { type: "button", "class": "np-btn", text: kind + "を足す" });
          add.addEventListener("click", function () { while (slot.firstChild) slot.removeChild(slot.firstChild); slot.appendChild(form(kind, null)); });
          c.appendChild(el("p", { "class": "np-btnrow" }, [add]));
        }
        b.appendChild(c);
      });
      afterSave(after);
    }).catch(fail);
  }

  /** 標準タスクのひな形と係数（ADR-061）。版1は種データ。改訂は下書き → 使い始める。起こし済みの案件は変えない */
  function viewTemplates() {
    loading();
    api("/api/settings/templates").then(function (d) {
      var b = clear();
      setTitle("標準タスクのひな形・工数ポイント係数");
      b.appendChild(btnRow([navBtn("#/settings", "← 設定へ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-sub", text: "案件を起こしたときに並ぶタスクの元です。改訂は「下書き」で作り、差を見てから使い始めます。使い始めた後に起こす案件から効き、起こし済みの案件のタスクは変わりません。" }));
      if (!d.can_edit) b.appendChild(el("p", { "class": "np-note", text: "変えられるのは、商品開発部・管理者・社長の業務ロールの人です。" }));
      b.appendChild(table(["開発タイプ", "使用中の版", "実作業", "実作業 h", "予備 h", "時間未定", "工数ポイント係数", "下書き", ""], d.flows.map(function (f) {
        var sm = f.summary;
        return el("tr", null, [el("td", { text: f.label }),
          el("td", { text: "版" + f.version + (f.version === 1 ? "（種データ）" : "") }),
          el("td", { "class": "np-num", text: f.has_template ? sm.n + " 行" : "標準タスク未定義" }),
          el("td", { "class": "np-num", text: f.has_template ? String(sm.work_hours) : "—" }),
          el("td", { "class": "np-num", text: String(sm.reserve_hours) }),
          el("td", { "class": "np-num", text: sm.unknown_rows + " 行" }),
          el("td", { text: f.effort_point === null ? "未確定" : String(f.effort_point) }),
          el("td", { text: f.draft ? "版" + f.draft + " を作成中" : "—" }),
          el("td", null, [navBtn("#/settings/templates/" + f.code, d.can_edit ? "開く・直す" : "開く", "sm")])]);
      })));
      b.appendChild(el("p", { "class": "np-sub", text: "合計は開発タイプごとの1本分です。予備時間（旧テンプレートの半分・1人分）はここでは変えません。" }));
    }).catch(fail);
  }

  function viewTemplate(code) {
    loading();
    var P = "/api/settings/templates/" + encodeURIComponent(code);
    api(P).then(function (d) {
      var b = clear(), f = d.flow;
      setTitle("ひな形: " + f.label);
      b.appendChild(btnRow([navBtn("#/settings/templates", "← ひな形の一覧へ戻る", "back")]));
      function err(node, e) { node.appendChild(el("span", { "class": "np-err", text: " " + e.message })); }
      function act(name, body, after) { return post(P + "/" + name, body || {}).then(after || function () { viewTemplate(code); }); }
      var rl = {}; d.roles.forEach(function (r) { rl[r.code] = r.label; });

      // 工数ポイント係数
      var ec = el("div", { "class": "np-card" });
      ec.appendChild(el("h2", { text: "工数ポイント係数" }));
      ec.appendChild(el("p", { text: "いまの値: " + (f.effort_point === null ? "未確定" : f.effort_point)
        + (f.effort_point_note ? "（" + f.effort_point_note + "）" : "") + (f.decided_at ? "　決めた人: " + f.decided_by + "・" + f.decided_at : "") }));
      if (d.can_edit) {
        var ef = el("form", { "class": "np-inline" });
        var ev = el("input", { name: "value", size: "5", "aria-label": "係数", value: f.effort_point === null ? "" : String(f.effort_point) });
        var er = el("input", { name: "reason", size: "28", "aria-label": "根拠", placeholder: "根拠（必須）" });
        [txt("係数 "), ev, er, el("button", { type: "submit", text: "決める" }), el("span", { "class": "np-sub", text: " 空欄で未確定に戻します" })].forEach(function (x) { ef.appendChild(x); });
        ef.addEventListener("submit", function (e) { e.preventDefault(); act("effort", { value: ev.value, reason: er.value }).catch(function (x) { err(ef, x); }); });
        ec.appendChild(ef);
      }
      b.appendChild(ec);

      function rowsTable(rows, editable) {
        return table(["#", "タスク", "担当の業務ロール", "標準 h", "種類", ""], rows.map(function (r) {
          var a = el("td");
          if (editable && r.kind !== "予備") {
            [["↑", "1"], ["↓", "0"]].forEach(function (m) {
              var bt = el("button", { type: "button", text: m[0], "aria-label": (m[1] === "1" ? "上へ" : "下へ") + "：" + r.title });
              bt.addEventListener("click", function () { act("row-move", { id: r.id, up: m[1] }).catch(function (x) { err(a, x); }); });
              a.appendChild(bt); a.appendChild(txt(" "));
            });
            var ed = el("button", { type: "button", text: "直す" });
            ed.addEventListener("click", function () { slot.textContent = ""; slot.appendChild(rowForm(r)); slot.scrollIntoView({ block: "nearest" }); });
            var dl = el("button", { type: "button", text: "消す" });
            dl.addEventListener("click", function () {
              if (!window.confirm("「" + r.title + "」を下書きから消します。よろしいですか")) return;
              act("row-delete", { id: r.id }).catch(function (x) { err(a, x); });
            });
            a.appendChild(ed); a.appendChild(txt(" ")); a.appendChild(dl);
          }
          return el("tr", null, [el("td", { "class": "np-num", text: String(r.seq) }), el("td", { text: r.title }),
            el("td", { text: rl[r.role] || r.role }), el("td", { "class": "np-num", text: r.standard_hours === null ? "未定" : String(r.standard_hours) }),
            el("td", { text: r.kind }), a]);
        }));
      }
      var slot = el("div");
      function rowForm(r) {
        r = r || {};
        var fm = el("form", { "class": "np-inline" });
        var ti = el("input", { name: "title", size: "28", "aria-label": "タスク名", value: r.title || "", placeholder: "タスク名" });
        var ro = el("select", { name: "role", "aria-label": "担当の業務ロール" });
        d.roles.forEach(function (x) { var o = el("option", { value: x.code, text: x.label }); if (x.code === r.role) o.setAttribute("selected", "selected"); ro.appendChild(o); });
        var hi = el("input", { name: "standard_hours", size: "5", "aria-label": "標準時間（h）", value: r.standard_hours === null || r.standard_hours === undefined ? "" : String(r.standard_hours), placeholder: "h" });
        [ti, ro, hi, el("button", { type: "submit", text: r.id ? "直す" : "足す" })].forEach(function (x) { fm.appendChild(x); });
        fm.addEventListener("submit", function (e) {
          e.preventDefault();
          act("row", { id: r.id || "", title: ti.value, role: ro.value, standard_hours: hi.value }).catch(function (x) { err(fm, x); });
        });
        return fm;
      }

      // 下書き
      var dc = el("div", { "class": "np-card" });
      if (d.draft) {
        var dr = d.draft, sm = dr.summary;
        dc.appendChild(el("h2", { text: "下書き 版" + dr.version + "（" + dr.created_by + "・" + dr.created_at + "）" }));
        dc.appendChild(el("p", { "class": "np-sub", text: "実作業 " + sm.n + " 行・" + sm.work_hours + " h" + (sm.unknown_rows ? "（時間未定 " + sm.unknown_rows + " 行。全行に入れるまで使い始められません）" : "") + "・予備 " + sm.reserve_hours + " h" }));
        var df = dr.diff;
        dc.appendChild(el("h3", { text: "いまの版（版" + d.current.version + "）との差" }));
        var ul = el("ul", { "class": "np-miss" });
        ul.appendChild(el("li", { text: "足した行: " + (df.added.length ? df.added.join("、") : "なし") }));
        ul.appendChild(el("li", { text: "消した行: " + (df.removed.length ? df.removed.join("、") : "なし") }));
        ul.appendChild(el("li", { text: "時間を変えた行: " + (df.changed.length ? df.changed.map(function (c) { return c.title + "（" + (c.before === null ? "未定" : c.before) + " → " + (c.after === null ? "未定" : c.after) + " h）"; }).join("、") : "なし") }));
        dc.appendChild(ul);
        dc.appendChild(table(["担当の業務ロール", "いまの版 h", "下書き h"], df.by_role.map(function (x) {
          return el("tr", null, [el("td", { text: x.role }), el("td", { "class": "np-num", text: String(x.before) }), el("td", { "class": "np-num", text: String(x.after) })]); })));
        dc.appendChild(el("h3", { text: "下書きの行" }));
        dc.appendChild(rowsTable(dr.rows, d.can_edit));
        dc.appendChild(slot);
        if (d.can_edit) {
          var add = el("button", { type: "button", "class": "np-btn", text: "行を足す" });
          add.addEventListener("click", function () { slot.textContent = ""; slot.appendChild(rowForm(null)); });
          var go1 = el("form", { "class": "np-inline" });
          var why = el("input", { name: "reason", size: "30", "aria-label": "改訂の理由", placeholder: "改訂の理由（必須）" });
          [why, el("button", { type: "submit", text: "この下書きを使い始める" })].forEach(function (x) { go1.appendChild(x); });
          go1.addEventListener("submit", function (e) {
            e.preventDefault();
            if (!window.confirm("版" + dr.version + " を使い始めます。これから起こす案件のタスクが、この版になります（起こし済みの案件は変わりません）。よろしいですか")) return;
            act("activate", { reason: why.value }).catch(function (x) { err(go1, x); });
          });
          var ds = el("button", { type: "button", text: "下書きを捨てる" });
          ds.addEventListener("click", function () {
            if (!window.confirm("下書き 版" + dr.version + " を捨てます。よろしいですか")) return;
            act("discard").catch(function (x) { err(dc, x); });
          });
          dc.appendChild(el("p", { "class": "np-btnrow" }, [add]));
          dc.appendChild(go1);
          dc.appendChild(el("p", { "class": "np-btnrow" }, [ds]));
        }
      } else {
        dc.appendChild(el("h2", { text: "改訂" }));
        dc.appendChild(el("p", { "class": "np-sub", text: d.current.rows.length ? "いまの版を写して下書きを作り、行を足す・直す・消す・並べ替えます。" : "この開発タイプには標準タスクがありません。空の下書きから作ります。" }));
        if (d.can_edit) {
          var nd = el("button", { type: "button", "class": "np-btn", text: "改訂版を作る（下書き）" });
          nd.addEventListener("click", function () { act("draft").catch(function (x) { err(dc, x); }); });
          dc.appendChild(el("p", { "class": "np-btnrow" }, [nd]));
        }
      }
      b.appendChild(dc);

      // 使用中の版
      var cc = el("div", { "class": "np-card" });
      cc.appendChild(el("h2", { text: "使用中の版（版" + d.current.version + (d.current.version === 1 ? "・種データ" : "") + "）" }));
      if (!d.current.rows.length) cc.appendChild(el("p", { "class": "np-note", text: "標準タスク未定義です。" }));
      else cc.appendChild(rowsTable(d.current.rows, false));
      if (d.can_edit && d.current.version > 1) {
        var rv = el("form", { "class": "np-inline" });
        var rw = el("input", { name: "reason", size: "28", "aria-label": "戻す理由", placeholder: "戻す理由（必須）" });
        [rw, el("button", { type: "submit", text: "ひとつ前の版に戻す" })].forEach(function (x) { rv.appendChild(x); });
        rv.addEventListener("submit", function (e) { e.preventDefault(); act("revert", { reason: rw.value }).catch(function (x) { err(rv, x); }); });
        cc.appendChild(rv);
      }
      b.appendChild(cc);
    }).catch(fail);
  }

  /** アイデアの一括登録（ADR-062）。貼り付け → 確認（保存しない）→ 登録。取り消しは手が入っていない行だけ */
  function viewIdeasImport() {
    loading();
    api("/api/settings/ideas-import").then(function (d) {
      var b = clear();
      setTitle("アイデアの一括登録");
      b.appendChild(btnRow([navBtn("#/settings", "← 設定へ戻る", "back"), navBtn("#/ideas", "アイデアの一覧を開く", "back")]));
      if (!d.can_edit) { b.appendChild(el("p", { "class": "np-note", text: "一括登録できるのは、商品開発部・管理者・社長の業務ロールの人です。" })); }
      var c = el("div", { "class": "np-card" });
      c.appendChild(el("h2", { text: "貼り付ける" }));
      c.appendChild(el("p", { "class": "np-sub", text: "表計算ソフトの範囲をそのまま貼り付けるか、CSV を貼り付けます。1行目は見出しにしてください（商品案名・概要・想定ターゲット・起票経路・テーマ。商品案名は必須）。1回 " + d.max_rows + " 行まで。お客さまの情報（名前・メールアドレス・電話番号）は入れないでください。" }));
      var ta = el("textarea", { rows: "10", "aria-label": "貼り付ける内容", placeholder: "商品案名\t概要\t想定ターゲット\t起票経路\n…" });
      c.appendChild(el("div", { "class": "np-field" }, [ta]));     // 幅いっぱい（.np-field textarea）
      var og = el("select", { "aria-label": "起票経路が空の行に入れる経路" });
      og.appendChild(el("option", { value: "", text: "空欄の行は止める（既定）" }));
      d.origins.forEach(function (o) { og.appendChild(el("option", { value: o.code, text: "空欄の行はすべて「" + o.label + "」にする" })); });
      var pv = el("button", { type: "button", text: "確認する（まだ登録しません）" });
      c.appendChild(el("p", { "class": "np-btnrow" }, [og, pv]));
      var out = el("div");
      c.appendChild(out);
      b.appendChild(c);

      pv.addEventListener("click", function () {
        out.textContent = "";
        post("/api/settings/ideas-import/preview", { text: ta.value, default_origin: og.value }).then(function (r) {
          var cnt = Object.keys(r.count).map(function (k) { return k + " " + r.count[k]; }).join("・");
          out.appendChild(el("p", { "class": r.done ? "np-warn" : "np-note", text: (r.done ? "この内容はもう登録済みです。" : "") + "確認の結果: " + cnt }));
          var boxes = {};
          var order = { "止まる": 0, "貼り付けた中で重複": 1, "既にある": 2, "似た案あり": 3, "入る": 4 };
          var rows = r.rows.slice().sort(function (a, z) { return (order[a.state] - order[z.state]) || (a.line - z.line); });
          out.appendChild(el("p", { "class": "np-sub", text: "止まった行・入れない行を先に並べています。" }));
          out.appendChild(table(["入れる", "行", "商品案名", "起票経路", "テーマ", "判定", "理由・似た案"], rows.map(function (x) {
            var td = el("td");
            if (x.state === "入る" || x.state === "似た案あり") {
              var cb = el("input", { type: "checkbox", "aria-label": x.line + "行目を入れる" });
              if (x.include) cb.setAttribute("checked", "checked");
              boxes[x.line] = cb; td.appendChild(cb);
            } else td.appendChild(txt("—"));
            var why = x.why.join("／") + (x.similar ? "似た案: " + x.similar.map(function (s) { return s.title + "（" + s.id + "）"; }).join("、") : "")
              + (x.origin_note ? "　" + x.origin_note : "");
            return el("tr", null, [td, el("td", { "class": "np-num", text: String(x.line) }), el("td", { text: x.title || "（空）" }),
              el("td", { text: dash(x.origin || (x.origin_code ? "（" + x.origin_code + "）" : "")) }), el("td", { text: dash(x.theme) }),
              el("td", { text: x.state }), el("td", { text: why })]);
          })));
          if (!d.can_edit || r.done) return;
          var go1 = el("button", { type: "button", "class": "np-btn", text: "印を付けた行を登録する" });
          go1.addEventListener("click", function () {
            var ex = Object.keys(boxes).filter(function (k) { return !boxes[k].checked; });
            var n = Object.keys(boxes).length - ex.length;
            if (!n) { window.alert("登録する行がありません"); return; }
            if (!window.confirm(n + " 件を登録します。よろしいですか")) return;
            post("/api/settings/ideas-import/register", { text: ta.value, default_origin: og.value, token: r.token, exclude: ex.join(",") })
              .then(function (res) { window.alert(res.n + " 件を登録しました"); viewIdeasImport(); })
              .catch(function (e) { out.appendChild(el("p", { "class": "np-err", text: e.message })); });
          });
          out.appendChild(el("p", { "class": "np-btnrow" }, [go1]));
        }).catch(function (e) { out.appendChild(el("p", { "class": "np-err", text: e.message })); });
      });

      var hc = el("div", { "class": "np-card" });
      hc.appendChild(el("h2", { text: "これまでの一括登録" }));
      if (!d.batches.length) hc.appendChild(el("p", { "class": "np-note", text: "まだありません。" }));
      else hc.appendChild(table(["いつ", "誰が", "件数", ""], d.batches.map(function (x) {
        var td = el("td");
        if (d.can_edit) {
          var u = el("button", { type: "button", text: "取り消す" });
          u.addEventListener("click", function () {
            if (!window.confirm("この一括登録を取り消します。手が入っていない行だけを消し、採点・編集済みの行や案件につながった行は残します。よろしいですか")) return;
            post("/api/settings/ideas-import/undo", { token: x.token }).then(function (r) {
              window.alert("消した " + r.removed + " 件" + (r.kept.length ? "／残した " + r.kept.length + " 件: " + r.kept.map(function (k) { return k.title + "（" + k.why + "）"; }).join("、") : ""));
              viewIdeasImport();
            }).catch(function (e) { td.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
          });
          td.appendChild(u);
        }
        return el("tr", null, [el("td", { text: x.at }), el("td", { text: dash(x.by) }), el("td", { "class": "np-num", text: x.n + " 件" }), td]);
      })));
      b.appendChild(hc);
    }).catch(fail);
  }

  /** 販売計画シミュレーション（F-14・ADR-072）。過去の新商品の実績の分布から、本数ごとの年間売上の幅を出す。
   *  「目標 ÷ 本数」を単独で出さない（中央値の何倍が要るかを並べる）。工数の上限を超える案は、超える月を語で返す */
  function viewSimulate() {
    loading();
    var q = hashQuery();
    var qs = ["fy", "target", "share", "depts", "cands", "ep"].filter(function (k) { return q.get(k); })
      .map(function (k) { return k + "=" + encodeURIComponent(q.get(k)); });
    api("/api/simulate" + (qs.length ? "?" + qs.join("&") : "")).then(function (d) {
      var b = clear();
      setTitle("販売計画シミュレーション", "／ " + d.fy + "年度");
      b.appendChild(btnRow([navBtn("#/plan", "← プランへ戻る", "back")]));
      b.appendChild(el("p", { "class": "np-sub", text: "新商品を年間に何本出せば、売上目標に届くかを試算します。案を並べて比べ、社長が確定します。目標は、経営管理の承認済みの計画の○%として決めるか、金額で入れます。" }));

      // 入力
      var f = el("form", { "class": "np-inline" });
      function inp(name, label, size, val, ph) {
        return el("label", null, [label + " ", el("input", { name: name, size: size, value: val === null || val === undefined ? "" : String(val), placeholder: ph || "" })]);
      }
      var kp = d.keiei || {};
      var fromPlan = d.target_from_plan;
      [inp("fy", "年度", 5, d.fy), inp("share", "経営管理の計画の（%）", 4, fromPlan ? fromPlan.share_pct : q.get("share"), "例 6"),
       inp("target", "または 目標の金額（円・税込）", 12, fromPlan ? "" : d.target_yen, "例 12000000"),
       inp("cands", "比べる本数", 14, d.scenarios.map(function (x) { return x.n; }).join(","), "24,36,48,52"),
       inp("ep", "1本あたりの工数ポイント", 5, d.effort_point, ""), el("button", { type: "submit", text: "試算する" })]
        .forEach(function (x) { f.appendChild(x); });
      // 部門を選ぶ（経営管理の計画にある部門）。選ばなければ全部
      var chosen = (q.get("depts") || "").split(",").filter(Boolean);
      var dbox = el("div", { "class": "np-filters", role: "group", "aria-label": "目標の元にする部門" });
      (kp.depts || []).forEach(function (dp) {
        var cb = el("input", { type: "checkbox", name: "dept", value: dp.key });
        if (!chosen.length || chosen.indexOf(dp.key) >= 0) cb.setAttribute("checked", "checked");
        dbox.appendChild(el("label", null, [cb, " " + dp.label]));
      });
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var p = ["fy", "share", "target", "cands", "ep"].map(function (k) { var v = f.elements[k].value.trim(); return v ? k + "=" + encodeURIComponent(v) : null; }).filter(Boolean);
        var ds = Array.prototype.filter.call(dbox.querySelectorAll("input[name=dept]"), function (x) { return x.checked; }).map(function (x) { return x.value; });
        if (ds.length && ds.length < (kp.depts || []).length) p.push("depts=" + encodeURIComponent(ds.join(",")));
        location.hash = "#/simulate" + (p.length ? "?" + p.join("&") : "");
      });
      var ic = el("div", { "class": "np-card" });
      ic.appendChild(el("h2", { text: "前提" }));
      ic.appendChild(f);
      // 経営管理の承認済みの計画（読むだけ・複製しない）
      if (kp.why) ic.appendChild(el("p", { "class": "np-warn", text: kp.why }));
      else if (!kp.version) ic.appendChild(el("p", { "class": "np-note", text: d.fy + "年度の承認済みの計画が経営管理にありません。" + (kp.reason ? "（" + kp.reason + "）" : "") + "目標は金額で入れてください。" }));
      else {
        ic.appendChild(el("p", { "class": "np-sub", text: "経営管理の" + d.fy + "年度の計画 " + kp.version + "（" + kp.months[0] + "〜" + kp.months[kp.months.length - 1] + "・" + kp.months.length + "か月）。目標の元にする部門を選んでください。" }));
        ic.appendChild(dbox);
        ic.appendChild(table(["部門", "売上計画（年度の合計）"], kp.depts.map(function (dp) {
          return el("tr", null, [el("td", { text: dp.label }), el("td", { "class": "np-num", text: yen(dp.revenue) })]);
        })));
      }
      if (fromPlan) ic.appendChild(el("p", { "class": "np-note", text: "目標: " + yen(fromPlan.yen) + "（" + fromPlan.basis + "）" }));
      ic.appendChild(el("p", { "class": "np-sub", text: "1本あたりの工数ポイントの既定は、開発タイプの係数の平均（" + dash(d.effort_point_default) + "）です。月の枠と工数の上下限は設定ページの値、連休月の枠はカレンダーの営業日から決まります。" }));
      b.appendChild(ic);

      // 実績の分布
      var ds = d.distribution, dc = el("div", { "class": "np-card" });
      dc.appendChild(el("h2", { text: "過去の新商品の実績（発売から12か月）" }));
      if (!ds.n) dc.appendChild(el("p", { "class": "np-warn", text: ds.why }));
      else {
        dc.appendChild(table(["使った商品", "中央値", "真ん中の半分", "最大", "0円", "売上の8割を占める商品"], [el("tr", null, [
          el("td", { text: ds.range }), el("td", { "class": "np-num", text: yen(ds.median) }),
          el("td", { "class": "np-num", text: yen(ds.p25) + " 〜 " + yen(ds.p75) }), el("td", { "class": "np-num", text: yen(ds.max) }),
          el("td", { "class": "np-num", text: ds.zero + " 件（" + Math.round(ds.zero_rate * 1000) / 10 + "%）" }),
          el("td", { "class": "np-num", text: "上位 " + ds.top80 + " 商品" })])]));
        dc.appendChild(el("p", { "class": "np-sub", text: "売れ方は一部の商品に偏っています。平均で目標を置くと、ほとんどの商品が届かない分布です。最近発売して12か月そろわない " + ds.incomplete + " 商品は入れていません。" }));
        // 1商品あたりの幅（真ん中の半分＝下位25%〜上位25%・真ん中の線）。最大は文字で（帯に入れると他が潰れる）。平均は描かない
        dc.appendChild(chartCard("1商品の発売から12か月の売上（真ん中の半分と中央値）", ranges([
          { label: "1商品", lo: ds.p25, mid: ds.median, hi: ds.p75 }], { unit: "円", title: "過去の新商品の売上の幅" }), {
          lead: "中央値 " + yen(ds.median) + "・最大 " + yen(ds.max) + "・0円 " + ds.zero + " 件・上位 " + ds.top80 + " 商品で売上の8割" }));
      }
      b.appendChild(dc);

      // 案の比較
      var sc = el("div", { "class": "np-card" });
      sc.appendChild(el("h2", { text: "本数ごとの見込み" }));
      sc.appendChild(el("p", { "class": "np-sub", text: d.method + (d.scenarios[0] && d.scenarios[0].mix && d.scenarios[0].mix.note ? "　" + d.scenarios[0].mix.note + "。単価帯は、過去の表に単価が無いので出していません。" : "") }));
      if (d.scenarios.some(function (x) { return x.p50 !== undefined; })) {
        sc.appendChild(chartCard("本数ごとの年間売上の見込み（下振れ〜上振れの帯・太線が真ん中）", ranges(d.scenarios.map(function (x) {
          return { label: x.n + " 本", lo: x.p10, mid: x.p50, hi: x.p90,
            right: d.target_yen && x.reach_rate !== undefined ? "届く見込み " + x.reach_rate + "%" : null };
        }), { unit: "円", title: "本数ごとの年間売上の見込み",
          target: d.target_yen ? { x: d.target_yen, label: "目標 " + fmtShort(d.target_yen, "円") } : null }), {
          note: "帯は下振れ（10%）〜上振れ（90%）。縦の破線が目標です。数字は下の表にもあります。" }));
      }
      var head = ["年間の本数", "構成（うちわ以外／うちわ）", "年間売上の見込み（下振れ／真ん中／上振れ）", "0円見込み"];
      if (d.target_yen) head = head.concat(["目標に届く見込み", "1本あたりに要る売上"]);
      head = head.concat(["工数と枠", ""]);
      sc.appendChild(table(head, d.scenarios.map(function (x) {
        var cells = [el("td", { "class": "np-num", text: x.n + " 本" }),
          el("td", { "class": "np-num", text: x.mix && x.mix.other !== null ? x.mix.other + "／" + x.mix.uchiwa + " 本" : "—" }),
          el("td", { "class": "np-num", text: x.p50 === undefined ? "—" : yen(x.p10) + "／" + yen(x.p50) + "／" + yen(x.p90) }),
          el("td", { "class": "np-num", text: x.zero_expected === undefined ? "—" : "約 " + x.zero_expected + " 本" })];
        if (d.target_yen) cells = cells.concat([el("td", { "class": "np-num", text: x.reach_rate === undefined ? "—" : x.reach_rate + "%" }),
          el("td", { "class": "np-num", text: x.need_each === undefined ? "—" : yen(x.need_each) + "（中央値の " + x.need_x_median + " 倍）" })]);
        var act = el("td");
        if (d.can_confirm && x.feasible) {
          var bt = el("button", { type: "button", text: "この案で確定する" });
          bt.addEventListener("click", function () {
            var why = window.prompt(d.fy + "年度を " + x.n + " 本で確定します。理由（なぜこの本数か・必須）", "");
            if (!why) return;
            post("/api/simulate/confirm", { fy: d.fy, n: x.n, target: d.target_yen || "", ep: d.effort_point === null ? "" : d.effort_point, note: why,
                                             basis: fromPlan ? fromPlan.basis : "", plan_version: fromPlan ? fromPlan.version : "",
                                             share: fromPlan ? fromPlan.share_pct : "", depts: fromPlan ? fromPlan.depts.join(",") : "" })
              .then(function () { viewSimulate(); }).catch(function (e) { act.appendChild(el("span", { "class": "np-err", text: " " + e.message })); });
          });
          act.appendChild(bt);
        }
        cells = cells.concat([el("td", { text: x.feasible ? "収まる" : (x.why_not || []).join("／") }), act]);
        return el("tr", null, cells);
      })));
      if (!d.can_confirm) sc.appendChild(el("p", { "class": "np-sub", text: "確定は社長の業務ロールの人が行います。" }));
      b.appendChild(sc);

      // 月ごとの配置（案ごとにたたむ）
      d.scenarios.forEach(function (x) {
        var det = el("details", { "class": "np-fold" });
        det.appendChild(el("summary", { text: x.n + " 本のときの月ごとの配置" }));
        var c = el("div", { "class": "np-card" }), pl = x.placement;
        if (pl.note) c.appendChild(el("p", { "class": "np-sub", text: pl.note }));
        c.appendChild(table(["月", "本数", "枠", "工数ポイント", "工数（下限 " + dash(pl.effort_min) + "〜上限 " + dash(pl.effort_max) + "）"], pl.months.map(function (m) {
          return el("tr", null, [el("td", { text: m.month + (m.holiday ? "（連休月）" : "") }), el("td", { "class": "np-num", text: m.n + " 本" }),
            el("td", { "class": "np-num", text: m.cap === null ? "未設定" : m.cap + " 本" }), el("td", { "class": "np-num", text: dash(m.effort) }),
            el("td", { text: m.state })]);
        })));
        if (pl.unplaced) c.appendChild(el("p", { "class": "np-warn", text: "枠に入りきらない本数: " + pl.unplaced + " 本（年間の枠は " + pl.capacity + " 本）" }));
        // 部門ごと（FR-133）。見込みの真ん中を、過去の新商品の売れ方の割合で配る
        if (x.by_dept && x.by_dept.length) {
          c.appendChild(el("h3", { text: "部門ごとの見込み（真ん中 " + yen(x.p50) + " を、過去の新商品の売れ方の割合で配る）" }));
          c.appendChild(table(["部門", "割合", "見込み"], x.by_dept.map(function (dd) {
            return el("tr", null, [el("td", { text: dd.label + (dd.note ? "（" + dd.note + "）" : "") }),
              el("td", { "class": "np-num", text: Math.round(dd.share * 1000) / 10 + "%" }), el("td", { "class": "np-num", text: yen(dd.yen) })]);
          })));
        }
        det.appendChild(c);
        b.appendChild(det);
      });

      // FR-132。確定した計画の元になった経営管理の計画が改訂されていたら知らせる
      var rv = d.revision;
      if (rv && rv.changed) {
        var rc = el("div", { "class": "np-card" });
        rc.appendChild(el("h2", { text: "経営管理の計画が改訂されています（" + rv.was + " → " + rv.now + "）" }));
        if (rv.why) rc.appendChild(el("p", { "class": "np-warn", text: rv.why }));
        else {
          rc.appendChild(el("p", { "class": "np-warn", text: "確定した販売計画の目標は " + yen(rv.old_target) + " でしたが、同じ割合・部門でいまの計画から出すと " + yen(rv.new_target)
            + "（1本あたり " + yen(rv.old_each) + " → " + yen(rv.new_each) + "）です。見直すときは、もう一度試算して確定してください。" }));
          if (rv.projects.length) rc.appendChild(table(["未発売の案件（逆算法の目標）", "いまの年間目標", "改訂後の1本あたり", "差"], rv.projects.map(function (x) {
            return el("tr", null, [el("td", null, [el("a", { href: "#/projects/" + x.id, text: x.name })]), el("td", { "class": "np-num", text: yen(x.annual_yen) }),
              el("td", { "class": "np-num", text: yen(x.new_each) }), el("td", { "class": "np-num", text: x.diff === null ? "—" : yen(x.diff) })]);
          })));
        }
        b.appendChild(rc);
      }

      // FR-124。経営管理へ渡した中身（目標の金額を部門×月に配ったもの）と状態
      var ho = d.handoff;
      if (ho) {
        var hc = el("div", { "class": "np-card" });
        hc.appendChild(el("h2", { text: "経営管理へ渡す新商品分の計画（" + ho.state + "）" }));
        hc.appendChild(el("p", { "class": ho.state === "送信済" ? "np-note" : ho.state === "失敗" ? "np-alert" : "np-warn",
          text: (ho.state === "失敗" ? "要対応: " : "") + (ho.state === "送信済" ? "送りました（" + ho.sent_at + "）。" : (ho.last_error || "まだ送っていません。")) + "目標 " + yen(ho.total) + " を、発売月と過去の売れ方で部門×月に配ったもの（" + ho.rows_n + " 行）です。" }));
        hc.appendChild(table(["部門", "年度", "新商品分"], ho.by_dept.map(function (x) {
          return el("tr", null, [el("td", { text: x.dept }), el("td", { "class": "np-num", text: String(x.fy) }), el("td", { "class": "np-num", text: yen(x.value) })]);
        })));
        if (d.can_confirm && ho.state !== "送信済") {
          var rs = el("button", { type: "button", text: "送り直す" });
          rs.addEventListener("click", function () {
            post("/api/simulate/resend", { id: ho.id }).then(function () { viewSimulate(); })
              .catch(function (e) { hc.appendChild(el("p", { "class": "np-err", text: e.message })); });
          });
          hc.appendChild(el("p", null, [rs]));
        }
        b.appendChild(hc);
      }

      // 確定した版
      var vc = el("div", { "class": "np-card" });
      vc.appendChild(el("h2", { text: "確定した販売計画（" + d.fy + "年度）" }));
      if (!d.versions.length) vc.appendChild(el("p", { "class": "np-note", text: "まだ確定していません。" }));
      else vc.appendChild(table(["確定日時", "本数", "目標", "見込み（真ん中）", "使った実績", "理由", "状態"], d.versions.map(function (v) {
        return el("tr", null, [el("td", { text: v.decided_at + " " + v.decided_by }), el("td", { "class": "np-num", text: v.params.n_releases + " 本" }),
          el("td", { text: (v.params.target_yen ? yen(v.params.target_yen) : "未入力") + (v.params.target_basis ? "（" + v.params.target_basis + "）" : "") }),
          el("td", { "class": "np-num", text: v.result.p50 === undefined ? "—" : yen(v.result.p50) }),
          el("td", { text: v.data_range }), el("td", { text: dash(v.note) }), el("td", { text: v.state })]);
      })));
      b.appendChild(vc);
    }).catch(fail);
  }

  // ── 操作マニュアルを別のタブで（FR-215）──────────────────────
  // 帯の「使い方 ↗」は、いつも同じ名前のタブ（np-manual）に開く。何度押してもタブが増えない。
  // 行き先は、いまの画面の説明の節（マニュアルの「### 見出し」）。見出しは tests/test_manual.py が確かめる
  var MANUAL_TAB = "np-manual";
  var HELP_SEC = {
    "#/routines": "タスク", "#/tasks/assign": "タスク", "#/trends": "トレンド（FCTR）", "#/ai-score": "アイデア",
    "#/calibration": "採点の校正", "#/devices": "新機種調査", "#/opportunities": "年間プラン", "#/simulate": "年間プラン",
    "#/gates": "案件", "#/listings": "店の出品の台帳", "#/sellables": "売るもの", "#/sellables/candidates": "売るもの", "#/options": "選択肢の整理", "#/options/defs": "選択肢の整理", "#/exports": "店への書き出し", "#/improve": "改善要望", "#/todo": "やること", "#/cost": "売上・原価", "#/abc": "売上・原価", "#/automation": "設定", "#/settings/events": "年間イベントに点を付けるとき",
    "#/settings/templates": "標準タスクのひな形を直すとき", "#/settings/ideas-import": "アイデアをまとめて登録するとき"
  };
  function setHelpLink(path, entry) {
    var a = document.getElementById("np-help");
    if (!a) return;
    var sec = HELP_SEC[path] || (/^#\/projects\/[^/]+\/web$/.test(path) ? "WEBチームへ渡す" : /^#\/projects\//.test(path) ? "案件" : /^#\/ideas\//.test(path) ? "アイデア" : entry.label);
    a.setAttribute("href", "/#/manual" + (sec && path !== "#/manual" ? "?sec=" + encodeURIComponent(sec) : ""));
  }
  function manualTabBtn(label, sec) {
    return el("a", { href: "/#/manual" + (sec ? "?sec=" + encodeURIComponent(sec) : ""), target: MANUAL_TAB, rel: "noopener",
      "class": "np-btn", text: label + " ↗" });
  }

  function viewManual() {
    loading();
    var sec = hashQuery().get("sec");
    api("/api/manual").then(function (d) {
      var b = clear();
      setTitle("操作マニュアル");
      var own = window.name === MANUAL_TAB;           // マニュアル用のタブで開いている
      if (own) b.appendChild(el("p", { "class": "np-note", text: "このタブは操作マニュアル用です。アプリの操作は元のタブで続けられます。画面の上の帯の「使い方 ↗」（狭い画面では「？」）を押すと、このタブがその画面の説明に変わります。" }));
      else b.appendChild(btnRow([navBtn("#/settings", "← 設定へ戻る", "back"), manualTabBtn("別のタブで開く（操作しながら見る）", sec)]));
      var doc = mdRender(d.body_md);
      // 目次。見出しに印を付け、押すとそこへ移る（hash は変えない）
      var heads = doc.querySelectorAll("h3, h4"), toc = el("nav", { "class": "np-mtoc", "aria-label": "目次" }), cur = null, target = null;
      Array.prototype.forEach.call(heads, function (h, i) {
        h.id = "np-man-" + i;
        h.setAttribute("tabindex", "-1");
        var bt = el("button", { type: "button", "class": "np-linkbtn", text: h.textContent });
        bt.addEventListener("click", function () { h.scrollIntoView({ block: "start" }); h.focus({ preventScroll: true }); });
        if (h.tagName === "H3") { cur = el("ul"); toc.appendChild(el("p", { "class": "np-mtoc-h" }, [bt])); toc.appendChild(cur); }
        else if (cur) cur.appendChild(el("li", null, [bt]));
        if (sec && !target && h.textContent.indexOf(sec) === 0) target = h;
      });
      var det = el("details", { "class": "np-card" }, [el("summary", { text: "目次" }), toc]);
      if (!sec) det.open = true;
      b.appendChild(det);
      b.appendChild(doc);
      if (target) {
        target.setAttribute("data-focus", "1");
        setTimeout(function () { target.scrollIntoView({ block: "start" }); target.focus({ preventScroll: true }); }, 0);
      }
    }).catch(fail);
  }

  // ══════════════════════════════════════════════════════
  // まだ作っていない画面。**「未実装」と正直に書き、何段で入るかを言う。**
  // ══════════════════════════════════════════════════════
  var NOT_YET = {
    "#/cost": ["原価・調達（案件をまたいだ一覧）", "第3段の後半", "相見積の候補と試算原価は、各案件の画面の「原価・調達」で入れます。ここに案件をまたいだ一覧（締切が近い順など）を作る予定です。外注先・仕入先・原材料の一覧は CIP が持ちます。"]
  };

  function viewNotYet(path, entry) {
    var b = clear();
    var x = NOT_YET[path] || [entry.label, "—", ""];
    if (path === "#/cost") { setTitle("原価・調達"); b.appendChild(salesSubnav("#/cost")); }
    b.appendChild(el("p", { "class": "np-warn",
      text: "未実装です（" + x[1] + "で作ります）。" }));
    if (x[2]) b.appendChild(el("p", { "class": "np-note", text: x[2] }));
    b.appendChild(el("p", { "class": "np-note", text: "URL: " + path }));
  }

  // ── 振り分け ────────────────────────────────────────
  // 書きかけの欄（カルテの文の欄など）。移る前に確かめる（点検 H-5）
  function dirtyFields() { return BOX.querySelectorAll('[data-np-dirty="1"]'); }
  var LAST_HASH = location.hash, SKIP_GO = false;
  window.addEventListener("beforeunload", function (ev) { if (dirtyFields().length) { ev.preventDefault(); ev.returnValue = ""; } });
  function go() {
    if (SKIP_GO) { SKIP_GO = false; return; }
    var nd = dirtyFields().length;
    if (nd && !window.confirm("保存していない欄が " + nd + " つあります。このまま移ると、書いた内容は消えます。移りますか？")) {
      if (location.hash !== LAST_HASH) { SKIP_GO = true; location.replace(LAST_HASH || "#/"); }
      return;
    }
    LAST_HASH = location.hash;
    var path = hashPath();
    var entry = match(path);
    markCurrent(entry.view);
    setHelpLink(path, entry);
    setTitle(entry.label);

    var m = /^#\/projects\/([A-Za-z0-9_-]+)$/.exec(path);
    var mi = /^#\/ideas\/([A-Za-z0-9_-]+)$/.exec(path);
    var ma = /^#\/automation\/([A-Za-z0-9_-]+)$/.exec(path);
    refreshGuide(path);
    if (path === "#/") return viewHome();
    if (path === "#/todo") return viewTodo();
    var mw = /^#\/projects\/([A-Za-z0-9_-]+)\/web$/.exec(path);
    if (mw) return viewWebPass(mw[1]);
    if (m) return viewProject(m[1]);
    if (mi) return viewIdea(mi[1]);
    if (path === "#/automation") return viewAutomation();
    if (path === "#/plan") return viewPlan();
    if (ma) return viewAutomationOne(ma[1]);
    if (path === "#/ideas") return viewIdeas();
    if (path === "#/projects") return viewProjects();
    if (path === "#/tasks/assign") return viewAssign();
    if (path === "#/routines") return viewRoutines();
    if (path === "#/tasks") return viewTasks();
    if (path === "#/gates") { return viewGates(); }
    if (path === "#/improve") return viewImprove();
    if (path === "#/sales") return viewSales();
    if (path === "#/cost") return viewCost();
    if (path === "#/abc") return viewAbc();
    if (path === "#/trends") return viewTrends();
    if (path === "#/opportunities") return viewOpportunities();
    if (path === "#/reports") return viewReports();
    if (path === "#/settings") return viewSettings();
    if (path === "#/simulate") return viewSimulate();
    if (path === "#/ai-score") return viewAiScore();
    if (path === "#/calibration") return viewCalibration();
    if (path === "#/devices") return viewDevices();
    if (path === "#/skin-report") return viewSkinReport();
    if (path === "#/exports") return viewExports();
    var mex = /^#\/exports\/(\d+)$/.exec(path);
    if (mex) return viewExport(mex[1]);
    if (path === "#/options") return viewOptClusters();
    if (path === "#/options/defs") return viewOptDefs();
    var mod = /^#\/options\/defs\/(\d+)$/.exec(path);
    if (mod) return viewOptDef(mod[1]);
    if (path === "#/sellables") return viewSellables();
    if (path === "#/sellables/candidates") return viewCandidates();
    var msl = /^#\/sellables\/([0-9a-f]+)$/.exec(path);
    if (msl) return viewSellable(msl[1]);
    if (path === "#/listings") return viewListings();
    var ml = /^#\/listings\/(\d+)$/.exec(path);
    if (ml) return viewListing(ml[1]);
    if (path === "#/manual") return viewManual();
    if (path === "#/settings/events") return viewEvents();
    if (path === "#/settings/templates") return viewTemplates();
    if (path === "#/settings/ideas-import") return viewIdeasImport();
    var mt = /^#\/settings\/templates\/([a-z]+)$/.exec(path);
    if (mt) return viewTemplate(mt[1]);
    return viewNotYet(path, entry);
  }

  window.addEventListener("hashchange", go);

  // 初回。**hash が無いときは**、その人の「最初に開く画面」へ（設定・ADR-057）。
  // location.replace なので履歴に余計な1件を残さない。値はサーバーが許可リストで倒したもの
  var START = document.documentElement.getAttribute("data-np-start") || "#/";
  if (!location.hash && /^#\/[a-z]*$/.test(START) && START !== "#/") location.replace(START);
  else go();
})();
