(function () {
  var API = 'https://naismith-api-production.up.railway.app';
  var F = window.NaismithFeed;
  var data = null, sel = null, tries = 0, injured = [], freeLine = '';  // injured: everyone hurt, for telling two of one last name apart
  var ONWARD = 'See <a href="/rankings">Rankings</a> or <a href="/tonight.html">tonight\'s games</a>.';
  var DAYS = {Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday'};

  function esc(s) { return F.esc(s == null ? '' : s); }
  function day(iso) { return new Date(iso + 'T12:00:00Z'); }
  function md(iso) { return day(iso).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'}); }
  // "Mon, Dec 28 to Sun, Jan 3"
  function range(w) { return [w.start, w.end].map(function (d) { return day(d).toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC'}); }).join(' to '); }
  function and(xs) { return xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
  function games(n) { return n + (n === 1 ? ' game' : ' games'); }
  function dow(iso, w) { for (var i = 0; i < w.nights.length; i++) if (w.nights[i].date === iso) return w.nights[i].dow; return ''; }
  function label(w) { return w.key === 'next' ? 'Next week' : (data.weeks.length > 1 ? 'Rest of this week' : 'This week'); }
  function wide() { return window.matchMedia && window.matchMedia('(min-width: 760px)').matches; }

  // "LAC, PHX", each opening its team's page (D-274). On touch screens the commas give way to 44px targets (site.css).
  function teamList(ts) { return ts.map(F.teamLink).join('<span class="tsep">, </span>'); }

  function line(a, b) { return '<li><b>' + F.tag(a) + '</b> <span class="teams">' + b + '</span></li>'; }
  // Teams grouped by their count: "4 games | LAC, PHX"
  function byCount(by, left) {
    var groups = {};
    Object.keys(by).forEach(function (t) { (groups[by[t]] = groups[by[t]] || []).push(t); });
    return Object.keys(groups).sort(function (a, b) { return b - a; }).map(function (n) {
      n = +n;
      return line(left ? (n === 0 ? 'None left' : n + ' left') : games(n), teamList(groups[n].sort()));
    }).join('');
  }
  // What each list means is behind the i (spec 38)
  function block(title, items) { return '<li class="blk"><h2>' + title + '</h2><ul>' + items + '</ul></li>'; }

  function renderWeek(w) {
    var left = w.started, out = [];
    // one week in the feed (Monday to Thursday): no chips, so the line itself says which week it is
    document.getElementById('wk-range').innerHTML = F.dayPill(w.start, (data.weeks.length > 1 ? '' : label(w) + ': ') + range(w));
    // only for a whole week whose counts are final: not mid-week, and not while games can still be added
    document.getElementById('wk-adv').hidden = left || !!w.provisional;
    if (!w.games_total && !w.tbd_total) {
      document.getElementById('sched-body').innerHTML = '<p class="msgc">No games are scheduled ' +
        (w.key === 'next' ? 'next week' : 'this week') + '. ' + ONWARD + '</p>';
      return;
    }
    var togo = w.nights.reduce(function (s, n) { return s + n.left; }, 0);
    var lead = left ? '<b>' + games(togo) + '</b> still to play (' + w.games_total + ' this week).'
                    : '<b>' + games(w.games_total) + '</b> on the schedule.';
    var notes = [];
    var tbdN = w.nights.filter(function (n) { return n.tbd && !n.past; });
    if (tbdN.length) {
      var tn = tbdN.reduce(function (s, n) { return s + n.tbd; }, 0);
      var note = tbdN.map(function (n) { return n.tbd_note; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
      notes.push('Teams aren\'t set yet for ' + games(tn) + ' on ' + and(tbdN.map(function (n) { return n.dow; })) +
        (note.length ? ' (' + esc(note.join('; ')) + ')' : '') + '.');
    }
    var empty = (w.empty_nights || []).map(function (d) { return dow(d, w); });
    if (empty.length) notes.push((tbdN.length ? 'No other games are scheduled for ' + and(empty) + ' yet.' : 'No games on ' + and(empty) + '.'));
    if (notes.length) out.push('<p class="wk-note">' + notes.join(' ') + '</p>');

    // Provisional week (server/strategy.py: TBD games or December nights not scheduled yet): counts can still go up, so
    // the titles say "so far"
    var sofar = w.provisional ? ' so far' : '';
    var bl = [];
    if (w.most) bl.push(block((left ? 'Most games left' : 'Most games') + sofar, byCount(w.most.by_team, left)));
    if (w.fewest) bl.push(block((left ? 'Fewest games left' : 'Fewest games') + sofar, byCount(w.fewest.by_team, left)));
    if (w.b2b && w.b2b.length) {
      var pairs = {}, order = [];
      w.b2b.forEach(function (b) {
        var k = dow(b.d1, w) + ', ' + dow(b.d2, w);
        if (!pairs[k]) { pairs[k] = []; order.push(k); }
        pairs[k].push(b.team);
      });
      bl.push(block('Back-to-backs', order.map(function (k) { return line(k, teamList(pairs[k].sort())); }).join('')));
    }
    if (w.light && w.light.length) bl.push(block('Light nights', w.light.map(function (n) { return line(n.dow, teamList(n.teams)); }).join('')));
    if (w.heavy && w.heavy.length) bl.push(block('Busy nights', w.heavy.map(function (n) { return line(n.dow, games(n.games)); }).join('')));
    if (bl.length) out.push('<ul class="blocks">' + bl.join('') + '</ul>');

    // Every team, day by day
    var col = left ? 'Left' : 'Games';
    var head = '<tr><th scope="col" class="t">Team</th>' + w.nights.map(function (n) {
      return '<th scope="col"' + (n.past ? ' class="past"' : '') + '><abbr title="' + DAYS[n.dow] + ', ' + md(n.date) +
        '" style="text-decoration:none">' + n.dow.charAt(0) + '</abbr><small>' + day(n.date).getUTCDate() + '</small></th>';
    }).join('') + '<th scope="col" class="n">' + col + '</th></tr>';
    var prev = null;
    var rows = w.teams.map(function (r) {
      var n = left ? r.left : r.games, split = prev !== null && n !== prev;
      prev = n;
      return '<tr' + (split ? ' class="split"' : '') + '><th scope="row" class="t">' + F.teamLink(r.team) + '</th>' +
        r.slots.split('').map(function (s) {
          return '<td>' + (s === '1' ? '<span class="dot-g"></span><span class="vh">game</span>' :
                           s === '2' ? '<span class="dot-p"></span><span class="vh">played</span>' : '') + '</td>';
        }).join('') + '<td class="n">' + n + '</td></tr>';
    }).join('');
    out.push('<details class="grid-d" id="grid-d"' + (wide() ? ' open' : '') + '><summary>Every team, day by day</summary>' +
      '<p class="grid-key"><span class="dot-g"></span>= a game' + (left ? ' to play <span class="dot-p" style="margin-left:10px"></span>= already played' : '') +
      '. Sorted by ' + (left ? 'games left' : 'games') + '. ' + lead + '</p>' +
      '<table class="grid"><caption class="vh">Games per team, ' + esc(label(w)) + '</caption><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></details>');
    document.getElementById('sched-body').innerHTML = out.join('');
  }

  // Is next week's schedule still incomplete? The "next" week's own flag, or (Mon-Thu, next week not shown) the feed's.
  function nextProvisional() {
    var n = data.weeks.filter(function (w) { return w.key === 'next'; })[0];
    return n ? !!n.provisional : !!data.next_provisional;
  }
  // His games in the week on screen: "4 games", "1 game left"
  function gamesIn(p) {
    if (sel === 'next') return p.next_week == null ? '' : games(p.next_week) + (nextProvisional() ? ' so far' : '');
    var now = p.left_this_week == null ? '' : p.left_this_week ? games(p.left_this_week) + ' left' : 'No games left';
    if (data.weeks.length > 1 || p.next_week == null) return now;
    // no Next week chip to open: his count for it stays on the row
    return (now ? now + ', ' : '') + p.next_week + ' next week' + (nextProvisional() ? ' so far' : '');
  }
  // Who the number depends on (D-341): "While Embiid is out"; "If Dončić is out" when one of them may still play
  function lastName(n) { return String(n).replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/, '').split(/\s+/).slice(1).join(' ') || n; }
  function because(p) {
    var B = (Array.isArray(p.because) ? p.because : []).filter(function (b) { return b && b.player; });
    if (!B.length) return '';
    var last = B.map(function (b) { return lastName(b.player); });
    // two injured players with one last name (Jalen and Jaylin Williams): the full name
    var names = last.map(function (n, i) { return injured.concat(B.map(function (b) { return b.player; })).some(function (o) { return o !== B[i].player && lastName(o) === n; }) ? B[i].player : n; });
    return (B.every(function (b) { return b.status === 'OUT'; }) ? 'While ' : 'If ') + and(names) + (B.length > 1 ? ' are out' : ' is out');
  }
  // His own status, and rostered over half of ESPN's leagues, as on every list
  function own(p) {
    var d = String(p.status_detail || '').replace(/^(\w+) for (\w+)\b.*$/, '$1 $2') || (/^(questionable|probable|doubtful)$/i.test(p.own_injury_status || '') ? F.cap(p.own_injury_status.toLowerCase()) : '');
    return [F.tag(d, F.doubt(d)), Number(p.owned) > 50 ? F.tag(Math.round(p.owned) + '% rostered') : ''];
  }
  function pickRow(p, tags, value) {
    return '<li><div class="p-row">' + F.face(p.nba_id, p.player, p.team) + '<div class="p-b">' + F.nameHtml(p.player, F.pageUrl(p, p.player)) + tags + '</div>' + value + '</div></li>';
  }
  // The week's own list (D-257, spec 35), in the server's order: his total at the right, "32.8 × 4 games" as a tag. Until
  // the server sends it, the board's list with each player's number a game.
  function weekRow(p) {
    return pickRow(p, F.tags([F.tag(Number(p.fppg_while_out).toFixed(1) + ' × ' + games(p.games_counted)), F.tag(because({because: [].concat(p.because || [])}))].concat(own(p))),
      '<span class="v">' + Math.round(p.week_total) + '<span class="vh"> FPTS in total</span></span>');
  }
  function renderPicks() {
    var wk = data.weeks.filter(function (w) { return w.key === sel; })[0], totals = !!wk && Array.isArray(wk.pickups);
    document.getElementById('pk-unit').textContent = totals ? 'Total FPTS' : 'FPTS/g';
    var sec = document.getElementById('pk'), P = (totals ? wk.pickups : data.pickups) || [], list = document.getElementById('pk-list');
    document.getElementById('pk-wait').hidden = true;
    list.classList.remove('sk');
    list.removeAttribute('aria-hidden');
    if (!P.length) { sec.hidden = true; list.innerHTML = ''; return; }
    sec.hidden = false;
    // spec 28 part 1 (D-226): the server's line, once, over the list; none unless a feed carries it (the week's own list, else the board's)
    var free = [wk && wk.availability_line, data.availability_line, freeLine].filter(function (x) { return typeof x === 'string' && x.trim(); })[0], fl = document.getElementById('pk-free');
    fl.hidden = !free;
    fl.innerHTML = free ? F.tag(free.trim()) : '';
    list.innerHTML = totals ? P.map(weekRow).join('') : P.map(function (p) {
      var g = gamesIn(p), why = because(p);
      return pickRow(p, F.tags([F.tag(p.tag), F.tag(g), F.tag(why)].concat(own(p))), F.valueHtml(p));
    }).join('');
  }
  function renderTrending() {
    var sec = document.getElementById('tr'), T = data.trending || [];
    sec.hidden = !T.length;
    if (!T.length) return;
    document.getElementById('tr-list').innerHTML = T.map(function (t) {
      return '<li><div class="p-row"><div class="p-b">' + F.nameHtml(t.player, F.pageUrl(t, t.player)) + F.tags([F.tag(t.team), F.tag('Rostered in ' + t.yahoo_owned + '% of Yahoo leagues')]) + '</div></div></li>';
    }).join('');
  }
  function renderChips() {
    var el = document.getElementById('wk-pick');
    if (data.weeks.length < 2) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = data.weeks.map(function (w) {
      return '<button class="chip" type="button" data-k="' + w.key + '" aria-pressed="' + (w.key === sel) + '">' + label(w) + '</button>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('button'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-k');
        // the week goes in the URL (#next, #this): a link opens it, Back returns to the week seen before
        if (location.hash !== '#' + k) location.hash = k;
        else pick(k);
      });
    });
  }
  function show() {
    var w = data.weeks.filter(function (x) { return x.key === sel; })[0] || data.weeks[0];
    if (w) renderWeek(w);
    renderPicks();   // each pickup's games are the week's on screen
  }
  function hashWeek() {
    var k = (location.hash || '').slice(1);
    return data && data.weeks.some(function (w) { return w.key === k; }) ? k : null;
  }
  function pick(k) {
    sel = k;
    Array.prototype.forEach.call(document.querySelectorAll('#wk-pick button'), function (c) {
      c.setAttribute('aria-pressed', String(c.getAttribute('data-k') === k));
    });
    show();
  }
  window.addEventListener('hashchange', function () {
    if (!data || !data.weeks.length) return;
    pick(hashWeek() || data.default_week || data.weeks[0].key);
  });
  function fail(msg) {
    document.getElementById('wk-range').textContent = '';
    document.getElementById('pk').hidden = true;   // no list to wait for: the message alone
    document.getElementById('wk-pick').hidden = true;
    document.getElementById('pk-list').innerHTML = '';
    document.getElementById('sched-body').innerHTML = '<p class="msgc">' + msg + ' ' + ONWARD + '</p>';
  }
  function load() {
    fetch(API + '/public/week').then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        data = d; data.weeks = d.weeks || [];
        F.useLook(d);  // headshots and team rings, off unless the server's look_e is on
        if (d.building && !data.weeks.length) {
          if (++tries <= 3) { fail('Getting the week\'s schedule. This page will fill in shortly.'); setTimeout(load, 20000); }
          else fail('The schedule isn\'t ready yet. Try again in a few minutes.');
          return;
        }
        sel = sel || hashWeek() || d.default_week || (data.weeks[0] || {}).key;
        renderChips();
        if (data.weeks.length) show();
        else fail('The schedule isn\'t available right now. Try again later.');
        if (!data.weeks.length) renderPicks();
        renderTrending();
      })
      .catch(function () {
        document.getElementById('wk-pick').hidden = true;
        document.getElementById('tr').hidden = true;
        fail('Couldn\'t load the week\'s schedule. Try again in a minute.');
      });
  }
  load();
  fetch(API + '/public/pickups').then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
    injured = (d.injuries || []).map(function (x) { return x.player; }).filter(Boolean);
    freeLine = d.availability_line;
    if (data) renderPicks();
  }).catch(function () {});  // without it a last name alone, as before
})();
