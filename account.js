/* League sync (desk D-65): /account.html (sign in, My leagues) and /account-delete.html (Delete account).
   Screens show only when the API serves sign-in (GET /me/roster answers 200 or 401; a 404 means "not served"). */
(function () {
  'use strict';
  var N = window.NaiSync, h = N.h, t = N.t, C = N.config;
  var app = document.getElementById('app'), page = document.body.getAttribute('data-page');
  var feed = null, sleeperUser = '', replacing = null, gsiBusy = false;

  N.takeUrlCode();

  function setHeader(label) {
    ['hdr-acct-m', 'hdr-acct-d'].forEach(function (id) {
      var a = document.getElementById(id);
      if (!a) return;
      a.textContent = label || '';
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
    N.clear(app);
    app.appendChild(h('p', {class: 'nai-note'}, t('n_loading')));
    N.request('GET', '/me/roster').then(function (res) {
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
    loadGsi().then(function () { return N.request('POST', '/auth/nonce', {}); }, function () { return null; }).then(function (res) {
      if (!res) return say(err, t('e_google_load'));
      if (res.status !== 200 || !res.data || typeof res.data.nonce !== 'string') return say(err, N.errorText(res, 'signin'));
      var nonce = res.data.nonce;
      google.accounts.id.initialize({
        client_id: C.GOOGLE_CLIENT_ID, nonce: nonce, ux_mode: 'popup', auto_select: false,
        callback: function (r) {
          if (gsiBusy || !r || !r.credential) return;
          gsiBusy = true; say(err, '');
          N.request('POST', '/auth/google', {id_token: r.credential, nonce: nonce}).then(function (a) {
            gsiBusy = false;
            if (a.status === 200) return start();
            say(err, N.errorText(a, 'signin'));
            mountGoogle(N.clear(box), err);   // the nonce is spent: a new one for the next try
          });
        }
      });
      google.accounts.id.renderButton(box, {type: 'standard', theme: 'outline', size: 'large', text: 'signin_with',
        shape: 'rectangular', logo_alignment: 'left', width: Math.max(200, Math.min(400, box.clientWidth || 300))});
    });
  }

  // ---- My leagues (screen 3) ----
  function leagues() { return (feed && feed.leagues) || []; }
  function reload() {
    return N.request('GET', '/me/roster').then(function (res) {
      if (res.status === 401) { signInView(); return false; }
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
  function leagueCard(lg) {
    var r = lg.roster || {}, paste = lg.source === 'paste', fx = lg.source === 'fantrax';
    var head = h('h2', {class: 'nai-title'}, N.leagueName(lg), ' ');
    var meta = paste ? t('n_pasted') : [t(fx ? 'n_fantrax' : 'n_sleeper'), (r.team && r.team.name) || (fx && lg.team_name)].filter(Boolean).join(' · ');
    head.appendChild(h('span', {class: 'nai-meta'}, '· ' + meta));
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
        N.request('POST', '/me/leagues/' + encodeURIComponent(lg.link_id) + '/sync', {}).then(function (res) {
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
      N.request('DELETE', '/me/leagues/' + encodeURIComponent(lg.link_id), {}).then(function (res) {
        if (expired(res)) return;
        if (res.status === 200 || res.status === 404) return reload().then(function (ok) { if (ok) { renderCards(); renderForm(); } });
        busy(un, false); say(err, N.errorText(res, 'unlink'));
      });
    });
    buttons.appendChild(un);
    return h('section', {class: 'nai-card'}, head,
      h('div', {class: 'nai-sub'}, when + ' · ' + playerCount(r)),
      fx ? h('p', {class: 'nai-small'}, t('n_fx_resync')) : null,
      lg.status === 'error' ? h('p', {class: 'nai-msg'}, t('e_link_error')) : null,
      unmatchedBox(r), buttons, err);
  }
  function renderCards() {
    N.clear(cardsBox);
    leagues().forEach(function (lg) { cardsBox.appendChild(leagueCard(lg)); });
  }

  function leaguesView() {
    setHeader(t('s12')); title(t('s12'));
    var out = h('button', {type: 'button', class: 'nai-linkbtn'}, t('s13'));
    out.addEventListener('click', function () {
      busy(out, true);
      N.request('POST', '/me/signout', {}).then(function (res) {
        if (res.status === 200) { feed = null; return signInView(); }
        busy(out, false); say(addMsg, N.errorText(res, 'signout'));
      });
    });
    cardsBox = h('div', {class: 'nai-stack'});
    fieldsBox = h('section', {class: 'nai-card'});
    addMsg = msg();
    show(
      h('div', {class: 'nai-head'}, h('h1', null, t('s12')), out),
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
        N.request('POST', '/me/leagues/sleeper', {league_id: sel.value, username: sleeperUser}).then(function (res) {
          if (expired(res)) return;
          if (res.status === 201) { found = null; uid.value = ''; sleeperUser = ''; return reload().then(function () { renderCards(); renderForm(); }); }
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
      N.request('POST', '/public/roster/sleeper', {username: u}).then(function (res) {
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
        N.request('POST', '/me/leagues/fantrax', {secret_id: fxSecret, league_id: pick.league_id, team_id: pick.team_id}).then(function (res) {
          if (expired(res)) { forgetFx(); return; }
          if (res.status === 201 || res.status === 200) { forgetFx(); return reload().then(function () { renderCards(); renderForm(); }); }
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
      N.request('POST', '/me/leagues/fantrax/leagues', {secret_id: id}).then(function (res) {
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
        return N.request('POST', '/me/leagues/paste', body).then(function (res) {
          if (expired(res)) return;
          if (res.status !== 201 || !res.data || !res.data.link) {
            busy(addT, false);
            if (removedFirst) { say(pErr, t('e_replace_lost')); reload().then(function () { renderCards(); }); }   // the old team is gone
            else say(pErr, N.errorText(res, 'add-paste'));
            return;
          }
          ta.value = '';   // the pasted text is not kept on the page either
          replacing = null;
          var after = old && !removedFirst ? N.request('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}) : Promise.resolve();
          after.then(reload).then(function () { renderCards(); renderForm(); });
        });
      }
      var removedFirst = false;
      if (old && atCap) {   // at 10 leagues the add would be refused: remove the old team first, and say so if the add then fails
        N.request('DELETE', '/me/leagues/' + encodeURIComponent(old.link_id), {}).then(function (r) {
          if (expired(r)) return;
          if (r.status !== 200 && r.status !== 404) { busy(addT, false); return say(pErr, N.errorText(r, 'unlink')); }
          removedFirst = true; replacing = null; add();
        });
      } else add();
    });
    var yahoo = h('div', null, t('n_yahoo') + ': ' + t('r_not_available'));
    fieldsBox.appendChild(h('h2', null, t('s21')));
    fieldsBox.appendChild(h('div', {class: 'nai-field'}, h('label', {for: 'su'}, t('s22')), h('div', {class: 'nai-inline'}, uid, find)));
    fieldsBox.appendChild(sErr); fieldsBox.appendChild(pickBox);
    fieldsBox.appendChild(h('hr', {class: 'nai-rule'}));
    fieldsBox.appendChild(h('div', {class: 'nai-field'}, h('label', {for: 'fx'}, t('n_fx_label')), h('div', {class: 'nai-inline'}, fxIn, fxFind)));
    fieldsBox.appendChild(h('p', {class: 'nai-small'}, t('n_fx_help') + ' ',
      h('a', {href: 'https://www.fantrax.com/newui/userProfile.go', target: '_blank', rel: 'noopener noreferrer'}, t('n_fx_where'))));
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

  // ---- Delete account (screen 5) ----
  function deleteView() {
    setHeader(t('s12')); title(t('s32'));
    var err = msg(), del = h('button', {type: 'button', class: 'nai-btn nai-btn-danger'}, t('s46'));
    del.addEventListener('click', function () {
      busy(del, true); say(err, '');
      N.request('DELETE', '/me', {confirm: 'delete'}).then(function (res) {
        if (expired(res)) return;
        if (res.status !== 200) { busy(del, false); return say(err, N.errorText(res, 'delete')); }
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
