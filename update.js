/* Anime Shelf in-app updater (night shrine poster). Loaded only inside the APK (the workflow adds the script tag), never on the website. */
(function () {
  'use strict';

  /* ===== CUSTOMIZE THE POSTER HERE ===== */
  var UI = {
    title: 'Update available',
    versionLabel: 'Version ',
    chipWeb: 'Quick update',
    chipApk: 'Full update',
    hintWeb: 'Restarts by itself in a few seconds',
    hintApk: 'Android will ask you to tap Install',
    updateText: 'Update',
    laterText: 'Later',
    installText: 'Install',
    downloadingText: 'Downloading update...',
    showLater: true,                       /* false = users must update (no Later button) */
    accent: '#e8453c',                     /* button */
    accentText: '#ffffff',
    bar: '#ff8a4a',                        /* progress bar + lantern glow */
    toriiColor: '#ff6b5a',
    chipColor: '#ffc9b8',
    textColor: '#ffffff',
    versionColor: '#ffe2d6',
    notesColor: '#e7d5ee',
    mutedColor: '#c9b3d6',
    bgTop: '#0b0a2e', bgMid: '#1a0f3a', bgBottom: '#2b1240',
    backdrop: 'rgba(4,3,18,.86)',
    font: 'system-ui,-apple-system,Roboto,sans-serif'
  };
  /* ===================================== */

  var C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  var P = C.Plugins || {};
  var REPO = window.AS_REPO || '';
  var WEB = Number(window.AS_VER) || 0;          /* web version baked into this index.html */
  var JSON_URL = 'https://github.com/' + REPO + '/releases/latest/download/version.json';
  var CU = P.CapacitorUpdater;
  var busy = false, last = 0, box = null, poll = null;

  /* tells the updater plugin this web bundle started fine (otherwise it rolls back to the previous one) */
  try { if (CU && CU.notifyAppReady) CU.notifyAppReady().catch(function () {}); } catch (e) {}

  function getJson(u) {
    var H = P.CapacitorHttp;
    if (H && H.get) {
      return H.get({ url: u, headers: { 'Cache-Control': 'no-cache' } }).then(function (r) {
        if (!r || r.status !== 200) throw new Error('http ' + (r && r.status));
        return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      });
    }
    return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }

  function nativeBuild() {
    var A = P.App;
    if (A && A.getInfo) return A.getInfo().then(function (i) { return Number(i.build) || 0; }).catch(function () { return 0; });
    return Promise.resolve(0);
  }

  function toast(t) { try { if (window.toast) { window.toast(t); return; } } catch (e) {} try { alert(t); } catch (e) {} }

  /* ---------- the "Update available" poster (night shrine) ---------- */
  function css() {
    if (document.getElementById('asu-css')) return;
    var s = document.createElement('style');
    s.id = 'asu-css';
    s.textContent =
      '#asu{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:calc(var(--sa-top,0px) + 16px) 20px calc(var(--sa-bottom,0px) + 16px);background:' + UI.backdrop + ';backdrop-filter:blur(6px);font-family:' + UI.font + ';animation:asuIn .35s ease both}' +
      '#asu .c{position:relative;overflow:hidden;width:100%;max-width:360px;border-radius:18px;padding:22px 22px 18px;text-align:center;color:' + UI.textColor + ';background:linear-gradient(' + UI.bgTop + ',' + UI.bgMid + ' 60%,' + UI.bgBottom + ');border:1px solid rgba(255,255,255,.12);box-shadow:0 20px 60px rgba(0,0,0,.65)}' +
      '#asu .c>*{position:relative}' +
      '#asu .mn{position:absolute;right:20px;top:18px;width:34px;height:34px;border-radius:50%;background:#fff3d6;box-shadow:0 0 24px rgba(255,243,214,.6)}' +
      '#asu .lt{position:absolute;width:10px;height:14px;border-radius:5px;background:' + UI.bar + ';box-shadow:0 0 14px ' + UI.bar + ';animation:asuFl 2.6s ease-in-out infinite}' +
      '#asu .t{display:block;margin:0 auto;width:120px;height:80px;color:' + UI.toriiColor + '}' +
      '#asu .ch{margin-top:6px;font-size:10px;font-weight:700;letter-spacing:3.4px;color:' + UI.chipColor + ';text-transform:uppercase}' +
      '#asu h2{margin:4px 0 2px;font-size:30px;font-weight:800;color:' + UI.textColor + '}' +
      '#asu .v{font-size:12.5px;color:' + UI.versionColor + '}' +
      '#asu .n{margin:14px auto 0;max-width:260px;font-size:13px;line-height:1.5;color:' + UI.notesColor + ';white-space:pre-line;max-height:26vh;overflow:auto;text-align:left}' +
      '#asu .m{margin-top:14px;font-size:12px;min-height:16px;color:' + UI.mutedColor + '}' +
      '#asu .bar{height:6px;border-radius:6px;background:rgba(255,255,255,.14);margin:10px 8px 0;overflow:hidden;display:none}#asu .bar b{display:block;height:100%;width:0;background:' + UI.bar + ';transition:width .3s}' +
      '#asu button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit}' +
      '#asu .go{background:' + UI.accent + ';color:' + UI.accentText + '}#asu .no{background:none;color:' + UI.mutedColor + ';margin-top:6px;padding:8px;font-size:12.5px;font-weight:600}#asu button:disabled{opacity:.5}' +
      '@keyframes asuFl{0%,100%{opacity:.6}50%{opacity:1}}@keyframes asuIn{from{opacity:0}to{opacity:1}}' +
      '@media (prefers-reduced-motion:reduce){#asu,#asu .lt{animation:none}}';
    document.head.appendChild(s);
  }

  var TORII = '<svg class="t" viewBox="0 0 120 80" aria-hidden="true"><path d="M8 18h104M14 10c20 6 72 6 92 0M24 18v56M96 18v56M30 34h60" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>';

  /* other posters (e.g. the Guest poster) wait here while the update poster is open, then show right after it closes */
  var after = {};
  window.asUpdateOpen = function () { return !!box; };
  window.asAfterUpdate = function (id, fn) { after[id] = fn; };

  function close() {
    if (poll) { clearInterval(poll); poll = null; }
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = null; busy = false;
    var q = after; after = {};
    setTimeout(function () { Object.keys(q).forEach(function (k) { try { q[k](); } catch (e) {} }); }, 350);
  }

  function show(kind, j) {
    css();
    if (box) return;
    box = document.createElement('div');
    box.id = 'asu';
    box.innerHTML = '<div class="c"><div class="mn"></div><span class="lt" style="left:16px;top:96px"></span><span class="lt" style="right:18px;top:128px;animation-delay:1s"></span>' + TORII +
      '<div class="ch"></div><h2></h2><div class="v"></div>' +
      (j.notes ? '<div class="n"></div>' : '') +
      '<div class="m"></div><div class="bar"><b></b></div>' +
      '<button class="go"></button>' + (UI.showLater ? '<button class="no"></button>' : '') + '</div>';
    box.querySelector('.ch').textContent = kind === 'apk' ? UI.chipApk : UI.chipWeb;
    box.querySelector('h2').textContent = UI.title;
    box.querySelector('.v').textContent = UI.versionLabel + (j.versionName || j.versionCode);
    if (j.notes) box.querySelector('.n').textContent = j.notes;
    box.querySelector('.go').textContent = UI.updateText;
    if (UI.showLater) box.querySelector('.no').textContent = UI.laterText;
    document.body.appendChild(box);
    var go = box.querySelector('.go'), no = box.querySelector('.no') || { disabled: false }, m = box.querySelector('.m'), bar = box.querySelector('.bar'), fill = bar.firstChild;
    function msg(t) { m.textContent = t; }
    function pct(p) { bar.style.display = 'block'; fill.style.width = Math.max(0, Math.min(100, p)) + '%'; }
    function fail(t) { msg('Update failed: ' + t); go.disabled = false; go.textContent = 'Try again'; no.disabled = false; if (poll) { clearInterval(poll); poll = null; } }
    msg(kind === 'apk' ? UI.hintApk : UI.hintWeb);
    /* Later only closes the poster; it comes back the next time the app is opened or brought back to the front */
    if (UI.showLater) no.onclick = function () { close(); };
    go.onclick = function () { kind === 'apk' ? goApk() : goWeb(); };

    function goWeb() {
      go.disabled = true; no.disabled = true; msg(UI.downloadingText); pct(2);
      try { CU.addListener('download', function (e) { if (e && e.percent != null) pct(e.percent); }); } catch (e) {}
      CU.download({ url: j.zipUrl, version: String(j.versionCode) })
        .then(function (b) { msg('Installing... the app will restart'); pct(100); return CU.set(b); })
        .catch(function (e) { fail((e && e.message) || e); });
    }

    function goApk() {
      var U = window.AppUpd;
      if (!U || !U.ok) { fail('this app build cannot install updates itself'); return; }
      if (!U.canInstall()) { msg('Allow "Install unknown apps" for Anime Shelf, then come back and tap Update again.'); U.askInstallPerm(); return; }
      go.disabled = true; no.disabled = true; msg(UI.downloadingText); pct(2);
      var r = U.download(j.apkUrl);
      if (r !== 'ok') { fail(r); return; }
      poll = setInterval(function () {
        var s; try { s = JSON.parse(U.status()); } catch (e) { return; }
        if (s.st === 'run') { msg(UI.downloadingText); if (s.total > 0) pct(s.got * 100 / s.total); }
        else if (s.st === 'fail') fail(s.err || 'download error');
        else if (s.st === 'ok') {
          clearInterval(poll); poll = null; pct(100);
          msg('Tap Install in the window that opens. Then open the app again.');
          go.disabled = false; go.textContent = UI.installText; go.onclick = function () { U.install(); };
          if (UI.showLater) { no.disabled = false; }
          U.install();
        }
      }, 400);
    }
  }

  /* ---------- check ---------- */
  function check(manual) {
    if (busy || box) return;
    if (!manual && Date.now() - last < 30000) return;     /* only stops rapid app-switching from hammering the network */
    last = Date.now(); busy = true;
    getJson(JSON_URL).then(function (j) {
      return nativeBuild().then(function (nb) {
        busy = false;
        var kind = null;
        if (nb && j.minApk && nb < j.minApk && j.apkUrl) kind = 'apk';
        else if (WEB && j.versionCode && WEB < j.versionCode && j.zipUrl && CU) kind = 'web';
        if (!kind) { if (manual) toast('You have the latest version.'); return; }
        show(kind, j);
      });
    }).catch(function () { busy = false; if (manual) toast('Could not check for updates.'); });
  }

  window.asCheckUpdate = function () { check(true); };       /* e.g. a "Check for updates" button: onclick="asCheckUpdate()" */
  setTimeout(check, 3000);                                    /* every time the app is opened */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(false); });   /* and every time it comes back to the front */
})();
