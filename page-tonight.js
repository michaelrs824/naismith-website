(function () {
  var API = 'https://naismith-api-production.up.railway.app';
  var F = window.NaismithFeed, W = window.NaismithWatch, esc = F.esc, data = null, view = 'all';
  try { view = localStorage.getItem('tonightView') || 'all'; } catch (e) {}
  if (view !== 'mine' || !W.names().length) view = 'all';   // "Games with news" is gone (spec 38)

  // "2:00 PM" never splits across lines (website QA DP-11). Times are the visitor's own clock;
  // the status line adds the zone ("first tip 4:00 PM PST").
  // A tip that falls on another day on the visitor's clock than tonight's US Eastern game date gets the
  // weekday: "Sat 12:00 AM GMT" for a 7 PM ET Friday game seen in London (C-13).
  var slateDay = '';
  function ymd(d, tz) {
    var o = {year: 'numeric', month: '2-digit', day: '2-digit'};
    if (tz) o.timeZone = tz;
    return d.toLocaleDateString('en-CA', o);
  }
  function time(iso, zone, day) {   // day: the slate's game date (tonight's when left out); 'any': always with the weekday
    if (!iso) return '';
    var d = new Date(iso), o = {hour: 'numeric', minute: '2-digit'};
    if (zone) o.timeZoneName = 'short';
    var t = d.toLocaleTimeString([], o);
    day = day || slateDay;
    if (day && ymd(d) !== day) t = d.toLocaleDateString([], {weekday: 'short'}) + ' ' + t;
    return t.replace(/ /g, '\u00a0');
  }
  // his page: the feed's "url" (null: no page, so no link), else the slug rule (feed.js pageUrl)
  function link(o) { return F.pageUrl(o, o.player); }
  // Nobody has ruled on him for this game (the next day's list; the connector's word for it, or the alerts feed's)
  function noRuling(p) { return p.no_ruling_yet === true || p.next_game_status === 'not yet reported'; }
  // His status on its color. Nobody has ruled on him for this game: that, never "Out" for a day nobody named
  function status(p) {
    var q = noRuling(p), w = q ? 'No ruling yet' : p.status === 'OUT' ? 'Out' : p.status === 'DOUBTFUL' ? 'Doubtful' : p.probable ? 'Probable' : 'Questionable';
    var cls = q ? 'quiet' : {Out: 'out', Doubtful: 'dbt', Questionable: 'gtd', Probable: 'ok'}[w];
    return F.badge(w, cls);
  }
  // The pill already says Live or Final: "Final" isn't repeated beside it ("Final/OT" -> "OT")
  function detail(g) {
    var t = String(g.detail || '');
    if (g.state === 'final') t = t.replace(/^final\s*\/?\s*/i, '');
    if (g.state === 'live' && /^in progress$/i.test(t)) t = '';  // the Live mark beside it says so
    return t;
  }
  // "2026-12-25" -> "Fri, Dec 25"
  function dayName(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''), d = m && new Date(+m[1], m[2] - 1, +m[3]);
    return d ? d.toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'}) : '';
  }
  function heading(words, day) {
    return '<div class="slate-h"><h2 class="sec40">' + words + '</h2>' + (day && dayName(day) ? F.dayPill(day, dayName(day)) : '') + '</div>';
  }
  function empty(html) { document.getElementById('games').innerHTML = '<p class="msgc">' + html + '</p>'; }
  // No games, or the list didn't load: hide the controls, key and star line, and move the Next links up.
  // extra: what follows the sentence when the next day has no list yet (its heading and date)
  function controls(on) { ['t-controls', 'next'].forEach(function (id) { document.getElementById(id).hidden = !on; }); }
  function slate(on, msg, extra) {
    controls(on);
    document.getElementById('games').classList.toggle('none', !on);
    if (!on) document.getElementById('games').innerHTML = '<p class="msgc">' + msg + '</p>' + (extra || '') +
      document.querySelector('#next .lrows').outerHTML;
  }

  var openGames = {};  // game key -> open (true/false) once the reader taps it
  function gameKey(g) { return (g.teams || []).join('-') + '|' + (g.start || ''); }
  // The games of one list under the chosen filter, each with the players to show
  function shown(list) {
    return list.map(function (g) {
      var ps = g.players;
      if (view === 'mine') ps = ps.filter(function (p) { return W.has(p.player) || (!F.calledOff(g) && p.pickups.some(function (x) { return W.has(x.player); })); });
      return {g: g, ps: ps};
    }).filter(function (x) { return view === 'all' || x.ps.length; });
  }
  var NOBODY = 'You haven\'t starred anyone yet. Under All games, tap ☆ next to a player to save it on this device.';
  var MINE_NONE = 'None of your players have injury news in tonight\'s games.';
  // The feed's games with every list present, so one odd row never blanks the page
  function tidy(list) {
    return (Array.isArray(list) ? list : []).filter(function (g) { return g && Array.isArray(g.teams); }).map(function (g) {
      return Object.assign({}, g, {players: (Array.isArray(g.players) ? g.players : []).filter(function (p) { return p && p.player; }).map(function (p) {
        return Object.assign({}, p, {avg_fpts: Number(p.avg_fpts) || 0, pickups: (Array.isArray(p.pickups) ? p.pickups : []).filter(function (k) { return k && k.player && (typeof k.fpts_delta === 'number' || F.roleValue(k)); })});
      })});
    });
  }
  // data.next (spec 33 C, D-323): the next day's games. The server sends it only when tonight has no games, or every one is
  // final or called off. No games in it: that day is too far off, so its date alone.
  function render() {
    var had = document.activeElement && document.activeElement.className === 'pb-m' ? document.activeElement.id : '';
    draw();
    document.getElementById('i-also').hidden = !document.querySelector('#games .pb-a');   // said while such a row is on the page
    var b = had && document.getElementById(had);
    if (b) b.focus({preventScroll: true});   // the 2-minute redraw leaves him on the button he was on
  }
  function draw() {
    var el = document.getElementById('games');
    if (!data || !data.games) return;
    var next = data.next && data.next.date ? data.next : null, later = (next && next.games) || [], tonight = data.games;
    if (!later.length && !tonight.length) return slate(false, 'No NBA games tonight.', next ? heading('Next games', next.date) : '');
    slate(true);
    if (!next) {
      var games = shown(tonight);
      if (!games.length) return empty(W.names().length ? MINE_NONE : NOBODY);
      el.innerHTML = cards(games, {});   // every injury in one list (D-352), so no game folds on its own
    } else {
      // Tonight has nothing left: the next day's games, then tonight's finished ones, folded to their headers
      var a = shown(later), b = shown(tonight), none = view !== 'all' && !a.length && !b.length;
      if (none && view === 'mine' && !W.names().length) return empty(NOBODY);
      el.innerHTML = (tonight.length ? '' : '<p class="msgc">No NBA games tonight.</p>') + heading('Next games', next.date) +
        (a.length ? cards(a, {day: next.date})
          : later.length ? '<p class="msgc">' + 'None of your players have injury news for these games.' + '</p>'
          : none ? '<p class="msgc">' + MINE_NONE + '</p>' : '') +
        (b.length ? heading('Final') + cards(b, {fold: view === 'all'}) : '');
    }
    Array.prototype.forEach.call(el.querySelectorAll('details[data-key]'), function (d) {
      // the reader's own tap or key, never the "toggle" of a game that starts open
      d.querySelector('summary').addEventListener('click', function (ev) { if (!ev.defaultPrevented && !ev.target.closest('a')) openGames[d.dataset.key] = !d.open; });
    });
    // spec 28 part 1 (D-226): the server's line, once per page, under the first pickup; none unless the feed carries it
    var av = typeof data.availability_line === 'string' ? data.availability_line.trim() : '', first = av && el.querySelector('.duo > .pbox');
    if (first) first.parentNode.insertAdjacentHTML('beforeend', '<p class="tgs gp-avail">' + F.tag(av) + '</p>');
  }
  // ── A game by team (spec 46 A, D-394): the injured on the left, the best pickup beside each, the others on a tap ──
  function probable(p) { return !!p.probable && !noRuling(p); }
  // The pickups this row shows: each with its number for this absence (D-360); three at most. A probable player plays: none
  function picksFor(p) {
    return probable(p) ? [] : p.pickups.map(function (k) { return F.forAbsence(k, p.since); }).filter(function (k) { return F.shownValue(k); }).slice(0, 3);
  }
  // "If out" for a doubt; "Watch" there only when the games with the other player out as well say he does worse (spec 44)
  function wordFor(p, k) {
    var sure = p.status === 'OUT' && !noRuling(p), low = /^With /.test((k.also_out || {}).label || '') && /^[\u2212-]/.test(k.also_out.value_label || '');
    return k.verb === 'Watch' && (sure || low) ? 'Watch' : sure ? 'Add' : 'If out';
  }
  // A team's injured as rows. Teammates who are all out and whose first pickup is the same player with the same average since the
  // same day (Eastern) share one, where the newest of them stands: that pickup, then their other ones in order, nobody twice,
  // three in all. Never for a doubt or a gain, which belongs to one absence, nor when the word or the "also out" row differs:
  // one box can't say both. The app's rule, word for word (tonightRows): the two may not disagree.
  function teamRows(ps) {
    var rows = [], shared = {};
    ps.forEach(function (p) {
      var picks = picksFor(p), k = picks[0], v = k && F.shownValue(k), a = (k && k.also_out) || {}, word = k ? wordFor(p, k) : '';
      var start = k && k.average_since ? k.average_since.since : k ? k.role_since || k.absence_start : '';
      if (k && p.status === 'OUT' && !noRuling(p) && !v.up && !v.words && !v.form && start) {
        var id = [W.key(k.player), v.num, day(start), word, a.label, a.games_label, a.value_label].join('|'), r = shared[id];
        if (r) {
          r.hurt.push(p);
          picks.forEach(function (x) { if (!r.picks.some(function (y) { return W.key(y.player) === W.key(x.player); })) r.picks.push(x); });
          return;
        }
        r = shared[id] = {hurt: [p], picks: picks, word: word};
        return rows.push(r);
      }
      rows.push({hurt: [p], picks: picks, word: word});
    });
    rows.forEach(function (r) { r.picks = r.picks.slice(0, 3); });
    return rows;
  }
  // The game's teams in its title's order; one with nobody to list has no header. A team the title doesn't name comes last
  function byTeam(g, ps) {
    var order = g.teams.slice();
    ps.forEach(function (p) { if (order.indexOf(p.team) < 0) order.push(p.team); });
    return order.map(function (t) { return {team: t, ps: newest(ps.filter(function (p) { return p.team === t; }))}; }).filter(function (x) { return x.ps.length; });
  }
  // Who is out: his face and status, his name, his injury. How long is on his page, which a tap opens
  function hurt(p, many) {
    var inj = /^not reported$/i.test(p.injury || '') ? '' : F.injuryWords(p.injury || '');
    return '<div class="hu"><div class="hu-t">' + F.faceStar(p.nba_id, p.player, p.team) + status(p) + '</div>' + F.nameHtml(p.player, link(p)) +
      (many || !inj ? '' : F.tags([F.tag(/^back$/i.test(inj.trim()) ? inj + ' injury' : inj)])) + '</div>';
  }
  // His number and what it is: "Gain" under a green plus, "Avg" under a white average (here only; elsewhere "Avg" alone, D-354)
  function number(k) {
    var x = F.shownValue(k);
    return x.words ? '<span class="pn w">' + esc(x.words) + '</span>'
      : '<span class="pn' + (x.up ? ' up' : '') + '"' + (x.form ? ' data-form' : '') + '><b>' + esc(x.num) + '</b><span class="vh"> FPTS/g </span><span class="pl">' + (x.up ? 'Gain' : 'Avg') + '</span></span>';
  }
  var openMore = {};   // which "2 more" he opened or closed; the 2-minute redraw keeps it
  function box(r, g) {
    var k = r.picks[0], rest = r.picks.slice(1), a = k.also_out, id = 'm-' + F.slug([g.teams.join('-'), String(g.start || '').replace(/\D/g, ''), r.hurt[0].player].join('-'));
    // under Your players a starred pickup is why the row is there: never hidden behind "2 more"
    var open = id in openMore ? openMore[id] : view === 'mine' && rest.some(function (x) { return W.has(x.player); });
    return '<div class="pbox' + (r.word === 'Watch' ? '' : ' add') + '"><div class="pb-1"><div class="pb-t">' + F.face(k.nba_id, k.player, k.team) + '<span class="pw">' + r.word + '</span>' + number(k) + '</div>' +
      F.nameHtml(k.player, link(k)) + F.ownTags(k) + '</div>' +
      (a && a.label && a.value_label ? '<div class="pb-a">' + F.tags([F.tag(a.label), F.tag(a.games_label)]) + '<b' + (/^\+/.test(a.value_label) ? ' class="up"' : '') + '><span class="vh">, </span>' + esc(a.value_label) + '<span class="vh"> FPTS/g against his usual</span></b></div>' : '') +
      (rest.length ? '<button type="button" class="pb-m" id="' + id + '" aria-expanded="' + open + '" aria-controls="' + id + '-l">' + rest.length + ' more<span class="vh"> pickups for ' + esc(r.hurt.map(function (p) { return p.player; }).join(', ')) + '</span></button>' +
        '<ul class="pb-l" id="' + id + '-l"' + (open ? '' : ' hidden') + '>' + rest.map(function (x) { return '<li><div>' + F.nameHtml(x.player, link(x)) + F.ownTags(x) + '</div>' + number(x) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function row(r, g) {
    var many = r.hurt.length > 1;
    // nobody needs a pickup for a game that isn't played, or for a player who plays
    var right = F.calledOff(g) || probable(r.hurt[0]) ? '' : r.picks.length ? box(r, g) : '<p class="pb-0">No clear pickup</p>';
    return '<li class="duo' + (many ? ' many' : '') + (r.hurt.some(function (p) { return W.has(p.player); }) ? ' mine-row' : '') + '"><div class="hus">' + r.hurt.map(function (p) { return hurt(p, many); }).join('') + '</div>' + right + '</li>';
  }
  function teamHead(t) {
    var c = data.team_colors && data.team_colors[t], u = F.teamUrl(t), n = F.teamNick(t) || t;
    return '<h3 class="tm-h"' + (/^#[0-9A-Fa-f]{6}$/.test(c || '') ? ' style="--team:' + c + '"' : '') + '>' + (u ? '<a href="' + u + '">' + esc(n) + '</a>' : esc(n)) + '</h3>';
  }
  function body(g, ps) {
    return byTeam(g, ps).map(function (x) {
      return (x.team ? teamHead(x.team) : '') + '<div class="tm"><div class="tm-c" aria-hidden="true"><span>Injured</span><span>Pickups</span></div><ul>' + teamRows(x.ps).map(function (r) { return row(r, g); }).join('') + '</ul></div>';
    }).join('');
  }
  // An instant's day in the East, as a number; a bare date is that day
  function day(s) {
    s = String(s || '');
    return Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + 'T00:00:00' : new Date(s).toLocaleDateString('en-US', {timeZone: 'America/New_York'}));
  }
  // Newest first, by the day the absence began (D-348); one without a day is news of today. Probable players last (D-384)
  function newest(ps) {
    var at = function (p) { return probable(p) ? -Infinity : isNaN(Date.parse(p.since || '')) ? Infinity : day(p.since); };
    return ps.map(function (p, i) { return {p: p, i: i, t: at(p)}; }).sort(function (a, b) { return a.t === b.t ? a.i - b.i : b.t > a.t ? 1 : -1; }).map(function (x) { return x.p; });
  }
  // o.fold: each game folds to its header (finished games under Final). o.day: the list's game date, when not tonight
  function cards(games, o) {
    return games.map(function (x) {
      var g = x.g, key = gameKey(g);
      var state = F.calledOff(g) ? '' : g.state === 'live' ? '<span class="game-state live">Live</span>' : g.state === 'final' ? '<span class="game-state final">Final</span>' : '';
      var head = '<span class="game-teams">' + g.teams.map(F.teamLink).join(' vs ') + '</span>' + state +
        '<span class="game-time">' + F.tag(F.calledOff(g) ? g.detail || 'Postponed' : g.state === 'upcoming' ? time(g.start, true, o.day) : detail(g)) + '</span>';
      var inside = x.ps.length ? body(g, x.ps) : '<p class="game-quiet">No fantasy injury news.</p>';
      return o.fold ? '<details class="game game-fold n40" data-key="' + esc(key) + '"' + (openGames[key] ? ' open' : '') + '><summary class="game-head">' + head + '</summary>' + inside + '</details>'
        : '<article class="game n40"><div class="game-head">' + head + '</div>' + inside + '</article>';
    }).join('');
  }
  document.getElementById('games').addEventListener('click', function (e) {
    var b = e.target.closest('.pb-m');
    if (!b) return;
    var open = b.getAttribute('aria-expanded') !== 'true';
    openMore[b.id] = open;
    b.setAttribute('aria-expanded', String(open));
    document.getElementById(b.id + '-l').hidden = !open;
  });
  function chips() {
    Array.prototype.forEach.call(document.querySelectorAll('.chip[data-v]'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.v === view));
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.chip[data-v]'), function (b) {
    b.addEventListener('click', function () { view = b.dataset.v; try { localStorage.setItem('tonightView', view); } catch (e) {} chips(); render(); });
  });
  document.addEventListener('watchchange', function (e) {
    var was = view;
    // a game open only for this star stays open after it is taken off: he is reading it
    if (e.detail && !e.detail.on) Array.prototype.forEach.call(document.querySelectorAll('#games details[open]'), function (d) {
      if (Array.prototype.some.call(d.querySelectorAll('.star'), function (b) { return W.key(b.dataset.player) === W.key(e.detail.player); })) openGames[d.dataset.key] = true;
    });
    // last star removed while My players is selected: back to All games (website QA DP-09)
    if (view === 'mine' && !W.names().length && e.detail && !e.detail.on) {
      view = 'all'; try { localStorage.setItem('tonightView', view); } catch (x) {}
      chips();
    }
    if (view === 'mine' || was !== view) render();
  });
  chips();

  // Two refreshes in a row missed (or never answered): say when they are from (RS-10)
  var missed = 0, tries = 0;
  function old() {
    if (!data || !data.generated_at || missed < 2) return;
    document.getElementById('live').hidden = false;
    document.getElementById('updated').textContent = 'Could not refresh. Showing ' + time(data.generated_at, true) + '.';
  }
  function load() {
    missed += 1;  // back to 0 when it answers
    fetch(API + '/public/tonight').then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        if (!d || !Array.isArray(d.games)) return Promise.reject('no list');   // an answer without one says nothing about tonight
        d.games = tidy(d.games);
        var over = d.games.every(function (g) { return g.state === 'final' || F.calledOff(g); });   // while one is on, tonight only
        d.next = over && d.next ? Object.assign({}, d.next, {games: tidy(d.next.games)}) : null;
        data = d; missed = 0;
        F.useLook(d);  // look E: off unless the server's look_e is on
        var gs = d.games || [];
        var starts = gs.map(function (g) { return g.start; }).filter(Boolean).sort();
        slateDay = starts.length ? ymd(new Date(starts[0]), 'America/New_York') : '';
        document.getElementById('live').hidden = true;   // it speaks only when a refresh is late (spec 38)
        render();
      })
      .catch(function (why) {
        if (data) return old();  // a failed refresh keeps the games already on screen
        // not loaded yet: again in about 10 s, a few times, before the 2-minute refresh. 503 is the server saying it's
        // still loading after a restart, so "Loading…" stays up for the first of those (QA-196).
        tries += 1;
        if (tries <= 8) setTimeout(function () { if (!data) load(); }, 9000 + Math.random() * 3000);
        if (why === 503 && tries <= 3) return;
        slate(false, 'Couldn\'t load tonight\'s games. Try again in a minute.');
        document.getElementById('live').hidden = true;
      });
  }
  load();
  setInterval(function () { old(); load(); }, 120000);  // statuses change fast before tip-off
})();
