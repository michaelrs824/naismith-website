/* Trade finder, inside a synced league (D-293, spec 34 section 11), for testers: Best trade and up to four more, a trade's
   Preview, and Compare any trade. Loaded by account.html after league-tools.js, whose pieces it draws with (k).
   - Sleeper, a points league whose lineups are set once a week: what a trade does to both teams' best lineups, FPTS a week.
   - Fantrax, nine categories: what it does to both teams' places. Only his own categories are shown.
   GET /me/leagues/{id}/trades finds them; POST there compares one he builds. Nothing is sent to anybody, and the other team is "Them".
   Names travel in the request's body only. The trade on the screen is in memory: a reload of Preview goes back to the list. */
(function () {
  'use strict';
  var N = window.NaiSync, h = N.h, t = N.t, MOST = 5;
  // why there are no trades to list
  var NONE = {lineup_unread: 'e_lineup', schedule_unread: 'e_schedule', roster_over_limit: 'e_over_limit', no_games_left: 'n_c_season'};
  // why one can't be compared, under "Can't compare yet". {player}: from the answer
  var CANT = {no_return_date: 'n_c_no_date', not_enough_games: 'n_c_few', no_team: 'n_c_no_team', no_position: 'n_c_no_pos', not_on_your_roster: 'e_not_on_team',
    not_on_another_team: 'n_c_not_theirs', taxi_spot: 'n_c_taxi', two_teams: 'n_c_two_teams', nobody_to_drop: 'n_c_no_drop', schedule_unread: 'e_schedule',
    no_games_left: 'n_c_season', lineup_unread: 'e_lineup'};

  window.NaiTrades = function (x, k) {
    var num = k.num, shown = null, draft = null;   // the trade Preview shows, {id, o}; the one he builds, {id, give, get}. In memory only
    function cats(lg) { return lg.source === 'fantrax'; }
    function url(lg, view) { return k.url(lg, '/trades' + (cats(lg) ? '?format=9cat' + (view ? '&view=' + view : '') : '')); }
    function names(l) { return (Array.isArray(l) ? l : []).filter(k.named); }
    function strings(l) { return (Array.isArray(l) ? l : []).filter(function (n) { return typeof n === 'string' && n; }); }
    function wide(v) { return Math.round(v).toLocaleString('en-US'); }
    function dec(v) { return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(1); }
    // busy is said in the trade finder's own words, his own questions queued behind each other too
    function trouble(lg, res, again) {
      var code = res.data && res.data.code;
      if (code === 'sync_again') {
        var s = x.button(t('s15'), 'nai-btn-primary');
        s.addEventListener('click', function () { x.go('fantrax', {again: lg.link_id}); });
        return [k.said(t('n_fx_resync')), s];
      }
      if (res.status !== 429) return k.trouble(lg, res, again);
      var b = x.button(t('n_retry'));
      b.addEventListener('click', again);
      return [h('p', {class: 'msgc', role: 'alert'}, t('e_trades_busy')), b];
    }

    // ---- a team before and after ----
    // [before, after, good] of one side, in the numbers a screen shows. A place is better when it's smaller
    function sideOf(lg, s) {
      s = s || {};
      var a = cats(lg) ? s.place_before : s.before_per_week, b = cats(lg) ? s.place_after : s.after_per_week;
      return num(a) && num(b) ? {a: a, b: b, up: cats(lg) ? b < a : b > a, gain: b - a} : null;
    }
    function known(lg, o) { return !!(o && sideOf(lg, o.you) && sideOf(lg, o.them)); }
    // "6th → 3rd", "1,036 → 1,045"; what doesn't change is said once, in grey
    function change(lg, z) {
      var f = cats(lg) ? k.nth : wide, a = f(z.a), b = f(z.b);
      return a === b ? h('span', {class: 'nai-chg nai-same'}, b) : k.change(a, b, z.up ? 'up' : 'down');
    }
    function lines(rows) { return h.apply(null, ['dl', {class: 'nai-rows nai-moves nai-teams'}].concat(rows.map(function (r) { return h('div', null, h('dt', null, r[0]), h('dd', null, r[1])); }))); }
    // what it does to both teams, and in a category league to his own categories
    function result(lg, o) {
      var c = cats(lg), out = [h('div', {class: 'nai-sec-r'}, k.section(t(c ? 'n_overall' : 'n_lineup')), c ? null : h('span', {class: 'nai-unit'}, t('n_fpts_week'))),
        lines([[t(c ? 'n_your_team' : 'n_your_lineup'), change(lg, sideOf(lg, o.you))], [t(c ? 'n_their_team' : 'n_their_lineup'), change(lg, sideOf(lg, o.them))]])];
      var mine = c ? names2(o.you.categories) : [];
      if (mine.length) out.push(k.section(t('n_your_cats')), lines(mine.map(function (r) { return [k.CAT[r.category], change(lg, {a: r.place_before, b: r.place_after, up: r.place_after < r.place_before})]; })));
      return out;
    }
    function names2(l) { return (Array.isArray(l) ? l : []).filter(function (r) { return r && k.CAT[r.category] && num(r.place_before) && num(r.place_after) && r.place_before !== r.place_after; }); }
    function spot(o) { return o.open_spot && o.open_spot.team === 'you' ? names(o.open_spot.players) : []; }   // theirs isn't shown, nor who they'd drop
    function dropTags(o) { return strings(o.you && o.you.drops).map(function (n) { return k.tag(t('n_drop_him', {player: n})); }); }
    function people(o) { return names(o.get).concat(names(o.give), spot(o)).map(function (p) { return p.player; }); }

    // ---- Get and Give, side by side ----
    function half(word, cls, players, who, more) {
      var faces = h('span', {class: 'nai-faces'});
      players.forEach(function (p) { faces.appendChild(k.face(p.player, p.team, who(p.player))); });
      var box = h('div', {class: 'nai-side'}, faces, h('span', {class: 'nai-verb ' + cls}, word));
      players.forEach(function (p) { box.appendChild(h('div', {class: 'nai-nm'}, k.link(p.player), k.tagsOf([k.status(who(p.player) || p)]))); });
      more.forEach(function (n) { if (n) box.appendChild(n); });
      return box;
    }
    function pair(o, who) {
      return h('div', {class: 'nai-pairs'}, half(t('n_get'), 'up', names(o.get), who, spot(o).map(function (p) { return h('div', {class: 'nai-nm nai-spot'}, h('small', null, t('n_open_spot')), h('span', {class: 'p-nm'}, p.player)); })),
        half(t('n_give'), '', names(o.give), who, [k.tagsOf(dropTags(o))]));
    }

    // ---- Trade finder ----
    function listView(lg) {
      var c = cats(lg);
      function good(d) { return (Array.isArray(d.offers) ? d.offers : []).filter(function (o) { return known(lg, o) && names(o.give).length && names(o.get).length; }).slice(0, MOST); }
      k.screen(lg, 'trades', t('n_trade_finder'), [c ? ['n_overall', 'n_i_overall'] : ['n_fpts_week', 'n_i_fpts'], ['n_them', 'n_i_them'], ['n_open_spot', 'n_i_open_spot']], function (d) {
        return [].concat.apply([], good(d).map(people));
      }, function (d, who) {
        var l = good(d), any = h('ul', {class: 'nai-rows nai-adds'}, h('li', null, h('button', {type: 'button', class: 'nai-r nai-any', id: 'nai-any'}, h('span', null, t('n_compare_any')))));
        any.querySelector('button').addEventListener('click', function () { if (!draft || draft.id !== lg.link_id) draft = null; x.go('compare', {id: lg.link_id}); });
        if (d.reason) return [k.said(t(NONE[d.reason] || 'e_league_read')), any];
        // the search ran out of time and found nothing: that isn't "no trade helps"
        if (!l.length) return [k.said(t(d.partial ? 'e_generic' : 'n_no_trade')), any];
        var one = l[0], go = x.button(t('n_preview'), 'nai-btn-primary'), rest = l.slice(1);
        go.id = 'nai-best';
        function open(o) { shown = {id: lg.link_id, at: lg.last_synced_at, o: o}; x.go('trade', {id: lg.link_id}); }
        go.addEventListener('click', function () { open(one); });
        function tile(word, z) { return h('div', null, h('span', null, t(word)), c ? change(lg, z) : h('b', {class: z.up ? 'up' : 'down'}, dec(z.gain)), h('small', null, t(c ? 'n_overall' : 'n_fpts_week'))); }
        var out = [c && num(d.teams) ? k.tagsOf([k.tag(t('n_teams', {n: d.teams}))]) : null, k.section(t('n_best_trade')), h('section', {class: 'nai-card nai-trade'}, pair(one, who),
          h('div', {class: 'nai-two'}, tile(c ? 'n_your_team' : 'n_your_lineup', sideOf(lg, one.you)), tile(c ? 'n_their_team' : 'n_their_lineup', sideOf(lg, one.them))), go)];
        if (rest.length) out.push(h.apply(null, ['ul', {class: 'nai-rows nai-adds nai-trades'}].concat(rest.map(function (o, i) {
          var get = names(o.get), give = names(o.give), z = [sideOf(lg, o.you), sideOf(lg, o.them)], body = h('span', {class: 'p-b'});
          // each man's status under his own name; the last one's shares its line with what he costs
          get.forEach(function (p, i) { body.appendChild(k.nameOf(p.player)); var s = i < get.length - 1 && k.tagsOf([k.status(who(p.player) || p)]); if (s) body.appendChild(s); });
          var end = get[get.length - 1];
          body.appendChild(k.tagsOf([k.status(who(end.player) || end), k.tag(give.length > 1 ? t('n_give_two', {a: give[0].player, b: give[1].player}) : t('n_give_one', {player: give[0].player}))]));
          var b = h('button', {type: 'button', class: 'nai-r', id: 'nai-trade-' + i}, h('span', {class: 'p-row'}, k.face(get[0].player, get[0].team, who(get[0].player)), body,
            h('span', {class: 'nai-both' + (c ? ' nai-places' : '')}, [['n_you', z[0]], ['n_them', z[1]]].map(function (w) {
              return h('span', null, h('small', null, t(w[0])), c ? change(lg, w[1]) : h('b', {class: w[1].up ? 'up' : 'down'}, dec(w[1].gain)));
            }).reduce(function (f, n) { f.appendChild(n); return f; }, document.createDocumentFragment()))));
          b.addEventListener('click', function () { open(o); });
          return h('li', null, b);
        }))));
        return out.concat(any);
      }, trouble);
    }
    function tradeView(lg) {
      if (!shown || shown.id !== lg.link_id || shown.at !== lg.last_synced_at) return x.instead('trades', {id: lg.link_id});   // a reload, or another team since: the list
      var o = shown.o, box = h('div', {class: 'nai-tool'}, k.waiting(3)), my = x.step();
      x.show(x.head(t('n_preview'), t('n_trade_finder')), box);
      k.people(people(o)).then(function (who) {
        if (my !== x.step()) return;
        var out = k.open(lg);
        out.classList.add('nai-btn-primary');
        k.put(box, [h('section', {class: 'nai-card nai-trade'}, pair(o, who))].concat(result(lg, o), out));
      });
    }

    // ---- Compare any trade ----
    // Nothing is worked out until both sides have a player. One question at a time: the server answers his in turn, so the newest
    // trade waits for the answer that is on its way, and only the newest is drawn
    function compareView(lg) {
      if (!draft || draft.id !== lg.link_id) draft = {id: lg.link_id, give: [], get: []};
      var my = x.step(), d = draft, seen = {}, facts = {}, view = null, version = 0, flying = false, drawn = null;   // drawn: the answer on the screen
      var out = h('div', {class: 'nai-out', 'aria-live': 'polite', tabindex: '-1'}), side = {get: h('div', {class: 'nai-pick'}), give: h('div', {class: 'nai-pick'})};
      x.show(x.head(t('n_compare_any'), t('n_trade_finder')), h('div', {class: 'nai-tool nai-compare'}, side.get, side.give, out));
      function live() { return my === x.step(); }
      function who(n) { return seen[N.nameKey(n)] || null; }
      function look(list) { return k.people(list).then(function (f) { list.forEach(function (n) { var s = f(n); if (s) seen[N.nameKey(n)] = s; }); }); }
      function has(n) { return d.give.concat(d.get).some(function (p) { return N.nameKey(p.player) === N.nameKey(n); }); }
      function changed(which) { view = drawn = null; draw('get'); draw('give'); focus(which); ask(); }
      function focus(which) {   // "Add a player", or the last player's x when the side is full
        var b = side[which].querySelector('.nai-plus') || side[which].querySelector('.nai-mine li:last-child .nai-x');
        if (b) b.focus({preventScroll: true});
      }
      function add(which, p) {
        if (!p.player || has(p.player) || d[which].length >= MOST) return draw(which), extras(drawn), focus(which);   // the trade is as it was
        d[which].push(p);
        look([p.player]).then(function () { if (live()) paint(); });
        changed(which);
      }
      function person(which, p, i) {
        var off = h('button', {type: 'button', class: 'nai-x', 'aria-label': t('n_remove', {player: p.player})});
        off.addEventListener('click', function () { d[which].splice(i, 1); changed(which); });
        var li = h('li', {class: 'p-row'}, h('span', {class: 'nai-fc'}), h('span', {class: 'p-b'}, k.nameOf(p.player), h('span', {class: 'tgs'})), off);
        li._p = p;
        return li;
      }
      // his badge and his number, in place: a redraw would take the focus
      function paint() {
        Array.prototype.forEach.call(side.get.parentNode.querySelectorAll('.nai-pick li'), function (li) {
          var p = li._p, s = who(p.player), f = facts[N.nameKey(p.player)] || {}, g = num(f.fpts_per_game) ? f.fpts_per_game : null;
          k.put(li.querySelector('.nai-fc'), [k.face(p.player, p.team || f.team || '', s)]);
          var tags = li.querySelector('.tgs');
          k.put(tags, [k.status(s || (f.status ? f : null)), p.spot ? k.tag(t('n_open_spot')) : null, g === null ? null : k.tag(t('n_fpts_g', {n: g.toFixed(1)}))]);
          tags.hidden = !tags.firstChild;
        });
      }
      function draw(which) {
        var ul = h('ul', {class: 'nai-mine'}), box = side[which], card = h('div', {class: 'nai-card'}, ul, h('div', {class: 'nai-extra'}));
        d[which].forEach(function (p, i) { ul.appendChild(person(which, p, i)); });
        if (!ul.firstChild) card.removeChild(ul);
        if (d[which].length < MOST) {
          var plus = h('button', {type: 'button', class: 'nai-plus', id: 'nai-plus-' + which, 'aria-label': t('n_add_player') + ', ' + t(which === 'get' ? 'n_get' : 'n_give')}, h('span', {'aria-hidden': 'true'}, '+ '), t('n_add_player'));
          plus.addEventListener('click', function () { (which === 'get' ? find : roster)(card, plus); });
          card.appendChild(plus);
        }
        k.put(box, [k.section(t(which === 'get' ? 'n_get' : 'n_give')), card]);
        paint();
      }
      // Who fills his open spot, under Get; whom he would have to drop, under Give. o: the answer, or null while there is none
      function extras(o) {
        drawn = o;
        var l = o ? spot(o) : [], ul = h('ul', null);
        l.forEach(function (p) {
          var li = h('li', {class: 'p-row nai-spot'}, h('span', {class: 'nai-fc'}), h('span', {class: 'p-b'}, k.nameOf(p.player), h('span', {class: 'tgs'})));
          li._p = {player: p.player, team: p.team, spot: true}; facts[N.nameKey(p.player)] = p;
          ul.appendChild(li);
        });
        k.put(side.get.querySelector('.nai-extra'), l.length ? [ul] : []);
        k.put(side.give.querySelector('.nai-extra'), o ? [k.tagsOf(dropTags(o))] : []);
        paint();
      }
      // Get: anybody, by name. The server says when nobody else in the league has him
      function find(card, plus) {
        var boxed = k.finder(function (p) { if (live()) add('get', {player: p.name, team: p.team}); });
        if (!boxed) return;
        card.replaceChild(boxed, plus);
        boxed.querySelector('input').focus();
      }
      // Give: his own team, less who is in the trade
      function roster(card, plus) {
        var team = x.matched(lg).filter(function (p) { return !has(p.matched_player); });
        if (!team.length) { var none = k.said(t('e_lineup')); none.tabIndex = -1; card.replaceChild(none, plus); return none.focus(); }
        var ul = h.apply(null, ['ul', {class: 'nai-team'}].concat(team.map(function (p) {
          var b = h('button', {type: 'button', class: 'nai-r nai-plain'}, h('span', {class: 'p-row'}, h('span', {class: 'nai-fc'}), h('span', {class: 'p-b'}, k.nameOf(p.matched_player), h('span', {class: 'tgs'})))), li = h('li', null, b);
          li._p = {player: p.matched_player, team: p.team_abbr};
          b.addEventListener('click', function () { add('give', {player: p.matched_player, team: p.team_abbr}); });
          return li;
        })));
        card.replaceChild(ul, plus);
        paint();
        ul.querySelector('button').focus();
      }
      function said(line) { return h('section', {class: 'nai-card nai-cant'}, h('h2', null, t('n_cant')), h('p', null, line)); }
      function cant(a) {
        var c = a.cant_compare || a, name = c.player || '';
        if (c.reason === 'role_ends') return said(k.day(c.date) ? t('n_c_role', {day: k.day(c.date), player: name}) : t('n_c_role_open', {player: name}));
        if (c.reason === 'player_unknown') { var p = (d[c.side] || [])[c.at]; return said(p ? t('e_not_matched', {player: p.player}) : t('e_league_read')); }
        return said(CANT[c.reason] ? t(CANT[c.reason], {player: name}) : t('e_league_read'));
      }
      var under = h('div', {class: 'nai-out'});
      function ask(kept) {   // kept: the Today and Healthy switch stays, with new numbers under it
        version++;
        if (!d.give.length || !d.get.length) return k.put(out, []);
        k.put(under, [k.waiting(2)]);
        if (kept !== true || !out.contains(under)) k.put(out, [under]);
        if (!flying) send();
      }
      function again() { ask(true); out.focus({preventScroll: true}); }   // "Try again" goes with its message
      function send() {
        var mine = version, body = {give: d.give.map(function (p) { return p.player; }), get: d.get.map(function (p) { return p.player; })};
        flying = true;
        x.ask('POST', url(lg, view), body).then(function (res) {
          flying = false;
          if (!live() || x.expired(res)) return;
          if (mine !== version) { if (d.give.length && d.get.length) send(); return; }
          if (res.status === 404) return k.gone(lg, 'trades');
          var a = res.data;
          extras(res.status === 200 && a && known(lg, a) ? a : null);   // whatever box he has open: the numbers count them
          if (res.status !== 200 || !a) return k.put(under, trouble(lg, res, again));
          if (a.reason || a.cant_compare) { var held = out.contains(document.activeElement); k.put(out, [cant(a)]); if (held) out.focus({preventScroll: true}); return; }
          if (!known(lg, a)) return k.put(under, [k.said(t('e_generic'))]);
          names(a.get).concat(names(a.give)).forEach(function (p) { facts[N.nameKey(p.player)] = p; });
          paint();
          look(spot(a).map(function (p) { return p.player; })).then(function () { if (live()) paint(); });
          k.put(under, result(lg, a));
          if (!out.querySelector('.nai-seg')) k.put(out, [cats(lg) && a.view ? views(a.view) : null, under]);
        });
      }
      // Today counts an injured player as nothing; Healthy as if everybody played. It opens on the one the server chose
      function views(on) {
        var box = h('div', {class: 'nai-seg', role: 'group'});
        [['today', 'n_today'], ['healthy', 'n_healthy']].forEach(function (z) {
          var b = h('button', {type: 'button', id: 'nai-view-' + z[0], 'aria-pressed': String(z[0] === on)}, t(z[1]));
          b.addEventListener('click', function () {
            if (b.getAttribute('aria-pressed') === 'true') return;
            Array.prototype.forEach.call(box.children, function (n) { n.setAttribute('aria-pressed', String(n === b)); });
            view = z[0]; ask(true);
          });
          box.appendChild(b);
        });
        return box;
      }
      draw('get'); draw('give');
      look(x.matched(lg).map(function (p) { return p.matched_player; }).concat(d.get.map(function (p) { return p.player; }))).then(function () { if (live()) paint(); });
      ask();
    }

    return {list: listView, trade: tradeView, compare: compareView, forget: function () { shown = draft = null; }};
  };
})();
