/* League sync (desk D-65): "Your players, tonight" on tonight.html, and on the home page once a league is linked (spec 32:
   the same rows in the same order; site-sync-entry.js loads it there). Loaded only for a browser that holds a tester code
   (the gate is in nav.js). Does nothing unless the API serves sign-in (GET /me/roster answers 200 or 401). */
(function () {
  'use strict';
  var N = window.NaiSync, F = window.NaismithFeed, W = window.NaismithWatch;
  if (!N || !F || !W) return;
  var h = N.h, t = N.t, C = N.config, TAPI = C.TONIGHT_API;
  var HOME = /^\/(index\.html)?$/.test(location.pathname);
  var mode = null, acct = null, tonight = null, statusByKey = {}, panel = null, cta = null;

  function json(url) {
    return fetch(url, {cache: 'no-store'}).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; });
  }
  // ---- what tonight's feed says about a player ----
  function key(n) { return W.key(n); }
  function index() {
    var by = {}, inj = {}, off = {};
    ((tonight && tonight.games) || []).forEach(function (g) {
      var gone = F.calledOff(g);   // postponed: nobody in it plays tonight, starts for anyone or is "expected to play" (LT-12)
      g.teams.forEach(function (tm) { if (gone) off[tm] = g; else by[tm] = g; });
      g.players.forEach(function (p) { inj[key(p.player)] = p; });
    });
    return {byTeam: by, inj: inj, off: off};
  }
  // Tonight's game on his tag: "vs DET, 8:00 PM ET", "at ATL, Final", or "Postponed" (SW-34's redraw; the app's words).
  // g.home (the home team's abbreviation, /public/tonight) says which side he is on; a feed with no home leaves the word out.
  function gameText(team, g) {
    if (F.calledOff(g)) return g.detail || 'Postponed';
    var other = g.teams.filter(function (x) { return x !== team; })[0] || '';
    var word = g.home && team ? (g.home === team ? 'vs' : 'at') : '';
    var when = g.state === 'upcoming' && g.start ? N.etTime(g.start) : g.state === 'final' ? 'Final' : g.detail || '';
    return [[word, other].filter(Boolean).join(' '), when].filter(Boolean).join(', ');
  }
  // His next game on another day, the status feed's own short words ("Tue at SAC"). '' when it names none, or names tonight
  function nextGameWords(s) {
    var g = s && typeof s.next_game_short === 'string' ? s.next_game_short : '';
    return /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (vs|at) [A-Z]{2,4}$/.test(g) ? g : '';
  }
  // {kind: out|doubtful|questionable|probable|none|noreport|unread, p: feed row or null}. The Tonight feed leaves out
  // injured players under 12 FPTS/g, so "not in the feed" is not "no injury reported" (RS-02): that takes his own row from
  // the status feed. noreport: his last ruling was for a finished game. unread: no answer about him, so no word is shown.
  function newsOf(name, ix) {
    var p = ix.inj[key(name)];
    if (p) return {kind: p.status === 'QUESTIONABLE' && p.probable ? 'probable' : p.status.toLowerCase(), p: p};
    var s = statusByKey[key(name)];
    if (s && ['out', 'doubtful', 'questionable', 'probable'].indexOf(s.status) >= 0) return {kind: s.status, p: null, s: s};
    if (!s) return {kind: 'unread', p: null};
    return {kind: s.stale ? 'noreport' : 'none', p: null, s: s};
  }
  // His slot, a tag a team: "Starter" where the list is one team's, "Starter in Hoops", "bench in Work league" on All teams
  function slotTags(leagues, one) {
    var bare = {starter: 'n_starter', bench: 'n_bench', il: 'n_on_il'};
    if (one) return leagues.map(function (l) { return bare[l.slot] ? t(bare[l.slot]) : ''; });
    return leagues.map(function (l) {
      return N.upperFirst(l.slot === 'starter' ? t('s38', {league: l.name}) : l.slot === 'bench' ? t('s35_bench', {league: l.name}) :
        l.slot === 'il' ? t('n_slot_il', {league: l.name}) : t('n_slot_none', {league: l.name}));
    });
  }
  // Positions as a set of the five: "PG,SG" -> PG, SG; "G" -> PG, SG; "F" -> SF, PF; "G/F", "FC" and so on. UTIL and
  // anything else adds nothing. null when none are known (a pasted team may not say).
  function posSet(pos) {
    var set = {}, any = false;
    String(pos || '').toUpperCase().split(/[\s,\/-]+/).forEach(function (x) {
      var add = x === 'G' ? ['PG', 'SG'] : x === 'F' ? ['SF', 'PF'] : x === 'GF' ? ['PG', 'SG', 'SF', 'PF'] : x === 'FC' ? ['SF', 'PF', 'C'] :
        ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(x) >= 0 ? [x] : [];
      add.forEach(function (a) { set[a] = true; any = true; });
    });
    return any ? set : null;
  }
  function fits(a, b) {
    var x = posSet(a), y = posSet(b);
    if (!x || !y) return true;      // positions not known: no reason to rule him out
    return Object.keys(x).some(function (k) { return y[k]; });
  }
  function formOf(name) {
    var s = statusByKey[key(name)];
    return s && typeof s.form_fpts === 'number' && isFinite(s.form_fpts) ? s.form_fpts : null;
  }
  // The bench player to start instead, from the same league: on a team with a game tonight that is not over, no news
  // ruling him out, and the best current form (the status feed's form_fpts: his current per-game fantasy points).
  // Among those, one whose positions overlap the player who sits (Sleeper gives positions; the lineup slot itself is
  // not kept, so this is his positions, not the exact slot); none overlapping: the best form of all. Roster order breaks ties.
  function benchFor(entry, ix) {
    var out = [];
    entry.leagues.forEach(function (l) {
      if (l.slot !== 'starter' || !l.lg || !l.lg.roster) return;
      var players = l.lg.roster.players || [], me = players.filter(function (p) { return p.matched_player === entry.name; })[0];
      var cands = players.filter(function (p) {
        if (p.slot !== 'bench' || !p.matched_player || !ix.byTeam[p.team_abbr] || ix.byTeam[p.team_abbr].state !== 'upcoming') return false;   // tipped or final: lineups are locked
        var n = newsOf(p.matched_player, ix).kind;
        return n === 'none' || n === 'probable';
      }).map(function (p, i) { return {p: p, i: i, f: formOf(p.matched_player), fit: fits(me && me.position, p.position)}; });
      var pool = cands.filter(function (c) { return c.fit; });
      if (!pool.length) pool = cands;
      pool.sort(function (a, b) { return (b.f == null ? -1 : b.f) - (a.f == null ? -1 : a.f) || a.i - b.i; });
      if (pool.length) out.push({name: pool[0].p.matched_player, team: pool[0].p.team_abbr, league: l.name});
    });
    return out;
  }

  // Nobody is told to add a player he has: the pickup is on every one of these teams already
  function hasHim(entry, name) {
    var ls = entry.leagues || [], k = key(name);
    return !!ls.length && ls.every(function (l) { return ((l.lg && l.lg.roster && l.lg.roster.players) || []).some(function (p) { return p.matched_player && key(p.matched_player) === k; }); });
  }
  // Who takes his place: his own bench first when he may still play, then the pickup, each in its panel. The pickup is the
  // Tonight feed's first that he doesn't have, else the status feed's (his team may not play tonight), its number the one for this absence.
  // None: a row to his page, where the whole list is.
  function instead(entry, news, ix, g) {
    var p = news.p, s = news.s || statusByKey[key(entry.name)] || {}, out = news.kind === 'out' && !N.noRuling(p || s), html = '';
    var pk = ((p && p.pickups) || []).concat(s.best_pickup || []).filter(function (x) { return x && x.player && !hasHim(entry, x.player); })[0];
    if (!out && g && entry.leagues) {
      var b = benchFor(entry, ix)[0];
      if (b) {
        var bs = statusByKey[key(b.name)] || {};
        html += F.pickPanel({player: b.name, team: b.team, nba_id: bs.nba_id, status_detail: t('n_bench_end', {league: b.league})}, t('s36'), true, F.pageUrl(bs.url ? bs : null, b.name)).replace('tg gtd', 'tg');
      }
    }
    if (pk) {
      if (pk.owned === undefined) pk = Object.assign({}, pk, {owned: pk.rostered_pct_espn});
      var watch = out && pk.verb === 'Watch';
      html += F.pickPanel(F.forAbsence(pk, p && p.since), out ? t(watch ? 'n_watch' : 'n_add') : t('n_if_out'), !watch);
    } else if (!html) {
      var u = F.pageUrl(p || (s.url ? s : null), entry.name);
      if (u) html = '<a class="nai-instead" href="' + F.esc(u) + '">' + F.esc(t('r_who_to_add')) + '</a>';
    }
    return html;
  }

  var HURT = ['out', 'doubtful', 'questionable'];
  function injured(kind) { return HURT.indexOf(kind) >= 0; }
  // One player: his face, his name, then as tags his status and injury on its color, his game, his slot (under the name: at
  // its right, the game broke most names in two on a phone). Injured: then who takes his place. All of it goes through feed.js's own escaping.
  // o.one: the list is one team's
  function row(entry, ix, o) {
    var news = newsOf(entry.name, ix), p = news.p, s = statusByKey[key(entry.name)] || null, team = entry.team || (s && s.team) || (p && p.team) || '';
    var g = ix.byTeam[team], off = ix.off[team], id = (p && p.nba_id) || (s && s.nba_id), hurt = injured(news.kind);
    var game = F.tag(g || off ? gameText(team, g || off) : nextGameWords(s));
    return h('li', {class: 'plr'}, box('p-row', F.face(id, entry.name, team) +
      '<div class="p-b">' + F.nameHtml(entry.name, F.pageUrl(p || (s && s.url ? s : null), entry.name)) +
      F.tags([N.statusTag(p || s), game].concat(slotTags(entry.leagues || [], o.one).map(function (x) { return F.tag(x); }))) + '</div>'), hurt && !off ? box('', instead(entry, news, ix, g)) : null);
  }
  function box(cls, html) { var d = h('div', cls ? {class: cls} : null); d.innerHTML = html; return d; }   // html: only what feed.js's pieces return

  // A list that opens with a tap. id: the 2-minute redraw leaves an open list open, and keeps the focus
  var openLists = {};
  function fold(label, inside, id) {
    var d = h('details', {open: !!openLists[id]}, h('summary', {id: 'nai-show-' + id}, h('span', null, label)), inside);
    d.addEventListener('toggle', function () { if (d.isConnected) openLists[id] = d.open; });
    return h('div', {class: 'folds40'}, d);
  }

  // ---- groups: Injured (his team plays tonight or not), Playing tonight, Not playing tonight (D-348) ----
  function groups(entries, ix) {
    var g = {hurt: [], play: [], none: []};
    entries.forEach(function (e, i) {
      var news = newsOf(e.name, ix), s = statusByKey[key(e.name)];
      if (injured(news.kind)) g.hurt.push({e: e, i: i, day: news.p && news.p.since ? N.etDay(news.p.since) : '', old: !!s && s.is_new === false});
      else (ix.byTeam[e.team || (s && s.team) || (news.p && news.p.team)] ? g.play : g.none).push(e);
    });
    // newest injury first, by the day the absence began; a day that isn't known comes last, one the server calls new before the rest
    g.hurt = g.hurt.sort(function (a, b) { return (b.day > a.day) - (b.day < a.day) || a.old - b.old || a.i - b.i; }).map(function (x) { return x.e; });
    return g;
  }
  function list(entries, ix, o) { return h.apply(null, ['ul', {class: 'rows40'}].concat(entries.map(function (e) { return row(e, ix, o); }))); }
  // calm: what stands above Playing tonight when nobody is injured
  function drawGroups(into, entries, ix, o, calm) {
    var g = groups(entries, ix);
    function part(label, cls, arr) { if (arr.length) { into.appendChild(h('h3', {class: 'nai-grp ' + cls}, label)); into.appendChild(list(arr, ix, o)); } }
    part(t('n_injured'), 'hurt', g.hurt);
    if (calm && !g.hurt.length && g.play.length) into.appendChild(h('p', {class: 'msgc'}, calm));
    // Michael 12/6: everyone playing tonight is listed in full (folded, a quiet night looked like an empty league)
    part(t('r_playing_tonight'), 'play', g.play);
    // not playing: folded on the home page whatever the count (Latest alerts comes after it), on Tonight from four on
    if (g.none.length && (HOME || g.none.length > 3)) into.appendChild(fold(t('r_not_playing_tonight') + ' (' + g.none.length + ')', list(g.none, ix, o), 'none'));
    else part(t('r_not_playing_tonight'), '', g.none);
    return g;
  }

  // ---- panels ----
  function starredEntries() {
    return W.names().map(function (n) { var s = statusByKey[key(n)]; return {name: n, team: (s && s.team) || null, leagues: null}; });
  }
  // What a player's tags call a team: its tab's own name, so "Starter in Paint Patrol" is the tab Paint Patrol (product,
  // 12/29). One team, no tabs: its league's name, the one shown above the list
  function ownName(lg) {
    var ls = (acct && acct.leagues) || [], i = ls.indexOf(lg);
    return ls.length > 1 && i >= 0 ? tabLabels(ls)[i] : N.leagueName(lg);
  }
  function accountEntries() {
    var names = {};
    ((acct && acct.leagues) || []).forEach(function (lg) { names[lg.link_id] = {name: ownName(lg), lg: lg}; });
    return ((acct && acct.players) || []).filter(function (p) { return p.matched_player; }).map(function (p) {
      return {name: p.matched_player, team: p.team_abbr, leagues: p.links.filter(function (id) { return names[id]; }).map(function (id) {
        return {name: names[id].name, slot: p.slots[id], lg: names[id].lg};
      })};
    });
  }
  // One team's players (spec 18, a team tab): each with his slot on that team only, so "If he sits" reads that team's bench
  function teamEntries(lg) {
    var name = ownName(lg), seen = {}, out = [];
    ((lg.roster && lg.roster.players) || []).forEach(function (p) {
      if (!p || typeof p.matched_player !== 'string' || !p.matched_player || seen[p.matched_player]) return;
      seen[p.matched_player] = true;
      out.push({name: p.matched_player, team: p.team_abbr, leagues: [{name: name, slot: p.slot, lg: lg}]});
    });
    return out;
  }
  // Tab names: the team's name (a pasted team has none: its league name); "Team · League" when two teams share a name
  function tabLabels(ls) {
    var base = ls.map(function (lg) { var r = lg.roster || {}; return (r.team && r.team.name) || lg.team_name || N.leagueName(lg); });
    var low = function (x) { return String(x).toLowerCase(); };
    var named = base.map(function (b, i) {
      var dup = base.some(function (x, j) { return j !== i && low(x) === low(b); });
      return dup && b !== N.leagueName(ls[i]) ? b + ' · ' + N.leagueName(ls[i]) : b;
    });
    // still the same (same team and league names, or two pasted teams of one name): " 2", " 3" after the first
    var count = {};
    return named.map(function (b) { var k = low(b); count[k] = (count[k] || 0) + 1; return count[k] > 1 ? b + ' ' + count[k] : b; });
  }
  // Names on these teams that we couldn't match, once each. We know nothing about them (LT-14).
  function unmatchedNames(lgs) {
    var seen = {}, out = [];
    lgs.forEach(function (lg) {
      ((lg.roster && lg.roster.unmatched) || []).forEach(function (x) {
        var n = x && typeof x.name === 'string' ? x.name.trim() : '', k = n.toLowerCase();
        if (n && !seen[k]) { seen[k] = true; out.push(n); }
      });
    });
    return out;
  }
  // When these teams were last read: one team's own time; for several, the oldest (LT-13)
  function readAt(lgs) {
    var at = lgs.map(function (lg) { return Date.parse(lg.last_synced_at); }).filter(function (x) { return !isNaN(x); });
    return at.length ? N.etWhen(new Date(Math.min.apply(null, at)).toISOString()) : '';
  }
  // lgs: the teams these entries come from
  function drawList(into, entries, ix, lgs) {
    lgs.forEach(function (lg) {   // with several teams, which one
      if (lg.status === 'error' && lg.source === 'sleeper') into.appendChild(h('p', {class: 'nai-msg'}, (lgs.length > 1 ? N.leagueName(lg) + ': ' : '') + t('e_link_error')));
    });
    // "Nothing to do tonight" needs an answer about every player with a game (RS-02), bench players too, and nobody injured,
    // tonight's game or not (D-338), of the players he starred here either
    var un = unmatchedNames(lgs), unsure = entries.some(function (e) { return ix.byTeam[e.team] && ['none', 'probable'].indexOf(newsOf(e.name, ix).kind) < 0; });
    drawGroups(into, entries, ix, {one: lgs.length === 1}, un.length || unsure || W.names().some(function (n) { return injured(newsOf(n, ix).kind); }) ? '' : t('s43'));
    if (un.length) {
      var label = t(un.length === 1 ? 's18' : 'n_18_plural', {n: un.length});
      if (un.length <= 5) into.appendChild(h('p', {class: 'msgc'}, label + ' ' + un.join(', ')));
      else into.appendChild(fold(label, h('p', {class: 'nai-names'}, un.join(', ')), 'names'));
    }
  }
  // 2 or more teams: All teams (today's merged list) and one tab per team; the last tab used on this browser opens
  // (naismith.tonightTab; All teams when that team is gone). Tabs: buttons, aria-selected, arrows / Home / End.
  // onPick(teams): the teams now shown
  function drawTabs(out, ls, ix, onPick) {
    var labels = tabLabels(ls), items = [{id: 'all', label: t('n_all_teams'), lg: null}].concat(ls.map(function (lg, i) {
      return {id: lg.link_id, label: labels[i], lg: lg};
    }));
    var want = N.getTab(), cur = 0;
    items.forEach(function (it, i) { if (it.id === want) cur = i; });
    var list = h('div', {class: 'nai-tabs', role: 'tablist', 'aria-labelledby': 'nai-yp'}), pane = h('div', {class: 'nai-tabpanel', role: 'tabpanel', id: 'nai-tabpanel', tabindex: '0'});
    var btns = items.map(function (it, i) {
      var b = h('button', {type: 'button', class: 'nai-tab', role: 'tab', id: 'nai-tab-' + i, 'aria-controls': 'nai-tabpanel'}, it.label);
      b.addEventListener('click', function () { select(i, true); });
      list.appendChild(b);
      return b;
    });
    function select(i, byUser) {
      cur = i;
      btns.forEach(function (b, j) { b.setAttribute('aria-selected', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
      pane.setAttribute('aria-labelledby', 'nai-tab-' + i);
      N.clear(pane);
      drawList(pane, items[i].lg ? teamEntries(items[i].lg) : accountEntries(), ix, items[i].lg ? [items[i].lg] : ls);
      onPick(items[i].lg ? [items[i].lg] : ls);
      if (byUser) { N.setTab(items[i].id); btns[i].focus(); }
    }
    list.addEventListener('keydown', function (e) {
      var k = e.key, n = btns.length, to = k === 'ArrowRight' ? (cur + 1) % n : k === 'ArrowLeft' ? (cur - 1 + n) % n :
        k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
      if (to < 0) return;
      e.preventDefault(); select(to, true);
    });
    out.appendChild(list); out.appendChild(pane);
    select(cur, false);
    if (cur && window.requestAnimationFrame) requestAnimationFrame(function () { list.scrollLeft = Math.max(0, btns[cur].offsetLeft - 16); });   // the open tab in view
  }
  function drawSigned() {
    var ix = index(), lgs = (acct && acct.leagues) || [], ls = lgs.map(function (lg) { return N.leagueName(lg); });
    var sub = h('p', {class: 'tgs'});
    function stamp(teams) {   // the league by name where one team is shown (the tabs carry the teams' names), and when it was read
      var at = readAt(teams);
      sub.innerHTML = F.tag(teams.length === 1 ? N.leagueName(teams[0]) : '') + F.tag(at ? t('s34', {time: at}) : '');
    }
    stamp(lgs);
    var out = h('div', {class: 'nai-panel'}, h('div', null, h('div', {class: 'nai-yp-head'}, h('h2', {id: 'nai-yp'}, t(HOME ? 'n_your_players' : 'r_your_players')),
      ls.length ? h('a', {class: 'nai-link', href: '/account.html'}, t('s12')) : null), ls.length ? sub : null));
    if (!ls.length) out.appendChild(h('a', {class: 'nai-btn nai-btn-start', href: '/account.html'}, t('r_sync_a_league')));
    // tonight's games didn't load: no row could say who plays, but My leagues stays one tap away
    if (!tonight) { if (ls.length) out.appendChild(h('p', {class: 'nai-msg'}, t('e_players_load'))); return out; }
    if (lgs.length >= 2) drawTabs(out, lgs, ix, stamp);
    else drawList(out, accountEntries(), ix, lgs);
    // starred players: their own section under the tabs, the same on every tab
    var stars = W.names();
    if (stars.length) {
      out.appendChild(h('h3', {class: 'nai-grp'}, t('s2')));
      out.appendChild(list(starredEntries(), ix, {}));
      out.appendChild(h('p', {class: 'nai-note'}, t('s42')));
    }
    return out;
  }
  function drawOut() {
    var ix = index(), frag = document.createDocumentFragment();
    if (W.names().length) {
      var p = h('div', {class: 'nai-panel'}, h('div', null, h('h2', null, t('r_your_players')), box('tgs', F.tag(t('s2')))));
      drawGroups(p, starredEntries(), ix, {});
      p.appendChild(h('p', {class: 'nai-note'}, t('r_star_line')));
      frag.appendChild(p);
    }
    frag.appendChild(h('div', {class: 'nai-panel nai-sync-cta'}, h('h2', null, t('r_sync_a_league')), h('p', null, t('s7')),
      h('a', {class: 'nai-btn nai-btn-primary nai-btn-start', href: '/account.html'}, t('s1'))));
    return frag;
  }

  // The home page's own Your players: its heading goes while the teams are shown, its list too when they carry the stars
  function homeList(on) {
    if (!HOME) return;
    document.documentElement.classList.toggle('nai-home', on);
    document.documentElement.classList.toggle('nai-home-all', on && !!tonight);
  }
  function wipe() { var box = document.getElementById('nai-tonight'); if (box) N.clear(box); homeList(false); }
  function render() {
    var host = document.querySelector('#main .hero'); if (!host) return;
    var box = document.getElementById('nai-tonight');
    if (!box) { box = h('div', {id: 'nai-tonight'}); host.parentNode.insertBefore(box, host.nextSibling); }
    // the home page keeps its own Your players and the Sync a league card (site-sync-entry.js) for everyone without a linked league
    var mine = !HOME || (mode === 'in' && acct && (acct.leagues || []).length);
    homeList(!!mine);
    if (!mine) return N.clear(box);
    var a = document.activeElement, onTab = a && box.contains(a) && a.getAttribute('role') === 'tab',
      onShow = a && box.contains(a) && /^nai-show-/.test(a.id) ? a.id : '';
    N.clear(box);
    if (mode === 'in' && !acct) return;   // just back from the Back button and his teams aren't read yet: nothing, not an empty account
    box.appendChild(mode === 'in' ? drawSigned() : drawOut());
    if (onTab) { var sel = box.querySelector('[role="tab"][aria-selected="true"]'); if (sel) sel.focus(); }   // the 2-minute redraw keeps the focus
    if (onShow) { var sh = document.getElementById(onShow); if (sh) sh.focus(); }
  }

  // ---- data ----
  // names go in a JSON body (POST /public/status), never in a URL; no credentials
  // Everyone on his teams: those with a game first, then the others, whose injury and next game only the status feed has
  // (SW-34: a player who was out read only "No game tonight"). A player the Tonight feed names is asked for too: benchFor
  // needs his form, his row his photo's number.
  function teamNames() {
    var ix = index(), first = [], then = [], last = [];
    accountEntries().forEach(function (e) { (!ix.byTeam[e.team] ? last : ix.inj[key(e.name)] ? then : first).push(e.name); });
    return first.concat(then, last);
  }
  var PER_CALL = 30, MAX_CALLS = 5;   // the feed reads 30 names a call; anyone past the last call shows no word
  var CALL_MS = 8000, statusSeq = 0;  // a call that hangs counts as no answer; an older round never overwrites a newer one
  function within(promise, stop) {
    return new Promise(function (done) {
      var timer = setTimeout(function () { if (stop) stop.abort(); done(null); }, CALL_MS);
      promise.then(function (d) { clearTimeout(timer); done(d); }, function () { clearTimeout(timer); done(null); });
    });
  }
  function starredStatus() {
    var my = ++statusSeq;
    var seen = {}, names = W.names().concat(mode === 'in' && tonight ? teamNames() : []).filter(function (n) {
      var k = typeof n === 'string' ? key(n) : '';
      if (!k || seen[k]) return false;
      seen[k] = true;
      return n.trim() && n.length <= 60 && n.indexOf(',') < 0;
    });
    var calls = [];
    for (var i = 0; i < names.length && calls.length < MAX_CALLS; i += PER_CALL) calls.push(names.slice(i, i + PER_CALL));
    return Promise.all(calls.map(function (some) {
      var stop = window.AbortController ? new AbortController() : null;
      return within(fetch(TAPI + '/public/status', {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({players: some}), signal: stop ? stop.signal : undefined}).then(function (r) { return r.ok ? r.json() : null; }), stop);
    })).then(function (all) {
      if (my !== statusSeq) return;
      var fresh = {};
      all.forEach(function (d) {
        ((d && d.players) || []).forEach(function (p) { fresh[key(p.player)] = p; if (p.matched_from) fresh[key(p.matched_from)] = p; });
      });
      statusByKey = fresh;
    });
  }
  // the header's button and, on the home page, the Sync a league card follow what this script learns
  function tell() {
    N.header(mode);
    if (HOME) document.dispatchEvent(new CustomEvent('nairoster', {detail: {state: mode, leagues: ((acct && acct.leagues) || []).length}}));
  }
  var seq = 0;
  function refresh() {
    var my = ++seq;
    return Promise.all([json(TAPI + '/public/tonight'), mode === 'in' ? N.request('GET', '/me/roster') : null]).then(function (r) {
      if (my !== seq) return null;      // a newer refresh is on its way: this answer may be older than the page
      if (r[0]) tonight = r[0];
      if (r[1] && r[1].status === 200) { acct = r[1].data; tell(); }
      if (r[1] && r[1].status === 401) { mode = 'out'; acct = null; wipe(); tell(); }   // the session ended: his teams go now, whatever else loads
      return starredStatus().then(function () { return true; });   // after the two above: the bench names depend on them
    }).then(function (ok) { if (ok && my === seq && (tonight || mode === 'in')) render(); });
  }
  // A league linked or unlinked on the account page (spec 18): that change shows here without a reload. Another tab
  // sets naismith.rosterAt (its storage event reaches this one); going Back restores this page from the back-forward
  // cache (pageshow, persisted). Both fetch /me/roster again (cache no-store) at once.
  var wakes = 0;
  function wake() {
    var my = ++wakes;
    if (mode === 'in') return refresh();
    if (mode !== 'out') return;
    N.request('GET', '/me/roster').then(function (res) {
      if (my !== wakes) return;      // somebody signed in or out since
      if (res.status === 200 && res.data) { mode = 'in'; acct = res.data; tell(); }
      refresh();
    });
  }

  // No answer after a moment: Sign in, and the button follows the answer when it comes
  var slow = HOME ? 0 : setTimeout(function () { if (!mode) N.css(function () { if (!mode) N.header('out'); }); }, 1200);
  N.me().then(function (res) {
    clearTimeout(slow);
    if (res.status !== 200 && res.status !== 401) return;   // not served: the page stays as it is
    mode = res.status === 200 ? 'in' : 'out';
    acct = res.status === 200 ? res.data : null;
    N.css(function () { N.header(mode); });
    refresh();
    setInterval(refresh, 120000);
    window.addEventListener('storage', function (e) {
      if (e.key !== N.CHANGED_KEY) return;
      if (N.isWho(e)) forget();   // another tab signed in or out
      wake();
    });
    // LT-03: the page the browser keeps for Back holds nobody's players; they are read again when it comes back
    function forget() {
      acct = null; statusByKey = {}; openLists = {}; seq++; statusSeq++; wakes++;   // an answer still on its way is dropped too
      wipe();
    }
    window.addEventListener('pagehide', function (e) { if (e.persisted) forget(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) wake(); });
    document.addEventListener('watchchange', function () { starredStatus().then(render); });
  });
})();
