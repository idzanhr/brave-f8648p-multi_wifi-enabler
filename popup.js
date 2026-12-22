"use strict";

/* =========================================================================
 * Injected into the router page (runs with your logged-in session,
 * same-origin). Each injected function must be self-contained.
 * ========================================================================= */

// --- Enable / clone an extra WiFi SSID slot (AP2-4 = 2.4 GHz, AP6-8 = 5 GHz) ---
function proberWifi(opts) {
  try {
    var n = parseInt(opts.slot.replace(/\D/g, ""), 10);
    var inst = n >= 5 ? "1" : "0";
    var form = document.querySelector("#template_WLANSSIDConf_" + inst);
    if (!form) return { error: "SSID form (#template_WLANSSIDConf_" + inst + ") not found. Open Local Network -> WLAN -> WLAN SSID Configuration first." };

    var srcIdEl = form.querySelector('[id^="_InstID:"]');
    var srcAp = srcIdEl ? String(srcIdEl.value).replace("DEV.WIFI.", "") : (inst === "1" ? "AP5" : "AP1");
    var dstAp = opts.slot.replace("DEV.WIFI.", "");

    var url = (opts.urlOverride || "").trim();
    if (!url) {
      var head = form.closest(".HeadDIV");
      var sp = (head && head.querySelector("address span")) || document.querySelector("address span");
      url = sp ? sp.textContent.trim() : "";
    }
    if (!url) return { error: "Could not auto-detect the POST URL. Capture the Apply request once and paste its URL in Advanced." };

    var tok = (typeof window.sessionTmpToken !== "undefined" && window.sessionTmpToken)
      || (typeof window._sessionTOKEN !== "undefined" && window._sessionTOKEN)
      || (typeof window._sessionTmpToken !== "undefined" && window._sessionTmpToken)
      || (document.getElementById("_sessionTOKEN") || {}).value || "";
    if (!tok) return { error: "Session token not found (tried window.sessionTmpToken / _sessionTOKEN / #_sessionTOKEN). Run Diagnose — its tokenGlobals list shows the real variable name." };

    var pairs = {};
    form.querySelectorAll("input[name], select[name]").forEach(function (el) {
      if (el.classList.contains("PostIgnore")) return;
      if (el.type === "button" || el.type === "submit") return;
      var nm = el.getAttribute("name").replace(/:\d+$/, "");
      if (el.type === "radio") { if (el.checked) pairs[nm] = el.value; return; }
      if (el.type === "checkbox") { pairs[nm] = el.checked ? el.value : ""; return; }
      pairs[nm] = el.value;
    });
    form.querySelectorAll('[id^="_InstID"]').forEach(function (el) {
      var raw = el.getAttribute("id").replace(/:\d+$/, "");
      if (raw === "_InstID") return;
      pairs[raw] = el.value;
    });
    if (srcAp) Object.keys(pairs).forEach(function (k) {
      if (typeof pairs[k] === "string") pairs[k] = pairs[k].split(srcAp).join(dstAp);
    });

    pairs["_InstID"] = opts.slot;
    pairs["Enable"] = "1";
    pairs["ESSID"] = opts.ssid;
    pairs["ESSIDHideEnable"] = opts.hide ? "1" : "0";
    pairs["KeyPassphrase"] = opts.pass;
    pairs["HiddenKeyPass"] = opts.pass;

    var parts = ["IF_ACTION=Apply"];
    Object.keys(pairs).forEach(function (k) { parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(pairs[k])); });
    parts.push("_sessionTOKEN=" + tok); // raw, exactly as the page's dataPost() appends it
    var body = parts.join("&");
    var integOn = !!(window.commConf && window.commConf.IntegCheck);
    var masked = body.split(encodeURIComponent(opts.pass)).join("***").split(opts.pass).join("***").split(tok).join("<token>");

    if (opts.dryRun) return { dryRun: true, url: url, cloneFrom: srcAp, writeTo: dstAp, integCheck: integOn, body: masked };

    // Reproduce the page's own request signing (same step the Apply button runs).
    var headers = { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" };
    try {
      if (integOn && typeof window.sha256 === "function" && typeof window.asyEncode === "function") {
        headers["Check"] = window.asyEncode(window.sha256(body));
      }
    } catch (e) { return { error: "could not build integrity header from page functions: " + String(e) }; }

    return fetch(url, { method: "POST", credentials: "include", headers: headers, body: body })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, ok: r.ok, writeTo: dstAp, sentCheck: !!headers["Check"], response: t.slice(0, 3000) }; }); })
      .catch(function (e) { return { error: "fetch failed: " + String(e) }; });
  } catch (e) { return { error: String(e) }; }
}

