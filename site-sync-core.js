/* League sync (desk D-65): what the account pages, the header's button and the Tonight add-on share.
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

  // ---- today's status of a list of players (spec 18: the player list after a link and under Show players) ----
  // The same key the Tonight page's watchlist uses (feed.js nkey): lower case, no accents, letters and spaces.
  function nameKey(n) {
    var s = String(n || '').toLowerCase();
    try { s = s.normalize('NFD'); } catch (e) {}
    return s.replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  }
  // POST {TONIGHT_API}/public/status: names in the JSON body, never a URL; at most 40 a call; no credentials.
  // -> Promise<{key: row}> that never rejects. A key is there only when the feed answered for that player: his row,
  // or null when the answer left him out (not found). A call that fails adds no keys, so its players show no word
  // (never a false "No injury reported"); null instead of a map when no call answered at all.
  // Answers are kept 60 s on this page (and a call in flight is shared), so redraws do not ask again.
  var ST_TTL = 60000, stCache = {}, stPending = {}, LOOK = null;   // LOOK: where his photo and his team's color come from, for feed.js's useLook
  function statusFor(names) {
    var seen = {}, list = (names || []).filter(function (n) {
      var k = typeof n === 'string' ? nameKey(n) : '';
      if (!k || seen[k] || n.length > 60 || n.indexOf(',') >= 0) return false;
      seen[k] = true; return true;
    });
    var now = Date.now(), fresh = function (k) { var c = stCache[k]; return c && now - c.at < ST_TTL; };
    var ask = list.filter(function (n) { var k = nameKey(n); return !fresh(k) && !stPending[k]; });
    var base = C.TONIGHT_API, calls = [];
    if (base && window.fetch) for (var i = 0; i < ask.length; i += 40) calls.push(ask.slice(i, i + 40));
    calls.forEach(function (chunk) {
      var pr = fetch(base + '/public/status', {method: 'POST', cache: 'no-store', credentials: 'omit',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify({players: chunk})})
        .then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
        .then(function (d) {
          if (!d || !Array.isArray(d.players)) return;   // no answer: nothing is known about these players
          if (d.images === true) LOOK = {look_e: true, image_base: d.image_base, logo_base: d.logo_base, team_colors: Object.assign(LOOK ? LOOK.team_colors : {}, d.team_colors || {})};
          var at = Date.now(), got = {};
          d.players.forEach(function (p) {
            if (!p || typeof p.player !== 'string') return;
            got[nameKey(p.player)] = p;
            if (typeof p.matched_from === 'string') got[nameKey(p.matched_from)] = p;
          });
          chunk.forEach(function (n) { var k = nameKey(n); stCache[k] = {at: at, row: got[k] || null}; });
        }, function () {})
        .then(function () { chunk.forEach(function (n) { delete stPending[nameKey(n)]; }); });
      chunk.forEach(function (n) { stPending[nameKey(n)] = pr; });
    });
    var waits = [];
    list.forEach(function (n) { var w = stPending[nameKey(n)]; if (w && waits.indexOf(w) < 0) waits.push(w); });
    return Promise.all(waits).then(function () {
      var out = {}, any = false;
      list.forEach(function (n) { var k = nameKey(n), c = stCache[k]; if (c) { out[k] = c.row; any = true; } });
      return any || !list.length ? out : null;
    });
  }
  // Nobody has ruled on him for his next game yet (Tonight's own rule)
  function noRuling(s) { return !!s && (s.no_ruling_yet === true || s.next_game_status === 'not yet reported'); }
  // His status as a badge, the injury and how long it lasts on its tint, as everywhere on the site (spec 40). s: his row of
  // the status feed or of Tonight's ({status, injury, timeline or duration, ...}). '' when there is nothing to say: no answer
  // about him, or no injury. Needs feed.js.
  var STATUS = {out: ['n_out', 'out'], doubtful: ['n_doubtful', 'dbt'], questionable: ['n_questionable', 'gtd'], probable: ['n_probable', 'ok']};
  function statusKey(s) { var st = String(s.status || '').toLowerCase(); return st === 'questionable' && s.probable ? 'probable' : st; }
  // the status alone, [word, class], for a badge that carries somebody's name in place of his injury. null: none
  function statusWord(s) {
    var w = s && typeof s === 'object' && STATUS[statusKey(s)];
    return w ? (noRuling(s) ? [t('n_no_ruling'), 'quiet'] : [t(w[0]), w[1]]) : null;
  }
  function statusTag(s) {
    var F = window.NaismithFeed; if (!F || !s || typeof s !== 'object') return '';
    var k = statusKey(s), w = STATUS[k];
    var hurt = /^not reported$/i.test(s.injury || '') ? '' : s.injury || '', stale = s.stale ? F.tag(t('r_ans_no_report')) : '';
    if (w && noRuling(s)) return F.badge(t('n_no_ruling'), 'quiet', hurt);
    if (!w) return stale;
    var len = k === 'out' || k === 'doubtful' ? F.timelineWords({duration: s.duration || s.timeline, out_length: s.out_length, reevaluation_was_due: s.reevaluation_was_due}) : '';
    return F.badge(t(w[0]), w[1], hurt, len) + stale;
  }
  // ---- Tonight's tab and "the leagues changed" (spec 18) ----
  // naismith.tonightTab: the last Tonight tab used on this browser, "all" or a link_id (the opaque id /me/roster returns).
  // naismith.rosterAt: a time stamp set when a league is linked or unlinked, so a Tonight page open in another tab
  // fetches again at once (its storage event). Neither holds a name or anything that identifies a person.
  var TAB_KEY = 'naismith.tonightTab', CHANGED_KEY = 'naismith.rosterAt';
  // memTab: the tab chosen on this page, for when storage throws (Safari private mode): the choice holds across redraws
  var TAB_OK = /^[A-Za-z0-9_-]{1,80}$/, memTab = '';
  function getTab() {
    try { var v = localStorage.getItem(TAB_KEY) || ''; if (TAB_OK.test(v)) return v; } catch (e) {}
    return memTab;
  }
  function setTab(v) {
    v = String(v);
    if (!TAB_OK.test(v)) return;
    memTab = v;
    try { localStorage.setItem(TAB_KEY, v); } catch (e) {}
  }
  // who: true when somebody signed in or out, or deleted the account: "-who" after the time tells the other tabs to
  // forget what they show before they ask again (LT-03)
  function rosterChanged(who) { try { localStorage.setItem(CHANGED_KEY, Date.now() + (who ? '-who' : '')); } catch (e) {} }
  function isWho(e) { return /-who$/.test(e.newValue || ''); }

  // The header's button on every page (spec 32): "Sign in" to the account page; signed in, a person icon to the same page,
  // his leagues and his account, on a phone and on a computer alike (D-374). From 600px it stands at the right, in Follow on
  // X's place (that link is then in More), "Sign in" as the header's one filled button; on a phone before the search icon.
  // state: 'in', 'out', or '' to take it away again.
  var ICON = '<svg class="hdr-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/></svg>';
  function header(state) {
    var hdr = document.querySelector('.site-header'); if (!hdr) return;
    var tools = hdr.querySelector('.hdr-tools'), follow = hdr.querySelector('.nav-follow:not(.nai-hdr)');
    if (hdr.getAttribute('data-nai') === state) return;
    Array.prototype.forEach.call(hdr.querySelectorAll('.nai-hdr'), function (a) { a.parentNode.removeChild(a); });
    if (!state) return hdr.removeAttribute('data-nai');
    var here = /^\/account(\.html)?$/.test(location.pathname) ? 'page' : null;
    function link(cls) {
      var a = h('a', {class: cls + (state === 'in' ? ' nai-hdr-in' : ''), href: '/account.html', 'aria-current': here, 'aria-label': state === 'in' ? t('s12') : null});
      if (state === 'in') a.innerHTML = ICON; else a.appendChild(h('span', null, t('s1')));   // static markup only
      return a;
    }
    var wide = link('nav-follow nai-hdr nai-hdr-d');
    var nav = hdr.querySelector('.topnav');   // the server's pages still have Follow on X there, hidden
    if (follow) follow.parentNode.insertBefore(wide, follow); else if (nav) nav.parentNode.insertBefore(wide, nav.nextSibling); else hdr.appendChild(wide);
    if (tools) tools.insertBefore(link('hdr-btn nai-hdr nai-hdr-m'), tools.firstChild);
    hdr.setAttribute('data-nai', state);
  }
  // site-sync.css, once; done runs when it is there (or has failed), so nothing of ours shows without its look
  function css(done) {
    var l = document.getElementById('nai-css');
    if (!l) {
      l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/site-sync.css'; l.id = 'nai-css';
      l.addEventListener('load', function () { l.setAttribute('data-ready', ''); }); l.addEventListener('error', function () { l.setAttribute('data-ready', ''); });
      document.head.appendChild(l);
    }
    if (l.hasAttribute('data-ready')) return done();
    l.addEventListener('load', done); l.addEventListener('error', done);
  }
  // Who is signed in: GET /me/roster (200: the leagues, 401: nobody, anything else: no answer), shared while it is on its way.
  // fresh: somebody signed in or out, or this page came back: an answer to an older question would name the person before
  var asking = null;
  function me(fresh) {
    if (!asking || fresh) {
      var mine = asking = request('GET', '/me/roster').then(function (r) { if (asking === mine) asking = null; return r; });
    }
    return asking;
  }

  window.NaiSync = {
    config: C, t: t, h: h, clear: clear, linked: linked, request: request, errorText: errorText,
    getCode: getCode, setCode: setCode, forgetCode: forgetCode, takeUrlCode: takeUrlCode,
    etTime: etTime, etDate: etDate, etDay: etDay, etWhen: etWhen, slug: slug, lowerFirst: lowerFirst, upperFirst: upperFirst, listJoin: listJoin,
    leagueName: leagueName, nameKey: nameKey, statusFor: statusFor, statusTag: statusTag, statusWord: statusWord, noRuling: noRuling, look: function () { return LOOK; },
    getTab: getTab, setTab: setTab, rosterChanged: rosterChanged, isWho: isWho, header: header, css: css, me: me, CHANGED_KEY: CHANGED_KEY
  };
})();
