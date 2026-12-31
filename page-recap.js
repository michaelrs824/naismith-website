(function () {
  var F = window.NaismithFeed, esc = F.esc;
  var ITEM = /^(?:\d+\.\s+|•\s*)(.+?)\s+\(([A-Z]{2,4})\):\s+(.+)$/;
  // "• Jaylen Brown (PHI) (hamstring) left early after 17 min"
  var INJ = /^•\s*(.+?)\s+\(([A-Z]{2,4})\)\s+\(([^)]+)\)\s+(.+)$/;

  // Section titles come from the X thread; show the site's own wording for the ones we know. What each means: behind the i.
  var KNOWN = [
    [/^top lines/i, 'Top lines'], [/minutes to watch/i, 'More minutes'], [/^trending down/i, 'Trending down'], [/^top performers/i, 'Top performers'],
    [/^breakouts/i, 'Breakouts'], [/^minutes/i, 'More minutes'], [/^off nights/i, 'Off nights'], [/^injur/i, 'Injuries to watch']
  ];
  function heading(title) {
    for (var i = 0; i < KNOWN.length; i++) if (KNOWN[i][0].test(title)) return KNOWN[i][1];
    return title;
  }

  // The thread is written for X; read it back into sections and player rows.
  function parse(thread) {
    var sections = [], cur = null;
    thread.join('\n').split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line || /^🧵/.test(line) || /fantasy recap/i.test(line)) return;
      var m = line.match(ITEM), inj = !m && line.match(INJ);
      if (m || inj) {
        if (!cur) { cur = {title: '', rows: []}; sections.push(cur); }
      }
      if (m) {
        var parts = m[3].split(' · '), row = {name: m[1], team: m[2], stat: parts[0], fpts: null, avg: null, avgMin: null, notes: []};
        var mm = row.stat.match(/^(\d+) min \(avg (\d+) min\),\s*(.+)$/);
        if (mm) { row.stat = mm[3] + ' in ' + mm[1] + ' min'; row.avgMin = mm[2]; }
        parts.slice(1).forEach(function (p) {
          var f = p.match(/([\d.]+)\s*FPTS(?:\s*\(avg ([\d.]+)\))?/);
          if (f) { row.fpts = f[1]; row.avg = f[2] || null; } else row.notes.push(p);
        });
        cur.rows.push(row);
      } else if (inj) {
        var what = inj[3].charAt(0).toUpperCase() + inj[3].slice(1);
        cur.rows.push({name: inj[1], team: inj[2], stat: what + ': ' + inj[4], fpts: null, avg: null, avgMin: null, notes: []});
      } else if (/:$/.test(line)) {
        cur = {title: line.replace(/:$/, '').replace(/^[^A-Za-z]+/, ''), rows: []};
        sections.push(cur);
      }
    });
    return sections.filter(function (s) { return s.rows.length; });
  }
  // "40/11/3 on 15-19 FG, 9 blk, 2 3PM, 5 TO" -> "40 pts, 11 reb, 3 ast on 15-19 shooting, 9 blk, 2 3PM, 5 turnovers"
  function plural(n, one, many) { return n + ' ' + (n === '1' ? one : many); }
  function readable(stat) {
    return stat.replace(/(^|,\s*)(\d+)\/(\d+)\/(\d+)(?=\s|$)/, '$1$2 pts, $3 reb, $4 ast')
      .replace(/(\d+-\d+) FG\b/g, '$1 shooting')
      .replace(/\b(\d+) 3PM\b/g, '$1 3PM')
      .replace(/\b(\d+) TO\b/g, function (x, n) { return plural(n, 'turnover', 'turnovers'); });
  }
  // One player (spec 40): his name over tags, his fantasy points at the right, the box score in a strip under them
  function row(o) {
    return '<li><div class="p-row">' + F.face(o.id, o.name, o.team) + '<div class="p-b">' + F.nameHtml(o.name, '/players/' + F.slug(o.name)) + F.tags(o.tags || []) + '</div>' +
      (o.num ? '<span class="v">' + esc(o.num) + '</span>' : '') + '</div>' + (o.box || '') + '</li>';
  }
  function section(title, rows) { return '<section class="rsec"><h2 class="sec40">' + esc(title) + '</h2><ul class="rows40">' + rows.map(row).join('') + '</ul></section>'; }
  // The full box score from a row of the feed's "lines"
  function box(l) {
    function n(v) { return v == null ? 0 : v; }
    return F.strip([['PTS', n(l.pts)], ['REB', n(l.reb)], ['AST', n(l.ast)], ['STL', n(l.stl)], ['BLK', n(l.blk)], ['3PM', n(l.fg3m)], ['TO', n(l.tov)],
      ['FG', n(l.fgm) + '-' + n(l.fga)], ['FT', n(l.ftm) + '-' + n(l.fta)]], true);
  }
  // No such row (an older feed, or the X post read back): the stats its sentence names, as cells
  var ORDER = ['pts', 'reb', 'ast', 'stl', 'blk', '3PM'];
  function cells(line) {
    var got = {};
    String(line || '').replace(/(\d+) (pts|reb|ast|stl|blk|3PM)\b/g, function (x, v, k) { got[k] = v; });
    return F.strip(ORDER.filter(function (k) { return got[k] != null; }).map(function (k) { return [k.toUpperCase(), got[k]]; }));
  }
  // 48.5 -> 48, 49.5 -> 50: the server rounds a half to the even number, and the X card and this page show the same average
  function whole(x) {
    if (x == null || x === '') return '';
    var r = Math.round(+x);
    return String(Math.abs(+x % 1) === 0.5 && r % 2 ? r - 1 : r);
  }
  // "Williams out" -> "While Williams is out", "Knueppel and Miller out" -> "While Knueppel and Miller are out"
  function whileOut(c) {
    var m = /^(.+) out$/.exec(c || '');
    return m ? 'While ' + m[1] + (/ and |, /.test(m[1]) ? ' are' : ' is') + ' out' : c ? 'With ' + c : '';
  }
  function avgTag(v) { return v == null || v === '' ? '' : F.tag('Avg ' + whole(v) + ' FPTS'); }
  function renderSections(sections) {
    return sections.map(function (sec) {
      return section(heading(sec.title), sec.rows.map(function (r) {
        var text = readable(r.stat), b = cells(text), m = / in (\d+) min$/.exec(text);
        return {name: r.name, team: r.team, num: r.fpts, box: b, tags: [F.tag(r.team), b ? (m ? F.tag(m[1] + ' min') : '') : F.tag(text), avgTag(r.avg)].concat(r.notes.map(whileOut).map(function (x) { return F.tag(x); }))};
      }));
    }).join('');
  }
  // SA-21: /public/recap carries the rows (panels and every line), so the page no longer reads the X post. A panel's row is
  // the player's own line in full; More minutes and Trending down show his usual minutes against last night's.
  function renderPanels(panels, lines) {
    var by = {}, off = {};
    lines.forEach(function (l) { by[l.nba_id || l.player] = l; });
    panels.forEach(function (p) { if (p.key === 'off') (p.rows || []).forEach(function (r) { off[r.nba_id || r.player] = 1; }); });
    return panels.map(function (p) {
      // a player in Off nights isn't said twice (product, spec 40)
      return Object.assign({}, p, {rows: (p.rows || []).filter(function (r) { return p.key !== 'down' || !off[r.nba_id || r.player]; })});
    }).filter(function (p) { return p.rows.length; }).map(function (p) {
      return section(heading(p.title || ''), p.rows.map(function (r) {
        var l = by[r.nba_id || r.player], avg = /([\d.]+)\s*FPTS/.exec(r.season || ''), was = /^(\d+) mins? \(season average (\d+) mins?\)/.exec(r.line || '');
        var up = was && +was[1] >= +was[2];
        return {id: r.nba_id, name: r.player, team: r.team, num: r.fpts, box: l ? box(l) : cells(r.line),
          tags: [F.tag(r.team), was ? F.tag(was[2] + ' → ' + was[1] + ' min', up ? 'up' : 'down') : l ? F.tag(l.minutes + ' min') : '', was ? '' : avgTag(l && l.season_fpts != null ? l.season_fpts : avg && avg[1]), F.tag(whileOut(r.context))]};
      }));
    }).join('');
  }
  // D-219: "Trending down" from the feed's negative minutes_changes, after "More minutes to watch". Product's row rule
  // (12/16): only players a manager might roster (season average 20+ FPTS); no panel when none is left.
  function mins(n) { n = Math.round(n); return n + (n === 1 ? ' min' : ' mins'); }
  function trendingDown(changes) {
    // product 12/17: at most 5, biggest drop first; not a player who left the game hurt (Dev's left_injured, 6b24c4d) or changed teams that day (traded_today, b32c25f)
    // DP-15: "season average" is season_min and season_fpts (his page's Season row); avg_min and avg_fpts are his current form, for a feed without them
    function season(c, k) { return c['season_' + k] != null ? c['season_' + k] : c['avg_' + k]; }
    var rows = (changes || []).filter(function (c) { return c.minutes_change < 0 && (season(c, 'fpts') || 0) >= 20 && c.left_injured !== true && c.traded_today !== true; })
      .sort(function (a, b) { return a.minutes_change - b.minutes_change; })
      .slice(0, 5)
      .map(function (c) {
        return {player: c.player, team: c.team, nba_id: c.nba_id, fpts: (c.fpts || 0).toFixed(1), context: null, season: null,
          line: mins(c.minutes) + ' (season average ' + mins(season(c, 'min')) + ') · ' + (c.pts || 0) + ' pts'};
      });
    return {key: 'down', title: 'Trending down', rows: rows};
  }
  function withTrendingDown(panels, changes) {
    var down = trendingDown(changes), out = [], placed = false;
    (panels || []).forEach(function (p) { out.push(p); if (p.key === 'role') { out.push(down); placed = true; } });
    if (!placed) {
      var i = out.findIndex(function (p) { return p.key === 'off'; });
      if (i < 0) out.push(down); else out.splice(i, 0, down);
    }
    return out;
  }
  // Every line, one game per fold, most fantasy points first, each a full box score
  function renderLines(lines) {
    var games = [], byKey = {};
    lines.filter(function (l) { return l.minutes > 0; }).forEach(function (l) {
      var key = [l.team, l.opponent].sort().join('|');
      if (!byKey[key]) { byKey[key] = {teams: [l.team, l.opponent], rows: []}; games.push(byKey[key]); }
      byKey[key].rows.push(l);
    });
    if (!games.length) return '';
    return '<section class="rsec rsec-all"><h2 class="sec40">Every line</h2><div class="folds40">' + games.map(function (g) {
      g.rows.sort(function (a, b) { return (b.fpts || 0) - (a.fpts || 0); });
      return '<details><summary><span>' + g.teams.map(F.teamLink).join(' vs ') + '</span></summary><ul class="rows40">' +
        g.rows.map(function (l) { return row({id: l.nba_id, name: l.player, team: l.team, num: (l.fpts || 0).toFixed(1), box: box(l), tags: [F.tag(l.team), F.tag(l.minutes + ' min'), l.season_fpts ? avgTag(l.season_fpts) : '']}); }).join('') +
        '</ul></details>';
    }).join('') + '</div></section>';
  }

  function noDate() { document.getElementById('recap-date').hidden = true; }   // its line was only being kept
  fetch('https://naismith-api-production.up.railway.app/public/recap')
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (d) {
      var el = document.getElementById('thread');
      if (!d.thread || !d.thread.length) { noDate(); el.innerHTML = '<p class="msgc">No recap yet. It\'s posted after the last game of the night ends.</p>'; return; }
      F.useLook(d);  // headshots and team rings, off unless the server's look_e is on
      if (d.game_day && d.game_day.length === 8) {
        var dt = new Date(+d.game_day.slice(0, 4), +d.game_day.slice(4, 6) - 1, +d.game_day.slice(6, 8));
        var de = document.getElementById('recap-date');
        de.hidden = false;   // the date says which night it is, last night or an older one (C-08)
        de.innerHTML = F.dayPill([d.game_day.slice(0, 4), d.game_day.slice(4, 6), d.game_day.slice(6, 8)].join('-'), dt.toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'}));
      }
      var rows = !!((d.panels && d.panels.some(function (p) { return p.rows && p.rows.length; })) || (d.lines && d.lines.length));
      var sections = rows ? [] : parse(d.thread);
      el.className = '';
      el.innerHTML = rows ? renderPanels(withTrendingDown(d.panels, d.minutes_changes), d.lines || []) + renderLines(d.lines || []) : sections.length ? renderSections(sections)
        : '<div class="feed">' + d.thread.map(function (t) { return F.card(t, null, ''); }).join('') + '</div>';
      if (d.first_tweet_id) { var a = document.getElementById('on-x'); a.href = F.X + d.first_tweet_id; a.style.display = 'flex'; }
    })
    .catch(function () { noDate(); document.getElementById('thread').innerHTML = '<p class="msgc">Couldn\'t load the recap. Try again in a minute.</p>'; });
})();