// --- Change the login (user) password, by cloning the live password form ---
function proberPw(opts) {
  try {
    function fname(el) { return el ? (el.getAttribute("name") || el.id || null) : null; }

    var pwInputs = Array.prototype.slice.call(document.querySelectorAll("input[type=password]"))
      .filter(function (el) { return !el.classList.contains("PostIgnore"); });
    if (!pwInputs.length) return { error: "No password fields on this page. Open the User Management / Login Password page first." };

    var form = pwInputs[0].closest("form") || pwInputs[0].closest(".formTbl") || document.body;

    var tok = (typeof window.sessionTmpToken !== "undefined" && window.sessionTmpToken)
      || (typeof window._sessionTOKEN !== "undefined" && window._sessionTOKEN)
      || (typeof window._sessionTmpToken !== "undefined" && window._sessionTmpToken)
      || (document.getElementById("_sessionTOKEN") || {}).value || "";
    if (!tok) return { error: "Session token not found (tried window.sessionTmpToken / _sessionTOKEN / #_sessionTOKEN). Run Diagnose — its tokenGlobals list shows the real variable name." };

    var url = (opts.urlOverride || "").trim();
    if (!url) {
      var head = form.closest ? form.closest(".HeadDIV") : null;
      var sp = (head && head.querySelector("address span")) || document.querySelector("address span");
      url = sp ? sp.textContent.trim() : "";
    }
    if (!url) return { error: "Could not auto-detect the POST URL. Capture the change-password request and paste its URL in Advanced." };

    var scope = form.querySelectorAll ? form : document;
    var pairs = {};
    scope.querySelectorAll("input[name], select[name]").forEach(function (el) {
      if (el.classList.contains("PostIgnore")) return;
      if (el.type === "button" || el.type === "submit") return;
      var nm = el.getAttribute("name").replace(/:\d+$/, "");
      if (el.type === "radio") { if (el.checked) pairs[nm] = el.value; return; }
      if (el.type === "checkbox") { pairs[nm] = el.checked ? el.value : ""; return; }
      pairs[nm] = el.value;
    });

    // Identify old / new / confirm password fields by name+id hints, with an
    // order-based fallback ([old, new, confirm]).
    var mapped = { old: null, neu: null, conf: null };
    pwInputs.forEach(function (el) {
      var key = ((el.getAttribute("name") || "") + " " + (el.id || "")).toLowerCase();
      if (/old|current|origin/.test(key)) mapped.old = el;
      else if (/conf|again|repeat|retype|verify|twice/.test(key)) mapped.conf = el;
      else if (/new/.test(key)) mapped.neu = el;
    });
    if (!mapped.old && pwInputs.length >= 1) mapped.old = pwInputs[0];
    if (!mapped.neu) mapped.neu = pwInputs[pwInputs.length >= 2 ? 1 : 0];
    if (!mapped.conf && pwInputs.length >= 3) mapped.conf = pwInputs[2];

    function put(el, val) { if (!el) return; var nm = (el.getAttribute("name") || el.id || "").replace(/:\d+$/, ""); if (nm) pairs[nm] = val; }
    put(mapped.old, opts.oldpass);
    put(mapped.neu, opts.newpass);
    put(mapped.conf, opts.newpass);

    var parts = ["IF_ACTION=Apply"];
    Object.keys(pairs).forEach(function (k) { parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(pairs[k])); });
    parts.push("_sessionTOKEN=" + tok);
    var body = parts.join("&");
    var integOn = !!(window.commConf && window.commConf.IntegCheck);
    var masked = body;
    [opts.newpass, opts.oldpass].forEach(function (p) { if (p) masked = masked.split(encodeURIComponent(p)).join("***").split(p).join("***"); });
    masked = masked.split(tok).join("<token>");

    var detected = { old: fname(mapped.old), new: fname(mapped.neu), confirm: fname(mapped.conf) };
    if (opts.dryRun) return { dryRun: true, url: url, detectedFields: detected, integCheck: integOn, body: masked };

    var headers = { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" };
    try {
      if (integOn && typeof window.sha256 === "function" && typeof window.asyEncode === "function") {
        headers["Check"] = window.asyEncode(window.sha256(body));
      }
    } catch (e) { return { error: "could not build integrity header from page functions: " + String(e) }; }

    return fetch(url, { method: "POST", credentials: "include", headers: headers, body: body })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, ok: r.ok, detectedFields: detected, sentCheck: !!headers["Check"], response: t.slice(0, 3000) }; }); })
      .catch(function (e) { return { error: "fetch failed: " + String(e) }; });
  } catch (e) { return { error: String(e) }; }
}

