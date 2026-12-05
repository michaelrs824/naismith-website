/* League sync (desk D-65): what the account pages and the Tonight add-on share.
   - the tester code (kept in localStorage, sent as X-Tester-Code, can be forgotten)
   - one request helper for the API: JSON, credentials and the CSRF header for /auth and /me, a 15 s limit
   - plain-sentence error mapping (the server's own messages are dropped, never shown)
   - text and time helpers, and a small DOM builder (text goes in with textContent, never as HTML)
   The session cookie is HttpOnly: nothing here reads or writes it. No analytics, no logging. */
(function () {
  'use strict';
  var C = window.NAI_SYNC_CONFIG || {}, S = window.NAI_STRINGS || {};
  var API = C.API || 'https://api.naismithai.com';
  var TESTER_KEY = 'naismith.tester', NAMES_KEY = 'naismith.leaguenames';
  var CODE_OK = /^[A-Za-z0-9_-]{1,128}$/;   // a code the server issued is 43 URL-safe characters
  var memCode = typeof window.__naiTester === 'string' && CODE_OK.test(window.__naiTester) ? window.__naiTester : '';

  // ---- tester code ----
  function getCode() {
    try { var c = localStorage.getItem(TESTER_KEY) || ''; return CODE_OK.test(c) ? c : memCode; } catch (e) { return memCode; }
  }
  function setCode(c) {
    if (!CODE_OK.test(c)) return false;
    memCode = c;
    try { localStorage.setItem(TESTER_KEY, c); } catch (e) {}
    return true;
  }
  function forgetCode() {
    memCode = '';
    try { localStorage.removeItem(TESTER_KEY); } catch (e) {}
  }
  // ?tester=CODE: stored once, then taken out of the address bar so it is not bookmarked or shared
  function takeUrlCode() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return false; }
    if (!q.has('tester')) return false;
    var ok = setCode(q.get('tester') || '');
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    return ok;
  }

  // ---- text ----
  function t(key, vars) {
    var s = Object.prototype.hasOwnProperty.call(S, key) ? String(S[key]) : '';
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] == null ? '' : String(vars[k]); });
    return s;
  }
  function lowerFirst(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function upperFirst(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function listJoin(items) {
    if (items.length < 2) return items.join('');
    return items.slice(0, -1).join(', ') + ' ' + t('n_and') + ' ' + items[items.length - 1];
  }
  // 9:41 PM ET and Dec 2, always US Eastern, as the mock and the tonight feed do
  function etTime(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York'}).replace(/ /g, ' ') + ' ET';
  }
  function etDate(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'America/New_York'});
  }
  // The ET calendar day of a moment, "2026-12-05" ("" for a bad one). now: a Date, only for tests.
  function etDay(v) {
    var d = v instanceof Date ? v : new Date(v); if (isNaN(d)) return '';
    return d.toLocaleDateString('en-CA', {timeZone: 'America/New_York'});
  }
  // "9:41 PM ET" for a moment that is today (ET), else its date, "Dec 2": a Nov 20 report must not read as tonight's news
  // (desk D-65, product note 1). Used by "as of {time}", "Synced {time}" and "updated {time}".
  function etWhen(iso, now) {
    var d = new Date(iso); if (isNaN(d)) return '';
    return etDay(d) === etDay(now || new Date()) ? etTime(iso) : etDate(iso);
  }
  function slug(name) {
    var s = String(name || '');
    try { s = s.normalize('NFKD'); } catch (e) {}
    s = s.replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s ? '/players/' + s : null;
  }

  // ---- DOM ----
  // h('div', {class: 'x', href: '/y'}, 'text', childNode, ...). Strings become text nodes; only plain attributes are set.
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'href') { if (/^(\/(?![\/\\])|https:\/\/)/.test(v)) el.setAttribute('href', v); }
      else if (/^on/i.test(k)) return;   // no inline handlers, ever
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  // "…Terms and Privacy Policy." with the two phrases as links (text split, never parsed as HTML)
  function linked(text, links) {
    var frag = document.createDocumentFragment(), rest = text;
    while (rest) {
      var best = null;
      Object.keys(links).forEach(function (k) {
        var i = rest.indexOf(k);
        if (i >= 0 && (!best || i < best.i)) best = {i: i, k: k};
      });
      if (!best) { frag.appendChild(document.createTextNode(rest)); break; }
      if (best.i) frag.appendChild(document.createTextNode(rest.slice(0, best.i)));
      frag.appendChild(h('a', {href: links[best.k]}, best.k));
      rest = rest.slice(best.i + best.k.length);
    }
    return frag;
  }

  // ---- API ----
  // -> Promise<{status, data}> that never rejects; status 0 = no answer. data.detail (the server's own sentence) is dropped.
  function request(method, path, body) {
    var acct = /^\/(auth|me)(\/|$)/.test(path);
    var headers = {}, code = getCode();
    if (code) headers['X-Tester-Code'] = code;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (acct && method !== 'GET') headers['X-Naismith-CSRF'] = '1';     // routes/me.py csrf(): with Origin and a JSON body
    var init = {method: method, headers: headers, cache: 'no-store'};
    if (acct) init.credentials = 'include';           // the HttpOnly session cookie; /public/* answers "*" and takes none
    if (body !== undefined) init.body = JSON.stringify(body);
    var ctl = window.AbortController ? new AbortController() : null, timer = null;
    if (ctl) { init.signal = ctl.signal; timer = setTimeout(function () { ctl.abort(); }, 15000); }
    return fetch(API + path, init).then(function (r) {
      return r.json().then(function (d) { return d; }, function () { return null; }).then(function (d) {
        if (d && typeof d === 'object') delete d.detail;
        return {status: r.status, data: d};
      });
    }, function () { return {status: 0, data: null}; }).then(function (res) { if (timer) clearTimeout(timer); return res; });
  }

  // Error words for a failed answer (429 is always the too-many-tries sentence). ctx: signin | find | add-sleeper | add-paste | fx-find | fx-add | unlink | delete | signout | sync | load
  function errorText(res, ctx) {
    var s = res.status;
    if (s === 429 && !/^fx-/.test(ctx)) return t('e_too_many');
    if (ctx === 'signin') return s === 503 ? t('e_signin_down') : s === 401 || s === 400 ? t('e_signin') : t('e_generic');
    if (ctx === 'find') {
      if (s === 400) return t('e_username_bad');
      if (s === 404) return t('e_username_none');
      if (s === 502 || s === 503 || s === 504) return t('e_sleeper_down');
    }
    if (ctx === 'add-sleeper') {
      if (s === 404) return t('e_league_none');
      if (s === 409) return res.data && res.data.link_id ? t('s25') : t('e_ten');
      if (s === 502 || s === 504) return t('e_sleeper_down');
      if (s === 503) return t('e_loading_list');
    }
    if (ctx === 'add-paste') {
      if (s === 413) return t('e_paste_big');
      if (s === 400) return t('e_paste_bad');
      if (s === 409) return t('e_ten');
      if (s === 503) return t('e_loading_list');
    }
    if (ctx === 'fx-find' || ctx === 'fx-add') {   // the Fantrax Secret ID box; the server's own sentence is never shown
      if (s === 429) return t('e_fx_many');
      if (s === 400) return t('e_fx_refused');
      if (s === 404) return ctx === 'fx-add' ? t('e_league_none') : t('e_fx_none');
      if (s === 409) return t('e_ten');
      if (s === 502 || s === 503 || s === 504) return t('e_fx_down');
    }
    if (ctx === 'sync') {
      if (s === 409) return t('e_sync_paste');
      if (s === 502 || s === 503 || s === 504) return t('e_sleeper_down');
      if (s !== 0) return t('e_sync');
    }
    return t('e_generic');
  }

  // The name to show for one league of GET /me/roster: the link's league_name (a pasted team's, kept by the server),
  // else the league's own name
  function leagueName(lg) {
    var r = lg.roster || {}, name = (typeof lg.league_name === 'string' && lg.league_name) || (r.league && r.league.name);
    return typeof name === 'string' && name ? name : t('n_pasted_team');
  }
  try { localStorage.removeItem('naismith.leaguenames'); } catch (e) {}   // from the first build: names now live on the server

  window.NaiSync = {
    config: C, t: t, h: h, clear: clear, linked: linked, request: request, errorText: errorText,
    getCode: getCode, setCode: setCode, forgetCode: forgetCode, takeUrlCode: takeUrlCode,
    etTime: etTime, etDate: etDate, etDay: etDay, etWhen: etWhen, slug: slug, lowerFirst: lowerFirst, upperFirst: upperFirst, listJoin: listJoin,
    leagueName: leagueName
  };
})();
