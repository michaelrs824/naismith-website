/* League sync (desk D-65): /account.html (sign in, My leagues) and /account-delete.html (Delete account).
   Screens show only when the API serves sign-in (GET /me/roster answers 200 or 401; a 404 means "not served"). */
(function () {
  'use strict';
  var N = window.NaiSync, h = N.h, t = N.t, C = N.config;
  var app = document.getElementById('app'), page = document.body.getAttribute('data-page');
  var feed = null, sleeperUser = '', replacing = null, gsiBusy = false;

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
    feed = null; found = null; sleeperUser = ''; replacing = null; openCards = {}; gsiBusy = false; forgetFx();
  }

  function setHeader(label) {
    ['hdr-acct-m', 'hdr-acct-d'].forEach(function (id) {
      var a = document.getElementById(id);
      if (!a) return;
      N.headerLink(a, label || '');
      a.hidden = !label;
    });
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
    var tn = testerNote();
    if (tn) app.appendChild(tn);
  }

  // ---- start: who is this? ----
  function start() {
    forget();
    N.clear(app);
    app.appendChild(h('p', {class: 'nai-note'}, t('n_loading')));
    ask('GET', '/me/roster').then(function (res) {
      if (res.status === 200 && res.data) { feed = res.data; return page === 'delete' ? deleteView() : leaguesView(); }
      if (res.status === 401) {
        if (page === 'delete') { location.replace('/account.html'); return; }
        return signInView();
      }
      setHeader('');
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
    setHeader(t('s1')); title(t('s1'));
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

  // ---- My leagues (screen 3) ----
  function leagues() { return (feed && feed.leagues) || []; }
  function reload() {
    return ask('GET', '/me/roster').then(function (res) {
      if (res.status === 401) { signInView(); return null; }   // null: signed out (the sign-in screen is up)
      if (res.status === 200 && res.data) { feed = res.data; return true; }
      return false;
    });
  }
  var cardsBox, addMsg, fieldsBox;

  function playerCount(r) {
    var n = ((r && r.players) || []).length;
    return n === 1 ? t('n_player_one') : t('n_players', {n: n});
  }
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
    return h('div', {class: 'nai-unmatched'}, h('div', null, t(u.length === 1 ? 's18' : 'n_18_plural', {n: u.length})), ul);
  }
  // ---- a team's players (spec 18): after a link and under Show players ----
  function teamName(lg) { var r = lg.roster || {}; return (r.team && r.team.name) || lg.team_name || ''; }
  // "Sleeper · Team Docs", "Fantrax · Skai", "pasted"
  function metaLine(lg) {
    if (lg.source === 'paste') return t('n_pasted');
    return [t(lg.source === 'fantrax' ? 'n_fantrax' : 'n_sleeper'), teamName(lg)].filter(Boolean).join(' · ');
  }
  var SLOT_ORDER = {starter: 0, bench: 1, il: 2};
  function slotWords(slot, league) {
    return slot === 'starter' ? t('s38', {league: league}) : slot === 'bench' ? N.upperFirst(t('s35_bench', {league: league})) :
      slot === 'il' ? N.upperFirst(t('n_slot_il', {league: league})) : '';
  }
  // One row per player we found: name (his page), team · position, today's status word, his slot on this team.
  // The status words come from POST /public/status (names in the body), filled in when it answers.
  function playerList(lg, noUnmatched) {
    var league = N.leagueName(lg), rows = [];
    var players = ((lg.roster && lg.roster.players) || []).filter(function (p) { return p && typeof p.matched_player === 'string' && p.matched_player; });
    players = players.map(function (p, i) { return {p: p, i: i}; }).sort(function (a, b) {
      var x = SLOT_ORDER[a.p.slot], y = SLOT_ORDER[b.p.slot];
      return (x == null ? 3 : x) - (y == null ? 3 : y) || a.i - b.i;
    }).map(function (x) { return x.p; });
    var list = h('ul', {class: 'nai-plist'});
    players.forEach(function (p) {
      var name = p.matched_player, u = N.slug(name);
      var where = [p.team_abbr, p.position].filter(function (x) { return typeof x === 'string' && x; }).join(' · ');
      var st = h('div', {class: 'nai-pl-st quiet'});
      var slot = slotWords(p.slot, league);
      list.appendChild(h('li', {class: 'nai-pl'},
        h('div', {class: 'nai-pl-top'}, u ? h('a', {class: 'nai-pl-name', href: u}, name) : h('span', {class: 'nai-pl-name'}, name),
          where ? h('span', {class: 'nai-pl-game'}, where) : null),
        st, slot ? h('div', {class: 'nai-pl-line'}, slot) : null));
      rows.push({name: name, st: st});
    });
    N.statusFor(players.map(function (p) { return p.matched_player; })).then(function (map) {
      rows.forEach(function (r) {
        var row = map ? map[N.nameKey(r.name)] : null, s = row && row.status;   // no answer for him: no word
        r.st.textContent = N.statusWord(row);
        r.st.className = 'nai-pl-st ' + ({out: 'out', doubtful: 'doubtful', questionable: 'questionable', probable: 'ok', available: 'ok'}[s] || 'quiet');
      });
    });
    return h('div', {class: 'nai-plist-box'}, noUnmatched ? null : unmatchedBox(lg.roster), list);
  }

  // Right after a link (Sleeper, Fantrax, paste): league and team, "{n} players added", the players, a button to Tonight
  // opened on this team (its tab is kept on this browser, never put in the address) and one back to My leagues.
  function resultView(answer) {
    var linkId = answer && answer.link && answer.link.link_id;
    var lg = leagues().filter(function (l) { return l.link_id === linkId; })[0] ||
      Object.assign({}, (answer && answer.link) || {}, {roster: (answer && answer.roster) || {}});
    setHeader(t('s12')); title(N.leagueName(lg));
    var n = ((lg.roster && lg.roster.players) || []).filter(function (p) { return p && p.matched_player; }).length;
    var go = h('a', {class: 'nai-btn nai-btn-primary', href: '/tonight.html'}, t('n_to_tonight'));
    // Tonight opens on this team however the link is opened (tap, middle-click, new tab): the tab is set now
    if (lg.link_id) N.setTab(lg.link_id);
    go.addEventListener('click', function () { if (lg.link_id) N.setTab(lg.link_id); });
    var back = h('button', {type: 'button', class: 'nai-btn'}, t('s12'));
    back.addEventListener('click', function () { leaguesView(); });
    var head = h('h1', {id: 'nai-result', tabindex: '-1'}, N.leagueName(lg));
    show(head,
      h('section', {class: 'nai-card'},
        h('p', {class: 'nai-sub'}, metaLine(lg)),
        h('p', {class: 'nai-added'}, n === 1 ? t('n_added_one') : t('n_added', {n: n})),
        playerList(lg),
        h('div', {class: 'nai-row'}, go, back)));
    try { window.scrollTo(0, 0); } catch (e) {}
    head.focus();
  }
  // after a 200/201 link answer: fetch My leagues again, then the result screen
  function afterLink(answer) {
    N.rosterChanged();
    return reload().then(function (ok) { if (ok !== null) resultView(answer); });   // signed out meanwhile: keep the sign-in screen
  }

  var openCards = {};   // link_ids whose players are shown (kept across a redraw of the cards)
  function leagueCard(lg) {
    var r = lg.roster || {}, paste = lg.source === 'paste', fx = lg.source === 'fantrax';
    var head = h('h2', {class: 'nai-title'}, N.leagueName(lg), ' ');
    head.appendChild(h('span', {class: 'nai-meta'}, '· ' + metaLine(lg)));
    var when = paste ? t('s17', {date: N.etDate(lg.last_synced_at)}) : t('s14', {time: N.etWhen(lg.last_synced_at)});
    var err = msg(), buttons = h('div', {class: 'nai-row'});
    if (paste) {
      var again = h('button', {type: 'button', class: 'nai-btn'}, t('s20'));
      again.addEventListener('click', function () { replacing = lg; renderForm(); var ta = document.getElementById('pt'); ta.scrollIntoView({block: 'center'}); ta.focus(); });
      buttons.appendChild(again);
    } else if (fx) {
      // no server re-sync for Fantrax: the Secret ID is never kept, so the person enters it again (the box below)
    } else if (C.SYNC_NOW_LIVE) {
      var sync = h('button', {type: 'button', class: 'nai-btn'}, t('s15'));
      sync.addEventListener('click', function () {
        busy(sync, true); say(err, '');
        ask('POST', '/me/leagues/' + encodeURIComponent(lg.link_id) + '/sync', {}).then(function (res) {
          if (expired(res)) return;
          if (res.status === 200 || res.status === 404) return reload().then(renderCards);
          busy(sync, false); say(err, N.errorText(res, 'sync'));
        });
      });
      var wait = Date.parse(lg.last_synced_at) + 60000 - Date.now();   // the server allows one sync a minute
      if (wait > 0 && wait <= 60000) { sync.disabled = true; setTimeout(function () { if (sync.isConnected) sync.disabled = false; }, wait + 200); }
      buttons.appendChild(sync);
    }
    var un = h('button', {type: 'button', class: 'nai-btn'}, t('s16'));
    un.addEventListener('click', function () {   // no confirm: a Sleeper league is one tap to add back
      busy(un, true); say(err, '');
      ask('DELETE', '/me/leagues/' + encodeURIComponent(lg.link_id), {}).then(function (res) {
        if (expired(res)) return;
        if (res.status === 200 || res.status === 404) {
          delete openCards[lg.link_id];
          if (N.getTab() === lg.link_id) N.setTab('all');
          N.rosterChanged();   // a Tonight page open in another tab fetches again at once
          if (feed && feed.leagues) feed.leagues = feed.leagues.filter(function (l) { return l.link_id !== lg.link_id; });
          renderCards();       // the card goes at once; the fresh feed follows
          return reload().then(function (ok) { if (ok) { renderCards(); renderForm(); } });
        }
        busy(un, false); say(err, N.errorText(res, 'unlink'));
      });
    });
    buttons.appendChild(un);
    // Show players: the same list as right after the link (the card keeps its unmatched names and "Did you mean" in view, as before)
    var box = h('div', {id: 'nai-pl-' + cardSeq, hidden: !openCards[lg.link_id]});
    var showBtn = h('button', {type: 'button', class: 'nai-linkbtn nai-show', 'aria-expanded': String(!!openCards[lg.link_id]),
      'aria-controls': 'nai-pl-' + cardSeq}, t('n_show_players'));
    cardSeq++;
    function fill() { if (!box.firstChild) box.appendChild(playerList(lg, true)); }   // the card shows its unmatched names already
    if (openCards[lg.link_id]) fill();
    showBtn.addEventListener('click', function () {
      var open = box.hidden;
      if (open) fill();
      box.hidden = !open; showBtn.setAttribute('aria-expanded', String(open));
      if (open) openCards[lg.link_id] = true; else delete openCards[lg.link_id];
    });
    return h('section', {class: 'nai-card'}, head,
      h('div', {class: 'nai-sub'}, when + ' · ' + playerCount(r)),
      fx ? h('p', {class: 'nai-small'}, t('n_fx_resync')) : null,
      lg.status === 'error' ? h('p', {class: 'nai-msg'}, t('e_link_error')) : null,
      unmatchedBox(r), h('div', null, showBtn), box, buttons, err);
  }
  var cardSeq = 0;
  function renderCards() {
    N.clear(cardsBox);
    leagues().forEach(function (lg) { cardsBox.appendChild(leagueCard(lg)); });
  }

  function leaguesView() {
    setHeader(t('s12')); title(t('s12'));
    var out = h('button', {type: 'button', class: 'nai-linkbtn'}, t('s13'));
    out.addEventListener('click', function () {
      busy(out, true); say(addMsg, '');
      ask('POST', '/me/signout', {}).then(function (res) {
        // a fresh page: nothing the last person typed or found stays in memory on a shared computer (RS-25)
        // 401: already signed out. Other open tabs look again, and find nobody signed in (LT-03)
        if (res.status === 200 || res.status === 401) { N.rosterChanged(true); signInView(); location.reload(); return; }
        busy(out, false); say(addMsg, N.errorText(res, 'signout'));
      });
    });
    cardsBox = h('div', {class: 'nai-stack'});
    fieldsBox = h('section', {class: 'nai-card'});
    addMsg = msg();
    show(
      h('div', {class: 'nai-head'}, h('h1', null, t('s12')), out), addMsg,   // sign-out's error (LT-10)
      h('div', {class: 'nai-stack'}, cardsBox, fieldsBox,
        h('div', {class: 'nai-actions'}, h('a', {class: 'nai-danger-link', href: '/account-delete.html'}, t('s32')))));
    renderCards(); renderForm();
  }

  var found = null;   // leagues from the last "Find leagues"

  // Fantrax "use once" (legal D-61 amended): the Secret ID lives in a password field and, between "Find my leagues" and
  // "Add league", in this one variable. It is cleared from the field the moment the request is sent, and from memory when
  // the league request is answered (except when Fantrax or the network is down, so the person can press Add league again),
  // after 3 minutes, when the box is redrawn or the page is hidden. Never put in storage, a URL, the page text or the console.
  var fxSecret = null, fxLeagues = null, fxTimer = null;
  var FX_ID = /^[A-Za-z0-9_-]{8,64}$/;
  function forgetFx() { fxSecret = null; fxLeagues = null; if (fxTimer) { clearTimeout(fxTimer); fxTimer = null; } }
  var fxInEl = null, fxPickEl = null;
  // back-navigation (bfcache) must show neither the field's text nor the league picker
  window.addEventListener('pagehide', function () {
    forgetFx();
    if (fxInEl) fxInEl.value = '';
    if (fxPickEl) N.clear(fxPickEl);
  });
  // LT-03: the browser may keep this page for the Back button, also after somebody signed out. It keeps an empty one, and
  // asks who is signed in when it comes back.
  window.addEventListener('pagehide', function (e) {
    if (!e.persisted) return;
    forget(); N.clear(app); title(t('s12'));
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) start(); });
  // Another tab linked or unlinked a league: the cards are drawn again and what is being typed here stays
  function lookAgain() {
    ask('GET', '/me/roster').then(function (res) {
      if (res.status === 401) { if (feed) expired(res); return; }
      if (res.status !== 200 || !res.data || !feed) return;
      feed = res.data;
      if (page !== 'delete' && cardsBox && cardsBox.isConnected) renderCards();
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
  function renderForm() {
    N.clear(fieldsBox);
    var added = {};
    leagues().forEach(function (l) { var r = l.roster || {}; if (l.source === 'sleeper' && r.league) added[String(r.league.id)] = true; });
    forgetFx();
    var uid = h('input', {class: 'nai-input', id: 'su', type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: '40'});
    var find = h('button', {type: 'button', class: 'nai-btn nai-btn-primary'}, t('s23'));
    var sErr = msg(), pickBox = h('div');
    function drawPicks() {
      N.clear(pickBox);
      if (!found || !found.length) return;
      var set = h('fieldset', {class: 'nai-set'}, h('legend', {class: 'nai-legend'}, t('s24')));
      var firstFree = true;
      found.forEach(function (lg) {
        var isAdded = !!added[lg.league_id];
        var radio = h('input', {type: 'radio', name: 'lg', value: lg.league_id, disabled: isAdded, checked: !isAdded && firstFree});
        if (!isAdded) firstFree = false;
        var label = (lg.name || '') + (lg.team_count ? ' · ' + t('n_teams', {n: lg.team_count}) : '');
        set.appendChild(h('label', {class: 'nai-opt' + (isAdded ? ' nai-off' : '')}, radio,
          h('span', {class: 'nai-opt-name'}, label, isAdded ? h('small', null, ' · ' + t('s25')) : null)));
      });
      var add = h('button', {type: 'button', class: 'nai-btn nai-btn-primary nai-btn-start'}, t('s26'));
      add.addEventListener('click', function () {
        var sel = set.querySelector('input:checked');
        if (!sel) return say(sErr, t('e_pick_league'));
        busy(add, true); say(sErr, '');
        ask('POST', '/me/leagues/sleeper', {league_id: sel.value, username: sleeperUser}).then(function (res) {
          if (expired(res)) return;
          if (res.status === 201) { found = null; uid.value = ''; sleeperUser = ''; return afterLink(res.data); }
          busy(add, false); say(sErr, N.errorText(res, 'add-sleeper'));
          if (res.status === 409) reload().then(function () { renderCards(); renderForm(); });
        });
      });
      pickBox.appendChild(set); pickBox.appendChild(add);
    }
    find.addEventListener('click', function () {
      var u = uid.value.trim();
      say(sErr, '');
      if (!/^[A-Za-z0-9_]{1,40}$/.test(u)) return say(sErr, t('e_username_bad'));
      busy(find, true);
      ask('POST', '/public/roster/sleeper', {username: u}).then(function (res) {
        busy(find, false);
        if (res.status !== 200 || !res.data) return say(sErr, N.errorText(res, 'find'));
        sleeperUser = u; found = res.data.leagues || [];
        if (!found.length) return say(sErr, t('e_no_leagues'));
        drawPicks();
      });
    });
    // Fantrax
    // type text masked by CSS (.nai-secret): a type=password field makes Chrome offer to save the ID as a password.
    // No <form> here, so no submit event can pair it with the Sleeper username field.
    var fxIn = h('input', {class: 'nai-input nai-secret', id: 'fx', type: 'text', autocomplete: 'off', autocapitalize: 'off',
      autocorrect: 'off', spellcheck: 'false', maxlength: '64', 'data-lpignore': 'true', 'data-1p-ignore': 'true'});
    var fxFind = h('button', {type: 'button', class: 'nai-btn nai-btn-primary'}, t('n_fx_find'));
    var fxErr = msg(), fxPick = h('div');
    fxInEl = fxIn; fxPickEl = fxPick;
    function drawFx() {
      N.clear(fxPick);
      if (!fxLeagues || !fxLeagues.length) return;
      var set = h('fieldset', {class: 'nai-set'}, h('legend', {class: 'nai-legend'}, t('s24')));
      fxLeagues.forEach(function (lg, i) {
        var label = [lg.name, lg.team_name].filter(Boolean).join(' · ');
        set.appendChild(h('label', {class: 'nai-opt'}, h('input', {type: 'radio', name: 'fxlg', value: String(i), checked: i === 0}),
          h('span', {class: 'nai-opt-name'}, label)));
      });
      var add = h('button', {type: 'button', class: 'nai-btn nai-btn-primary nai-btn-start'}, t('s26'));
      add.addEventListener('click', function () {
        var sel = set.querySelector('input:checked'), pick = sel && fxLeagues && fxLeagues[+sel.value];
        if (!pick || !fxSecret) return say(fxErr, t('e_pick_league'));
        busy(add, true); say(fxErr, '');
        ask('POST', '/me/leagues/fantrax', {secret_id: fxSecret, league_id: pick.league_id, team_id: pick.team_id}).then(function (res) {
          if (expired(res)) { forgetFx(); return; }
          if (res.status === 201 || res.status === 200) { forgetFx(); return afterLink(res.data); }
          var again = res.status === 0 || res.status === 502 || res.status === 503 || res.status === 504;
          if (!again) { forgetFx(); N.clear(fxPick); } else busy(add, false);   // anything else: the ID is gone, enter it again
          say(fxErr, N.errorText(res, 'fx-add'));
          if (res.status === 409) reload().then(function () { renderCards(); });
        });
      });
      fxPick.appendChild(set); fxPick.appendChild(add);
    }
    fxFind.addEventListener('click', function () {
      var id = fxIn.value.trim();
      say(fxErr, ''); forgetFx(); N.clear(fxPick);
      if (!FX_ID.test(id)) return say(fxErr, t('e_fx_bad'));
      fxIn.value = '';                                    // out of the field the moment the request goes
      busy(fxFind, true);
      ask('POST', '/me/leagues/fantrax/leagues', {secret_id: id}).then(function (res) {
        busy(fxFind, false);
        if (!fxPick.isConnected) { id = null; return; }   // the form was redrawn meanwhile: drop the reply, keep no ID
        if (expired(res)) { id = null; return; }
        if (res.status !== 200 || !res.data || !Array.isArray(res.data.leagues)) { id = null; return say(fxErr, N.errorText(res, 'fx-find')); }
        if (!res.data.leagues.length) { id = null; return say(fxErr, t('e_fx_none')); }
        fxSecret = id; id = null; fxLeagues = res.data.leagues;
        fxTimer = setTimeout(function () { forgetFx(); N.clear(fxPick); }, 180000);
        drawFx();
      });
    });
    // paste
    var ta = h('textarea', {class: 'nai-input', id: 'pt', rows: '4', spellcheck: 'false', autocomplete: 'off'});
    var ln = h('input', {class: 'nai-input', id: 'ln', type: 'text', maxlength: '80', autocomplete: 'off'});
    var addT = h('button', {type: 'button', class: 'nai-btn nai-btn-primary nai-btn-start'}, t('s30')), pErr = msg();
    if (replacing) ln.value = N.leagueName(replacing) === t('n_pasted_team') ? '' : cut40(N.leagueName(replacing));
    addT.addEventListener('click', function () {
      var text = ta.value;
      say(pErr, '');
      if (!text.trim()) return say(pErr, t('e_paste_empty'));
      var name = ln.value.trim(), body = {text: text};
      if (C.LEAGUE_NAME_TO_SERVER && name) body.league_name = cut40(name);
      busy(addT, true);
      var old = replacing, atCap = leagues().length >= 10;
      function add() {
        return ask('POST', '/me/leagues/paste', body).then(function (res) {
          if (expired(res)) return;
          if (res.status !== 201 || !res.data || !res.data.link) {
            busy(addT, false);
            if (removedFirst) { say(pErr, t('e_replace_lost')); reload().then(function () { renderCards(); }); }   // the old team is gone
            else say(pErr, N.errorText(res, 'add-paste'));
            return;
          }
          ta.value = '';   // the pasted text is not kept on the page either
          replacing = null;
          var after = old && !removedFirst ? ask('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}) : Promise.resolve();
          var answer = res.data;
          after.then(function () { return afterLink(answer); });
        });
      }
      var removedFirst = false;
      // LT-11: the text is read first, and nothing is saved. No player found: say so, and the team he had stays.
      ask('POST', '/public/roster/parse', {text: text}).then(function (res) {
        var r = res.status === 200 && res.data && res.data.roster;
        if (!r) { busy(addT, false); return say(pErr, N.errorText(res, 'add-paste')); }
        var hit = (r.players || []).some(function (p) { return p && p.matched_player; });
        // a new team is kept only for its "Did you mean"
        var near = (r.unmatched || []).some(function (u) { return u && (u.candidates || []).length; });
        if (!hit && (old || !near)) { busy(addT, false); return say(pErr, t('e_paste_bad')); }
        if (!old || !atCap) return add();
        // at 10 leagues the add would be refused: remove the old team first, and say so if the add then fails
        ask('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}).then(function (r) {
          if (expired(r)) return;
          if (r.status !== 200 && r.status !== 404) { busy(addT, false); return say(pErr, N.errorText(r, 'unlink')); }
          removedFirst = true; replacing = null; add();
        });
      });
    });
    var yahoo = h('div', null, t('n_yahoo') + ': ' + t('r_not_available'));
    fieldsBox.appendChild(h('h2', null, t('s21')));
    fieldsBox.appendChild(h('div', {class: 'nai-field'}, h('label', {for: 'su'}, t('s22')), h('div', {class: 'nai-inline'}, uid, find)));
    fieldsBox.appendChild(sErr); fieldsBox.appendChild(pickBox);
    fieldsBox.appendChild(h('hr', {class: 'nai-rule'}));
    fieldsBox.appendChild(h('div', {class: 'nai-field'}, h('label', {for: 'fx'}, t('n_fx_label')), h('div', {class: 'nai-inline'}, fxIn, fxFind)));
    fieldsBox.appendChild(h('p', {class: 'nai-small'}, t('n_fx_help')));
    fieldsBox.appendChild(fxHelp(fxIn, fxErr));
    fieldsBox.appendChild(fxErr); fieldsBox.appendChild(fxPick);
    fieldsBox.appendChild(h('hr', {class: 'nai-rule'}));
    fieldsBox.appendChild(h('label', {class: 'nai-legend', for: 'pt'}, t('s27')));
    fieldsBox.appendChild(h('p', {class: 'nai-small'}, t('s28')));
    if (replacing) fieldsBox.appendChild(h('p', {class: 'nai-note'}, t('n_replaces', {league: N.leagueName(replacing)})));
    fieldsBox.appendChild(ta);
    fieldsBox.appendChild(h('div', {class: 'nai-field'}, h('label', {for: 'ln'}, t('s29')), ln));
    fieldsBox.appendChild(addT); fieldsBox.appendChild(pErr);
    fieldsBox.appendChild(h('div', {class: 'nai-small'}, h('div', null, t('n_paste_espn')), yahoo));
    drawPicks(); drawFx();
  }

  // Fantrax help (spec 18): "Where to find your Secret ID", Open Fantrax (new tab), three steps, and Paste, which fills
  // the field from the clipboard. If the browser has no clipboard reading or the person says no, the field gets the
  // focus for a paste by hand; no message. The clipboard text is put only in the field (never stored, logged or sent
  // from here: "Find my leagues" checks and sends it, as before).
  function fxHelp(fxIn, fxErr) {
    var open = h('a', {class: 'nai-btn', href: 'https://www.fantrax.com/newui/userProfile.go', target: '_blank', rel: 'noopener noreferrer'}, t('n_fx_open'));
    var paste = h('button', {type: 'button', class: 'nai-btn nai-btn-primary'}, t('n_fx_paste'));
    paste.addEventListener('click', function () {
      say(fxErr, '');
      function byHand() { if (fxIn.isConnected) fxIn.focus(); }
      var cb = navigator.clipboard, p = null;
      try { p = cb && typeof cb.readText === 'function' ? cb.readText() : null; } catch (e) { p = null; }
      if (!p || typeof p.then !== 'function') return byHand();
      p.then(function (text) {
        var v = typeof text === 'string' ? text.trim() : '';
        text = null;
        if (v && fxIn.isConnected) fxIn.value = Array.from(v).slice(0, 64).join('');
        v = null;
        byHand();
      }, byHand);
    });
    return h('div', {class: 'nai-fxhelp', role: 'group', 'aria-labelledby': 'nai-fxw'},
      h('h3', {class: 'nai-legend', id: 'nai-fxw'}, t('n_fx_where')),
      h('ol', {class: 'nai-steps'}, h('li', null, t('n_fx_step1')), h('li', null, t('n_fx_step2')), h('li', null, t('n_fx_step3'))),
      h('div', {class: 'nai-row'}, open, paste));
  }

  // ---- Delete account (screen 5) ----
  function deleteView() {
    setHeader(t('s12')); title(t('s32'));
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
        setHeader(t('s1'));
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
