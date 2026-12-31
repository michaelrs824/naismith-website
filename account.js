/* League sync (desk D-65): /account.html (sign in, My leagues, Sync a league; spec 43) and /account-delete.html (Delete account).
   Screens show only when the API serves sign-in (GET /me/roster answers 200 or 401; a 404 means "not served"). */
(function () {
  'use strict';
  var N = window.NaiSync, h = N.h, t = N.t, C = N.config;
  var app = document.getElementById('app'), page = document.body.getAttribute('data-page');
  var feed = null, sleeperUser = '', gsiBusy = false, tools = null;

  N.takeUrlCode();

  // Every call goes through here. An answer that comes after the page forgot who was signed in is dropped: it belongs to
  // the person before (LT-03).
  var era = 0, deleting = false;
  function ask(method, path, body) {
    var mine = era;
    return N.request(method, path, body).then(function (res) { return mine === era ? res : new Promise(function () {}); });
  }
  function forget() {
    era++;
    feed = null; found = null; sleeperUser = ''; picked = {}; flash = null; notice = null; adding = false; step++; gsiBusy = false; forgetFx(); tools.forget();
    afterHome = null; if (homeTimer) { clearTimeout(homeTimer); homeTimer = null; }
  }

  function title(text) { document.title = text + ' · Naismith AI'; }
  function cut40(s) { return Array.from(String(s)).slice(0, 40).join('').trim(); }   // by code points: never splits an emoji
  // a 401 on any account call: the session ended, so back to the sign-in screen
  function expired(res) {
    if (res.status !== 401) return false;
    feed = null;
    if (page === 'delete') location.replace('/account.html'); else signInView();
    return true;
  }
  function msg() { return h('p', {class: 'nai-msg', role: 'alert'}); }
  function say(el, text) { el.textContent = text || ''; }
  function busy(btn, on) { btn.disabled = !!on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }

  function testerNote() {
    if (!N.getCode()) return null;
    var b = h('button', {type: 'button', class: 'nai-linkbtn'}, t('n_tester_forget'));
    b.addEventListener('click', function () { N.forgetCode(); start(); });
    return h('p', {class: 'nai-note'}, t('n_tester_saved') + ' ', b);
  }
  function show() {
    N.clear(app);
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) app.appendChild(arguments[i]);
    var tn = feed && page !== 'delete' ? null : testerNote();   // signed in, it is a row under Account
    if (tn) app.appendChild(tn);
  }

  // ---- start: who is this? ----
  function start() {
    forget();
    N.clear(app);
    app.appendChild(h('p', {class: 'nai-note'}, t('n_loading')));
    ask('GET', '/me/roster').then(function (res) {
      if (res.status === 200 && res.data) { feed = res.data; return page === 'delete' ? deleteView() : route(false); }
      if (res.status === 401) {
        if (page === 'delete') { location.replace('/account.html'); return; }
        return signInView();
      }
      N.header('');
      // Flag off and no valid tester code: the API answers 401 without CORS headers, which a credentialed fetch reports
      // as status 0 (as does being offline). Without a saved code that is "not available"; with one, also, plus Retry.
      var na = res.status === 404 || (res.status === 0 && !N.getCode());
      if (na || res.status === 0) {
        title(t('r_not_available'));
        var rt = null;
        if (!na) { rt = h('button', {type: 'button', class: 'nai-btn nai-btn-start'}, t('n_retry')); rt.addEventListener('click', start); }
        return show(h('h1', null, t('r_not_available')), rt);
      }
      var retry = h('button', {type: 'button', class: 'nai-btn nai-btn-start'}, t('n_retry'));
      retry.addEventListener('click', start);
      show(h('p', {class: 'nai-msg'}, t('e_generic')), retry);
    });
  }

  // ---- sign in (screen 2) ----
  function signInView() {
    forget();   // signed out or expired
    if (page !== 'delete') put('replaceState', {v: '', d: 0});   // the next person starts at the first screen
    N.header('out'); title(t('s1'));
    var box = h('div', {class: 'nai-gbtn'}), err = msg();
    show(
      h('h1', null, t('s1')),
      h('div', {class: 'nai-stack'},
        h('section', {class: 'nai-card'},
          h('p', null, t('s8')), box, err,
          h('p', {class: 'nai-sub'}, N.linked(t('s_age'), {'Terms': '/terms.html', 'Privacy Policy': '/privacy.html'}))),
        h('section', {class: 'nai-card'}, h('h2', null, t('s9')), h('p', {class: 'nai-small'}, t('s10'))),
        h('p', {class: 'nai-note'}, t('s11'))));
    mountGoogle(box, err);
  }

  function loadGsi() {
    return new Promise(function (ok, no) {
      if (window.google && google.accounts && google.accounts.id) return ok();
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true;
      s.onload = function () { ok(); }; s.onerror = function () { no(); };
      document.head.appendChild(s);
    });
  }
  function mountGoogle(box, err) {
    if (!C.GOOGLE_CLIENT_ID) { box.className = 'nai-gbtn nai-gbtn-na'; box.textContent = t('r_not_available'); return; }
    loadGsi().then(function () { return ask('POST', '/auth/nonce', {}); }, function () { return null; }).then(function (res) {
      if (!res) return say(err, t('e_google_load'));
      if (res.status !== 200 || !res.data || typeof res.data.nonce !== 'string') return say(err, N.errorText(res, 'signin'));
      var nonce = res.data.nonce;
      google.accounts.id.initialize({
        client_id: C.GOOGLE_CLIENT_ID, nonce: nonce, ux_mode: 'popup', auto_select: false,
        callback: function (r) {
          if (gsiBusy || !r || !r.credential) return;
          gsiBusy = true; say(err, '');
          ask('POST', '/auth/google', {id_token: r.credential, nonce: nonce}).then(function (a) {
            gsiBusy = false;
            if (a.status === 200) { N.rosterChanged(true); return start(); }   // other open tabs look again (LT-03)
            say(err, N.errorText(a, 'signin'));
            mountGoogle(N.clear(box), err);   // the nonce is spent: a new one for the next try
          });
        }
      });
      // 12/20 (Michael: make it sit in the page): Google's dark button on our dark cards, rounded like our buttons
      google.accounts.id.renderButton(box, {type: 'standard', theme: 'filled_black', size: 'large', text: 'signin_with',
        shape: 'pill', logo_alignment: 'left', width: Math.max(200, Math.min(400, box.clientWidth || 300))});
    });
  }

  // ---- The screens (spec 43) ----
  // Each screen is a step the browser's Back understands: history.state.nai says which one ({v: name, d: how many steps in,
  // and a platform or a league's link_id, the opaque id /me/roster returns). Never an address, a username, a Secret ID or a
  // pasted text. Every screen is drawn again when it is opened, so its fields come up empty, going Back or Forward too.
  var step = 0;            // counts the screens drawn: an answer for a screen that is gone draws nothing
  var flash = null;        // an error to show on the form he is sent back to
  var notice = null;       // one to show on the first screen: it happened after he left the screen it belongs to
  var afterHome = null, homeTimer = null;

  function at() { var s = null; try { s = history.state; } catch (e) {} s = s && s.nai; return s && typeof s.v === 'string' ? s : {v: '', d: 0}; }
  function put(how, s) { try { history[how]({nai: s}, ''); } catch (e) {} }
  function go(v, more) { put('pushState', Object.assign({v: v, d: (at().d || 0) + 1}, more || {})); route(true); }
  function instead(v, more) { put('replaceState', Object.assign({v: v, d: at().d || 0}, more || {})); route(true); }
  var going = 0;           // when a step back was asked for: a second tap before the browser has moved would leave the page
  function goBack() {
    if (afterHome || Date.now() - going < 800) return;
    if (at().d > 0) { going = Date.now(); history.back(); } else instead('');
  }
  // back to the first screen, however many steps in he is; then: what to open from there
  function home(then) {
    if (afterHome) { if (then) afterHome = then; return; }   // on its way already
    var d = at().d || 0, done = then || function () { route(true); };
    if (!d) { put('replaceState', {v: '', d: 0}); return done(); }
    afterHome = done;
    homeTimer = setTimeout(function () { put('replaceState', {v: '', d: 0}); arrive(); }, 800);   // the browser didn't go
    history.go(-d);
  }
  function arrive() {
    var f = afterHome; afterHome = null; going = 0;
    if (homeTimer) { clearTimeout(homeTimer); homeTimer = null; }
    if (!feed) return start();
    if (f) return f();
    route(true);
  }
  if (page !== 'delete') {
    window.addEventListener('popstate', arrive);
    // the skip link would add a step of its own to the history: it only moves the focus here
    var skip = document.querySelector('.skip-link'), main = document.getElementById('main');
    // the person icon, on the page it opens: to the first screen (a link to this same address would only load this screen again)
    document.addEventListener('click', function (e) {
      if (!feed || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !e.target.closest || !e.target.closest('.nai-hdr-in')) return;
      e.preventDefault(); home();
    });
    if (skip && main) skip.addEventListener('click', function (e) { e.preventDefault(); main.setAttribute('tabindex', '-1'); main.focus(); });
  }

  // moved: he went to this screen (the page goes to its top and the heading takes the focus), not a redraw in place
  function route(moved) {
    var s = at(), chosen = s.v === 'choose' && (s.p === 'fantrax' ? fxLeagues && fxSecret : found);
    if (s.v !== 'choose' || s.p !== 'fantrax') forgetFx();   // the Secret ID lives from "Find my leagues" to the end of "Choose your leagues"
    if (s.v === '' || s.v === 'sync') { found = null; sleeperUser = ''; }
    step++; fxInEl = null;
    N.header('in');
    var lg = s.id ? league(s.id) : null, again = s.again ? league(s.again) : null;
    if ((s.id && !lg) || (s.again && !again)) return home();        // unlinked meanwhile, or somebody else's step in the history
    if (s.v === 'league') leagueView(lg);
    else if (s.v === 'adds') tools.adds(lg);
    else if (s.v === 'matchup') tools.matchup(lg);
    else if (s.v === 'move') tools.move(lg, !!s.pick);
    else if (s.v === 'trades' || s.v === 'trade' || s.v === 'compare') tools[s.v](lg);
    else if (s.v === 'added') resultView(lg);
    else if (s.v === 'sync') syncView(true);
    else if (s.v === 'sleeper') sleeperView();
    else if (s.v === 'fantrax') fantraxView(again);
    else if (s.v === 'paste') pasteView(PASTE[s.p] ? s.p : '', again);
    else if (s.v === 'choose' && chosen) chooseView(s.p);
    else if (s.v === 'choose') return instead(s.p === 'fantrax' ? 'fantrax' : 'sleeper', s.again ? {again: s.again} : null);   // Forward, or a reload: nothing was kept
    else if (leagues().length) leaguesView();
    else syncView(false);
    if (!moved) return;
    var h1 = app.querySelector('h1');
    try { window.scrollTo(0, 0); } catch (e) {}
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({preventScroll: true}); }
  }
  // the same screen again, with the focus where it was
  function redraw() {
    var a = document.activeElement, id = a && app.contains(a) ? a.id : '';
    route(false);
    var el = id && document.getElementById(id);
    if (el) el.focus({preventScroll: true});
  }

  // An answer that came after he left its screen: what changed shows where the leagues are listed, and what is typed elsewhere stays
  function settle() {
    N.rosterChanged();
    return reload().then(function (ok) { if (ok && !afterHome && ['', 'sync', 'league'].indexOf(at().v) >= 0) redraw(); });
  }
  function noticed() { var m = notice ? h('p', {class: 'nai-msg', role: 'alert'}, notice) : null; notice = null; return m; }
  function leagues() { return (feed && feed.leagues) || []; }
  function league(id) { return leagues().filter(function (l) { return l.link_id === id; })[0] || null; }
  function reload() {
    return ask('GET', '/me/roster').then(function (res) {
      if (res.status === 401) { signInView(); return null; }   // null: signed out (the sign-in screen is up)
      if (res.status === 200 && res.data) { feed = res.data; return true; }
      return false;
    });
  }

  // ---- pieces ----
  var ICON = {
    back: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="m10 3-5 5 5 5"/></svg>',
    check: '<svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="#3FB950" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m4 9.5 3.4 3.5L14 5.5"/></svg>'
  };
  function icon(name) { var s = h('span', {class: 'nai-ico'}); s.innerHTML = ICON[name]; return s; }   // static markup only
  function head(text, back) {   // back: the name of the screen before this one
    var h1 = h('h1', {class: 'nai-h1'}, text);
    title(text);
    if (!back) return h1;
    var b = h('button', {type: 'button', class: 'nai-back'}, icon('back'), h('span', null, back));
    b.addEventListener('click', goBack);
    return h('div', {class: 'nai-top'}, b, h1);
  }
  function button(label, cls) { return h('button', {type: 'button', class: 'nai-btn nai-wide' + (cls ? ' ' + cls : '')}, label); }
  function tagRow(list) {
    var box = h('span', {class: 'tgs'});
    list.filter(Boolean).forEach(function (x) { box.appendChild(typeof x === 'string' ? h('span', {class: 'tg'}, x) : x); });
    return box;
  }
  function assure(text) { return h('p', {class: 'nai-assure'}, icon('check'), h('span', null, text)); }
  function steps(list) { return h.apply(null, ['ol', {class: 'nai-steps'}].concat(list.map(function (x) { return h('li', null, x); }))); }
  // A field with Paste inside it. Paste fills it from the clipboard; if the browser has no clipboard reading or the person
  // says no, the field gets the focus for a paste by hand, with no message. The clipboard's text is put only in the field
  // (never stored, logged or sent from here). next: the button that comes after it
  function withPaste(input, next, take, err) {
    var b = h('button', {type: 'button', class: 'nai-paste'}, t('n_fx_paste'));
    b.addEventListener('click', function () {
      if (next.disabled) return;       // a request with what was there is on its way
      say(err, '');
      function byHand() { if (input.isConnected) input.focus(); }
      var cb = navigator.clipboard, p = null;
      try { p = cb && typeof cb.readText === 'function' ? cb.readText() : null; } catch (e) { p = null; }
      if (!p || typeof p.then !== 'function') return byHand();
      p.then(function (text) {
        var v = typeof text === 'string' ? take(text) : '';
        text = null;
        if (!v || !input.isConnected || next.disabled) { v = null; return byHand(); }
        input.value = v; v = null;
        next.focus();                  // filled: no keyboard over the button that comes next
      }, byHand);
    });
    return h('div', {class: 'nai-box' + (input.tagName === 'TEXTAREA' ? ' nai-box-t' : '')}, input, b);
  }
  function onEnter(input, btn) { input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!btn.disabled) btn.click(); } }); }
  function field(label, id, control) { return h('div', {class: 'nai-field'}, h('label', {for: id}, label), control); }

  // ---- what a league says about itself ----
  function platform(lg) {   // a pasted team says where it came from once the server keeps it (lg.platform)
    if (lg.source !== 'paste') return t(lg.source === 'fantrax' ? 'n_fantrax' : 'n_sleeper');
    return PASTE[lg.platform] ? t(PASTE[lg.platform].name) : N.leagueName(lg) === t('n_pasted_team') ? '' : t('n_pasted_team');
  }
  function teamName(lg) { var r = lg.roster || {}; return (r.team && r.team.name) || lg.team_name || ''; }
  function matched(lg) { return ((lg.roster && lg.roster.players) || []).filter(function (p) { return p && typeof p.matched_player === 'string' && p.matched_player; }); }
  function countTag(lg) { var n = ((lg.roster && lg.roster.players) || []).length; return n === 1 ? t('n_player_one') : t('n_players', {n: n}); }
  function whenTag(lg) {
    if (lg.source === 'paste') return t('n_pasted_on', {date: N.etDate(lg.last_synced_at)});
    return t('s14', {time: N.etWhen(lg.last_synced_at).replace(/ ET$/, '')});
  }
  function troubled(lg) { return lg.status === 'error' ? h('p', {class: 'nai-msg'}, t('e_link_error')) : null; }
  function unmatchedBox(r) {
    var u = (r && r.unmatched) || [];
    if (!u.length) return null;
    var ul = h('ul');
    u.forEach(function (x) {
      var li = h('li', null, '"' + (x.name || '') + '"');
      var c = (x.candidates || []).filter(function (n) { return typeof n === 'string'; });
      if (c.length) {
        li.appendChild(document.createTextNode(' ' + t('s19') + ' '));
        c.forEach(function (n, i) {
          var u2 = N.slug(n);
          li.appendChild(u2 ? h('a', {href: u2}, n) : document.createTextNode(n));
          li.appendChild(document.createTextNode(i < c.length - 1 ? ', ' : '?'));
        });
      }
      ul.appendChild(li);
    });
    return h('section', {class: 'nai-card nai-unmatched'}, h('p', null, t(u.length === 1 ? 's18' : 'n_18_plural', {n: u.length})), ul);
  }

  // A team's players: his face, his name, his status and injury on its color, his slot on this team; his own team and
  // position at the right. The status comes from POST /public/status (names in the body) and is filled in when it answers.
  var SLOT_ORDER = {starter: 0, bench: 1, il: 2}, SLOT = {starter: 'n_starter', bench: 'n_bench', il: 'n_on_il'};
  function playerList(lg) {
    var players = matched(lg).map(function (p, i) { return {p: p, i: i}; }).sort(function (a, b) {
      var x = SLOT_ORDER[a.p.slot], y = SLOT_ORDER[b.p.slot];
      return (x == null ? 3 : x) - (y == null ? 3 : y) || a.i - b.i;
    }).map(function (x) { return x.p; });
    if (!players.length) return null;
    var F = window.NaismithFeed, list = h('ul', {class: 'rows40 nai-players'}), rows = [];
    function fill(row, p, s) {   // every value goes through feed.js's own escaping
      var name = p.matched_player, where = [p.team_abbr, p.position].filter(function (x) { return typeof x === 'string' && x; }).join(' · ');
      row.innerHTML = F.face(s && s.nba_id, name, p.team_abbr) + '<div class="p-b">' + F.nameHtml(name, F.pageUrl(s || null, name)) +
        F.tags([N.statusTag(s), F.tag(SLOT[p.slot] ? t(SLOT[p.slot]) : '')]) + '</div>' + (where ? '<span class="p-e">' + F.tag(where) + '</span>' : '');
    }
    players.forEach(function (p) {
      var row = h('div', {class: 'p-row'});
      fill(row, p, null);
      list.appendChild(h('li', {class: 'plr'}, row));
      rows.push({row: row, p: p});
    });
    N.statusFor(players.map(function (p) { return p.matched_player; })).then(function (map) {
      if (!map || !list.isConnected) return;
      F.useLook(N.look());
      rows.forEach(function (r) {
        var on = document.activeElement && r.row.contains(document.activeElement);
        fill(r.row, r.p, map[N.nameKey(r.p.matched_player)] || null);
        if (on) { var a = r.row.querySelector('a'); if (a) a.focus({preventScroll: true}); }
      });
    });
    return list;
  }

  // ---- My leagues (screen 33) and Sync a league (screen 29) ----
  function chevRow(tag, attrs) { attrs.class = 'nai-r' + (attrs.class ? ' ' + attrs.class : ''); return h.apply(null, [tag, attrs].concat([].slice.call(arguments, 2))); }
  function accountRows() {
    var err = msg(), out = chevRow('button', {type: 'button', id: 'nai-out'}, h('span', null, t('s13')));
    out.addEventListener('click', function () {
      busy(out, true); say(err, '');
      ask('POST', '/me/signout', {}).then(function (res) {
        // a fresh page: nothing the last person typed or found stays in memory on a shared computer (RS-25)
        // 401: already signed out. Other open tabs look again, and find nobody signed in (LT-03)
        if (res.status === 200 || res.status === 401) { N.rosterChanged(true); signInView(); location.reload(); return; }
        busy(out, false); say(err, N.errorText(res, 'signout'));
      });
    });
    var card = h('section', {class: 'nai-rows', 'aria-labelledby': 'nai-acct'}, out, err,
      chevRow('a', {href: '/account-delete.html', class: 'nai-red'}, h('span', null, t('s32'))));
    if (N.getCode()) {
      var b = h('button', {type: 'button', class: 'nai-linkbtn'}, t('n_tester_forget'));
      b.addEventListener('click', function () { N.forgetCode(); start(); });
      card.appendChild(h('div', {class: 'nai-r nai-plain'}, h('span', {class: 'nai-note'}, t('n_tester_saved')), b));
    }
    return [h('h2', {class: 'nai-sec', id: 'nai-acct'}, t('n_account')), card];
  }
  function leaguesView() {
    var rows = h('section', {class: 'nai-rows', 'aria-label': t('s12')});
    leagues().forEach(function (lg) {
      var r = chevRow('button', {type: 'button', id: 'nai-l-' + lg.link_id},
        h('span', {class: 'nai-r-b'}, h('span', {class: 'nai-r-nm'}, N.leagueName(lg)), tagRow([platform(lg), countTag(lg), whenTag(lg)]),
          lg.status === 'error' ? h('span', {class: 'nai-msg'}, t('e_link_error')) : null));
      r.addEventListener('click', function () { go('league', {id: lg.link_id}); });
      rows.appendChild(r);
    });
    var sync = button(t('r_sync_a_league')); sync.id = 'nai-sync';
    sync.addEventListener('click', function () { go('sync'); });
    show.apply(null, [head(t('s12')), noticed(), rows, sync].concat(accountRows()));
  }
  function syncView(inside) {   // inside: he has leagues and came from My leagues, where Account is
    var rows = h('section', {class: 'nai-rows', 'aria-label': t('r_sync_a_league')});
    [['n_sleeper', 'sleeper'], ['n_fantrax', 'fantrax'], ['n_espn', 'paste', 'espn'], ['n_yahoo', 'paste', 'yahoo']].forEach(function (x) {
      var r = chevRow('button', {type: 'button', id: 'nai-p-' + (x[2] || x[1])}, h('span', {class: 'nai-r-nm'}, t(x[0])));
      r.addEventListener('click', function () { go(x[1], x[2] ? {p: x[2]} : null); });
      rows.appendChild(r);
    });
    show.apply(null, [head(t('r_sync_a_league'), inside ? t('s12') : ''), inside ? null : noticed(), rows].concat(inside ? [] : accountRows()));
  }

  // The league's tools (league-tools.js, D-349): a row of buttons over its players, each a step further in
  // Delete account has no leagues to open, and a page whose tools didn't load still shows them
  function noTool(lg) { instead('league', {id: lg.link_id}); }
  tools = !window.NaiTools ? {row: function () { return null; }, adds: noTool, matchup: noTool, move: noTool, trades: noTool, trade: noTool, compare: noTool, forget: function () {}} : window.NaiTools({ask: ask, expired: expired, go: go, instead: instead, head: head, show: show, button: button, matched: matched, step: function () { return step; }});

  // ---- one league: its players, Sync now or Paste again, Unlink ----
  function leagueView(lg) {
    var err = msg(), first, id = lg.link_id, name = N.leagueName(lg);
    if (lg.source === 'paste') {
      first = button(t('s20'));
      first.addEventListener('click', function () { go('paste', {p: PASTE[lg.platform] ? lg.platform : '', again: id}); });
    } else if (lg.source === 'fantrax') {   // no re-sync by the server: the Secret ID is never kept, so he enters it again
      first = button(t('s15'));
      first.addEventListener('click', function () { go('fantrax', {again: id}); });
    } else if (C.SYNC_NOW_LIVE) {
      first = button(t('s15'));
      first.addEventListener('click', function () {
        var my = step;
        busy(first, true); say(err, '');
        ask('POST', '/me/leagues/' + encodeURIComponent(id) + '/sync', {}).then(function (res) {
          if (expired(res)) return;
          if (res.status === 200 || res.status === 404) return reload().then(function (ok) { if (ok && my === step) redraw(); });
          busy(first, false); say(err, N.errorText(res, 'sync'));
        });
      });
      var wait = Date.parse(lg.last_synced_at) + 60000 - Date.now();   // the server allows one sync a minute
      if (wait > 0 && wait <= 60000) { first.disabled = true; setTimeout(function () { if (first.isConnected) first.disabled = false; }, wait + 200); }
    }
    if (first) first.id = 'nai-again';
    var un = button(t('s16')); un.id = 'nai-unlink';
    un.addEventListener('click', function () {   // no confirm: a Sleeper league is one tap to add back
      var my = step;
      busy(un, true); say(err, '');
      ask('DELETE', '/me/leagues/' + encodeURIComponent(id), {}).then(function (res) {
        if (expired(res)) return;
        if (res.status !== 200 && res.status !== 404) { busy(un, false); return say(err, N.errorText(res, 'unlink')); }
        if (N.getTab() === id) N.setTab('all');
        N.rosterChanged();   // a Tonight page open in another tab fetches again at once
        if (feed && feed.leagues) feed.leagues = feed.leagues.filter(function (l) { return l.link_id !== id; });
        if (my === step) home(); else if (at().v === '') redraw();   // the row goes at once; the fresh feed follows
        reload().then(function (ok) { if (ok && at().v === '') redraw(); });
      });
    });
    show(head(name, t('s12')),
      tagRow([platform(lg), teamName(lg), countTag(lg), whenTag(lg)]), troubled(lg), tools.row(lg), unmatchedBox(lg.roster), playerList(lg),
      h('div', {class: 'nai-pair'}, first, un), err);
  }

  // Right after a link: league and team, "{n} players added", a button to Tonight opened on this team (its tab is kept on
  // this browser, never put in the address), the players. Back is My leagues.
  function resultView(lg) {
    var n = matched(lg).length;
    var a = h('a', {class: 'nai-btn nai-wide nai-btn-primary', href: '/tonight.html'}, t('n_to_tonight'));
    // Tonight opens on this team however the link is opened (tap, middle-click, new tab): the tab is set now
    N.setTab(lg.link_id);
    a.addEventListener('click', function () { N.setTab(lg.link_id); });
    show(head(N.leagueName(lg), t('s12')),
      tagRow([platform(lg), teamName(lg), h('span', {class: 'tg up', id: 'nai-result'}, n === 1 ? t('n_added_one') : t('n_added', {n: n}))]),
      a, unmatchedBox(lg.roster), playerList(lg));
  }
  // after a 200/201 link answer: My leagues again, then the result screen, one step in from it. Signed out meanwhile: the
  // sign-in screen stays. The list didn't come: the answer's own words about the league
  function afterLink(answer) {
    var link = (answer && answer.link) || {};
    N.rosterChanged();
    return reload().then(function (ok) {
      if (ok === null) return;
      if (link.link_id && !league(link.link_id)) {
        feed = feed || {}; feed.leagues = leagues().concat(Object.assign({}, link, {roster: (answer && answer.roster) || {}}));
      }
      home(link.link_id ? function () { go('added', {id: link.link_id}); } : null);
    });
  }

  // ---- Sleeper: his username, then his leagues ----
  var found = null;   // leagues from the last look-up of a username
  function sleeperView() {
    var uid = h('input', {class: 'nai-input', id: 'su', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', maxlength: '40'});
    var find = button(t('n_fx_find'), 'nai-btn-primary'), err = msg(), my = step;
    if (sleeperUser) uid.value = sleeperUser;
    if (flash) { say(err, flash); flash = null; }
    find.addEventListener('click', function () {
      var u = uid.value.trim();
      say(err, '');
      if (!/^[A-Za-z0-9_]{1,40}$/.test(u)) { say(err, t('e_username_bad')); return uid.focus(); }
      busy(find, true);
      ask('POST', '/public/roster/sleeper', {username: u}).then(function (res) {
        if (my !== step) return;
        busy(find, false);
        if (res.status !== 200 || !res.data) return say(err, N.errorText(res, 'find'));
        sleeperUser = u; found = res.data.leagues || [];
        if (!found.length) return say(err, t('e_no_leagues'));
        picked = {};
        go('choose', {p: 'sleeper'});
      });
    });
    onEnter(uid, find);
    show(head(t('n_sleeper'), t('r_sync_a_league')), h('section', {class: 'nai-card'}, field(t('s22'), 'su', uid), find, err));
  }

  // ---- Fantrax: the Secret ID, then his leagues ----
  // Fantrax "use once" (legal D-61 amended): the Secret ID lives in the field and, from "Find my leagues" to the last league
  // of "Add leagues", in this one variable. It is cleared from the field the moment the request is sent, and from memory when
  // the last league is answered, when Fantrax refuses it, after 3 minutes, when he leaves the screen (Back too) and when the
  // page is hidden. The one time it outlives an answer: Fantrax or the network is down, so he can press Add again, inside the
  // same 3 minutes. Never put in storage, the history, a URL, the page's text or the console.
  var fxSecret = null, fxLeagues = null, fxTimer = null, adding = false;
  var FX_ID = /^[A-Za-z0-9_-]{8,64}$/;
  function forgetFx() { fxSecret = null; fxLeagues = null; if (fxTimer) { clearTimeout(fxTimer); fxTimer = null; } }
  var fxInEl = null;
  function fantraxView(again) {   // again: the linked league he syncs again
    // type text masked by CSS (.nai-secret): a type=password field makes Chrome offer to save the ID as a password.
    // No <form> here, so no submit event can pair it with another field.
    var fxIn = h('input', {class: 'nai-input nai-secret', id: 'fx', type: 'text', autocomplete: 'off', autocapitalize: 'off',
      autocorrect: 'off', spellcheck: 'false', maxlength: '64', 'data-lpignore': 'true', 'data-1p-ignore': 'true'});
    var find = button(t('n_fx_find'), 'nai-btn-primary'), err = msg(), my = step;
    fxInEl = fxIn;
    if (flash) { say(err, flash); flash = null; }
    find.addEventListener('click', function () {
      var id = fxIn.value.trim();
      say(err, ''); forgetFx();
      if (!FX_ID.test(id)) { id = null; say(err, t('e_fx_bad')); return fxIn.focus(); }
      fxIn.value = '';                                    // out of the field the moment the request goes
      busy(find, true);
      ask('POST', '/me/leagues/fantrax/leagues', {secret_id: id}).then(function (res) {
        if (my !== step) { id = null; return; }           // he left the screen meanwhile: drop the reply, keep no ID
        busy(find, false);
        if (expired(res)) { id = null; return; }
        if (res.status !== 200 || !res.data || !Array.isArray(res.data.leagues)) { id = null; return say(err, N.errorText(res, 'fx-find')); }
        if (!res.data.leagues.length) { id = null; return say(err, t('e_fx_none')); }
        fxSecret = id; id = null; fxLeagues = res.data.leagues; picked = {};
        fxTimer = setTimeout(function () { forgetFx(); if (!adding && at().v === 'choose' && at().p === 'fantrax') goBack(); }, 180000);
        var same = again ? fxLeagues.filter(function (l) { return linkOf('fantrax', l) === again; }) : [];
        if (same.length !== 1) return go('choose', again ? {p: 'fantrax', again: again.link_id} : {p: 'fantrax'});
        busy(find, true);                                 // the league he came to sync: no list to choose from
        ask('POST', '/me/leagues/fantrax', {secret_id: fxSecret, league_id: same[0].league_id, team_id: same[0].team_id}).then(function (r) {
          if (my === step) forgetFx();
          if (expired(r)) return;
          if (r.status !== 200 && r.status !== 201) { if (my === step) { busy(find, false); say(err, N.errorText(r, 'fx-add')); } return; }
          N.rosterChanged();
          reload().then(function (ok) { if (ok !== null && my === step) goBack(); });   // that league's screen, with its new time
        });
      });
    });
    onEnter(fxIn, find);
    var box = withPaste(fxIn, find, function (v) { return Array.from(v.trim()).slice(0, 64).join(''); }, err);
    show(head(t('n_fantrax'), again ? N.leagueName(again) : t('r_sync_a_league')),
      h('section', {class: 'nai-card', 'aria-labelledby': 'nai-fxw'}, h('h2', {class: 'nai-lead', id: 'nai-fxw'}, t('n_fx_where')),
        steps([t('n_fx_step1'), t('n_fx_step2'), t('n_fx_step3')]),
        h('a', {class: 'nai-btn nai-wide', href: 'https://www.fantrax.com/newui/userProfile.go', target: '_blank', rel: 'noopener noreferrer'}, t('n_fx_open'))),
      h('section', {class: 'nai-card'}, again ? h('p', {class: 'nai-note'}, t('n_fx_resync')) : null,
        field(t('n_fx_label'), 'fx', box), find, err, assure(t('n_fx_help'))));
  }

  // ---- Choose your leagues (screen 31): Sleeper's and Fantrax's ----
  var picked = {};   // league_ids he ticked, kept across a redraw
  // the league on his account that this one is. Fantrax's own number isn't in his account's answer: the server's link_id when
  // it sends one (null: he doesn't have it), else the same league and team name
  // since: only a league that wasn't there before (these link_ids), and by its names
  function linkOf(p, x, since) {
    return leagues().filter(function (l) {
      if (l.source !== p || (since && since.indexOf(l.link_id) >= 0)) return false;
      if (x.link_id !== undefined && !since) return l.link_id === x.link_id;
      var r = l.roster || {};
      return p === 'sleeper' ? !!r.league && String(r.league.id) === String(x.league_id) : N.leagueName(l) === x.name && teamName(l) === (x.team_name || '');
    })[0] || null;
  }
  function chooseView(p) {
    var fx = p === 'fantrax', list = fx ? fxLeagues : found, again = !!at().again, my = step, err = h('div', {role: 'alert'}), add = button(t('s26'), 'nai-btn-primary');
    var free = list.filter(function (x) { return again || !linkOf(p, x); });
    if (free.length === 1 && !again) picked[free[0].league_id] = true;       // the only one to add is ticked
    function chosen() { return free.filter(function (x) { return picked[x.league_id]; }); }
    function label() { var n = chosen().length; add.textContent = n > 1 ? t('n_add_many', {n: n}) : t('s26'); }
    var rows = h('section', {class: 'nai-rows', role: 'group', 'aria-label': t('n_choose')}), boxes = [];
    list.forEach(function (x, i) {
      var isFree = free.indexOf(x) >= 0, small = fx ? x.team_name : x.team_count ? t('n_teams', {n: x.team_count}) : '';
      var body = h('span', {class: 'nai-r-b'}, h('span', {class: 'nai-r-nm nai-r-s'}, x.name || t('n_pasted_team')), tagRow([small, isFree ? '' : t('s25')]));
      if (!isFree) return rows.appendChild(h('div', {class: 'nai-r nai-plain'}, body));
      var box = h('input', {type: 'checkbox', class: 'nai-tick', id: 'nai-c-' + i, checked: !!picked[x.league_id]});
      box.addEventListener('change', function () { picked[x.league_id] = box.checked; N.clear(err); label(); });
      boxes.push(box);
      rows.appendChild(h('label', {class: 'nai-r nai-plain nai-pick'}, body, box));
    });
    label();
    function sayAll(lines) { N.clear(err); lines.forEach(function (x) { err.appendChild(h('p', {class: 'nai-msg'}, x)); }); }
    function lock(on) { busy(add, on); boxes.forEach(function (b) { b.disabled = on; }); }
    add.addEventListener('click', function () {
      var picks = chosen(), failed = [], done = null, n = 0, had = leagues().map(function (l) { return l.link_id; });
      N.clear(err);
      if (!picks.length) return sayAll([t('e_pick_league')]);
      if (!again && leagues().length + picks.length > 10) return sayAll([t('e_ten')]);
      lock(true); adding = true;
      // one request a league, one after the other. A league that isn't there any more: the others still go. Anything else
      // that fails would fail for the rest too, so it stops there and they stay ticked
      function next(i) {
        if (i >= picks.length || my !== step) return end(true);
        var x = picks[i], body = {league_id: x.league_id};
        if (fx) { if (!fxSecret) { failed.push({x: x, res: {status: -1}}); return end(false); } body.secret_id = fxSecret; body.team_id = x.team_id; } else body.username = sleeperUser;
        ask('POST', '/me/leagues/' + p, body).then(function (res) {
          body = null;
          if (res.status === 401) { adding = false; return expired(res); }
          var here = res.status === 409 && res.data && res.data.link_id;   // linked from another tab: it is there
          var got = here || ((res.status === 201 || res.status === 200) && res.data && res.data.link && res.data.link.link_id);
          if (got && x.link_id !== undefined) x.link_id = got;             // the list was read before this one was added
          if (res.status === 201 || res.status === 200) { done = res.data; n++; delete picked[x.league_id]; }
          else if (here) delete picked[x.league_id];
          else { failed.push({x: x, res: res}); if (res.status !== 404) return end(false); delete picked[x.league_id]; }
          next(i + 1);
        });
      }
      function end(all) {
        adding = false;
        var last = failed[failed.length - 1], s = last && !all ? last.res.status : 0, down = !all && (s === 0 || s === 502 || s === 503 || s === 504);
        if (fx && !down && my === step) forgetFx();   // the last league is answered, or Fantrax refused it
        if (my !== step) return settle();   // he left: what was added is on My leagues
        if (n) N.rosterChanged();
        if (n === 1 && !failed.length && picks.length === 1) return afterLink(done);
        reload().then(function (ok) {
          if (ok === null || my !== step) return;
          failed = failed.filter(function (f) {                            // no answer came: it was added if it is there now
            var l = f.res.status === 0 ? linkOf(p, f.x, had) : null;
            if (!l) return true;
            if (f.x.link_id !== undefined) f.x.link_id = l.link_id;
            delete picked[f.x.league_id];
            return false;
          });
          var left = picks.some(function (x) { return picked[x.league_id]; });   // not tried yet: they stay ticked here
          if (!failed.length && !left && (n || !free.some(function (x) { return !linkOf(p, x); }))) return home();
          var lines = failed.map(function (f) { return (picks.length > 1 ? (f.x.name || '') + ': ' : '') + N.errorText(f.res, fx ? 'fx-add' : 'add-sleeper'); });
          if (fx && !fxSecret) {   // the ID is gone: back to its field, with what went wrong
            if (!lines.length) return home();
            flash = lines.join(' '); return goBack();
          }
          step++; my = step; chooseView(p);
          app.querySelector('.nai-btn-primary').focus({preventScroll: true});
          var again2 = app.querySelector('[role="alert"]');
          lines.forEach(function (x) { again2.appendChild(h('p', {class: 'nai-msg'}, x)); });
        });
      }
      next(0);
    });
    show(head(t('n_choose'), t(fx ? 'n_fantrax' : 'n_sleeper')), rows, add, err);
  }

  // ---- ESPN and Yahoo (screen 32): paste the team ----
  var PASTE = {espn: {name: 'n_espn', open: 'n_step_espn'}, yahoo: {name: 'n_yahoo', open: 'n_step_yahoo'}};
  function pasteView(p, old) {   // old: the pasted team this one replaces
    var ta = h('textarea', {class: 'nai-input', id: 'pt', rows: '4', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off'});
    var ln = h('input', {class: 'nai-input', id: 'ln', type: 'text', maxlength: '80', autocomplete: 'off'});
    var addT = button(t('s30'), 'nai-btn-primary'), err = msg(), my = step;
    if (old) ln.value = N.leagueName(old) === t('n_pasted_team') ? '' : cut40(N.leagueName(old));
    addT.addEventListener('click', function () {
      var text = ta.value;
      say(err, '');
      if (!text.trim()) { say(err, t('e_paste_empty')); return ta.focus(); }
      var name = ln.value.trim(), body = {text: text};
      if (C.LEAGUE_NAME_TO_SERVER && name) body.league_name = cut40(name);
      if (p) body.source_hint = p;      // which site it is from: the server keeps it for the league's tag once it can
      busy(addT, true);
      var atCap = leagues().length >= 10, removedFirst = false;
      function no(words) { busy(addT, false); say(err, words); }
      function add() {
        return ask('POST', '/me/leagues/paste', body).then(function (res) {
          body = null;
          if (expired(res)) return;
          if (res.status !== 201 || !res.data || !res.data.link) {
            if (!removedFirst) return no(N.errorText(res, 'add-paste'));
            N.rosterChanged();
            if (feed && feed.leagues) feed.leagues = feed.leagues.filter(function (l) { return l.link_id !== old.link_id; });   // the old team is gone
            if (my !== step) { notice = t('e_replace_lost'); return home(); }   // he left the screen, and his team is gone: told on the first one
            var typed = {text: text, name: name};
            put('replaceState', {v: 'paste', p: p, d: at().d || 0}); route(false);   // a new team from here on; his text stays for one more try
            document.getElementById('pt').value = typed.text; document.getElementById('ln').value = typed.name;
            say(app.querySelector('.nai-msg'), t('e_replace_lost'));
            return;
          }
          ta.value = ''; text = null;   // the pasted text is not kept on the page either
          var answer = res.data, after = old && !removedFirst ? ask('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}) : Promise.resolve();
          after.then(function () {
            if (my === step) return afterLink(answer);
            settle();   // he left the screen: it is on My leagues
          });
        });
      }
      // LT-11: the text is read first, and nothing is saved. No player found: say so, and the team he had stays.
      ask('POST', '/public/roster/parse', {text: text}).then(function (res) {
        if (my !== step) return;           // he went Back before anything was saved: nothing is
        var r = res.status === 200 && res.data && res.data.roster;
        if (!r) return no(N.errorText(res, 'add-paste'));
        var hit = (r.players || []).some(function (x) { return x && x.matched_player; });
        // a new team is kept only for its "Did you mean"
        var near = (r.unmatched || []).some(function (u) { return u && (u.candidates || []).length; });
        if (!hit && (old || !near)) return no(t('e_paste_bad'));
        if (!old || !atCap) return add();
        // at 10 leagues the add would be refused: remove the old team first, and say so if the add then fails
        ask('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}).then(function (d) {
          if (expired(d)) return;
          if (d.status !== 200 && d.status !== 404) return no(N.errorText(d, 'unlink'));
          removedFirst = true; add();
        });
      });
    });
    onEnter(ln, addT);
    show(head(p ? t(PASTE[p].name) : t('s20'), old ? N.leagueName(old) : t('r_sync_a_league')),
      p ? h('section', {class: 'nai-card'}, steps([t(PASTE[p].open), t('n_step_copy'), t('n_fx_step3')])) : null,
      h('section', {class: 'nai-card'}, old && N.leagueName(old) !== t('n_pasted_team') ? h('p', {class: 'nai-note'}, t('n_replaces', {league: N.leagueName(old)})) : null,   // no name: no sentence, as in the app
        field(t('s27'), 'pt', withPaste(ta, addT, function (v) { return v.trim() ? v : ''; }, err)), field(t('s29'), 'ln', ln), addT, err, assure(t('n_paste_keep'))));
  }

  // ---- leaving the page, coming back, and the other tabs ----
  window.addEventListener('pagehide', function () { forgetFx(); if (fxInEl) fxInEl.value = ''; });
  // LT-03: the browser may keep this page for the Back button, also after somebody signed out. It keeps an empty one, and
  // asks who is signed in when it comes back.
  window.addEventListener('pagehide', function (e) {
    if (!e.persisted) return;
    forget(); N.clear(app); title(t('s12'));
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) start(); });
  // Another tab linked or unlinked a league: a screen that lists them is drawn again; what is being typed or ticked stays
  function lookAgain() {
    ask('GET', '/me/roster').then(function (res) {
      if (res.status === 401) { if (feed) expired(res); return; }
      if (res.status !== 200 || !res.data || !feed) return;
      feed = res.data;
      if (page === 'delete' || afterHome) return;
      var s = at();
      if (s.v === '' || s.v === 'league') redraw();
      else if (['adds', 'matchup', 'move', 'trades', 'trade', 'compare'].indexOf(s.v) >= 0 && !league(s.id)) home();   // unlinked there; else his search and his place stay
    });
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== N.CHANGED_KEY) return;
    if (!N.isWho(e)) return lookAgain();
    // Another tab signed in or out: whoever is there now may be somebody else, so everything here goes first, whatever
    // the answer is ("Your account is deleted" and an unused sign-in screen say nothing about anybody)
    if (deleting) { deleting = 'look'; return; }   // the delete's own answer comes first
    if (!document.getElementById('done')) start();
  });

  // ---- Delete account (screen 5) ----
  function deleteView() {
    N.header('in'); title(t('s32'));
    var err = msg(), del = h('button', {type: 'button', class: 'nai-btn nai-btn-danger'}, t('s46'));
    del.addEventListener('click', function () {
      busy(del, true); say(err, ''); deleting = true;
      // not ask(): he must be told his account is deleted, whatever another tab did meanwhile
      N.request('DELETE', '/me', {confirm: 'delete'}).then(function (res) {
        var look = deleting === 'look'; deleting = false;
        if (expired(res)) return;
        if (res.status !== 200 && look) return start();
        if (res.status !== 200) { busy(del, false); return say(err, N.errorText(res, 'delete')); }
        forget(); N.rosterChanged(true);   // other open tabs look again (LT-03)
        N.header('out');
        show(h('h1', null, t('s32')), h('section', {class: 'nai-card'}, h('p', {tabindex: '-1', id: 'done'}, t('s47')),
          h('a', {href: '/tonight.html'}, t('r_tonights_games'))));
        document.getElementById('done').focus();
      });
    });
    show(h('h1', null, t('s32')),
      h('section', {class: 'nai-card nai-danger'}, h('p', null, t('s44')), h('p', {class: 'nai-small'}, t('s45')), del, err,
        h('a', {class: 'nai-btn', href: '/account.html'}, t('r_cancel'))));
  }

  start();
})();
