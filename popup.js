"use strict";

/* =========================================================================
 * Injected into the router page (runs with your logged-in session,
 * same-origin). Each injected function must be self-contained.
 * ========================================================================= */

// --- Enable / clone an extra WiFi SSID slot (AP2-4 = 2.4 GHz, AP6-8 = 5 GHz) ---
function proberWifi(opts) {
  try {
    var jq = window.jQuery || window.$;
    if (typeof jq !== "function") return { error: "Page jQuery not found — cannot use the router's own serializer on this build." };

    var n = parseInt(opts.slot.replace(/\D/g, ""), 10);
    var inst = n >= 5 ? "1" : "0";
    var $T = jq("#template_WLANSSIDConf_" + inst);
    if (!$T.length) return { error: "SSID form (#template_WLANSSIDConf_" + inst + ") not found. Expand the WLAN SSID Configuration section first." };
    if (typeof $T.InitialPostData !== "function") return { error: "Page serializer (InitialPostData) not ready. Reload the WLAN page, expand the SSID section, then retry." };

    var srcAp = String($T.find("[id^='_InstID:']").val() || "").replace("DEV.WIFI.", "") || (inst === "1" ? "AP5" : "AP1");
    var dstAp = opts.slot.replace("DEV.WIFI.", "");
    if (opts.disable && !opts.pass) opts.pass = "DisabledSlot0"; // throwaway valid key; the slot is being turned off anyway

    // POST URL — same source the page's own submit reads it from.
    var url = (opts.urlOverride || "").trim();
    if (!url) {
      var sp = $T.parents(".HeadDIV").find("address span");
      url = (sp.length ? sp.text() : jq("address span").first().text()).trim();
    }
    if (!url) return { error: "Could not find the POST URL (address span). Put it in the Advanced field." };

    var tok = (typeof window._sessionTmpToken !== "undefined" && window._sessionTmpToken)
      || (typeof window.sessionTmpToken !== "undefined" && window.sessionTmpToken) || "";
    if (!tok) return { error: "Session token (_sessionTmpToken) not found. Run Diagnose to confirm the variable name." };

    // --- Set fields on the cloned instance form, then let the PAGE serialize it ---
    // Retarget every instance id (_InstID + _InstID_PSK / _WEP* / _GUEST) to the destination AP.
    $T.find("[id^='_InstID']").each(function () { if (this.value && srcAp) this.value = this.value.split(srcAp).join(dstAp); });
    // Enable / disable
    $T.find("input[name^='Enable:']").prop("checked", false);
    $T.find("input[name^='Enable:'][value='" + (opts.disable ? "0" : "1") + "']").prop("checked", true);
    // Hide broadcast
    $T.find("input[name^='ESSIDHideEnable:'][value='" + (opts.hide ? "1" : "0") + "']").prop("checked", true);
    // SSID name
    if (opts.ssid) $T.find("[id^='ESSID:']").val(opts.ssid);
    // Password — fill hidden + visible + key fields so the page's own transform picks the right one.
    if (opts.pass) {
      $T.find("[id^='HiddenKeyPass']").val(opts.pass);
      $T.find("[id^='VisibleKeyPass']").val(opts.pass);
      $T.find("[id^='KeyPassphrase:']").val(opts.pass);
    }

    // Run the page's OWN pre-submit transform: sets KeyPassphrase AND the WebSecType security field.
    try { $T.trigger("hiddenValueChangeByCustom", [$T, "Apply"]); }
    catch (e) { return { error: "page transform (hiddenValueChangeByCustom) threw: " + String(e) }; }

    // Build the body with the page's OWN serializer — includes id-only hidden fields (WebSecType) and encode handling.
    var postData;
    try { postData = $T.InitialPostData("Apply"); }
    catch (e) { return { error: "page serializer (InitialPostData) threw: " + String(e) }; }
    if (!/(^|&)IF_ACTION=/.test(postData)) postData = "IF_ACTION=Apply&" + postData;

    var decoded;
    try { decoded = decodeURIComponent(postData); } catch (e) { decoded = postData; }

    // CLOBBER GUARD — extract the main _InstID and refuse if it isn't the chosen slot.
    var m = decoded.match(/(?:^|&)_InstID=DEV\.WIFI\.(AP\d+)(?:&|$)/);
    var wroteAp = m ? m[1] : null;
    if (wroteAp !== dstAp) {
      return { error: "Aborted by safety guard: serialized _InstID is " + (wroteAp || "not found") + ", not " + dstAp + " — sending this could overwrite your main SSID, so nothing was sent. Body head: " + decoded.slice(0, 180) };
    }

    // Token + integrity header, exactly like the page's dataPost().
    postData += "&_sessionTOKEN=" + tok;
    var integOn = !!(window.commConf && window.commConf.IntegCheck);
    var headers = { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" };
    try {
      if (integOn && typeof window.sha256 === "function" && typeof window.asyEncode === "function") headers["Check"] = window.asyEncode(window.sha256(postData));
    } catch (e) { return { error: "integrity header build failed: " + String(e) }; }

    var masked = postData.split(tok).join("<token>");
    if (opts.pass) masked = masked.split(encodeURIComponent(opts.pass)).join("***").split(opts.pass).join("***");

    if (opts.dryRun) return { dryRun: true, url: url, cloneFrom: srcAp, writeTo: dstAp, action: opts.disable ? "DISABLE" : "enable", hasWebSecType: /WebSecType/.test(decoded), integCheck: integOn, body: masked };

    return fetch(url, { method: "POST", credentials: "include", headers: headers, body: postData })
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

// --- Configure Guest WiFi on a slot (adds SSID Isolation), via the page's own serializer ---
function proberGuest(opts) {
  try {
    var jq = window.jQuery || window.$;
    if (typeof jq !== "function") return { error: "Page jQuery not found." };

    var $head = jq("#WlanGuestwifi");
    if (!$head.length) return { error: "Guest WiFi section (#WlanGuestwifi) not found. Open Local Network -> WLAN -> Guest WiFi and expand it first." };

    // Find an existing guest instance for this slot; if none exist, CREATE one from the blank base template.
    var $T = null, creating = false;
    $head.find("[id^='template_WlanGuestwifi_']").each(function () {
      var $i = jq(this);
      if (String($i.find("[id^='_InstID:']").val() || "") === opts.slot) $T = $i;
    });
    if (!$T) {
      $T = $head.find("#template_WlanGuestwifi");
      if (!$T.length) return { error: "Guest base template not found. Open the Guest WiFi page and expand the section first." };
      creating = true;
    }
    if (typeof $T.InitialPostData !== "function") return { error: "Page serializer not ready. Reload the Guest WiFi page and expand the section." };

    var dstAp = opts.slot.replace("DEV.WIFI.", "");
    if (opts.disable && !opts.pass) opts.pass = "DisabledSlot0";

    var url = (opts.urlOverride || "").trim();
    if (!url) { var sp = $head.find("address span"); url = (sp.length ? sp.text() : "").trim(); }
    if (!url) return { error: "Guest POST URL not found (address span). Put it in the Advanced field." };

    var tok = (typeof window._sessionTmpToken !== "undefined" && window._sessionTmpToken)
      || (typeof window.sessionTmpToken !== "undefined" && window.sessionTmpToken) || "";
    if (!tok) return { error: "Session token (_sessionTmpToken) not found. Run Diagnose." };

    // Field setters that work for both an instance (id="Foo:0") and the base template (id="Foo").
    function gsel(base) { return "[id='" + base + "'],[id^='" + base + ":']"; }
    function setVal(base, val) { $T.find(gsel(base)).val(val); }
    function setRadio(name, val) {
      var sel = "input[name='" + name + "'],input[name^='" + name + ":']";
      $T.find(sel).prop("checked", false);
      $T.find(sel).filter("[value='" + val + "']").prop("checked", true);
    }

    if (creating) {
      // Point the blank base template at the target AP and its sub-instances, as a WPA (PSK) network.
      setVal("_InstID", opts.slot);
      setVal("_InstID_PSK", opts.slot + ".PSK1");
      setVal("_InstID_WEP0", opts.slot + ".WEP1");
      setVal("_InstID_WEP1", opts.slot + ".WEP2");
      setVal("_InstID_WEP2", opts.slot + ".WEP3");
      setVal("_InstID_WEP3", opts.slot + ".WEP4");
      var $enc = $T.find(gsel("EncryptionType"));
      if (!$enc.val() || $enc.val() === "No Security") $enc.val("WPA/WPA2-PSK-TKIP/AES");
      setVal("_PSKCONIG", "Y");
      setVal("_WEPCONIG", "N");
    }

    setRadio("Enable", opts.disable ? "0" : "1");
    setRadio("ESSIDHideEnable", opts.hide ? "1" : "0");
    setRadio("VapIsolationEnable", opts.isolate ? "1" : "0");
    if (opts.ssid) setVal("ESSID", opts.ssid);
    if (opts.pass) { setVal("KeyPassphrase", opts.pass); $T.find("[id^='HiddenKeyPass']").val(opts.pass); $T.find("[id^='VisibleKeyPass']").val(opts.pass); }
    setVal("MaxUserNum", opts.maxClients || "32");

    try { $T.trigger("hiddenValueChangeByCustom", [$T, "Apply"]); }
    catch (e) { return { error: "page transform threw: " + String(e) }; }

    var postData;
    try { postData = $T.InitialPostData("Apply"); }
    catch (e) { return { error: "page serializer threw: " + String(e) }; }
    if (!/(^|&)IF_ACTION=/.test(postData)) postData = "IF_ACTION=Apply&" + postData;

    var decoded; try { decoded = decodeURIComponent(postData); } catch (e) { decoded = postData; }
    var m = decoded.match(/(?:^|&)_InstID=DEV\.WIFI\.(AP\d+)(?:&|$)/);
    var wroteAp = m ? m[1] : null;
    if (wroteAp !== dstAp) return { error: "Aborted by safety guard: serialized _InstID is " + (wroteAp || "not found") + ", not " + dstAp + ". Nothing sent. Head: " + decoded.slice(0, 160) };

    postData += "&_sessionTOKEN=" + tok;
    var integOn = !!(window.commConf && window.commConf.IntegCheck);
    var headers = { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" };
    try { if (integOn && typeof window.sha256 === "function" && typeof window.asyEncode === "function") headers["Check"] = window.asyEncode(window.sha256(postData)); }
    catch (e) { return { error: "integrity header build failed: " + String(e) }; }

    var masked = postData.split(tok).join("<token>");
    if (opts.pass) masked = masked.split(encodeURIComponent(opts.pass)).join("***").split(opts.pass).join("***");

    if (opts.dryRun) return { dryRun: true, mode: creating ? "CREATE" : "edit", url: url, writeTo: dstAp, isolation: !!opts.isolate, hasVapIsolation: /VapIsolationEnable/.test(decoded), hasWebSecType: /WebSecType/.test(decoded), integCheck: integOn, body: masked };

    return fetch(url, { method: "POST", credentials: "include", headers: headers, body: postData })
      .then(function (r) { return r.text().then(function (t) { return { status: r.status, ok: r.ok, writeTo: dstAp, isolation: !!opts.isolate, sentCheck: !!headers["Check"], response: t.slice(0, 3000) }; }); })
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
  var disable = document.getElementById("disable").checked;
  var o = { slot: v("slot"), ssid: v("ssid"), pass: v("pass"), hide: document.getElementById("hide").checked, disable: disable, urlOverride: v("wifiUrl"), dryRun: dry };
  if (!disable) {
    if (!o.ssid) return out("Enter an SSID name.");
    if (o.pass.length < 8) return out("WPA password must be at least 8 characters.");
  }
  inject(proberWifi, o);
}

function runGuest(dry) {
  var disable = document.getElementById("gdisable").checked;
  var o = {
    slot: v("gslot"), ssid: v("gssid"), pass: v("gpass"),
    hide: document.getElementById("ghide").checked,
    isolate: document.getElementById("gisolate").checked,
    maxClients: v("gmax"), disable: disable, urlOverride: v("gurl"), dryRun: dry
  };
  if (!disable) {
    if (!o.ssid) return out("Enter an SSID name.");
    if (o.pass.length < 8) return out("WPA password must be at least 8 characters.");
  }
  if (o.maxClients && !/^([1-9]|[12]\d|3[0-2])$/.test(o.maxClients)) return out("Max clients must be 1-32 (or blank).");
  inject(proberGuest, o);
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
    case "guest-preview": runGuest(true); break;
    case "guest-fire": runGuest(false); break;
    case "pw-preview": runPw(true); break;
    case "pw-apply": runPw(false); break;
  }
});
