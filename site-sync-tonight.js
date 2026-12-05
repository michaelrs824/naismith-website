/* League sync (desk D-65): "Your players, tonight" on tonight.html. Loaded only for a browser that holds a tester code
   (see the loader in tonight.html). Does nothing unless the API serves sign-in (GET /me/roster answers 200 or 401). */
(function () {
  'use strict';
  var N = window.NaiSync, F = window.NaismithFeed, W = window.NaismithWatch;
  if (!N || !F || !W) return;
  var h = N.h, t = N.t, C = N.config, TAPI = C.TONIGHT_API;
  var mode = null, acct = null, tonight = null, statusByKey = {}, panel = null, cta = null;

  function json(url) {
    return fetch(url, {cache: 'no-store'}).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; });
  }
  function ensureCss() {
    if (document.getElementById('nai-css')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/site-sync.css'; l.id = 'nai-css';
    document.head.appendChild(l);
  }
  function headerLinks(label) {
    var hdr = document.querySelector('.site-header'); if (!hdr) return;
    [['.hdr-tools', 'nai-hdr-link-m', true], ['.topnav', 'nai-hdr-link-d', false]].forEach(function (x) {
      var host = hdr.querySelector(x[0]), a = hdr.querySelector('.' + x[1]);
      if (!host) return;
      if (!a) { a = h('a', {class: 'nai-hdr-link ' + x[1], href: '/account.html'}); x[2] ? host.insertBefore(a, host.firstChild) : host.appendChild(a); }
      a.textContent = label;
    });
  }

  // ---- what tonight's feed says about a player ----
  function key(n) { return W.key(n); }
  function index() {
    var by = {}, inj = {};
    ((tonight && tonight.games) || []).forEach(function (g) {
      g.teams.forEach(function (tm) { by[tm] = g; });
      g.players.forEach(function (p) { inj[key(p.player)] = p; });
    });
    return {byTeam: by, inj: inj};
  }
  // "PHI · at ATL 7:00 PM ET". g.home (the home team's abbreviation, /public/tonight) says which side he is on: "vs" at
  // home, "at" on the road, as the player pages and the connector write it. A feed with no home leaves the word out.
  function gameText(team, g) {
    if (!g) return team || '';
    var other = g.teams.filter(function (x) { return x !== team; })[0] || '';
    var word = g.home && team ? (g.home === team ? 'vs' : 'at') : '';
    var when = g.state === 'upcoming' && g.start ? N.etTime(g.start) : (g.state === 'final' ? 'Final' : (g.detail || ''));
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
  // {kind: out|doubtful|questionable|probable|none, p: feed row or null}
  function newsOf(name, ix) {
    var p = ix.inj[key(name)];
    if (p) return {kind: p.status === 'QUESTIONABLE' && p.probable ? 'probable' : p.status.toLowerCase(), p: p};
    var s = statusByKey[key(name)];
    if (s && ['out', 'doubtful', 'questionable', 'probable'].indexOf(s.status) >= 0) return {kind: s.status, p: null, s: s};
    return {kind: 'none', p: null};
  }
  function answer(kind) {
    return {out: t('r_ans_out'), doubtful: t('r_ans_doubtful'), questionable: t('r_ans_questionable'),
      probable: t('r_ans_probable'), none: t('r_ans_none')}[kind];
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
    var g = ix.byTeam[team];
    var cls = {out: 'out', doubtful: 'doubtful', questionable: 'questionable', probable: 'ok', none: 'quiet'}[news.kind];
    var r = h('div', {class: 'nai-pl'});
    var star = o.star ? [] : [];
    r.appendChild(h('div', {class: 'nai-pl-top'}, pageLink(entry.name, p || news.s), h('span', {class: 'nai-pl-game'}, g ? gameText(team, g) : team)));
    if (!g && o.noGame) {
      var nx = nextGameWords(statusByKey[key(entry.name)]);   // the status feed's row, whatever his news
      r.appendChild(h('div', {class: 'nai-pl-line'}, nx ? t('s6') + ' · ' + t('n_next_game', {game: nx}) : t('s6')));
    }
    else {
      r.appendChild(h('div', {class: 'nai-pl-st ' + cls}, answer(news.kind)));
      var bits = [];
      var part = (p && p.injury) || (news.s && news.s.injury);
      if (part) bits.push(N.upperFirst(String(part)));
      // out: the Rankings words, "about 2 months (earliest back Dec 26)", when the feed sends them (out_length); else his length
      var dur = p ? F.plainDuration(p.duration) : (news.s ? F.plainDuration(news.s.timeline) : '');
      var len = news.kind === 'out' && ((p && p.out_length) || (news.s && news.s.out_length)) || dur;
      if (len && (news.kind === 'out' || news.kind === 'doubtful')) bits.push(len);
      var upd = (p && p.updated) || (news.s && news.s.status_updated_at);
      if (upd && news.kind !== 'none') bits.push(t('s3', {time: N.etWhen(upd)}));
      if (bits.length) r.appendChild(h('div', {class: 'nai-pl-line'}, bits.join(' · ')));
    }
    if (entry.leagues && entry.leagues.length) r.appendChild(h('div', {class: 'nai-pl-line'}, slotLine(entry.leagues)));
    if (news.kind !== 'none' && news.kind !== 'probable' && g) { var s = sitsLine(entry, news, ix, !!entry.leagues); if (s) r.appendChild(s); }
    return r;
  }

  // a "Show" control that opens a hidden list
  function collapsed(label, rows) {
    var list = h('div', {class: 'nai-stack', hidden: true}), btn = h('button', {type: 'button', class: 'nai-linkbtn', 'aria-expanded': 'false'}, t('s40'));
    rows.forEach(function (r) { list.appendChild(r); });
    btn.addEventListener('click', function () {
      var open = list.hidden; list.hidden = !open; btn.setAttribute('aria-expanded', String(open));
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
      if (g.quiet.length > 3) collapsed(t('s39', {n: g.quiet.length}), g.quiet.map(function (e) { return row(e, ix, {}); })).forEach(function (n) { into.appendChild(n); });
      else g.quiet.forEach(function (e) { into.appendChild(row(e, ix, {})); });
    }
    if (g.none.length) {
      into.appendChild(h('div', {class: 'nai-grp none'}, t('r_not_playing_tonight')));
      var rows = g.none.map(function (e) { return row(e, ix, {noGame: true}); });
      if (g.none.length > 3) collapsed(t('s41', {n: g.none.length}), rows).forEach(function (n) { into.appendChild(n); });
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
  function drawSigned() {
    var ix = index(), entries = accountEntries(), ls = ((acct && acct.leagues) || []).map(function (lg) { return N.leagueName(lg); });
    var sub = [];
    if (ls.length) sub.push(t('s33', {leagues: N.listJoin(ls)}));
    if (acct && acct.updated_at) sub.push(t('s34', {time: N.etWhen(acct.updated_at)}));
    var out = h('div', {class: 'nai-panel'}, h('div', null, h('h2', null, t('r_your_players')), sub.length ? h('p', {class: 'nai-sub'}, sub.join(' · ')) : null));
    if (!ls.length) out.appendChild(h('a', {class: 'nai-btn nai-btn-start', href: '/account.html'}, t('s21')));
    var g = drawGroups(out, entries, ix);
    if (entries.length && !g.move.length && (g.play.length || g.quiet.length)) out.appendChild(h('p', {class: 'nai-empty'}, t('s43')));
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

  function render() {
    var host = document.querySelector('#main .hero'); if (!host) return;
    var box = document.getElementById('nai-tonight');
    if (!box) { box = h('div', {id: 'nai-tonight'}); host.parentNode.insertBefore(box, host.nextSibling); }
    N.clear(box);
    box.appendChild(mode === 'in' ? drawSigned() : drawOut());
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
  function starredStatus() {
    statusByKey = {};
    var seen = {}, names = W.names().concat(mode === 'in' && tonight ? benchNames() : []).filter(function (n) {
      var k = typeof n === 'string' ? key(n) : '';
      if (!k || seen[k]) return false;
      seen[k] = true;
      return n.trim() && n.length <= 60 && n.indexOf(',') < 0;
    }).slice(0, 40);
    if (!names.length) return Promise.resolve();
    return fetch(TAPI + '/public/status', {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({players: names})}).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }).then(function (d) {
      ((d && d.players) || []).forEach(function (p) { statusByKey[key(p.player)] = p; if (p.matched_from) statusByKey[key(p.matched_from)] = p; });
    });
  }
  function refresh() {
    return Promise.all([json(TAPI + '/public/tonight'), mode === 'in' ? N.request('GET', '/me/roster') : null]).then(function (r) {
      if (r[0]) tonight = r[0];
      if (r[1] && r[1].status === 200) acct = r[1].data;
      if (r[1] && r[1].status === 401) { mode = 'out'; headerLinks(t('s1')); }
      return starredStatus();      // after the two above: the bench names depend on them
    }).then(function () { if (tonight) render(); });
  }

  N.request('GET', '/me/roster').then(function (res) {
    if (res.status !== 200 && res.status !== 401) return;   // not served: the page stays exactly as it is
    mode = res.status === 200 ? 'in' : 'out';
    acct = res.status === 200 ? res.data : null;
    ensureCss();
    headerLinks(mode === 'in' ? t('s12') : t('s1'));
    refresh();
    setInterval(refresh, 120000);
    document.addEventListener('watchchange', function () { starredStatus().then(render); });
  });
})();
