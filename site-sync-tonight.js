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
  // "PHI · at ATL 7:00 PM ET". g.home (the home team's abbreviation, /public/tonight) says which side he is on: "vs" at
  // home, "at" on the road, as the player pages and the connector write it. A feed with no home leaves the word out.
  function gameText(team, g) {
    if (!g) return team || '';
    var other = g.teams.filter(function (x) { return x !== team; })[0] || '';
    var word = g.home && team ? (g.home === team ? 'vs' : 'at') : '';
    var when = F.calledOff(g) ? g.detail || 'Postponed' : g.state === 'upcoming' && g.start ? N.etTime(g.start) : (g.state === 'final' ? 'Final' : (g.detail || ''));
    return [team, [word, other].filter(Boolean).join(' ') + (when ? ' ' + when : '')].filter(Boolean).join(' · ');
  }
  // His next game from the status feed's next_game string ("12/06 at HOU, 8:00 PM ET"; "Tonight vs X" when he plays):
  // "Thu at HOU", the player pages' words. '' when there is no date. now: a Date, only for tests.
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function nextGameWords(s, now) {
    var m = s && typeof s.next_game === 'string' && /^(\d\d)\/(\d\d) (vs|at) ([A-Z]{2,4})\b/.exec(s.next_game);
    if (!m) return '';
    var today = N.etDay(now || new Date()), y = +today.slice(0, 4), mo = +m[1], d = +m[2];
    var date = Date.UTC(y, mo - 1, d);
    if (date < Date.parse(today) - 60 * 86400000) date = Date.UTC(y + 1, mo - 1, d);   // December to January
    var dow = new Date(date).getUTCDay();
    return DAYS[dow] + ' ' + m[3] + ' ' + m[4];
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
  function answer(kind) {
    return {out: t('r_ans_out'), doubtful: t('r_ans_doubtful'), questionable: t('r_ans_questionable'),
      probable: t('r_ans_probable'), none: t('r_ans_none'), noreport: t('r_ans_no_report')}[kind];
  }
  function pageLink(name, o) {
    var u = F.pageUrl(o || null, name);
    return u ? h('a', {class: 'nai-pl-name', href: u}, name) : h('span', {class: 'nai-pl-name'}, name);
  }

  // slot phrases: "Starter in Hoops · bench in Work league"
  function slotLine(leagues) {
    var parts = leagues.map(function (l, i) {
      var s = l.slot === 'starter' ? t('s38', {league: l.name}) : l.slot === 'bench' ? N.upperFirst(t('s35_bench', {league: l.name})) :
        l.slot === 'il' ? N.upperFirst(t('n_slot_il', {league: l.name})) : N.upperFirst(t('n_slot_none', {league: l.name}));
      return i ? N.lowerFirst(s) : s;
    });
    return parts.join(' · ');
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
      if (pool.length) out.push({name: pool[0].p.matched_player, league: l.name});
    });
    return out;
  }

  // " (+1.5 FPTS/g)" for a pickup, or nothing when the feed has no number
  function gainPart(pk) {
    return typeof pk.fpts_delta === 'number' && isFinite(pk.fpts_delta) ? ' (' + t('r_gain', {gain: pk.fpts_delta.toFixed(1)}) + ')' : '';
  }
  function sitsLine(entry, news, ix, withBench) {
    var p = news.p;
    if (news.kind === 'out') return h('div', {class: 'nai-pl-sits'}, h('a', {class: 'nai-pl-add', href: F.pageUrl(p, entry.name) || '/rankings'}, t('r_who_to_add')));
    var benches = withBench ? benchFor(entry, ix) : [], pk = p && p.pickups && p.pickups[0];
    if (!benches.length && !pk) return null;
    var el = h('div', {class: 'nai-pl-sits'});
    var add = function (lead) {
      el.appendChild(document.createTextNode(lead + ' '));
      el.appendChild(h('a', {href: F.pageUrl(pk, pk.player) || '/rankings'}, pk.player));
      el.appendChild(document.createTextNode(gainPart(pk) + ' · ' + t('s5')));
    };
    if (benches.length) {
      var b = benches[0];
      el.appendChild(document.createTextNode(t('s36') + ' '));
      el.appendChild(h('a', {href: N.slug(b.name) || '/rankings'}, b.name));
      el.appendChild(document.createTextNode(' ' + (pk ? t('s37', {league: b.league}) : t('n_bench_end', {league: b.league})) + (pk ? ' ' : '')));
      if (pk) { el.appendChild(h('a', {href: F.pageUrl(pk, pk.player) || '/rankings'}, pk.player));
        el.appendChild(document.createTextNode(gainPart(pk) + ' · ' + t('s5'))); }
    } else add(t('s4'));
    return el;
  }

  function row(entry, ix, o) {
    var news = newsOf(entry.name, ix), p = news.p, team = entry.team || (news.s && news.s.team) || '';
    var g = ix.byTeam[team], off = ix.off[team];
    var cls = {out: 'out', doubtful: 'doubtful', questionable: 'questionable', probable: 'ok', none: 'quiet', noreport: 'quiet'}[news.kind];
    var r = h('div', {class: 'nai-pl'});
    var star = o.star ? [] : [];
    r.appendChild(h('div', {class: 'nai-pl-top'}, pageLink(entry.name, p || news.s), h('span', {class: 'nai-pl-game'}, g || off ? gameText(team, g || off) : team)));
    if (!g && o.noGame && !team && news.kind === 'unread') { /* no answer about him: say nothing about a game either */ }
    else if (!g && o.noGame) {
      var nx = nextGameWords(statusByKey[key(entry.name)]);   // the status feed's row, whatever his news
      r.appendChild(h('div', {class: 'nai-pl-line'}, nx ? t('s6') + ' · ' + t('n_next_game', {game: nx}) : t('s6')));
    }
    else {
      if (news.kind !== 'unread') r.appendChild(h('div', {class: 'nai-pl-st ' + cls}, answer(news.kind)));
      var bits = [], hurt = ['out', 'doubtful', 'questionable', 'probable'].indexOf(news.kind) >= 0;
      var part = hurt && ((p && p.injury) || (news.s && news.s.injury));
      if (/^not reported$/i.test(part || '')) part = null;   // the status feed's word for "none given"
      if (part) bits.push(N.upperFirst(String(part)));
      // out: the Rankings words, "about 2 months (earliest back Dec 26)", when the feed sends them (out_length); else his length
      var dur = p ? F.plainDuration(p.duration) : (news.s ? F.plainDuration(news.s.timeline) : '');
      var len = news.kind === 'out' && ((p && p.out_length) || (news.s && news.s.out_length)) || dur;
      if (len && (news.kind === 'out' || news.kind === 'doubtful')) bits.push(len);
      var upd = (p && p.updated) || (news.s && news.s.status_updated_at);
      if (upd && hurt) bits.push(t('s3', {time: N.etWhen(upd)}));
      if (bits.length) r.appendChild(h('div', {class: 'nai-pl-line'}, bits.join(' · ')));
    }
    if (entry.leagues && entry.leagues.length) r.appendChild(h('div', {class: 'nai-pl-line'}, slotLine(entry.leagues)));
    if (['out', 'doubtful', 'questionable'].indexOf(news.kind) >= 0 && g) { var s = sitsLine(entry, news, ix, !!entry.leagues); if (s) r.appendChild(s); }
    return r;
  }

  // a "Show" control that opens a hidden list. id: the 2-minute redraw leaves an open list open, and keeps the focus
  var openLists = {};
  function collapsed(label, rows, id) {
    var list = h('div', {class: 'nai-stack', hidden: !openLists[id]}),
      btn = h('button', {type: 'button', class: 'nai-linkbtn', id: 'nai-show-' + id, 'aria-expanded': String(!!openLists[id])}, t('s40'));
    rows.forEach(function (r) { list.appendChild(r); });
    btn.addEventListener('click', function () {
      var open = list.hidden; list.hidden = !open; btn.setAttribute('aria-expanded', String(open)); openLists[id] = open;
    });
    return [h('div', {class: 'nai-more'}, label, ' ', btn), list];
  }

  // ---- groups ----
  function groups(entries, ix) {
    var g = {move: [], play: [], quiet: [], none: []};
    entries.forEach(function (e) {
      var news = newsOf(e.name, ix), hasGame = !!ix.byTeam[e.team || (news.s && news.s.team)];
      var starts = !e.leagues || e.leagues.some(function (l) { return l.slot === 'starter' || !l.slot; });
      if (!hasGame) g.none.push(e);
      else if (news.kind === 'out' || news.kind === 'doubtful' || news.kind === 'questionable') {
        if (starts) g.move.push(e); else if (news.kind === 'questionable') g.play.push(e); else g.none.push(e);
      } else if (news.kind === 'probable') g.play.push(e);
      else g.quiet.push(e);
    });
    return g;
  }
  function drawGroups(into, entries, ix) {
    var g = groups(entries, ix);
    function add(label, cls, arr, o) { if (arr.length) { into.appendChild(h('div', {class: 'nai-grp ' + cls}, label)); arr.forEach(function (e) { into.appendChild(row(e, ix, o || {})); }); } }
    add(t('r_needs_a_move'), 'move', g.move);
    var playRows = g.play.slice();
    if (playRows.length || g.quiet.length) {
      into.appendChild(h('div', {class: 'nai-grp play'}, t('r_playing_tonight')));
      playRows.forEach(function (e) { into.appendChild(row(e, ix, {})); });
      // Michael 12/6: everyone playing tonight is listed in full (folded, a quiet night looked like an empty league);
      // only "not playing tonight" stays folded
      g.quiet.forEach(function (e) { into.appendChild(row(e, ix, {})); });
    }
    if (g.none.length) {
      into.appendChild(h('div', {class: 'nai-grp none'}, t('r_not_playing_tonight')));
      var rows = g.none.map(function (e) { return row(e, ix, {noGame: true}); });
      if (g.none.length > 3) collapsed(t('s41', {n: g.none.length}), rows, 'none').forEach(function (n) { into.appendChild(n); });
      else rows.forEach(function (r) { into.appendChild(r); });
    }
    return g;
  }

  // ---- panels ----
  function starredEntries() {
    return W.names().map(function (n) { var s = statusByKey[key(n)]; return {name: n, team: (s && s.team) || null, leagues: null}; });
  }
  function accountEntries() {
    var names = {};
    ((acct && acct.leagues) || []).forEach(function (lg) { names[lg.link_id] = {name: N.leagueName(lg), lg: lg}; });
    return ((acct && acct.players) || []).filter(function (p) { return p.matched_player; }).map(function (p) {
      return {name: p.matched_player, team: p.team_abbr, leagues: p.links.filter(function (id) { return names[id]; }).map(function (id) {
        return {name: names[id].name, slot: p.slots[id], lg: names[id].lg};
      })};
    });
  }
  // One team's players (spec 18, a team tab): each with his slot on that team only, so "If he sits" reads that team's bench
  function teamEntries(lg) {
    var name = N.leagueName(lg), seen = {}, out = [];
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
    var g = drawGroups(into, entries, ix), un = unmatchedNames(lgs);
    if (un.length) {
      var label = t(un.length === 1 ? 's18' : 'n_18_plural', {n: un.length});
      if (un.length <= 5) into.appendChild(h('p', {class: 'nai-note'}, label + ' ' + un.join(', ')));
      else collapsed(label, un.map(function (n) { return h('div', {class: 'nai-note'}, n); }), 'names').forEach(function (n) { into.appendChild(n); });
    }
    // "Nothing to do tonight" needs an answer about every player with a game (RS-02)
    var unsure = entries.some(function (e) {   // bench players too: the sentence says "all your players"
      return ix.byTeam[e.team] && ['none', 'probable'].indexOf(newsOf(e.name, ix).kind) < 0;
    });
    if (entries.length && !g.move.length && !unsure && !un.length && (g.play.length || g.quiet.length)) into.appendChild(h('p', {class: 'nai-empty'}, t('s43')));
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
    var sub = h('p', {class: 'nai-sub'});
    function stamp(teams) {
      var at = readAt(teams);
      sub.textContent = [t('s33', {leagues: N.listJoin(ls)}), at ? t('s34', {time: at}) : ''].filter(Boolean).join(' · ');
    }
    stamp(lgs);
    // My leagues is one tap from here: the header's button leads to this list, not to the account page (spec 32 section 7)
    var out = h('div', {class: 'nai-panel'}, h('div', null, h('div', {class: 'nai-yp-head'}, h('h2', {id: 'nai-yp'}, t(HOME ? 'n_your_players' : 'r_your_players')),
      ls.length ? h('a', {class: 'nai-link', href: '/account.html'}, t('s12')) : null), ls.length ? sub : null));
    if (!ls.length) out.appendChild(h('a', {class: 'nai-btn nai-btn-start', href: '/account.html'}, t('s21')));
    // tonight's games didn't load: no row could say who plays, but My leagues stays one tap away
    if (!tonight) { if (ls.length) out.appendChild(h('p', {class: 'nai-msg'}, t('e_players_load'))); return out; }
    if (lgs.length >= 2) drawTabs(out, lgs, ix, stamp);
    else drawList(out, accountEntries(), ix, lgs);
    // starred players: their own section under the tabs, the same on every tab
    var stars = W.names();
    if (stars.length) {
      out.appendChild(h('h2', {class: 'nai-title', style: 'font-size:1.2rem'}, t('s2')));
      starredEntries().forEach(function (e) { out.appendChild(row(e, ix, {noGame: true})); });
      out.appendChild(h('p', {class: 'nai-note'}, t('s42')));
    }
    return out;
  }
  function drawOut() {
    var ix = index(), frag = document.createDocumentFragment();
    if (W.names().length) {
      var p = h('div', {class: 'nai-panel'}, h('div', null, h('h2', null, t('r_your_players')), h('p', {class: 'nai-sub'}, t('s2'))));
      drawGroups(p, starredEntries(), ix);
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
  function wantsMine() { return !HOME && location.hash === '#mine'; }
  var toMine = wantsMine();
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
    if (toMine) { toMine = false; box.scrollIntoView(); }   // the header's button: /tonight.html#mine opens at this list
  }

  // ---- data ----
  // names go in a JSON body (POST /public/status), never in a URL; no credentials
  // Bench players of a league where one of his starters has news tonight: the bench pick reads their form and news.
  function benchNames() {
    var ix = index(), out = [];
    accountEntries().forEach(function (e) {
      var k = newsOf(e.name, ix).kind;
      if (k !== 'doubtful' && k !== 'questionable') return;   // an out starter gets 'who to add', not a bench line
      e.leagues.forEach(function (l) {
        if (l.slot !== 'starter' || !l.lg || !l.lg.roster) return;
        (l.lg.roster.players || []).forEach(function (p) { if (p.slot === 'bench' && p.matched_player && ix.byTeam[p.team_abbr]) out.push(p.matched_player); });
      });
    });
    return out;
  }
  // Players of his teams with a game tonight whom the Tonight feed doesn't name: their own status is asked for (RS-02)
  function unnamedNames() {
    var ix = index(), first = [], last = [];
    accountEntries().forEach(function (e) {
      if (!ix.byTeam[e.team]) return;
      if (!ix.inj[key(e.name)]) first.push(e.name);
      // a bench player the feed does name is asked for too, after the others: benchFor needs his form on the first draw
      else if (e.leagues.some(function (l) { return l.slot === 'bench'; })) last.push(e.name);
    });
    return first.concat(last);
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
    var seen = {}, names = W.names().concat(mode === 'in' && tonight ? unnamedNames().concat(benchNames()) : []).filter(function (n) {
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
    window.addEventListener('hashchange', function () {
      var box = document.getElementById('nai-tonight');
      if (wantsMine() && box && box.firstChild) box.scrollIntoView();
    });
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
