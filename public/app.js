(function () {
  try { localStorage.removeItem("se_freight_desk_local_v2"); localStorage.removeItem("se_worker_code"); } catch (e) {}

  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  function pad(n) { return String(n).padStart(2, "0"); }
  function fmtDate(d) {
    if (!d) return "—";
    var t = new Date(d + "T00:00:00");
    return isNaN(t) ? "—" : t.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  function todayISO() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function daysUntil(d) {
    if (!d) return null;
    var t = new Date(d + "T00:00:00"), n = new Date(todayISO() + "T00:00:00");
    if (isNaN(t)) return null;
    return Math.round((t - n) / 86400000);
  }
  function thisMonth() { return todayISO().slice(0, 7); }
  function prevMonth() { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); }
  function monthLabel(m) { var p = m.split("-"); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" }); }
  function plate(t) { return t ? '<span class="plate">' + esc(t) + "</span>" : "—"; }
  function truckKey(n) { return String(n || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  var LOGO_URL = "/saraswathi-logo.png";
  var APP_VERSION = "2.2.0";
  var IS_CUSTOMER_APP = !!window.SE_CUSTOMER_APP;
  var IS_MOBILE_APP = !IS_CUSTOMER_APP && (location.protocol === "capacitor:" || location.protocol === "file:" || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || !!window.SE_MOBILE_APP);
  var IS_NATIVE_APP = IS_CUSTOMER_APP || IS_MOBILE_APP;
  var DEFAULT_SERVER_URL = window.SE_DEFAULT_SERVER_URL || "https://saraswathi-freight-desk.vercel.app";
  function getServerUrl() {
    if (!IS_NATIVE_APP) return "";
    var key = IS_CUSTOMER_APP ? "se_cust_server_url" : "se_server_url";
    return (localStorage.getItem(key) || DEFAULT_SERVER_URL).replace(/\/+$/, "");
  }
  function setServerUrl(u) {
    var clean = String(u || "").trim().replace(/\/+$/, "");
    if (clean && !/^https?:\/\//i.test(clean)) clean = "http://" + clean;
    var key = IS_CUSTOMER_APP ? "se_cust_server_url" : "se_server_url";
    if (clean) localStorage.setItem(key, clean);
    return clean;
  }
  function getSessionToken() { return localStorage.getItem("se_session_token") || ""; }
  function setSessionToken(t) {
    if (t) localStorage.setItem("se_session_token", t);
    else localStorage.removeItem("se_session_token");
  }
  var LOTUS_SVG = '<svg viewBox="0 0 120 76" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="seGold" x1="0" y1="0" x2="120" y2="76" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#F6E2AE"/><stop offset="48%" stop-color="#D4AC63"/><stop offset="100%" stop-color="#9A6F32"/></linearGradient></defs><path d="M60 6C52 22 49 38 60 56C71 38 68 22 60 6Z" fill="url(#seGold)"/><path d="M54 55C40 46 31 32 30 18C43 22 52 34 56 52Z" fill="url(#seGold)" opacity="0.92"/><path d="M66 55C80 46 89 32 90 18C77 22 68 34 64 52Z" fill="url(#seGold)" opacity="0.92"/><path d="M56 60C35 58 21 49 14 37C29 36 42 43 54 56Z" stroke="url(#seGold)" stroke-width="3.2" stroke-linejoin="round"/><path d="M64 60C85 58 99 49 106 37C91 36 78 43 66 56Z" stroke="url(#seGold)" stroke-width="3.2" stroke-linejoin="round"/><path d="M44 65Q60 72 76 65" stroke="url(#seGold)" stroke-width="2.5" stroke-linecap="round"/></svg>';

  var MOON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.354 15.354A9 9 0 0 1 8.646 3.646 9.003 9.003 0 0 0 12 21a9.003 9.003 0 0 0 8.354-5.646z"/><path d="M18.5 4.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/></svg>';
  var SUN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';

  var STATUS = { scheduled: "Scheduled", in_transit: "In transit", delivered: "Delivered", delayed: "Delayed" };
  var CONDITION = { good: "Good condition", repair: "Needs repair", workshop: "In workshop", off: "Not running" };
  var ROLES = ["Driver", "Helper", "Mechanic", "Dispatcher", "Accountant", "Other"];
  var ICONS = {
    trips: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
    trucks: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    workers: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 5a3.5 3.5 0 0 1 0 6M18 14c1.8.7 3 2.5 3 5"/>',
    salaries: '<path d="M6 4h12M6 9h12M9 4c5 0 6 5 0 5.5L16 20"/>',
    company: '<path d="M4 20V6l8-3 8 3v14M4 20h16M9 9h2M13 9h2M9 13h2M13 13h2M10 20v-3h4v3"/>'
  };

  var ADMIN_TABS = ["trips", "trucks", "workers", "salaries", "company"];

  var S = {
    page: "track", // "track" (public customer view at /) | "admin" (private app at /admin)
    tab: "trips",
    auth: { authenticated: false, displayName: "", needsAdminSetup: false },
    loaded: false,
    dbOk: true,
    err: "",
    trucks: [],
    trips: [],
    workers: [],
    salaryList: [],
    salaries: {},
    workerMap: {},
    co: { name: "Saraswathi Enterprises", tagline: "", founder: "", founderRole: "Founder", founderMessage: "", founded: "", fleet: "", city: "", coverage: [], services: [], phone: "", email: "", address: "" },
    filter: "all",
    q: "",
    tripSort: "date",
    roleFilter: "all",
    workerQ: "",
    truckView: "grid",
    month: thisMonth(),
    trackQ: "",
    trackRes: null,
    updateInfo: null,
    updateDismissed: false,
    theme: localStorage.getItem("se_theme") || "dark"
  };
  var busy = new Set();
  var evtSource = null;

  function themeIconHTML() { return S.theme === "dark" ? MOON_SVG : SUN_SVG; }
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", S.theme);
    document.querySelectorAll('[data-act="toggle-theme"]').forEach(function (b) {
      b.innerHTML = themeIconHTML();
      b.title = S.theme === "dark" ? "Royal Dark Mode (click for Daylight)" : "Daylight Mode (click for Royal Dark)";
      b.setAttribute("aria-label", b.title);
    });
  }
  applyTheme();

  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 3400);
  }
  function arm(btn, label) {
    if (btn.dataset.armed === "1") return true;
    btn.dataset.armed = "1"; btn._label = btn.textContent; btn.textContent = label;
    setTimeout(function () { if (btn.isConnected) { btn.dataset.armed = ""; btn.textContent = btn._label; } }, 4000);
    return false;
  }
  function field(id, label, control, wide) {
    return '<div class="f' + (wide ? " wide" : "") + '"><label for="' + id + '">' + label + "</label>" + control + "</div>";
  }
  function statusOptions(sel) {
    return Object.keys(STATUS).map(function (k) {
      return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + STATUS[k] + "</option>";
    }).join("");
  }
  function coName() { return S.co.name || "Saraswathi Enterprises"; }

  function isNewerVersion(remote, local) {
    if (!remote || !local || remote === local) return false;
    var a = String(remote).split(".").map(function (x) { return parseInt(x, 10) || 0; });
    var b = String(local).split(".").map(function (x) { return parseInt(x, 10) || 0; });
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) > (b[i] || 0)) return true;
      if ((a[i] || 0) < (b[i] || 0)) return false;
    }
    return false;
  }

  function renderUpdateBanner() {
    var host = $("#updateHost");
    if (!host) return;
    var info = S.updateInfo;
    if (!info || S.updateDismissed || !isNewerVersion(info.version, APP_VERSION)) {
      host.innerHTML = "";
      return;
    }
    var notes = info.notes ? esc(info.notes) : "Tap Update Now to get the latest improvements.";
    host.innerHTML =
      '<div class="update-banner" role="alert">' +
        '<span class="u-dot" aria-hidden="true"></span>' +
        '<div class="u-body"><b>New update available · v' + esc(info.version) + '</b><small>' + notes + '</small></div>' +
        '<div class="u-acts">' +
          '<button class="btn sm" data-act="dismiss-update" type="button">Later</button>' +
          '<button class="btn sm primary" data-act="apply-update" type="button">Update Now</button>' +
        '</div>' +
      '</div>';
  }

  async function checkForAppUpdate(manual) {
    try {
      var url = getServerUrl() + "/api/version?_t=" + Date.now();
      var res = await fetch(url, { cache: "no-store" });
      if (!res.ok) { if (manual) toast("Could not check for updates"); return; }
      var info = await res.json();
      if (info && isNewerVersion(info.version, APP_VERSION)) {
        S.updateInfo = info;
        if (manual) S.updateDismissed = false;
        renderUpdateBanner();
        if (manual) toast("Update v" + info.version + " is available!");
      } else {
        S.updateInfo = null;
        renderUpdateBanner();
        if (manual) toast("You are on the latest version (v" + APP_VERSION + ")");
      }
    } catch (e) {
      if (manual) toast("Could not reach update server");
    }
  }

  function applyAppUpdate() {
    var info = S.updateInfo || {};
    if (IS_NATIVE_APP) {
      var dl = IS_CUSTOMER_APP ? (info.apkCustomerUrl || info.webUrl) : (info.apkAdminUrl || info.webUrl);
      var target = dl || getServerUrl() || "https://saraswathi-freight-desk.vercel.app";
      if (!IS_CUSTOMER_APP && target.indexOf("/admin") < 0 && !/\.apk(\?|$)/i.test(target)) target = target.replace(/\/+$/, "") + "/admin";
      try { window.open(target, "_system"); } catch (e) { location.href = target; }
      toast("Opening latest update…");
      return;
    }
    var reload = function () {
      var u = new URL(location.href);
      u.searchParams.set("_v", (info.version || Date.now()));
      location.replace(u.toString());
    };
    if (window.caches && caches.keys) {
      caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).then(reload).catch(reload);
    } else {
      reload();
    }
  }

  function updateNavBadge() {
    var activeCount = S.trips.filter(function (t) { return t.status === "in_transit" || t.status === "delayed"; }).length;
    var btn = document.querySelector('.nav button[data-t="trips"]');
    if (!btn) return;
    var badge = btn.querySelector(".nav-badge");
    if (activeCount > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "nav-badge";
        btn.appendChild(badge);
      }
      badge.textContent = String(activeCount);
    } else if (badge) {
      badge.remove();
    }
  }

  /* ==========================================================================
     API & REAL-TIME SSE
     ========================================================================== */
  async function api(url, opts) {
    var headers = { "Content-Type": "application/json" };
    var tok = getSessionToken();
    if (tok && !IS_CUSTOMER_APP) headers["X-Session-Token"] = tok;
    var fullUrl = getServerUrl() + url;
    var res = await fetch(fullUrl, Object.assign({ headers: headers, credentials: IS_NATIVE_APP ? "omit" : "same-origin" }, opts || {}));
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      if (res.status === 401 && S.page === "admin" && S.auth.authenticated) {
        S.auth.authenticated = false;
        setSessionToken("");
        disconnectEvents();
        renderAll();
      }
      throw new Error((data && data.error) || ("Request failed (" + res.status + ")"));
    }
    return data;
  }

  function disconnectEvents() {
    if (evtSource) { try { evtSource.close(); } catch (e) {} evtSource = null; }
  }
  function connectEvents() {
    disconnectEvents();
    if (!S.auth.authenticated || typeof EventSource === "undefined") return;
    // Skip persistent SSE on Vercel HTTPS deployments (mutations already refresh immediately)
    var targetHost = getServerUrl() || location.origin;
    if (/\.vercel\.app$/i.test(targetHost.replace(/^https?:\/\//i, "").split("/")[0])) return;
    var tok = getSessionToken();
    var evUrl = getServerUrl() + "/api/events" + (tok ? "?token=" + encodeURIComponent(tok) : "");
    evtSource = new EventSource(evUrl);
    evtSource.onmessage = function (ev) {
      try {
        var msg = JSON.parse(ev.data);
        if (msg.type === "sync" && S.auth.authenticated) loadAdminData(true);
      } catch (e) {}
    };
    evtSource.onerror = function () {
      var b = $("#dbBadge");
      if (b) { b.className = "db-badge err"; b.innerHTML = '<i class="db-dot"></i>Reconnecting'; }
    };
    evtSource.onopen = function () {
      var b = $("#dbBadge");
      if (b) { b.className = "db-badge"; b.innerHTML = '<i class="db-dot"></i>Live DB'; }
    };
  }

  async function refreshSession(initialBoot) {
    if (IS_CUSTOMER_APP) {
      S.page = "track";
      try {
        var co = await api("/api/company");
        if (co) S.co = co;
        S.dbOk = true;
        S.err = "";
      } catch (e) {
        S.dbOk = false;
        S.err = e.message || "Could not reach tracking server.";
      }
      renderAll();
      return;
    }
    try {
      var s = await api("/api/auth/session");
      S.auth = {
        authenticated: !!s.authenticated,
        displayName: s.displayName || "",
        needsAdminSetup: !!s.needsAdminSetup
      };
      if (s.company) S.co = s.company;
      S.dbOk = true;
      S.err = "";
      if (initialBoot) syncRouteFromPath();
      if (S.page === "admin" && S.auth.authenticated) {
        await loadAdminData(false);
        connectEvents();
      } else {
        disconnectEvents();
        renderAll();
      }
    } catch (e) {
      S.dbOk = false;
      S.err = e.message || "Could not connect to backend.";
      renderAll();
    }
  }

  async function loadAdminData(quiet) {
    try {
      var data = await api("/api/bootstrap");
      S.co = data.company || S.co;
      S.trips = data.trips || [];
      S.trucks = data.trucks || [];
      S.workers = data.workers || [];
      S.salaryList = data.salaries || [];
      S.salaries = {};
      S.salaryList.forEach(function (x) { S.salaries[x.id] = x; });
      S.workerMap = {};
      S.workers.forEach(function (w) { S.workerMap[w.id] = w; });
      S.loaded = true;
      S.dbOk = true;
      S.err = "";
      var dbB = $("#dbBadge");
      if (dbB) { dbB.className = "db-badge"; dbB.innerHTML = '<i class="db-dot"></i>Live DB'; }
      if (!quiet) renderAll(); else refreshAdminView();
    } catch (e) {
      S.dbOk = false;
      S.err = e.message || "Failed to load data.";
      var dbErr = $("#dbBadge");
      if (dbErr) { dbErr.className = "db-badge err"; dbErr.innerHTML = '<i class="db-dot"></i>Offline'; }
      renderAll();
    }
  }

  /* ==========================================================================
     ROUTING: Public (/) = Customer Tracking ONLY | Private (/admin) = App
     ========================================================================== */
  function syncRouteFromPath() {
    if (IS_CUSTOMER_APP) { S.page = "track"; return; }
    if (IS_MOBILE_APP) { S.page = "admin"; return; }
    var path = location.pathname.replace(/\/+$/, "") || "/";
    var seg = path.slice(1).split("/")[0];
    if (path === "/admin" || ADMIN_TABS.indexOf(seg) >= 0) {
      S.page = "admin";
      if (ADMIN_TABS.indexOf(seg) >= 0) S.tab = seg;
      return;
    }
    S.page = "track";
  }

  function navigateTo(urlPath, tabName) {
    closeCmd(); closeDrawer();
    if (!IS_NATIVE_APP) {
      try { history.pushState(null, "", urlPath); } catch (e) {}
      syncRouteFromPath();
    } else {
      S.page = IS_CUSTOMER_APP ? "track" : "admin";
    }
    if (tabName) S.tab = tabName;
    if (S.page === "admin" && S.auth.authenticated) {
      if (S.loaded) {
        // Instant 0ms tab switch using already-loaded memory state!
        renderAll();
      } else {
        loadAdminData(false);
        connectEvents();
      }
    } else {
      disconnectEvents();
      renderAll();
    }
    window.scrollTo(0, 0);
  }

  /* ==========================================================================
     DERIVED CALCULATIONS & STATEMENT VIEW
     ========================================================================== */
  function tripsFor(w, m) {
    return S.trips.filter(function (t) { return t.status === "delivered" && (t.date || "").slice(0, 7) === m && (t.driverId === w.id || t.helperId === w.id); });
  }
  function payFor(w, m) {
    var r = S.salaries[w.id + "_" + m], n = tripsFor(w, m).length, rate = +w.tripRate || 0;
    var live = n * rate;
    return { n: n, rate: rate, live: live, total: (r && r.status === "paid" && r.amount != null) ? +r.amount : live };
  }
  function payrollFor(m) {
    return S.workers.filter(function (w) { return (w.joined || "0000").slice(0, 7) <= m; }).reduce(function (a, w) { return a + payFor(w, m).total; }, 0);
  }
  function payTerms(w) { return inr.format(+w.tripRate || 0) + " per trip"; }
  function salaryRowsFor(m) {
    return S.workers.filter(function (w) { return (w.joined || "0000").slice(0, 7) <= m; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); })
      .map(function (w) {
        var r = S.salaries[w.id + "_" + m], p = payFor(w, m);
        return { w: w, p: p, paid: !!r && r.status === "paid", amount: p.total, paidOn: r ? r.paidOn : "" };
      });
  }
  function helperOpts(sel) {
    return '<option value="">None</option>' + S.workers.filter(function (w) { return w.role === "Helper"; }).map(function (w) {
      return '<option value="' + esc(w.id) + '"' + (w.id === sel ? " selected" : "") + ">" + esc(w.name) + "</option>";
    }).join("");
  }

  var currentDrawerStatement = null;
  function workerStatementHTML(st, showCopyBtn) {
    var months = (st.months || []).map(function (x) {
      return '<div class="kpi"><div class="k">' + esc(monthLabel(x.month)) + '</div><div class="v" style="font-size:1.38rem">' + esc(inr.format(+x.total || 0)) + '</div>' +
        '<div class="d">' + (+x.n || 0) + (x.n === 1 ? " delivered trip" : " delivered trips") + " · " +
        (x.paid ? '<span style="color:var(--ok);font-weight:700">Paid ' + esc(fmtDate(x.paidOn)) + "</span>" : '<span style="color:var(--warn);font-weight:600">Not paid yet</span>') +
        "</div></div>";
    }).join("");

    var rows = (st.trips || []).map(function (t) {
      return '<tr><td class="nowrap mono"><b>' + esc(t.ref) + '</b></td>' +
        '<td><div class="rt"><span>' + esc(t.from) + '</span><span class="arrow">→</span><span>' + esc(t.to) + "</span></div>" +
        (t.customer ? '<div class="sub">' + esc(t.customer) + "</div>" : "") + "</td>" +
        '<td><span class="pill s-' + esc(t.status) + '">' + esc(STATUS[t.status] || t.status) + "</span></td>" +
        '<td class="nowrap">' + fmtDate(t.date) + "</td>" +
        "<td>" + plate(t.truck) + "</td>" +
        "<td>" + esc(t.driver || "—") + "</td></tr>";
    }).join("");

    return '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">' +
      '<div><h2>' + esc(st.name) + '</h2><span class="sub">' + esc(st.role) + " · " + esc(st.terms) + (st.truck ? " · Truck " + esc(st.truck) : "") + "</span></div>" +
      (showCopyBtn ? '<button class="btn sm" data-act="copy-statement">Copy Statement</button>' : "") +
      "</div>" +
      '<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">' + months + "</div>" +
      '<section><h3 style="margin-bottom:10px">Recent Trips</h3>' +
      (rows
        ? '<div class="tbl"><table style="min-width:540px"><thead><tr><th>Trip</th><th>Route</th><th>Status</th><th>Dispatch</th><th>Truck</th><th>Driver</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="sub">No trips assigned yet.</p>') +
      "</section>" +
      '<p class="sub">Pay counts delivered trips by dispatch month. Last updated ' +
      esc(new Date(st.updatedAt || Date.now()).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })) + ".</p>";
  }

  function statementPlainText(st) {
    return coName() + " — Worker Statement\n" +
      st.name + " (" + st.role + " · " + st.terms + ")\n\n" +
      (st.months || []).map(function (x) {
        return monthLabel(x.month) + ": " + x.n + " delivered trips · " + inr.format(+x.total || 0) + " (" + (x.paid ? "Paid " + fmtDate(x.paidOn) : "Not paid yet") + ")";
      }).join("\n") +
      (st.trips && st.trips.length ? "\n\nRecent Trips:\n" + st.trips.map(function (t) {
        return t.ref + " | " + t.from + " -> " + t.to + " | " + fmtDate(t.date) + " | " + (STATUS[t.status] || t.status);
      }).join("\n") : "");
  }

  /* ==========================================================================
     RENDER MASTER SWITCHER
     ========================================================================== */
  function renderAll() {
    var app = $("#app"), side = $("#side"), topbar = $("#topbar");

    if (S.page === "admin" && S.auth.authenticated) {
      app.className = "app admin";
      side.hidden = false;
      topbar.hidden = false;
      var up = $("#adminUserPill");
      if (up) up.textContent = S.auth.displayName || "Admin";
      var activeCount = S.trips.filter(function (t) { return t.status === "in_transit" || t.status === "delayed"; }).length;
      side.innerHTML =
        '<div class="side-top">' +
          '<div class="brand-card">' +
            '<img src="' + LOGO_URL + '" alt="Saraswathi Enterprises Logo">' +
            '<span class="sub-role">Freight Desk App</span>' +
            '<div class="mob-top-acts">' +
              '<button class="btn ghost sm" data-act="sync-now" type="button" title="Refresh data" aria-label="Refresh data" style="padding:6px;min-height:36px;color:var(--gold-bright)"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button>' +
              '<button class="theme-btn" data-act="toggle-theme" type="button" aria-label="Toggle theme"></button>' +
              '<button class="btn sm danger" data-act="logout" type="button" style="min-height:36px;padding:0 10px;border-color:rgba(255,113,113,0.35)">Logout</button>' +
            '</div>' +
          '</div>' +
          '<nav class="nav" aria-label="Sections">' +
            ADMIN_TABS.map(function (t) {
              var labels = { trips: "Trips", trucks: "Trucks", workers: "Workers", salaries: "Salaries", company: "Company" };
              var badgeHtml = (t === "trips" && activeCount) ? '<span class="nav-badge">' + activeCount + "</span>" : "";
              return '<button data-act="tab" data-t="' + t + '"' + (t === S.tab ? ' aria-current="page"' : "") + '>' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[t] + "</svg>" +
                "<span>" + labels[t] + "</span>" + badgeHtml + "</button>";
            }).join("") +
          "</nav>" +
        "</div>" +
        '<div class="side-foot">' +
          '<div class="side-mini-card"><b>' + esc(coName()) + '</b><span>' + S.trips.length + ' trips · ' + S.trucks.length + ' trucks · ' + S.workers.length + ' workers</span></div>' +
          '<button class="btn sm danger" data-act="logout" type="button">Logout</button>' +
        "</div>";

      var fn = { trips: mountTrips, trucks: mountTrucks, workers: mountWorkers, salaries: mountSalaries, company: mountCompany }[S.tab];
      $("#view").innerHTML = fn ? fn() : "";
      refreshAdminView();
      applyTheme();
      return;
    }

    app.className = "app cust";
    side.hidden = true;
    topbar.hidden = true;

    if (S.page === "admin") renderAdminLoginPage();
    else renderCustomerTrackPage();

    applyTheme();
  }

  function refreshAdminView() {
    S.workerMap = {}; S.workers.forEach(function (w) { S.workerMap[w.id] = w; });
    var parts = [];
    if (S.err) parts.push('<div class="note bad">' + esc(S.err) + "</div>");
    $("#notice").innerHTML = parts.join("");
    var f = { trips: updateTrips, trucks: updateTrucks, workers: updateWorkers, salaries: updateSalaries, company: updateCompany }[S.tab];
    if (f) f();
  }

  /* ==========================================================================
     PRIVATE ADMIN LOGIN PAGE (/admin) — ZERO PUBLIC LINKS TO ADMIN
     ========================================================================== */
  function renderAdminLoginPage() {
    var setup = S.auth.needsAdminSetup;
    var serverField = IS_MOBILE_APP
      ? field("adm-srv", "Server URL (Cloud HTTPS or PC Wi-Fi IP)", '<div style="display:flex;gap:8px"><input id="adm-srv" name="serverUrl" value="' + esc(getServerUrl()) + '" placeholder="https://saraswathi-freight-desk.vercel.app" style="flex:1"><button type="button" class="btn sm" data-act="test-server">Test</button></div>')
      : "";
    $("#view").innerHTML = '<div class="portal-shell">' +
      '<header class="portal-nav">' +
        '<div class="portal-brand"><img src="' + LOGO_URL + '" alt="Saraswathi Enterprises"><div><b>' + esc(coName()) + '</b><span class="sub">Freight Desk Application</span></div></div>' +
        '<button class="theme-btn" data-act="toggle-theme" type="button" aria-label="Toggle theme"></button>' +
      "</header>" +
      '<main class="portal-center">' +
        '<div class="auth-wrap">' +
          '<div class="auth-head"><img src="' + LOGO_URL + '" alt="Saraswathi Enterprises"><h1>' + (setup ? "Create Owner Account" : "Admin Sign In") + '</h1><p class="sub">' + (setup ? "Set up your private Owner username and password to launch Freight Desk." : "Sign in to manage trips, trucks, workers, salaries, and company profile.") + "</p></div>" +
          (S.err ? '<div class="note bad">' + esc(S.err) + "</div>" : "") +
          '<form class="form" data-form="' + (setup ? "admin-setup" : "admin-login") + '" autocomplete="on">' +
            serverField +
            field("adm-user", "Username", '<input id="adm-user" name="username" required minlength="3" placeholder="e.g. owner" autocomplete="username">') +
            (setup ? field("adm-name", "Display Name", '<input id="adm-name" name="displayName" placeholder="e.g. Saraswathi Owner">') : "") +
            field("adm-pass", "Password", '<input id="adm-pass" name="password" type="password" required minlength="6" placeholder="Minimum 6 characters" autocomplete="' + (setup ? "new-password" : "current-password") + '">') +
            (setup ? field("adm-pass2", "Confirm Password", '<input id="adm-pass2" name="confirm" type="password" required minlength="6" autocomplete="new-password">') : "") +
            '<span class="msg" id="authMsg"></span>' +
            '<button class="btn primary" type="submit">' + (setup ? "Create Account & Open App" : "Sign In") + "</button>" +
          "</form>" +
        "</div>" +
      "</main></div>";
  }

  /* ==========================================================================
     PUBLIC CUSTOMER TRACKING PAGE (/ & /track) — NO ADMIN OR WORKER UI
     ========================================================================== */
  function renderCustomerTrackPage() {
    var srvTools = IS_CUSTOMER_APP
      ? '<div style="display:flex;align-items:center;gap:8px">' +
          '<button class="btn sm" style="background:rgba(255,255,255,0.08);border-color:rgba(229,194,134,0.32);color:#f3dc9f" data-act="cust-server-cfg" type="button">Server</button>' +
          '<button class="theme-btn" data-act="toggle-theme" type="button" aria-label="Toggle theme"></button></div>'
      : '<button class="theme-btn" data-act="toggle-theme" type="button" aria-label="Toggle theme"></button>';
    $("#view").innerHTML =
      '<section class="cust-hero"><div class="cust-hero-watermark">' + LOTUS_SVG + '</div><div class="cust-in">' +
        '<div class="cust-top"><div class="cust-brand"><img src="' + LOGO_URL + '" alt="Saraswathi Enterprises"><div><h2>' + esc(coName()) + '</h2><small>' + esc(S.co.tagline || "Shipment Tracking") + '</small></div></div>' +
        srvTools + '</div>' +
        '<div class="hero-copy"><span class="eyebrow">Consignment Tracking</span><h1>Where is your shipment?</h1><p>Enter your tracking ID, like TRP-1001, or your company name as we have it on file.</p>' +
        '<form id="trackForm" data-form="track" class="trackbar"><label class="sr" for="trackQ">Tracking ID or company name</label><input id="trackQ" name="q" placeholder="Tracking ID or company name…" autocomplete="off" value="' + esc(S.trackQ) + '"><button class="go" type="submit">Track shipment</button></form>' +
        '</div></div></section>' +
        '<div class="cwrap">' + (S.err ? '<div class="note bad">' + esc(S.err) + "</div>" : "") + '<div id="trackOut"></div><div id="aboutHost">' + aboutHTML(S.co) + "</div></div>";
    renderTrack();
  }

  /* ==========================================================================
     ADMIN TABS (TRIPS, TRUCKS, WORKERS, SALARIES, COMPANY)
     ========================================================================== */
  function mountTrips() {
    var chips = ["all"].concat(Object.keys(STATUS)).map(function (k) {
      return '<button class="chip" data-act="filter" data-v="' + k + '" aria-pressed="' + (S.filter === k) + '">' + (k === "all" ? "All" : STATUS[k]) + '<span class="n" data-count="' + k + '">0</span></button>';
    }).join("");
    return '<div class="head"><div><h1>Trips</h1><div class="sub">Dispatches, routes, freight charges and live statuses</div></div><span class="grow"></span>' +
      '<button class="btn primary" data-act="trip-new">+ Add trip</button></div>' +
      '<div class="toolbar"><div class="chips">' + chips + '</div><span class="grow"></span>' +
      '<select id="tripSort" aria-label="Sort trips"><option value="date"' + (S.tripSort === "date" ? " selected" : "") + '>Sort: Latest Dispatch</option><option value="freight"' + (S.tripSort === "freight" ? " selected" : "") + '>Sort: Highest Freight</option><option value="status"' + (S.tripSort === "status" ? " selected" : "") + '>Sort: Priority Status</option></select>' +
      '<input id="tripSearch" type="search" placeholder="Search ID, route, truck, client…" value="' + esc(S.q) + '"></div><div id="listHost"></div>';
  }
  function updateTrips() {
    updateNavBadge();
    var counts = { all: S.trips.length };
    Object.keys(STATUS).forEach(function (k) { counts[k] = S.trips.filter(function (t) { return t.status === k; }).length; });
    document.querySelectorAll("[data-count]").forEach(function (el) { el.textContent = counts[el.dataset.count]; });
    document.querySelectorAll('[data-act="filter"]').forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.filter)); });

    var q = S.q.toLowerCase(), today = todayISO();
    var list = S.trips.filter(function (t) {
      if (S.filter !== "all" && t.status !== S.filter) return false;
      if (!q) return true;
      var d = S.workerMap[t.driverId];
      return [t.ref, t.customer, t.from, t.to, t.truck, t.cargo, d ? d.name : ""].join(" ").toLowerCase().indexOf(q) >= 0;
    });
    var prio = { delayed: 0, in_transit: 1, scheduled: 2, delivered: 3 };
    list = list.slice().sort(function (a, b) {
      if (S.tripSort === "freight") return (+b.freight || 0) - (+a.freight || 0);
      if (S.tripSort === "status") return (prio[a.status] || 9) - (prio[b.status] || 9);
      return (b.date || "").localeCompare(a.date || "") || String(b.ref).localeCompare(String(a.ref));
    });

    var host = $("#listHost");
    if (!S.trips.length) {
      host.innerHTML = '<div class="panel empty"><p>No trips recorded yet.</p><button class="btn primary" data-act="trip-new">+ Record First Trip</button></div>';
      return;
    }
    if (!list.length) { host.innerHTML = '<div class="panel empty"><p>No trips match this filter.</p></div>'; return; }
    var deskHTML = '<div class="tbl desk-only"><table><thead><tr><th>Trip</th><th>Route & Cargo</th><th>Truck</th><th>Crew</th><th>Customer</th><th>Schedule</th><th class="num">Freight</th><th>Status</th><th></th></tr></thead><tbody>' +
      list.map(function (t) {
        var d = S.workerMap[t.driverId], h = S.workerMap[t.helperId];
        var overdue = (t.status === "in_transit" || t.status === "scheduled") && t.eta && t.eta < today;
        return '<tr><td class="nowrap"><b class="mono">' + esc(t.ref) + "</b>" + (overdue ? '<div class="sub" style="color:var(--warn)">ETA Overdue</div>' : "") + "</td>" +
          '<td><div class="rt"><span>' + esc(t.from) + '</span><span class="arrow">→</span><span>' + esc(t.to) + '</span></div><div class="sub">' + esc(t.cargo || "General freight") + (t.weightT ? " · " + esc(t.weightT) + " t" : "") + "</div></td>" +
          "<td>" + plate(t.truck) + "</td><td>" + esc(d ? d.name : t.driverName || "—") + (h ? '<div class="sub">+ ' + esc(h.name) + "</div>" : "") + "</td><td>" + esc(t.customer) + "</td>" +
          '<td class="nowrap">' + fmtDate(t.date) + '<div class="sub">ETA ' + fmtDate(t.eta) + "</div></td>" +
          '<td class="num">' + (t.freight ? inr.format(+t.freight) : "—") + "</td>" +
          '<td><select class="pill s-' + esc(t.status) + '" data-act="trip-status" data-id="' + esc(t.id) + '" aria-label="Status for ' + esc(t.ref) + '">' + statusOptions(t.status) + "</select></td>" +
          '<td class="acts"><button class="btn ghost sm" data-act="trip-edit" data-id="' + esc(t.id) + '">Edit</button><button class="btn ghost sm danger" data-act="del" data-col="trips" data-id="' + esc(t.id) + '">Delete</button></td></tr>';
      }).join("") + "</tbody></table></div>";

    var mobHTML = '<div class="m-list">' + list.map(function (t) {
      var d = S.workerMap[t.driverId], h = S.workerMap[t.helperId];
      var overdue = (t.status === "in_transit" || t.status === "scheduled") && t.eta && t.eta < today;
      return '<article class="m-card">' +
        '<div class="m-card-top"><div><b class="mono" style="color:var(--gold)">' + esc(t.ref) + '</b><div class="m-card-title">' + esc(t.customer) + '</div></div>' + (overdue ? '<span class="pill s-delayed">Overdue</span>' : plate(t.truck)) + '</div>' +
        '<div class="m-card-route"><span>' + esc(t.from) + '</span><span class="arrow">→</span><span>' + esc(t.to) + '</span></div>' +
        '<div class="m-card-meta">' +
          '<div><small>Crew</small><b>' + esc(d ? d.name : t.driverName || "—") + (h ? " + " + esc(h.name) : "") + '</b></div>' +
          '<div><small>Freight</small><b class="mono">' + (t.freight ? inr.format(+t.freight) : "—") + '</b></div>' +
          '<div><small>Dispatch</small><b>' + fmtDate(t.date) + '</b></div>' +
          '<div><small>ETA</small><b>' + fmtDate(t.eta) + '</b></div>' +
        '</div>' +
        '<div class="m-card-acts">' +
          '<select class="pill s-' + esc(t.status) + '" data-act="trip-status" data-id="' + esc(t.id) + '" aria-label="Status for ' + esc(t.ref) + '">' + statusOptions(t.status) + '</select>' +
          '<button class="btn sm" data-act="trip-edit" data-id="' + esc(t.id) + '">Edit</button>' +
          '<button class="btn sm danger" data-act="del" data-col="trips" data-id="' + esc(t.id) + '">Delete</button>' +
        '</div></article>';
    }).join("") + '</div>';

    host.innerHTML = deskHTML + mobHTML;
  }

  function openTripDrawer(t) {
    var isNew = !t.id;
    var drivers = S.workers.filter(function (w) { return w.role === "Driver"; });
    var dOpts = '<option value="">Not assigned</option>' + drivers.map(function (w) {
      return '<option value="' + esc(w.id) + '"' + (w.id === t.driverId ? " selected" : "") + ">" + esc(w.name) + (w.truck ? " (" + esc(w.truck) + ")" : "") + "</option>";
    }).join("");
    var truckList = '<datalist id="truckHints">' + S.trucks.map(function (k) { return '<option value="' + esc(k.number) + '">' + esc(k.model) + " · " + esc(CONDITION[k.condition]) + "</option>"; }).join("") + "</datalist>";
    openDrawer(isNew ? "Add New Trip" : "Edit Trip " + t.ref,
      '<form class="form" id="tripForm" data-form="trip" data-id="' + esc(t.id || "") + '" autocomplete="off"><div class="grid">' +
      field("tf-customer", "Customer", '<input id="tf-customer" name="customer" required value="' + esc(t.customer || "") + '">') +
      field("tf-truck", "Truck number", '<input id="tf-truck" name="truck" list="truckHints" required value="' + esc(t.truck || "") + '">' + truckList) +
      field("tf-from", "From (pickup / factory)", '<input id="tf-from" name="from" required value="' + esc(t.from || "") + '">') +
      field("tf-to", "To (delivery destination)", '<input id="tf-to" name="to" required value="' + esc(t.to || "") + '">') +
      field("tf-driver", "Driver", '<select id="tf-driver" name="driverId">' + dOpts + "</select>") +
      field("tf-helper", "Helper", '<select id="tf-helper" name="helperId">' + helperOpts(t.helperId) + "</select>") +
      field("tf-cargo", "Cargo", '<input id="tf-cargo" name="cargo" value="' + esc(t.cargo || "") + '">') +
      field("tf-weight", "Weight (tonnes)", '<input id="tf-weight" name="weightT" type="number" min="0" step="0.5" value="' + esc(t.weightT || "") + '">') +
      field("tf-freight", "Freight charge (₹)", '<input id="tf-freight" name="freight" type="number" min="0" step="500" value="' + esc(t.freight || "") + '">') +
      field("tf-status", "Status", '<select id="tf-status" name="status">' + statusOptions(t.status || "scheduled") + "</select>") +
      field("tf-date", "Dispatch date", '<input id="tf-date" name="date" type="date" required value="' + esc(t.date || todayISO()) + '">') +
      field("tf-eta", "Expected delivery", '<input id="tf-eta" name="eta" type="date" value="' + esc(t.eta || "") + '">') +
      '</div><div class="row"><button class="btn primary" type="submit">Save trip</button><button class="btn" type="button" data-act="close-drawer">Cancel</button><span class="msg" id="formMsg"></span></div></form>'
    );
  }

  async function saveTrip(form) {
    var fd = Object.fromEntries(new FormData(form)), id = form.dataset.id;
    try {
      var saved = id
        ? await api("/api/trips/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fd) })
        : await api("/api/trips", { method: "POST", body: JSON.stringify(fd) });
      var idx = S.trips.findIndex(function (x) { return x.id === saved.id; });
      if (idx >= 0) S.trips[idx] = saved; else S.trips.unshift(saved);
      closeDrawer();
      refreshAdminView();
      toast("Trip saved");
    } catch (e) {
      var m = $("#formMsg"); if (m) m.textContent = e.message || "Could not save trip.";
    }
  }

  /* Trucks */
  function mountTrucks() {
    return '<div class="head"><div><h1>Trucks</h1><div class="sub" id="tkSum"></div></div><span class="grow"></span>' +
      '<div class="chips"><button class="chip" data-act="truck-view" data-v="grid" aria-pressed="' + (S.truckView === "grid") + '">Cards</button><button class="chip" data-act="truck-view" data-v="table" aria-pressed="' + (S.truckView === "table") + '">Table</button></div>' +
      '<button class="btn primary" data-act="truck-new">+ Add truck</button></div><div id="missHost"></div><div id="listHost"></div>';
  }
  function meterHTML(label, dateStr, warnWindow) {
    var d = daysUntil(dateStr);
    if (d === null) return '<div class="hbar-label"><span>' + label + "</span><span>Not set</span></div>";
    var cls = d < 0 ? "bad" : (d <= warnWindow ? "warn" : "");
    var pct = d < 0 ? 100 : Math.max(10, Math.min(100, Math.round(d / 180 * 100)));
    var txt = d < 0 ? "Overdue " + Math.abs(d) + "d" : d + "d left (" + fmtDate(dateStr) + ")";
    return '<div><div class="hbar-label"><span>' + label + '</span><span style="' + (cls ? "color:var(--" + cls + ");font-weight:700" : "") + '">' + esc(txt) + '</span></div><div class="meter ' + cls + '"><i style="width:' + pct + '%"></i></div></div>';
  }
  function updateTrucks() {
    var host = $("#listHost"), miss = $("#missHost");
    if (!S.loaded) { host.innerHTML = '<p class="sub">Loading trucks…</p>'; return; }
    $("#tkSum").textContent = S.trucks.length ? Object.keys(CONDITION).map(function (k) { return CONDITION[k] + ": " + S.trucks.filter(function (x) { return x.condition === k; }).length; }).join(" · ") : "";
    var have = {}; S.trucks.forEach(function (x) { have[truckKey(x.number)] = 1; });
    var other = {}; S.trips.concat(S.workers).forEach(function (x) { var k = truckKey(x.truck); if (k && !have[k]) other[k] = x.truck; });
    var names = Object.keys(other).map(function (k) { return other[k]; });
    miss.innerHTML = names.length ? '<div class="note info"><span>Vehicles seen on trips/workers without details yet:</span><span class="chips">' + names.map(function (n) { return '<button class="chip" data-act="truck-new" data-n="' + esc(n) + '">+ Add ' + esc(n) + "</button>"; }).join("") + "</span></div>" : "";
    if (!S.trucks.length) {
      host.innerHTML = '<div class="panel empty"><p>No trucks added yet.</p><button class="btn primary" data-act="truck-new">+ Add First Truck</button></div>';
      return;
    }
    var order = { off: 0, repair: 1, workshop: 2, good: 3 };
    var sorted = S.trucks.slice().sort(function (a, b) { return order[a.condition] - order[b.condition] || String(a.number).localeCompare(String(b.number)); });

    if (S.truckView === "grid") {
      host.innerHTML = '<div class="fleet-grid">' + sorted.map(function (x) {
        var tripsCnt = S.trips.filter(function (t) { return truckKey(t.truck) === truckKey(x.number); }).length;
        return '<article class="truck-card"><div class="truck-top"><div>' + plate(x.number) + '<div style="font-weight:700;margin-top:6px">' + esc(x.model || "Commercial Truck") + '</div></div><span class="pill s-' + esc(x.condition) + '">' + esc(CONDITION[x.condition] || x.condition) + '</span></div>' +
          '<div class="health-bars">' + meterHTML("Next Service", x.nextService, 10) + meterHTML("Insurance", x.insurance, 20) + '</div>' +
          '<p class="sub" style="min-height:36px">' + esc(x.notes || "No maintenance remarks logged.") + '</p>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding-top:10px"><span class="sub">' + tripsCnt + ' recorded trips</span><div><button class="btn ghost sm" data-act="truck-edit" data-id="' + esc(x.id) + '">Edit</button><button class="btn ghost sm danger" data-act="del" data-col="trucks" data-id="' + esc(x.id) + '">Delete</button></div></div></article>';
      }).join("") + "</div>";
      return;
    }

    host.innerHTML = '<div class="tbl"><table><thead><tr><th>Truck</th><th>Condition</th><th>Notes</th><th>Last service</th><th>Next service</th><th>Insurance valid till</th><th></th></tr></thead><tbody>' +
      sorted.map(function (x) {
        return "<tr><td>" + plate(x.number) + '<div class="sub">' + esc(x.model || "") + '</div></td><td><span class="pill s-' + esc(x.condition) + '">' + esc(CONDITION[x.condition] || x.condition) + '</span></td><td>' + esc(x.notes || "—") + '</td><td class="nowrap">' + fmtDate(x.lastService) + '</td><td class="nowrap">' + fmtDate(x.nextService) + '</td><td class="nowrap">' + fmtDate(x.insurance) + '</td><td class="acts"><button class="btn ghost sm" data-act="truck-edit" data-id="' + esc(x.id) + '">Edit</button><button class="btn ghost sm danger" data-act="del" data-col="trucks" data-id="' + esc(x.id) + '">Delete</button></td></tr>';
      }).join("") + "</tbody></table></div>";
  }

  function openTruckDrawer(x) {
    var opts = Object.keys(CONDITION).map(function (k) { return '<option value="' + k + '"' + (k === (x.condition || "good") ? " selected" : "") + ">" + CONDITION[k] + "</option>"; }).join("");
    function date(id, name, label) { return field(id, label, '<input id="' + id + '" name="' + name + '" type="date" value="' + esc(x[name] || "") + '">'); }
    openDrawer(x.id ? "Edit Truck " + x.number : "Add New Truck",
      '<form class="form" id="truckForm" data-form="truck" data-id="' + esc(x.id || "") + '" autocomplete="off"><div class="grid">' +
      field("kf-number", "Truck number", '<input id="kf-number" name="number" required value="' + esc(x.number || "") + '">') +
      field("kf-model", "Make & model", '<input id="kf-model" name="model" value="' + esc(x.model || "") + '">') +
      field("kf-cond", "Condition", '<select id="kf-cond" name="condition">' + opts + "</select>") +
      date("kf-last", "lastService", "Last service") + date("kf-next", "nextService", "Next service due") + date("kf-ins", "insurance", "Insurance valid till") +
      field("kf-notes", "Condition & maintenance notes", '<textarea id="kf-notes" name="notes">' + esc(x.notes || "") + "</textarea>", true) +
      '</div><div class="row"><button class="btn primary" type="submit">Save truck</button><button class="btn" type="button" data-act="close-drawer">Cancel</button><span class="msg" id="formMsg"></span></div></form>'
    );
  }
  async function saveTruck(form) {
    var fd = Object.fromEntries(new FormData(form)), id = form.dataset.id;
    try {
      var saved = id
        ? await api("/api/trucks/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fd) })
        : await api("/api/trucks", { method: "POST", body: JSON.stringify(fd) });
      var idx = S.trucks.findIndex(function (x) { return x.id === saved.id; });
      if (idx >= 0) S.trucks[idx] = saved; else S.trucks.push(saved);
      closeDrawer();
      refreshAdminView();
      toast("Truck saved");
    } catch (e) {
      var m = $("#formMsg"); if (m) m.textContent = e.message || "Could not save truck.";
    }
  }

  /* Workers */
  function mountWorkers() {
    var chips = ["all"].concat(ROLES).map(function (r) {
      return '<button class="chip" data-act="role-filter" data-v="' + r + '" aria-pressed="' + (S.roleFilter === r) + '">' + (r === "all" ? "All Roles" : r) + "</button>";
    }).join("");
    return '<div class="head"><div><h1>Workers</h1><div class="sub" id="wSum"></div></div><span class="grow"></span><button class="btn primary" data-act="worker-new">+ Add worker</button></div>' +
      '<div class="toolbar"><div class="chips">' + chips + '</div><span class="grow"></span><input id="workerSearch" type="search" placeholder="Search name, phone, truck…" value="' + esc(S.workerQ) + '"></div><div id="listHost"></div>';
  }
  function updateWorkers() {
    var total = payrollFor(thisMonth());
    $("#wSum").textContent = S.workers.length ? S.workers.length + " workers · pay for " + monthLabel(thisMonth()) + " so far " + inr.format(total) : "";
    document.querySelectorAll('[data-act="role-filter"]').forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.roleFilter)); });
    var q = S.workerQ.toLowerCase();
    var list = S.workers.filter(function (w) {
      if (S.roleFilter !== "all" && w.role !== S.roleFilter) return false;
      if (!q) return true;
      return [w.name, w.role, w.phone, w.truck].join(" ").toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    var host = $("#listHost");
    if (!S.workers.length) {
      host.innerHTML = '<div class="panel empty"><p>No workers added yet.</p><button class="btn primary" data-act="worker-new">+ Add First Worker</button></div>';
      return;
    }
    if (!list.length) { host.innerHTML = '<div class="panel empty"><p>No workers match this filter.</p></div>'; return; }
    var deskHTML = '<div class="tbl desk-only"><table><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Assigned Truck</th><th>Pay</th><th class="num">Trips (Mo)</th><th class="num">Earned</th><th></th></tr></thead><tbody>' +
      list.map(function (w) {
        var p = payFor(w, thisMonth());
        return "<tr><td><b>" + esc(w.name) + '</b><div class="sub">Joined ' + fmtDate(w.joined) + "</div></td><td>" + esc(w.role) + '</td><td class="nowrap">' + esc(w.phone || "—") + "</td><td>" + plate(w.truck) +
          '</td><td>' + esc(payTerms(w)) + '</td><td class="num">' + p.n + '</td><td class="num"><b>' + inr.format(p.total) + '</b></td>' +
          '<td class="acts"><button class="btn ghost sm" data-act="worker-trips" data-w="' + esc(w.id) + '">Statement</button><button class="btn ghost sm" data-act="worker-edit" data-id="' + esc(w.id) + '">Edit</button><button class="btn ghost sm danger" data-act="del" data-col="workers" data-id="' + esc(w.id) + '">Delete</button></td></tr>';
      }).join("") + "</tbody></table></div>";

    var mobHTML = '<div class="m-list">' + list.map(function (w) {
      var p = payFor(w, thisMonth());
      return '<article class="m-card">' +
        '<div class="m-card-top"><div><div class="m-card-title">' + esc(w.name) + '</div><div class="sub">' + esc(w.role) + ' · Joined ' + fmtDate(w.joined) + '</div></div>' + plate(w.truck) + '</div>' +
        '<div class="m-card-meta">' +
          '<div><small>Phone</small><b>' + esc(w.phone || "—") + '</b></div>' +
          '<div><small>Pay Rate</small><b>' + esc(payTerms(w)) + '</b></div>' +
          '<div><small>Trips (Mo)</small><b class="mono">' + p.n + '</b></div>' +
          '<div><small>Earned</small><b class="mono">' + inr.format(p.total) + '</b></div>' +
        '</div>' +
        '<div class="m-card-acts">' +
          '<button class="btn sm" data-act="worker-trips" data-w="' + esc(w.id) + '">Statement</button>' +
          '<button class="btn sm" data-act="worker-edit" data-id="' + esc(w.id) + '">Edit</button>' +
          '<button class="btn sm danger" data-act="del" data-col="workers" data-id="' + esc(w.id) + '">Delete</button>' +
        '</div></article>';
    }).join("") + '</div>';

    host.innerHTML = deskHTML + mobHTML;
  }
  function openWorkerDrawer(w) {
    var rOpts = ROLES.map(function (r) { return "<option" + (r === (w.role || "Driver") ? " selected" : "") + ">" + r + "</option>"; }).join("");
    openDrawer(w.id ? "Edit Worker — " + w.name : "Add New Worker",
      '<form class="form" id="workerForm" data-form="worker" data-id="' + esc(w.id || "") + '" autocomplete="off"><div class="grid">' +
      field("wf-name", "Full name", '<input id="wf-name" name="name" required value="' + esc(w.name || "") + '">') +
      field("wf-role", "Role", '<select id="wf-role" name="role">' + rOpts + "</select>") +
      field("wf-phone", "Phone", '<input id="wf-phone" name="phone" value="' + esc(w.phone || "") + '">') +
      field("wf-truck", "Assigned truck", '<input id="wf-truck" name="truck" value="' + esc(w.truck || "") + '">') +
      field("wf-rate", "Pay per delivered trip (₹)", '<input id="wf-rate" name="tripRate" type="number" required min="0" step="50" value="' + esc(w.tripRate || "") + '">') +
      field("wf-joined", "Joining date", '<input id="wf-joined" name="joined" type="date" required value="' + esc(w.joined || todayISO()) + '">') +
      '</div><div class="row"><button class="btn primary" type="submit">Save worker</button><button class="btn" type="button" data-act="close-drawer">Cancel</button><span class="msg" id="formMsg"></span></div></form>'
    );
  }
  async function openWorkerTripsDrawer(w) {
    openDrawer(w.name + " — Statement", '<p class="sub">Loading statement…</p>');
    try {
      var res = await api("/api/workers/" + encodeURIComponent(w.id) + "/statement");
      currentDrawerStatement = res.statement;
      var body = $("#drawerBody");
      if (body) body.innerHTML = workerStatementHTML(res.statement, true);
    } catch (e) {
      var body = $("#drawerBody");
      if (body) body.innerHTML = '<div class="note bad">' + esc(e.message || "Could not load statement.") + "</div>";
    }
  }
  async function saveWorker(form) {
    var fd = Object.fromEntries(new FormData(form)), id = form.dataset.id;
    try {
      var saved = id
        ? await api("/api/workers/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fd) })
        : await api("/api/workers", { method: "POST", body: JSON.stringify(fd) });
      var idx = S.workers.findIndex(function (x) { return x.id === saved.id; });
      if (idx >= 0) {
        S.workers[idx] = saved;
        S.trips.forEach(function (t) { if (t.driverId === saved.id) t.driverName = saved.name; });
      } else {
        S.workers.push(saved);
      }
      closeDrawer();
      refreshAdminView();
      toast("Worker saved");
    } catch (e) {
      var m = $("#formMsg"); if (m) m.textContent = e.message || "Could not save worker.";
    }
  }

  /* Salaries */
  function mountSalaries() {
    return '<div class="head"><div><h1>Salaries</h1><div class="sub">Salary is delivered trips × pay per trip. Trips count in the month they were dispatched.</div></div><span class="grow"></span>' +
      '<div class="chips"><button class="chip" data-act="sal-month" data-m="' + esc(thisMonth()) + '" aria-pressed="' + (S.month === thisMonth()) + '">This Month</button>' +
      '<button class="chip" data-act="sal-month" data-m="' + esc(prevMonth()) + '" aria-pressed="' + (S.month === prevMonth()) + '">Previous Month</button></div>' +
      '<input id="salMonth" type="month" value="' + esc(S.month) + '"><button class="btn" data-act="copy-payroll">Copy Summary</button></div>' +
      '<div class="panel glow" id="salSum"></div><div id="listHost"></div>';
  }
  function updateSalaries() {
    document.querySelectorAll('[data-act="sal-month"]').forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.m === S.month)); });
    var mi = $("#salMonth"); if (mi && mi.value !== S.month) mi.value = S.month;
    var rows = salaryRowsFor(S.month);
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);
    var paid = rows.filter(function (r) { return r.paid; });
    var paidAmt = paid.reduce(function (a, r) { return a + r.amount; }, 0);
    var pct = total ? Math.round(paidAmt / total * 100) : 0;
    $("#salSum").innerHTML =
      '<div class="sum"><div><div class="k">Payroll · ' + esc(monthLabel(S.month)) + '</div><div class="v">' + inr.format(total) + '</div></div>' +
      '<div><div class="k">Credited</div><div class="v" style="color:var(--ok)">' + inr.format(paidAmt) + '</div></div>' +
      '<div><div class="k">Still to pay</div><div class="v" style="color:var(--warn)">' + inr.format(total - paidAmt) + '</div></div>' +
      '<div class="sub">' + paid.length + ' of ' + rows.length + ' workers paid (' + pct + '%)</div><span class="grow"></span>' +
      (rows.length > paid.length ? '<button class="btn primary sm" data-act="sal-all">Mark all as paid</button>' : "") + '</div>' +
      '<div class="meter" style="margin-top:14px"><i style="width:' + pct + '%;background:var(--gold-grad)"></i></div>';

    var host = $("#listHost");
    if (!rows.length) { host.innerHTML = '<div class="panel empty"><p>No workers active for this month.</p></div>'; return; }
    var deskHTML = '<div class="tbl desk-only"><table><thead><tr><th>Worker</th><th class="num">Trips</th><th class="num">Pay per trip</th><th class="num">Total</th><th>Status</th><th>Credited On</th><th></th></tr></thead><tbody>' +
      rows.map(function (r) {
        return "<tr><td><b>" + esc(r.w.name) + '</b><div class="sub">' + esc(r.w.role) + '</div></td><td class="num">' + r.p.n + '</td><td class="num">' + inr.format(r.p.rate) + '</td><td class="num"><b>' + inr.format(r.amount) + '</b></td>' +
          '<td><span class="pill s-' + (r.paid ? "paid" : "pending") + '">' + (r.paid ? "Paid" : "Pending") + '</span></td><td class="nowrap">' + (r.paid ? fmtDate(r.paidOn) : "—") +
          '</td><td class="acts"><button class="btn ghost sm" data-act="sal-trips" data-w="' + esc(r.w.id) + '">Statement</button>' +
          (r.paid ? '<button class="btn ghost sm" data-act="sal-undo" data-w="' + esc(r.w.id) + '">Mark unpaid</button>' : '<button class="btn sm primary" data-act="sal-pay" data-w="' + esc(r.w.id) + '">Mark paid</button>') + "</td></tr>";
      }).join("") + "</tbody></table></div>";

    var mobHTML = '<div class="m-list">' + rows.map(function (r) {
      return '<article class="m-card">' +
        '<div class="m-card-top"><div><div class="m-card-title">' + esc(r.w.name) + '</div><div class="sub">' + esc(r.w.role) + '</div></div><span class="pill s-' + (r.paid ? "paid" : "pending") + '">' + (r.paid ? "Paid" : "Pending") + '</span></div>' +
        '<div class="m-card-meta">' +
          '<div><small>Trips</small><b class="mono">' + r.p.n + ' × ' + inr.format(r.p.rate) + '</b></div>' +
          '<div><small>Total</small><b class="mono">' + inr.format(r.amount) + '</b></div>' +
          '<div><small>Credited On</small><b>' + (r.paid ? fmtDate(r.paidOn) : "—") + '</b></div>' +
        '</div>' +
        '<div class="m-card-acts">' +
          '<button class="btn sm" data-act="sal-trips" data-w="' + esc(r.w.id) + '">Statement</button>' +
          (r.paid ? '<button class="btn sm" data-act="sal-undo" data-w="' + esc(r.w.id) + '">Mark unpaid</button>' : '<button class="btn sm primary" data-act="sal-pay" data-w="' + esc(r.w.id) + '">Mark paid</button>') +
        '</div></article>';
    }).join("") + '</div>';

    host.innerHTML = deskHTML + mobHTML;
  }
  async function setSalary(w, paid) {
    var key = w.id + "_" + S.month; if (busy.has(key)) return; busy.add(key);
    try {
      var saved = await api("/api/salaries/" + encodeURIComponent(w.id) + "/" + encodeURIComponent(S.month), { method: "PUT", body: JSON.stringify({ paid: paid }) });
      S.salaries[saved.id] = saved;
      var idx = S.salaryList.findIndex(function (x) { return x.id === saved.id; });
      if (idx >= 0) S.salaryList[idx] = saved; else S.salaryList.push(saved);
      updateSalaries();
      toast(paid ? "Marked as paid" : "Marked as pending");
    } catch (e) { toast(e.message || "Could not update salary."); } finally { busy.delete(key); }
  }

  /* Company */
  function initials(name) { var p = (name || "").trim().split(/\s+/).filter(Boolean); return ((p[0] || "")[0] || "").toUpperCase() + ((p.length > 1 ? p[p.length - 1][0] : "") || "").toUpperCase(); }
  function aboutHTML(co) {
    var msg = (co.founderMessage || "").split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean);
    var yrs = co.founded ? new Date().getFullYear() - (+co.founded) : 0;
    var facts = [];
    if (co.founded) facts.push(["Serving customers since", String(co.founded)]);
    if (co.fleet) facts.push(["Trucks on the road", String(co.fleet)]);
    if ((co.coverage || []).length) facts.push(["States and regions", String(co.coverage.length)]);
    if (co.city) facts.push(["Based in", co.city]);
    var contacts = [["Phone", co.phone], ["Email", co.email], ["Office", co.address]].filter(function (c) { return c[1]; });
    if (!co.founder && !msg.length && !facts.length && !(co.services || []).length && !(co.coverage || []).length && !contacts.length) {
      return '<div class="panel empty"><p>Your Company Profile is currently blank. Add your founder note, fleet count, routes, and contact details to display them on your Customer Tracking page.</p>' +
        (S.page === "admin" ? '<button class="btn primary" data-act="co-edit">Setup Company Profile</button>' : "") + "</div>";
    }
    return '<div class="about">' +
      (co.founder || msg.length ? '<section class="founder"><div class="crest" aria-hidden="true"><b>' + esc(initials(co.founder) || "SE") + "</b><small>" + esc((co.founderRole || "Founder").toUpperCase()) + '</small></div><div><h2 style="font-family:var(--display);font-size:1.3rem">' + (co.founder ? "A word from " + esc(co.founder) : "A word from the founder") + '</h2><div class="msg" style="margin-top:8px">' +
        (msg.length ? msg.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") : '<p class="sub">No founder message configured yet.</p>') + "</div>" + (co.founder ? '<p class="by">' + esc(co.founder) + "<span>" + esc(co.founderRole || "Founder") + (yrs > 0 ? ", " + yrs + " years in transport" : "") + "</span></p>" : "") + "</div></section>" : "") +
      (facts.length ? '<dl class="facts-row">' + facts.map(function (f) { return "<div><dt>" + esc(f[0]) + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("") + "</dl>" : "") +
      '<div class="cols">' + ((co.services || []).length ? "<section><h3>What we carry and how</h3><ul>" + co.services.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul></section>" : "") +
      ((co.coverage || []).length ? '<section><h3>Where we deliver</h3><div class="tags">' + co.coverage.map(function (s) { return '<span class="tag">' + esc(s) + "</span>"; }).join("") + "</div></section>" : "") + "</div>" +
      (contacts.length ? '<section><h3>Contact us</h3><dl class="contact" style="margin-top:10px">' + contacts.map(function (c) { return "<div><dt>" + esc(c[0]) + "</dt><dd>" + esc(c[1]) + "</dd></div>"; }).join("") + "</dl></section>" : "") + "</div>";
  }
  function mountCompany() {
    return '<div class="head"><div><h1>Company</h1><div class="sub">Your name, founder message and contact details shown to customers on the tracking page.</div></div><span class="grow"></span>' +
      '<button class="btn" data-act="copy-track-link">Copy Customer Link</button><button class="btn primary" data-act="co-edit">Edit company details</button></div>' +
      '<div class="preview"><div class="preview-cap">What customers see below their shipment lookup</div><div id="aboutHost"></div></div>' +
      '<div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
        '<div><b>App Version v' + esc(APP_VERSION) + '</b><div class="sub">Automatically checks for new updates when you open the app.</div></div>' +
        '<button class="btn sm" data-act="check-update" type="button">Check for updates</button>' +
      '</div>';
  }
  function updateCompany() { var h = $("#aboutHost"); if (h) h.innerHTML = aboutHTML(S.co); }
  function openCompanyDrawer(co) {
    openDrawer("Edit Company Profile",
      '<form class="form" id="companyForm" data-form="company" autocomplete="off"><div class="grid">' +
      field("cf-name", "Company name", '<input id="cf-name" name="name" required value="' + esc(co.name || "") + '">') +
      field("cf-tag", "One-line description", '<input id="cf-tag" name="tagline" value="' + esc(co.tagline || "") + '">') +
      field("cf-founder", "Founder name", '<input id="cf-founder" name="founder" value="' + esc(co.founder || "") + '">') +
      field("cf-role", "Founder title", '<input id="cf-role" name="founderRole" value="' + esc(co.founderRole || "Founder") + '">') +
      field("cf-founded", "Year started", '<input id="cf-founded" name="founded" type="number" min="1950" max="2100" value="' + esc(co.founded || "") + '">') +
      field("cf-fleet", "Trucks in your fleet", '<input id="cf-fleet" name="fleet" type="number" min="0" value="' + esc(co.fleet || "") + '">') +
      field("cf-city", "Head office city", '<input id="cf-city" name="city" value="' + esc(co.city || "") + '">') +
      field("cf-phone", "Phone", '<input id="cf-phone" name="phone" value="' + esc(co.phone || "") + '">') +
      field("cf-email", "Email", '<input id="cf-email" name="email" type="email" value="' + esc(co.email || "") + '">') +
      field("cf-address", "Office address", '<input id="cf-address" name="address" value="' + esc(co.address || "") + '">', true) +
      field("cf-msg", "Message from the founder", '<textarea id="cf-msg" name="founderMessage" rows="5">' + esc(co.founderMessage || "") + "</textarea>", true) +
      field("cf-services", "What you carry and how (one per line)", '<textarea id="cf-services" name="services" rows="4">' + esc((co.services || []).join("\n")) + "</textarea>", true) +
      field("cf-cov", "States or regions you deliver to (comma-separated)", '<input id="cf-cov" name="coverage" value="' + esc((co.coverage || []).join(", ")) + '">', true) +
      '</div><div class="row"><button class="btn primary" type="submit">Save company details</button><button class="btn" type="button" data-act="close-drawer">Cancel</button><span class="msg" id="formMsg"></span></div></form>'
    );
  }
  async function saveCompany(form) {
    var fd = Object.fromEntries(new FormData(form));
    var doc = {
      name: (fd.name || "").trim(), tagline: (fd.tagline || "").trim(), founder: (fd.founder || "").trim(),
      founderRole: (fd.founderRole || "").trim(), founderMessage: (fd.founderMessage || "").trim(),
      founded: fd.founded ? Number(fd.founded) : null, fleet: fd.fleet ? Number(fd.fleet) : null,
      city: (fd.city || "").trim(), phone: (fd.phone || "").trim(), email: (fd.email || "").trim(), address: (fd.address || "").trim(),
      services: (fd.services || "").split("\n").map(function (x) { return x.trim(); }).filter(Boolean),
      coverage: (fd.coverage || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean)
    };
    try {
      var saved = await api("/api/company", { method: "PUT", body: JSON.stringify(doc) });
      S.co = saved || doc;
      closeDrawer();
      refreshAdminView();
      toast("Company details saved");
    } catch (e) { var m = $("#formMsg"); if (m) m.textContent = e.message || "Could not save profile."; }
  }

  /* Customer Tracking */
  async function runTrack(q, quiet) {
    q = (q || "").trim(); S.trackQ = q;
    if (!q) { S.trackRes = null; renderTrack(); return; }
    if (!quiet) { S.trackRes = { loading: true }; renderTrack(); }
    try {
      var res = await api("/api/track?q=" + encodeURIComponent(q));
      S.trackRes = { items: res.items || [] };
    } catch (e) { S.trackRes = { error: e.message || "We could not look that up. Please try again." }; }
    renderTrack();
  }
  function trackCard(t) {
    var pct = { scheduled: 12, in_transit: 62, delayed: 62, delivered: 100 }[t.status] || 10;
    var msg = { scheduled: "Your shipment is scheduled and has not left yet.", in_transit: "Your shipment is on the road.", delivered: "Your shipment has been delivered.", delayed: "Your shipment is running late. The expected delivery date is shown below." }[t.status] || "";
    var cls = t.status === "delayed" ? "is-delayed" : (t.status === "delivered" ? "is-delivered" : "");
    return '<article class="card"><div class="card-top"><span class="ref">' + esc(t.ref) + '</span><span class="pill s-' + esc(t.status) + '">' + esc(STATUS[t.status] || t.status) + "</span></div>" +
      '<div class="way"><div class="stop"><b>' + esc(t.from) + '</b><span class="sub">Pickup</span></div><div class="road ' + cls + '"><i style="width:' + pct + '%"></i></div><div class="stop end"><b>' + esc(t.to) + '</b><span class="sub">Delivery</span></div></div>' +
      '<p class="sub">' + esc(msg) + '</p><dl class="facts"><div><dt>Cargo</dt><dd>' + esc(t.cargo || "—") + (t.weightT ? " · " + esc(t.weightT) + " t" : "") + "</dd></div><div><dt>Driver</dt><dd>" + esc(t.driverName || "Not assigned yet") + "</dd></div><div><dt>Truck</dt><dd>" + plate(t.truck) +
      "</dd></div><div><dt>Dispatched</dt><dd>" + fmtDate(t.date) + "</dd></div><div><dt>Expected delivery</dt><dd>" + fmtDate(t.eta) + "</dd></div><div><dt>Last update</dt><dd>" +
      (t.updatedAt ? esc(new Date(t.updatedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })) : "—") + "</dd></div></dl></article>";
  }
  function renderTrack() {
    var out = $("#trackOut"); if (!out) return;
    var r = S.trackRes;
    if (!r) { out.innerHTML = ""; return; }
    if (r.loading) { out.innerHTML = '<div class="panel">Looking up your shipment…</div>'; return; }
    if (r.error) { out.innerHTML = '<div class="note bad">' + esc(r.error) + "</div>"; return; }
    if (!r.items.length) { out.innerHTML = '<div class="panel empty"><p>Nothing found for "' + esc(S.trackQ) + '". Check the tracking ID or the company name and try again.</p></div>'; return; }
    out.innerHTML = '<div class="cards">' + r.items.map(trackCard).join("") + "</div>";
  }

  /* Drawers & Search Palette */
  function openDrawer(title, bodyHTML) {
    $("#drawerHost").innerHTML =
      '<div class="drawer-backdrop" data-act="backdrop-close"><div class="drawer" role="dialog" aria-modal="true">' +
      '<div class="drawer-head"><h2>' + esc(title) + '</h2><button class="btn ghost sm" data-act="close-drawer">Close ✕</button></div>' +
      '<div class="drawer-body" id="drawerBody">' + bodyHTML + "</div></div></div>";
  }
  function closeDrawer() { $("#drawerHost").innerHTML = ""; }

  function openCmdPalette(q) {
    q = (q || "").trim();
    var ql = q.toLowerCase();
    var items = [];
    if (!q) {
      items = [
        { label: "Add New Trip", meta: "Trips", act: "trip-new" },
        { label: "Add New Truck", meta: "Trucks", act: "truck-new" },
        { label: "Add New Worker", meta: "Workers", act: "worker-new" },
        { label: "Open Monthly Salaries", meta: "Salaries", act: "tab", t: "salaries" }
      ];
    } else {
      S.trips.forEach(function (t) {
        if ([t.ref, t.customer, t.from, t.to, t.truck, t.status].join(" ").toLowerCase().indexOf(ql) >= 0) {
          items.push({ label: t.ref + " · " + t.customer + " (" + t.from + " → " + t.to + ")", meta: STATUS[t.status], act: "trip-edit", id: t.id });
        }
      });
      S.trucks.forEach(function (k) {
        if ([k.number, k.model, k.condition].join(" ").toLowerCase().indexOf(ql) >= 0) {
          items.push({ label: k.number + " · " + (k.model || "Truck"), meta: CONDITION[k.condition], act: "truck-edit", id: k.id });
        }
      });
      S.workers.forEach(function (w) {
        if ([w.name, w.role, w.truck].join(" ").toLowerCase().indexOf(ql) >= 0) {
          items.push({ label: w.name + " · " + w.role, meta: inr.format(w.tripRate) + "/trip", act: "worker-edit", id: w.id });
        }
      });
    }
    $("#cmdHost").innerHTML =
      '<div class="cmd-backdrop" data-act="close-cmd"><div class="cmd-box" onclick="event.stopPropagation()">' +
      '<div class="cmd-head"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
      '<input id="cmdInput" placeholder="Search trips, trucks, workers…" value="' + esc(q) + '" autocomplete="off">' +
      '<button class="btn ghost sm" data-act="close-cmd">Esc</button></div>' +
      '<div class="cmd-results">' + (items.slice(0, 10).map(function (it) {
        return '<button class="cmd-item" data-act="' + it.act + '"' + (it.t ? ' data-t="' + it.t + '"' : "") + (it.id ? ' data-id="' + esc(it.id) + '"' : "") + '><span>' + esc(it.label) + '</span><span class="pill s-scheduled">' + esc(it.meta) + "</span></button>";
      }).join("") || '<div class="empty">No matching records.</div>') + "</div></div></div>";
    var ci = $("#cmdInput");
    if (ci) { ci.focus(); ci.setSelectionRange(ci.value.length, ci.value.length); }
  }
  function closeCmd() { $("#cmdHost").innerHTML = ""; }

  /* ==========================================================================
     EVENTS
     ========================================================================== */
  document.addEventListener("click", async function (e) {
    if (e.target.matches("[data-act='backdrop-close']")) { closeDrawer(); return; }
    if (e.target.matches("[data-act='close-cmd']")) { closeCmd(); return; }
    var b = e.target.closest("[data-act]"); if (!b) return;
    if (b.tagName === "A") e.preventDefault();
    var act = b.dataset.act, id = b.dataset.id;

    if (act === "tab") { return navigateTo("/" + b.dataset.t, b.dataset.t); }
    if (act === "toggle-theme") { S.theme = S.theme === "dark" ? "light" : "dark"; localStorage.setItem("se_theme", S.theme); applyTheme(); return; }

    if (act === "cust-server-cfg") {
      openDrawer("Tracking Server Connection",
        '<form class="form" data-form="cust-server" autocomplete="off">' +
          field("cust-srv-inp", "Server URL", '<input id="cust-srv-inp" name="serverUrl" required value="' + esc(getServerUrl()) + '" placeholder="https://saraswathi-freight-desk.vercel.app">') +
          '<div class="row"><button class="btn primary" type="submit">Save & Reconnect</button><button class="btn" type="button" data-act="close-drawer">Cancel</button></div>' +
        "</form>" +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:12px;border-top:1px solid var(--line);flex-wrap:wrap">' +
          '<span class="sub">App Version <b>v' + esc(APP_VERSION) + '</b></span>' +
          '<button class="btn sm" type="button" data-act="check-update">Check for updates</button>' +
        '</div>'
      );
      return;
    }

    if (act === "check-update") {
      toast("Checking for updates…");
      await checkForAppUpdate(true);
      return;
    }
    if (act === "apply-update") { applyAppUpdate(); return; }
    if (act === "dismiss-update") { S.updateDismissed = true; renderUpdateBanner(); return; }

    if (act === "test-server") {
      var srvInp = $("#adm-srv");
      if (srvInp) setServerUrl(srvInp.value);
      try {
        await api("/api/health");
        S.err = "";
        toast("Connected to Freight Desk Server");
        await refreshSession(false);
      } catch (err) {
        toast("Cannot reach server: " + (err.message || "Check Wi-Fi & URL"));
      }
      return;
    }

    if (act === "sync-now") {
      toast("Refreshing…");
      await loadAdminData(true);
      toast("Synced");
      return;
    }

    if (act === "logout") {
      try { await api("/api/auth/logout", { method: "POST" }); } catch (err) {}
      setSessionToken("");
      disconnectEvents();
      S.auth.authenticated = false;
      S.auth.displayName = "";
      toast("Signed out");
      navigateTo("/admin");
      return;
    }

    if (act === "open-cmd") return openCmdPalette("");
    if (act === "close-drawer") return closeDrawer();
    if (act === "copy-statement" && currentDrawerStatement) {
      try { await navigator.clipboard.writeText(statementPlainText(currentDrawerStatement)); toast("Statement copied"); } catch (err) { toast("Copy failed"); }
      return;
    }
    if (act === "copy-track-link") {
      var shareUrl = (getServerUrl() || location.origin).replace(/\/+$/, "") + "/";
      try { await navigator.clipboard.writeText(shareUrl); toast("Customer tracking link copied"); } catch (err) { toast(shareUrl); }
      return;
    }

    if (act === "filter") { S.filter = b.dataset.v; return updateTrips(); }
    if (act === "role-filter") { S.roleFilter = b.dataset.v; return updateWorkers(); }
    if (act === "truck-view") { S.truckView = b.dataset.v; renderAll(); return; }
    if (act === "sal-month") { S.month = b.dataset.m; return updateSalaries(); }

    if (act === "trip-new") { closeCmd(); return openTripDrawer({}); }
    if (act === "trip-edit") { closeCmd(); var t = S.trips.find(function (x) { return x.id === id; }); if (t) openTripDrawer(t); return; }
    if (act === "truck-new") { closeCmd(); return openTruckDrawer({ number: b.dataset.n || "" }); }
    if (act === "truck-edit") { closeCmd(); var k = S.trucks.find(function (x) { return x.id === id; }); if (k) openTruckDrawer(k); return; }
    if (act === "worker-new") { closeCmd(); return openWorkerDrawer({}); }
    if (act === "worker-edit") { closeCmd(); var w = S.workerMap[id]; if (w) openWorkerDrawer(w); return; }
    if (act === "worker-trips" || act === "sal-trips") { var tw = S.workerMap[b.dataset.w]; if (tw) openWorkerTripsDrawer(tw); return; }
    if (act === "co-edit") { return openCompanyDrawer(S.co); }

    if (act === "del") {
      if (!arm(b, "Confirm delete")) return;
      var col = b.dataset.col;
      try {
        await api("/api/" + encodeURIComponent(col) + "/" + encodeURIComponent(id), { method: "DELETE" });
        if (col === "trips") S.trips = S.trips.filter(function (x) { return x.id !== id; });
        else if (col === "trucks") S.trucks = S.trucks.filter(function (x) { return x.id !== id; });
        else if (col === "workers") {
          S.workers = S.workers.filter(function (x) { return x.id !== id; });
          S.salaryList = S.salaryList.filter(function (x) { return x.workerId !== id; });
          Object.keys(S.salaries).forEach(function (k) { if (S.salaries[k].workerId === id) delete S.salaries[k]; });
        }
        refreshAdminView();
        toast("Deleted");
      } catch (err) { toast(err.message || "Delete failed"); }
      return;
    }
    if (act === "sal-pay" || act === "sal-undo") { var wk = S.workerMap[b.dataset.w]; if (wk) setSalary(wk, act === "sal-pay"); return; }
    if (act === "sal-all") {
      if (!arm(b, "Confirm mark all paid")) return;
      try {
        await api("/api/salaries/mark-all", { method: "POST", body: JSON.stringify({ month: S.month }) });
        await loadAdminData(true);
        toast("All salaries marked paid");
      } catch (err) { toast(err.message || "Failed to update salaries"); }
      return;
    }
    if (act === "copy-payroll") {
      var rows = salaryRowsFor(S.month);
      var txt = coName() + " Payroll — " + monthLabel(S.month) + "\n" +
        rows.map(function (r) { return r.w.name + " (" + r.w.role + "): " + r.p.n + " trips × ₹" + r.p.rate + " = " + inr.format(r.amount) + " [" + (r.paid ? "PAID" : "PENDING") + "]"; }).join("\n");
      try { await navigator.clipboard.writeText(txt); toast("Payroll summary copied"); } catch (err) { toast("Could not copy"); }
    }
  });

  document.addEventListener("change", async function (e) {
    var el = e.target;
    if (el.matches('[data-act="trip-status"]')) {
      var tid = el.dataset.id;
      var newStatus = el.value;
      var localTrip = S.trips.find(function (x) { return x.id === tid; });
      var prevStatus = localTrip ? localTrip.status : null;
      if (localTrip) { localTrip.status = newStatus; updateTrips(); }
      try {
        var saved = await api("/api/trips/" + encodeURIComponent(tid) + "/status", { method: "PATCH", body: JSON.stringify({ status: newStatus }) });
        var idx = S.trips.findIndex(function (x) { return x.id === saved.id; });
        if (idx >= 0) S.trips[idx] = saved;
        updateTrips();
        toast("Status updated");
      } catch (err) {
        if (localTrip && prevStatus) { localTrip.status = prevStatus; updateTrips(); }
        toast(err.message || "Update failed");
      }
    } else if (el.id === "salMonth") { S.month = el.value || S.month; updateSalaries(); }
    else if (el.id === "tripSort") { S.tripSort = el.value; updateTrips(); }
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "tripSearch") { S.q = e.target.value; updateTrips(); }
    else if (e.target.id === "workerSearch") { S.workerQ = e.target.value; updateWorkers(); }
    else if (e.target.id === "cmdInput") { openCmdPalette(e.target.value); }
  });

  document.addEventListener("submit", async function (e) {
    e.preventDefault();
    var f = e.target, kind = f.dataset.form;
    if (kind === "admin-setup") {
      var fd = Object.fromEntries(new FormData(f));
      if (fd.serverUrl) setServerUrl(fd.serverUrl);
      if (fd.password !== fd.confirm) { $("#authMsg").textContent = "Passwords do not match."; return; }
      try {
        var r1 = await api("/api/auth/admin-setup", { method: "POST", body: JSON.stringify(fd) });
        if (r1 && r1.token) setSessionToken(r1.token);
        toast("Owner account created");
        await refreshSession(false);
        navigateTo("/admin", "trips");
      } catch (err) { $("#authMsg").textContent = err.message; }
    } else if (kind === "admin-login") {
      var fd2 = Object.fromEntries(new FormData(f));
      if (fd2.serverUrl) setServerUrl(fd2.serverUrl);
      try {
        var r2 = await api("/api/auth/admin-login", { method: "POST", body: JSON.stringify(fd2) });
        if (r2 && r2.token) setSessionToken(r2.token);
        toast("Signed in");
        await refreshSession(false);
        navigateTo("/admin", S.tab || "trips");
      } catch (err) { $("#authMsg").textContent = err.message; }
    } else if (kind === "cust-server") {
      var fdCust = Object.fromEntries(new FormData(f));
      setServerUrl(fdCust.serverUrl);
      closeDrawer();
      toast("Server URL updated");
      await refreshSession(false);
    } else if (kind === "truck") saveTruck(f);
    else if (kind === "trip") saveTrip(f);
    else if (kind === "worker") saveWorker(f);
    else if (kind === "company") saveCompany(f);
    else if (kind === "track") runTrack(new FormData(f).get("q") || "");
  });

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && S.page === "admin" && S.auth.authenticated) {
      e.preventDefault(); openCmdPalette("");
    } else if (e.key === "Escape") { closeCmd(); closeDrawer(); }
  });

  window.addEventListener("popstate", function () {
    syncRouteFromPath();
    refreshSession(false);
  });

  refreshSession(true);
  checkForAppUpdate(false);
  setInterval(function () { checkForAppUpdate(false); }, 300000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") checkForAppUpdate(false);
  });
})();
