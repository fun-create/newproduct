/* ============================================================================
   FUN-CREATE 社内アプリ共通「アプリ一覧」  fc-apps.js
   版: 2026-12-06b  正本: calendar-for-fun-create/ui/fc-apps.js（カレンダーが持つ）
   依存: なし（外部CDN・ビルド手順を使わない）。色は app-shell.css の --fca-* だけ

   ■ 何をするか
     帯（ヘッダー）の印を押すと、**ログインしている人が使えるアプリだけ**を並べ、
     押すと別のタブでそのアプリを開く（2026-12-06 十文字さん依頼）。
     **一覧はカレンダーが作る**（共通台帳 roles/ ＋ AI ASSISTANT への問い合わせ）。
     各アプリのサーバーは、カレンダーの GET /api/svc/my-apps?user=<ログインID> を
     そのまま画面へ中継するだけ。**ここに住所や一覧を書かない**（アプリを足した日に食い違う）。

   ■ 使い方（手順書: calendar-for-fun-create/docs/2026-12-06_アプリ一覧の部品_導入手順.md）
       <button type="button" id="fc-apps-btn" class="fcapps-btn"></button>  ← 帯の中。中は空でよい
       <link rel="stylesheet" href="fc-apps.css">   ← app-shell.css より後
       <script src="fc-apps.js"></script>
       FCApps.mount({ button: "#fc-apps-btn", src: "/api/my-apps" });
     src は {apps:[{key,label,url,icon,mark,sure}], error:"", notes:[]} を返すこと。
     既に一覧を持っているなら src の代わりに data: {apps, error, notes} を渡す。

   ■ 写した先で直さない。直したいときはカレンダーのセッションへ。
   ========================================================================== */
