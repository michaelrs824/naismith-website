/* The tools inside a synced league (D-349): Who to add and its Preview, for testers (D-265, D-266; spec 30's last sections,
   spec 34 sections 9 and 10). Used by account.js, which owns the steps, the header and the leagues.
   - Sleeper, a points league whose lineups are set once a week: GET /me/leagues/{id}/adds, about next week.
   - Fantrax, nine categories: GET /me/leagues/{id}/team-analysis, "Long term" only (nobody can read its matchup here).
   - A pasted team has none: we can't see who is free.
   Nothing is changed in his league. Names travel in request bodies only (the search box is the site's own public search),
   and the browser's history holds a screen's name and our own link_id, never a player. Text goes in as text. */
(function () {
  'use strict';
  var N = window.NaiSync, h = N.h, t = N.t, KEEP = 5 * 60000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var CAT = {fg_pct: 'FG%', ft_pct: 'FT%', '3pm': '3PM', pts: 'PTS', reb: 'REB', ast: 'AST', stl: 'STL', blk: 'BLK', to: 'TO'};
  // why there is no answer, in words. An empty list with one of these is "we can't say", never "nobody helps"
  var WHY = {lineup_unread: 'e_lineup', roster_unread: 'e_lineup', unknown_slots: 'e_league_read', no_other_teams: 'e_league_read',
    schedule_unread: 'e_schedule', roster_over_limit: 'e_over_limit',
    add_not_free: 'e_not_free', add_on_your_team: 'e_on_team', add_not_matched: 'e_not_matched', drop_not_on_roster: 'e_not_on_team',
    no_line: 'e_no_numbers', add_unknown: 'e_no_numbers'};
  var DROPS = {drop_not_on_roster: true};   // the reasons that are about the player he drops

  function day(iso) { var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m && MON[+m[1] - 1] ? MON[+m[1] - 1] + ' ' + (+m[2]) : ''; }
  function nth(n) { var a = n % 100, b = n % 10; return n + (a > 10 && a < 14 ? 'th' : b === 1 ? 'st' : b === 2 ? 'nd' : b === 3 ? 'rd' : 'th'); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function amount(cat, v) { return (/_pct$/.test(cat) ? v * 100 : v).toFixed(1); }
  function games(n) { return n === 1 ? t('n_game_one') : t('n_games', {n: n}); }
  function week(d) { var a = day(d.week_of), b = day(d.through); return a && b ? t('n_next_week', {from: a, to: b}) : ''; }
  function signed(n) { return (n < 0 ? '−' : '+') + Math.abs(n); }
  function named(x) { return !!x && typeof x.player === 'string' && !!x.player; }

  // x: what account.js lends: ask, expired, go, instead, head, show, button, redraw, step, matched
  window.NaiTools = function (x) {
    var F = function () { return window.NaismithFeed; };
    var kept = {};      // link_id -> {synced, at, res, flight, on}: on is false when this league has no such screen
    var move = null;    // the move Preview shows: {id, add, addTeam, drop, dropTeam}. In memory only

    function served(lg) { return lg.source === 'sleeper' || lg.source === 'fantrax'; }
    function url(lg, rest) { return '/me/leagues/' + encodeURIComponent(lg.link_id) + rest; }
    function slot(lg) {
      var k = kept[lg.link_id];
      if (!k || k.synced !== lg.last_synced_at) k = kept[lg.link_id] = {synced: lg.last_synced_at, at: 0, res: null, flight: null, on: null};   // synced again: another read
      return k;
    }
    // 404: switched off. Sleeper answers other kinds of league with a plain list that has no screen
    function judge(k, lg, res) {
      if (res.status === 404 || (res.status === 200 && lg.source === 'sleeper' && !(res.data && res.data.gate && res.data.gate.path === 'weekly'))) k.on = false;
      else if (res.status && res.status !== 401) k.on = true;
    }
    function load(lg) {
      var k = slot(lg);
      if (k.res && Date.now() - k.at < KEEP) return Promise.resolve(k.res);
      if (!k.flight) k.flight = x.ask('GET', url(lg, lg.source === 'fantrax' ? '/team-analysis?format=9cat&adds=today' : '/adds')).then(function (res) {
        k.flight = null; judge(k, lg, res);
        if (res.status === 200 && res.data) { k.res = res; k.at = Date.now(); }
        return res;
      });
      return k.flight;
    }

    // ---- the row of tools on the league's own screen ----
    // The button's place is kept while we ask whether this league has it, and goes when it hasn't
    function row(lg) {
      var k = served(lg) && slot(lg);
      if (!k || k.on === false) return null;
      var b = h('button', {type: 'button', class: 'nai-tab', id: 'nai-adds'}, t('n_who_to_add')), box = h('div', {class: 'nai-tools'}, b);
      b.addEventListener('click', function () { x.go('adds', {id: lg.link_id}); });
      if (k.on) return box;
      box.classList.add('nai-asking');
      // Fantrax's list is a search over the whole league: only for somebody who opens it
      (lg.source === 'fantrax' ? x.ask('GET', url(lg, '/team-analysis?format=9cat')).then(function (res) { judge(k, lg, res); return res; }) : load(lg)).then(function (res) {
        if (!box.isConnected) return;
        if (k.on) box.classList.remove('nai-asking'); else box.parentNode.removeChild(box);
        if (res.status === 401) x.expired(res);
      });
      return box;
    }

    // ---- pieces ----
    function html(tag, cls, markup) { var el = h(tag, {class: cls}); el.innerHTML = markup; return el; }   // feed.js's own markup, escaped there
    function tag(text) { return text ? h('span', {class: 'tg'}, text) : null; }
    function tagsOf(list) { var b = h('span', {class: 'tgs'}); list.forEach(function (n) { if (n) b.appendChild(n); }); return b.firstChild ? b : null; }
    function face(name, team, s) { return html('span', 'nai-f', F().face(s && s.nba_id, name, team || (s && s.team) || '')); }
    function status(s) { var m = s ? N.statusTag(s) : ''; return m ? html('span', 'nai-st', m) : null; }
    function nameOf(name) { return h('span', {class: 'p-nm' + (name.length >= 19 ? ' long' : '')}, name); }
    function section(text, id) { return h('h2', {class: 'nai-sec', id: id}, text); }
    function said(text) { return h('p', {class: 'msgc'}, text); }
    function waiting(n) {
      var ul = h('ul', {class: 'sk cd nai-sk', 'aria-hidden': 'true'});
      for (var i = 0; i < n; i++) ul.appendChild(h('li'));
      return h('div', {role: 'status'}, h('span', {class: 'vh'}, t('n_loading')), ul);
    }
    function arrow() { return h('span', {class: 'nai-to'}, h('span', {class: 'vh'}, ' ' + t('n_to') + ' '), h('span', {'aria-hidden': 'true'}, '→')); }
    function change(a, b, cls) { return h('span', {class: 'nai-chg ' + (cls || '')}, h('span', {class: 'was'}, a), arrow(), h('b', null, b)); }
    // his badge and his photo, with the first drawing if they come within a second or so: nothing moves afterwards
    function people(names) {
      return Promise.race([N.statusFor(names), new Promise(function (ok) { setTimeout(function () { ok(null); }, 1500); })]).then(function (m) {
        if (F()) F().useLook(N.look());
        return function (name) { return (m && m[N.nameKey(name)]) || null; };
      }, function () { return function () { return null; }; });
    }
    function put(box, list) { N.clear(box); list.forEach(function (n) { if (n) box.appendChild(n); }); }

    // An answer that isn't one: what to say, and what he can do about it
    function trouble(lg, res, again) {
      var code = res.data && res.data.code;
      if (code === 'sync_again') {   // a Fantrax read lasts a day, and only his Secret ID renews it
        var s = x.button(t('s15'), 'nai-btn-primary');
        s.addEventListener('click', function () { x.go('fantrax', {again: lg.link_id}); });
        return [said(t('n_fx_resync')), s];
      }
      var words = code === 'loading' ? t('e_loading_list') : res.status === 429 && code !== 'busy' ? t('e_too_many') : t('e_generic');   // a 503 with no code may be ours: never "Sleeper isn't answering"
      var b = x.button(t('n_retry'));
      b.addEventListener('click', again);
      return [h('p', {class: 'msgc', role: 'alert'}, words), b];
    }
    function why(d, m) {
      var key = WHY[d.reason];
      return said(key ? t(key, {player: d.player || (m ? (DROPS[d.reason] ? m.drop : m.add) : '')}) : t('e_generic'));
    }
    function gone(lg) { slot(lg).on = false; x.instead('league', {id: lg.link_id}); }   // switched off meanwhile

    // ---- Who to add ----
    function info() {
      var d = html('details', 'info', '<summary><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6v.2" stroke-linecap="round"/></svg></summary>');   // static markup only
      d.firstChild.appendChild(h('span', {class: 'vh'}, t('n_how')));
      d.appendChild(h('div', {class: 'info-box'}, h('ul', null, h('li', null, h('b', null, t('n_fpts')), ' ' + t('n_i_fpts')))));
      return d;
    }
    function addsView(lg) {
      if (!served(lg) || slot(lg).on === false) return x.instead('league', {id: lg.link_id});
      var top = x.head(t('n_who_to_add'), N.leagueName(lg)), box = h('div', {class: 'nai-tool'}, waiting(5)), my = x.step();
      if (lg.source === 'sleeper') { top.classList.add('nai-has-i'); top.appendChild(info()); }
      x.show(top, box);
      function ask() {
        load(lg).then(function (res) {
          if (my !== x.step()) return;
          if (x.expired(res)) return;
          if (slot(lg).on === false) return gone(lg);
          if (res.status !== 200 || !res.data) return put(box, trouble(lg, res, function () { put(box, [waiting(5)]); ask(); }));
          var d = res.data, rows = ((lg.source === 'fantrax' ? (d.improve || {}).rows : d.rows) || []).filter(named).slice(0, 5);
          people(rows.map(function (r) { return r.player; }).concat(Array.isArray(d.back_in_ir) ? d.back_in_ir : [])).then(function (who) {
            if (my === x.step()) put(box, lg.source === 'fantrax' ? longTerm(lg, d, rows, who) : nextWeek(lg, d, rows, who));
          });
        });
      }
      ask();
    }
    function preview(lg, r, d) {
      move = {id: lg.link_id, add: r.player, addTeam: r.team, drop: named(r.drop) ? r.drop.player : null};
      x.go('move', {id: lg.link_id});
    }
    // The best move in a card with the one filled button, then up to four rows that open the same Preview
    function list(lg, rows, who, facts, value, d) {
      if (!rows.length) return [];
      function about(r) { return h('span', {class: 'p-b'}, nameOf(r.player), tagsOf([status(who(r.player))].concat(facts(r)))); }
      var one = rows[0], go = x.button(t('n_preview'), 'nai-btn-primary'), rest = rows.slice(1);
      go.id = 'nai-best';
      go.addEventListener('click', function () { preview(lg, one, d); });
      var out = [section(t('n_best_move')), h('section', {class: 'nai-card nai-best'}, h('div', {class: 'p-row'}, face(one.player, one.team, who(one.player)), about(one), value(one, true)), go)];
      if (rest.length) {
        out.push(h.apply(null, ['ul', {class: 'nai-rows nai-adds'}].concat(rest.map(function (r, i) {
          var b = h('button', {type: 'button', class: 'nai-r', id: 'nai-add-' + i}, h('span', {class: 'p-row'}, face(r.player, r.team, who(r.player)), about(r), value(r, false)));
          b.addEventListener('click', function () { preview(lg, r, d); });
          return h('li', null, b);
        }))));
      }
      return out;
    }
    // "Drop Sheppard", as drawn; his whole name when two on the team share the last one (Preview has it in full)
    function last(name) { return name.trim().replace(/^\S+\s+(?=\S)/, ''); }
    function dropTag(lg, r) {
      if (!named(r.drop)) return null;
      var n = r.drop.player, k = N.nameKey(last(n)), same = x.matched(lg).filter(function (p) { return N.nameKey(last(p.matched_player)) === k; });
      return tag(t('n_drop_him', {player: same.length > 1 ? n : last(n)}));
    }

    // Sleeper: each number is what his best lineup gains next week, the difference of the two rounded totals Preview shows
    function nextWeek(lg, d, rows, who) {
      var out = [tagsOf([tag(week(d))])];
      (Array.isArray(d.back_in_ir) ? d.back_in_ir : []).forEach(function (name) {   // the suggestions don't count him: before them all
        if (typeof name !== 'string' || !name) return;
        out.push(h('section', {class: 'nai-card nai-best'}, h('div', {class: 'p-row'}, face(name, '', who(name)), h('span', {class: 'p-b'}, nameOf(name), tagsOf([tag(t('n_in_ir'))]))), open(lg)));
      });
      if (d.reason) return out.concat(why(d));
      rows = rows.filter(function (r) { return num(r.after) && num(d.before); });
      if (!rows.length) return out.concat(said(t('n_nobody_week')));
      return out.concat(list(lg, rows, who, function (r) {
        var ends = r.role_lasts_to && d.through && r.role_lasts_to <= d.through ? day(r.role_lasts_to) : '';
        return [num(r.games) ? tag(games(r.games)) : null, ends ? tag(t('n_role_ends', {day: ends})) : null, dropTag(lg, r)];
      }, function (r, big) {
        var g = signed(Math.round(r.after) - Math.round(d.before));
        return h('span', {class: 'v up'}, g, big ? h('small', null, t('n_fpts')) : h('span', {class: 'vh'}, ' ' + t('n_fpts')));
      }, d));
    }

    // Fantrax: his weak categories, then who gains places in them
    function longTerm(lg, d, rows, who) {
      var out = [tagsOf([tag(t('n_long_term'))])], im = d.improve || {};
      if (d.reason) return out.concat(why(d));
      var weak = (((d.views || {}).today || {}).categories || []).filter(function (c) { return c.level === 'weak' && CAT[c.category] && num(c.place) && num(c.value); })
        .map(function (c, i) { return {c: c, i: i}; }).sort(function (a, b) { return b.c.place - a.c.place || a.i - b.i; }).map(function (z) { return z.c; });
      if (weak.length) out.push(h('section', {class: 'nai-card nai-weak', 'aria-labelledby': 'nai-weak'}, h('h2', {class: 'nai-lead', id: 'nai-weak'}, t('n_weak')),
        h.apply(null, ['dl', null].concat(weak.map(function (c) { return h('div', null, h('dt', null, CAT[c.category]), h('dd', null, h('b', null, nth(c.place)), h('span', null, amount(c.category, c.value)))); })))));
      rows = rows.filter(best);
      if (im.reason) out.push(why(im));
      else if (!rows.length) out.push(said(t('n_nobody_now')));
      return out.concat(list(lg, rows, who, function (r) { return [dropTag(lg, r)]; }, function (r) {
        var c = best(r);
        return h('span', {class: 'nai-cat'}, h('small', null, CAT[c.category]), change(nth(c.place_before), nth(c.place_after), 'up'));
      }, d)).concat(search(lg));
    }
    // the one category he moves most, a weak one counting double, as the server ranks him (spec 34 section 10)
    function best(r) {
      var top = null, most = 0;
      (r.categories || []).forEach(function (c) {
        var up = CAT[c.category] && num(c.place_before) && num(c.place_after) ? (c.place_before - c.place_after) * (c.level_before === 'weak' ? 2 : 1) : 0;
        if (up > most) { most = up; top = c; }
      });
      return top;
    }
    function search(lg) {
      if (!window.NaismithSearch) return [];
      var input = h('input', {type: 'search', class: 'nai-input', id: 'nai-find', placeholder: t('n_search'), 'aria-label': t('n_search'), autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: '40'});
      var form = h('form', {class: 'nai-find', role: 'search', 'aria-label': t('n_search')}, input), box = h('div', null, form);   // search.js puts its message after the form
      NaismithSearch.upgrade(form, function (p) {
        if (!form.isConnected) return;   // the answer came after he left
        move = {id: lg.link_id, add: p.name, addTeam: p.team, drop: null};
        x.go('move', {id: lg.link_id, pick: 1});
      });
      return [box];
    }

    // ---- Preview ----
    function open(lg) {
      var id = String((((lg.roster || {}).league) || {}).id || ''), fx = lg.source === 'fantrax';
      return h('a', {class: 'nai-btn nai-wide', target: '_blank', rel: 'noopener noreferrer',
        href: fx ? 'https://www.fantrax.com/' : /^\d{1,30}$/.test(id) ? 'https://sleeper.com/leagues/' + id + '/team' : 'https://sleeper.com/'}, t(fx ? 'n_fx_open' : 'n_open_sleeper'));
    }
    function moveView(lg, pick) {
      if (!move || move.id !== lg.link_id) return x.instead('adds', {id: lg.link_id});   // Forward, or a reload: nothing was kept
      var m = {add: move.add, addTeam: move.addTeam, drop: pick ? null : move.drop, dropTeam: null}, my = x.step();
      var mine = x.matched(lg).filter(function (p) { return m.drop && N.nameKey(p.matched_player) === N.nameKey(m.drop); })[0];
      if (mine) m.dropTeam = mine.team_abbr;
      var box = h('div', {class: 'nai-tool'}, waiting(3));
      x.show(x.head(t('n_preview'), t('n_who_to_add')), box);
      function ask() {
        var body = {add: m.add};
        if (m.drop) body.drop = m.drop;
        Promise.all([x.ask('POST', url(lg, lg.source === 'fantrax' ? '/team-analysis?format=9cat' : '/try-move'), body),
          people([m.add].concat(m.drop ? [m.drop] : pick ? x.matched(lg).map(function (p) { return p.matched_player; }) : []))]).then(function (a) {
          var res = a[0], who = a[1], d = res.data;
          if (my !== x.step()) return;
          if (x.expired(res)) return;
          if (res.status === 404) return gone(lg);
          if (res.status !== 200 || !d) return put(box, [pair(m, null, who)].concat(trouble(lg, res, function () { put(box, [waiting(3)]); ask(); })));
          // no_room: the one he named frees no spot (IR, a taxi squad), so it is somebody else's turn
          if (d.reason === 'needs_drop' || d.reason === 'no_room') return put(box, [pair(Object.assign({}, m, {drop: null}), null, who)].concat(choose(lg, who, m.drop)));
          if (d.reason) return put(box, [pair(m, null, who), why(d, m)]);
          var out = open(lg);
          out.classList.add('nai-btn-primary');
          put(box, [pair(m, d, who)].concat(lg.source === 'fantrax' ? places(d) : points(d, m), out));
        });
      }
      ask();
    }
    // who comes in, who goes out
    function side(word, cls, name, team, r, who) {
      return h('div', {class: 'nai-side'}, face(name, team, who(name)), h('span', {class: 'nai-verb ' + cls}, word), html('div', 'nai-nm', F().nameHtml(name, N.slug(name))),
        tagsOf([status(who(name)), r && num(r.games) ? tag(games(r.games)) : null]));
    }
    function pair(m, d, who) {
      var swap = html('span', 'nai-swap', '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>');   // static markup only
      return h('section', {class: 'nai-card nai-pairs'}, side(t('n_add'), 'up', m.add, m.addTeam, d && d.add, who), m.drop ? swap : null, m.drop ? side(t('n_drop'), 'down', m.drop, m.dropTeam, d && d.drop, who) : null);
    }
    function points(d, m) {
      if (!num(d.before) || !num(d.after)) return [said(t('e_generic'))];
      var a = Math.round(d.before), b = Math.round(d.after), g = b - a, cls = g > 0 ? 'up' : g < 0 ? 'down' : '';
      function others(l) { return (Array.isArray(l) ? l : []).filter(function (n) { return typeof n === 'string' && [m.add, (d.add || {}).player || ''].map(N.nameKey).indexOf(N.nameKey(n)) < 0; }); }
      var start = others(d.starts), sit = others(d.sits);
      var out = [h('section', {class: 'nai-card nai-big'}, h('p', null, week(d)), change(String(a), String(b), cls), h('p', {class: 'nai-verb ' + cls}, signed(g) + ' ' + t('n_fpts')))];
      if (start.length || sit.length) out.push(h('dl', {class: 'nai-rows nai-moves'}, start.length ? h('div', null, h('dt', null, t('n_start')), h('dd', null, start.join(', '))) : null,
        sit.length ? h('div', null, h('dt', null, t('n_bench')), h('dd', null, sit.join(', '))) : null));
      return out;
    }
    function places(d) {
      var v = (d.views || {}).today || {}, o = v.overall || {}, out = [];
      if (num(o.before) && num(o.after)) out.push(h('section', {class: 'nai-card nai-big'}, h('p', null, t('n_overall')), change(nth(o.before), nth(o.after), o.after < o.before ? 'up' : o.after > o.before ? 'down' : '')));
      var rows = (v.categories || []).filter(function (c) { return CAT[c.category] && num(c.place_before) && num(c.place_after); });
      // a category that keeps its place but costs a lot shows its number instead
      if (rows.length) out.push(h.apply(null, ['dl', {class: 'nai-rows nai-moves'}].concat(rows.map(function (c) {
        var same = c.place_before === c.place_after && num(c.before) && num(c.after);
        return h('div', null, h('dt', null, CAT[c.category]), h('dd', null, same ? change(amount(c.category, c.before), amount(c.category, c.after), c.costs ? 'down' : '')
          : change(nth(c.place_before), nth(c.place_after), c.costs || c.place_after > c.place_before ? 'down' : 'up')));
      }))));
      return out.length ? out : [said(t('e_generic'))];
    }
    // A player he searched for: who goes out is his to say (anyone in a spot that frees one)
    function choose(lg, who, not) {
      var team = x.matched(lg).filter(function (p) { return p.slot !== 'il' && !(not && N.nameKey(p.matched_player) === N.nameKey(not)); });
      if (!team.length) return [said(t('e_lineup'))];
      return [section(t('n_pick_drop')), h.apply(null, ['ul', {class: 'nai-rows nai-adds'}].concat(team.map(function (p, i) {
        var b = h('button', {type: 'button', class: 'nai-r', id: 'nai-drop-' + i}, h('span', {class: 'p-row'}, face(p.matched_player, p.team_abbr, who(p.matched_player)),
          h('span', {class: 'p-b'}, nameOf(p.matched_player), tagsOf([status(who(p.matched_player))]))));
        b.addEventListener('click', function () { move = Object.assign({}, move, {drop: p.matched_player}); x.go('move', {id: lg.link_id}); });
        return h('li', null, b);
      })))];
    }

    return {row: row, adds: addsView, move: moveView, forget: function () { kept = {}; move = null; }};
  };
})();