// --- Diagnostic: report, per frame, what SSID-related elements are visible ---
function diagnose() {
  function q(sel) { try { return document.querySelectorAll(sel).length; } catch (e) { return -1; } }
  function ids(sel) { try { return Array.prototype.slice.call(document.querySelectorAll(sel)).map(function (e) { return e.id; }); } catch (e) { return []; } }
  function tokGlobals() { try { return Object.keys(window).filter(function (k) { return /tok/i.test(k); }).slice(0, 15); } catch (e) { return []; } }
  try {
    return {
      url: location.href,
      title: document.title,
      childFrames: document.querySelectorAll("iframe, frame").length,
      ssidInstanceIds: ids('[id^="template_WLANSSIDConf"]'),
      any_WLANSSIDConf: q('[id*="WLANSSIDConf"]'),
      ESSID_fields: q('[id^="ESSID"]'),
      SSID_InstNum: (function () { var all = document.querySelectorAll("#_InstNum"); return all.length ? all[all.length - 1].value : null; })(),
      has_sessionTOKEN_el: !!document.getElementById("_sessionTOKEN"),
      global_sessionTmpToken: (typeof window.sessionTmpToken !== "undefined"),
      tokenGlobals: tokGlobals()
    };
  } catch (e) { return { error: String(e), url: location.href }; }
}

/* ===================== popup wiring ===================== */
function v(id) { return (document.getElementById(id).value || "").trim(); }
function out(x) { document.getElementById("out").textContent = (typeof x === "string") ? x : JSON.stringify(x, null, 2); }

async function inject(fn, args) {
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs[0];
  if (!tab) { out("No active tab."); return; }
  try {
    // ZTE loads page content inside an inner frame, so inject into ALL frames
    // and use whichever one actually found the form (the rest return an error).
    var res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: "MAIN", func: fn, args: [args] });
    var good = null, firstErr = null;
    (res || []).forEach(function (r) {
      var val = r && r.result;
      if (!val) return;
      if (val.error) { if (!firstErr) firstErr = val; }
      else if (!good) good = val;
    });
    out(good || firstErr || "No result returned. Make sure the router page is the active tab.");
  } catch (e) {
    out("Injection error: " + e.message + "\n\nMake sure the router page is the active tab.");
  }
}

function runWifi(dry) {
  var o = { slot: v("slot"), ssid: v("ssid"), pass: v("pass"), hide: document.getElementById("hide").checked, urlOverride: v("wifiUrl"), dryRun: dry };
  if (!o.ssid) return out("Enter an SSID name.");
  if (o.pass.length < 8) return out("WPA password must be at least 8 characters.");
  inject(proberWifi, o);
}

function runPw(dry) {
  var o = { oldpass: v("oldpass"), newpass: v("newpass"), urlOverride: v("pwUrl"), dryRun: dry };
  if (!o.newpass) return out("Enter a new password.");
  if (o.newpass !== v("confpass")) return out("New password and confirmation do not match.");
  inject(proberPw, o);
}

async function runDiag() {
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs[0];
  if (!tab) { out("No active tab."); return; }
  try {
    var res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: "MAIN", func: diagnose });
    var frames = (res || []).map(function (r) {
      var o = { frameId: r.frameId }, v = r.result || {};
      Object.keys(v).forEach(function (k) { o[k] = v[k]; });
      return o;
    });
    out({ framesInjected: frames.length, frames: frames });
  } catch (e) {
    out("Diagnose error: " + e.message);
  }
}

document.addEventListener("click", function (e) {
  var t = e.target;
  if (t.id === "diag") { runDiag(); return; }
  if (t.classList.contains("tab")) {
    document.querySelectorAll(".tab").forEach(function (x) { x.classList.remove("active"); });
    document.querySelectorAll(".pane").forEach(function (x) { x.classList.remove("active"); });
    t.classList.add("active");
    document.getElementById("pane-" + t.dataset.pane).classList.add("active");
    return;
  }
  if (t.id === "open") { var ip = v("ip") || "192.168.1.1"; chrome.tabs.create({ url: "http://" + ip + "/" }); return; }
  switch (t.dataset.act) {
    case "wifi-preview": runWifi(true); break;
    case "wifi-fire": runWifi(false); break;
    case "pw-preview": runPw(true); break;
    case "pw-apply": runPw(false); break;
  }
});