(function () {
  "use strict";
  if (window.FCApps) return;

  // 9つの点。**カレンダーの帯の印と同じ形**（アプリごとに違う印にしない）
  var ICON = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false"' +
    ' fill="currentColor">' + [3, 8, 13].map(function (y) {
      return [3, 8, 13].map(function (x) {
        return '<circle cx="' + x + '" cy="' + y + '" r="1.6"/>';
      }).join("");
    }).join("") + "</svg>";

  var S = { btn: null, pop: null, apps: [], err: "", notes: [], loaded: false };

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pick(x) { return typeof x === "string" ? document.querySelector(x) : x; }

  function tile(a) {
    // **遅延読み込み（loading 属性の lazy）にしない。** 閉じた中の絵は開くまで読まれず、開いた瞬間に空のタイルが並ぶ（実測）
    return a.icon && /^https:\/\//.test(a.icon)
      ? '<img class="fcapps-ic" src="' + esc(a.icon) + '" alt="" width="44" height="44" data-mark="' +
        esc(a.mark) + '">'
      : '<span class="fcapps-ic fcapps-mk">' + esc(a.mark || "?") + "</span>";
  }

  function draw() {
    if (!S.pop) return;
    // https 以外の住所は出さない（javascript: などを踏ませない）
    var list = S.apps.filter(function (a) { return a && !a.current && /^https:\/\//.test(a.url || ""); });
    var html = '<div class="fcapps-grid">' + list.map(function (a) {
      return '<a class="fcapps-it" role="menuitem" href="' + esc(a.url) + '" target="_blank" rel="noopener"' +
        ' title="' + esc(a.label) + '">' + tile(a) + '<span class="fcapps-lb">' + esc(a.label) +
        (a.sure === false ? '<span class="fcapps-q" title="入れるかはアプリ側の名簿で決まります">※</span>' : "") +
        "</span></a>";
    }).join("") + "</div>";
    // **黙って空にしない。** 読めない・無い・※ の意味は必ず文で出す
    var notes = [];
    if (!S.loaded) notes.push("読み込み中…");
    else if (S.err) notes.push("使えるアプリを読めませんでした（" + S.err + "）");
    else if (!list.length) notes.push("ほかに使えるアプリはありません");
    notes = notes.concat(S.notes || []);
    if (list.some(function (a) { return a.sure === false; }))
      notes.push("※ は、入れるかどうかをアプリ側の名簿で決めているアプリです（入れないことがあります）");
    S.pop.innerHTML = html + (notes.length ? '<p class="fcapps-note">' + esc(notes.join("\n")) + "</p>" : "");
    Array.prototype.forEach.call(S.pop.querySelectorAll("img.fcapps-ic"), function (im) {
      im.addEventListener("error", function () {
        var s = document.createElement("span");
        s.className = "fcapps-ic fcapps-mk";
        s.textContent = im.getAttribute("data-mark") || "?";
        im.parentNode.replaceChild(s, im);
      }, { once: true });
    });
  }

  function set(d) {
    d = d || {};
    S.apps = Array.isArray(d.apps) ? d.apps : [];
    S.err = d.error || d.apps_error || "";
    S.notes = Array.isArray(d.notes) ? d.notes : (Array.isArray(d.apps_notes) ? d.apps_notes : []);
    S.loaded = true;
    draw();
  }

  // 帯の下に吊るす。印が隠れている（狭い画面で ☰ へ逃がした）ときは帯の下の右端
  function place(anchor) {
    var r = anchor && anchor.getBoundingClientRect();
    var top, right;
    if (r && (r.width || r.height)) {
      top = r.bottom + 6;
      right = Math.max(10, window.innerWidth - r.right - 4);
    } else {
      var bar = document.querySelector(".fca-bar, header");
      top = (bar ? bar.getBoundingClientRect().bottom : 56) + 6;
      right = 10;
    }
    // **画面の左へはみ出させない。** 印が帯の中ほどにあると、印に右端を合わせた一覧が
    // 左へ出る（390px で left -82px・実測）。一覧の幅ぶん右へ寄せ直す
    var w = S.pop.offsetWidth || Math.min(340, window.innerWidth - 20);
    right = Math.max(10, Math.min(right, window.innerWidth - w - 10));
    S.pop.style.top = Math.max(6, top) + "px";
    S.pop.style.right = right + "px";
  }

  function open(on, anchor) {
    if (!S.pop) return;
    on = on == null ? S.pop.hidden : !!on;
    S.pop.hidden = !on;
    if (on) place(anchor || S.btn);      // 出してから測る（隠れたままだと幅が 0）
    if (S.btn) S.btn.setAttribute("aria-expanded", String(on));
    if (on) { var f = S.pop.querySelector("a.fcapps-it"); if (f) f.focus(); }
  }

  function mount(o) {
    o = o || {};
    var b = pick(o.button);
    if (!b || S.pop) return window.FCApps;
    S.btn = b;
    if (!b.innerHTML.trim()) b.innerHTML = ICON;
    if (!b.getAttribute("aria-label")) b.setAttribute("aria-label", "アプリ");
    if (!b.getAttribute("title")) b.setAttribute("title", "アプリ");
    b.setAttribute("aria-haspopup", "true");
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", "fcapps-pop");
    var p = document.createElement("div");
    p.id = "fcapps-pop";
    p.className = "fcapps-pop";
    p.setAttribute("role", "menu");
    p.setAttribute("aria-label", "アプリ");
    p.hidden = true;
    document.body.appendChild(p);
    S.pop = p;
    draw();
    // **印のクリックを止めない（stopPropagation しない）。** 止めると、そのアプリ自身の
    // 「外を押したら閉じる」メニューに届かず、一覧とメニューが同時に開く（Auto GROWTH の
    // 利用者メニューで実測・2026-12-06 十文字さん指摘）。
    b.addEventListener("click", function () { open(); });
    // **「外を押したら閉じる」は捕捉（capture）で聞く。** 泡（bubble）で聞くと、他のボタンが
    // stopPropagation したクリック（Auto GROWTH の利用者メニュー）が届かず、一覧が閉じない。
    // 捕捉なら開く処理より先に走るので、☰ の項目から開いた同じクリックで閉じることもない
    document.addEventListener("click", function (e) {
      if (!S.pop.hidden && !S.pop.contains(e.target) && !S.btn.contains(e.target)) open(false);
    }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !S.pop.hidden) { open(false); S.btn.focus(); }
    });
    window.addEventListener("resize", function () { if (!S.pop.hidden) place(S.btn); });
    if (o.data) set(o.data);
    else if (o.src) {
      fetch(o.src, { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
            return j;
          });
        })
        .then(set)
        .catch(function (e) { set({ apps: [], error: (e && e.message) || "通信できません" }); });
    }
    return window.FCApps;
  }

  window.FCApps = {
    mount: mount,
    set: set,
    // ☰ の中の項目などから開くとき（「外を押したら閉じる」は捕捉で先に走るので、止めなくてよい）
    open: function (anchor) { open(true, anchor); },
    close: function () { open(false); }
  };
})();
