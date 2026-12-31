(function () {
  var W = window.NaismithWatch;
  var API = 'https://naismith-api-production.up.railway.app';
  var SHOW = {std: ['All leagues'], '12': ['All leagues', '12+ team'], deep: ['All leagues', '12+ team', 'Deep league']};
  var filter = 'deep', board = null;
  try { filter = localStorage.getItem('pickupsLeague') || 'deep'; } catch (e) {}

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function ago(iso) { return window.NaismithFeed.ago(iso); }
  // A name as a link to his page: the feed's "url" (null: plain text), else the slug rule (feed.js)
  function pn(o, cls) { var F = window.NaismithFeed; return F.nameLink(o.player, F.pageUrl(o, o.player), cls); }
  function names(list) {
    var n = list.map(function (b) { var d = window.NaismithFeed.plainDuration(b.duration); return '<b>' + pn(b) + '</b>' + (d ? ' (' + esc(d) + ')' : ''); });
    return n.length < 3 ? n.join(' and ') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  }
  function why(because) {
    because = because || [];  // a spec 29 role pick can come without "because"
    var out = because.filter(function (b) { return b.status !== 'DOUBTFUL' && b.status !== 'QUESTIONABLE'; });
    var doubt = because.filter(function (b) { return b.status === 'DOUBTFUL'; });
    var q = because.filter(function (b) { return b.status === 'QUESTIONABLE'; });
    var parts = [];
    if (out.length) parts.push(names(out) + ' out');
    if (doubt.length) parts.push(names(doubt) + ' doubtful');
    if (q.length) parts.push(names(q) + ' questionable');
    return parts.length ? 'With ' + parts.join(', and ') + '.' : '';
  }
  var LIMIT = 25, showAll = false;
  // Count line under the league-size chips: total picks in this view, not just the first 25 shown.
  var COUNT_FOR = {std: ['10-team leagues', 'All leagues picks only'], '12': ['12-team leagues', 'All leagues and 12+ team picks'],
                   deep: ['deep leagues', 'every pick']};
  function setCount(n) {
    var c = COUNT_FOR[filter], el = document.getElementById('pick-count');
    el.textContent = n ? n + (n === 1 ? ' pick' : ' picks') + ' for ' + c[0] + ' (' + c[1] + ')' : '';
  }
  function renderBoard() {
    var list = document.getElementById('picks');
    if (!board) return;
    var picks = board.pickups.filter(function (p) { return SHOW[filter].indexOf(p.tag) >= 0; });
    setCount(picks.length);
    if (!picks.length) {
      list.innerHTML = '<li class="empty">' + (board.building ? 'Updating the board…' :
        'No pickups at this league size right now.') + '</li>';
      return;
    }
    var total = picks.length;
    if (!showAll) picks = picks.slice(0, LIMIT);
    list.innerHTML = picks.map(function (p) {
      return '<li class="pick"><div class="pick-top">' + W.star(p.player) + '<span class="pick-who">' + pn(p, 'pick-name') + ' ' +
        '<span class="pick-meta">' + esc([p.team, p.position].filter(Boolean).join(' · ')) + '</span></span>' +
        gainHtml(p) + '</div>' +
        '<div class="pick-why">' + why(p.because) + (why(p.because) ? ' ' : '') + 'Projected for ' + p.avg_fpts.toFixed(1) + ' FPTS/g.' +
        (p.owned != null ? ' <span class="owned">Owned in ' + fmtOwned(p.owned) + ' of ESPN leagues.</span>' : '') + '</div>' +
        '<span class="pill">' + esc(p.tag) + '</span></li>';
    }).join('') + (total > picks.length ? '<li><button class="chip" id="more">Show all ' + total + '</button></li>' : '');
    var more = document.getElementById('more');
    if (more) more.addEventListener('click', function () { showAll = true; renderBoard(); });
  }
  // spec 29 role pick (no gain): "30.0 FPTS/g since Oct 26" in the gain's place; else "+N FPTS/g"
  function gainHtml(p) {
    var rv = window.NaismithFeed.roleValue(p);
    return rv ? '<span class="pick-gain">' + esc(rv.num) + '<small> FPTS/g' + (rv.since ? ' since ' + esc(rv.since) : '') + '</small></span>'
      : '<span class="pick-gain">+' + p.fpts_delta.toFixed(1) + '<small> FPTS/g</small></span>';
  }
  // Category line (server category_line, per injury only): a non-empty string, else nothing
  function catLine(p) { return typeof p.category_line === 'string' && p.category_line.trim() ? p.category_line.trim() : ''; }
  function renderInjuries() {
    var el = document.getElementById('injuries');
    if (!board.injuries.length) { el.innerHTML = '<p class="empty">No injuries with pickups right now.</p>'; return; }
    var anyCat = board.injuries.some(function (i) { return (i.pickups || []).some(function (p) { return catLine(p).indexOf('Categories:') === 0; }); });
    // one explainer above the list when any pickup has a line; the line sits inside .inj-meta, so the
    // row's spans keep their :last-child styles (the + number, the tag)
    el.innerHTML = (anyCat ? window.NaismithFeed.catNote() : '') + board.injuries.map(function (i) {
      // the name is a link inside the summary: a tap on it opens his page, a tap elsewhere on the row toggles
      return '<details class="inj"><summary><span>' + pn(i) + ' <span class="inj-meta">' +
        esc(i.team) + ' · ' + (i.status === 'DOUBTFUL' ? 'Doubtful' : 'Out') + (window.NaismithFeed.plainDuration(i.duration) ? ' ' + esc(window.NaismithFeed.plainDuration(i.duration)) : '') +
        ' · ' + i.avg_fpts.toFixed(1) + ' FPTS/g</span></span></summary><ul>' +
        i.pickups.map(function (p) {
          return '<li><span>' + pn(p) + ' <span class="inj-meta">' +
            esc(p.tag) + (p.owned != null ? ' · ' + fmtOwned(p.owned) + ' owned' : '') +
            (catLine(p) ? '<small class="cat-line">' + esc(catLine(p)) + '</small>' : '') +
            '</span></span><span>' + (window.NaismithFeed.roleValue(p) ? esc(window.NaismithFeed.roleValue(p).text) : '+' + p.fpts_delta.toFixed(1)) + '</span></li>';
        }).join('') + '</ul></details>';
    }).join('');
  }
  function fmtOwned(x) { return x < 1 ? 'under 1%' : Math.round(x) + '%'; }
  function renderLosing() {
    var L = board.losing || [], sec = document.getElementById('losing-sec');
    document.getElementById('jump-losing').hidden = !L.length;
    if (!L.length) { sec.hidden = true; return; }
    sec.hidden = false;
    document.getElementById('losing').innerHTML = L.map(function (r) {
      return '<li><div class="back-who">' + pn(r) + ' <span class="pick-meta">' + esc(r.team) + '</span></div>' +
        '<div class="back-when">Back ' + ago(r.back_since) + ' · ' + r.avg_fpts.toFixed(1) + ' FPTS/g</div><ul>' +
        r.fill_ins.map(function (f) {
          return '<li>' + W.star(f.player) + '<span>' + pn(f) + ' <span class="owned">' + esc(f.team) +
            (f.owned != null ? ' · ' + fmtOwned(f.owned) + ' owned' : '') + '</span></span><span class="minus">−' + f.fpts_delta.toFixed(1) + '</span></li>';
        }).join('') + '</ul></li>';
    }).join('');
  }
  function renderRecord(d) {
    var el = document.getElementById('record-body');
    var o = d && d.overall;
    if (!d || d.status !== 'ok' || !o) {
      el.innerHTML = '<p class="sub">We\'re still collecting enough finished games to grade our pickups. Check back soon.</p>';
      return;
    }
    var tags = ['All leagues', '12+ team', 'Deep league'].filter(function (t) { return d.by_tag[t]; });
    el.innerHTML =
      '<p class="sub">Every pickup we posted on X for a player ruled out in the last ' + d.window_days + ' days, graded on ' +
      'the pickup\'s fantasy points per game while the injured player was out (up to ' + d.eval_days + ' days, ' + d.min_games +
      '+ games), compared with the pickup\'s previous 10 games.</p>' +
      '<p class="stat"><b>' + (o.avg_actual >= 0 ? '+' : '') + o.avg_actual.toFixed(1) + ' FPTS/g</b>average gain across ' +
      o.count + ' pickups (we projected +' + o.avg_projected.toFixed(1) + '). ' + o.gained + ' of ' + o.count + ' improved.</p>' +
      '<table><thead><tr><th>Tag</th><th class="num">Pickups</th><th class="num">Projected</th><th class="num">Actual</th></tr></thead><tbody>' +
      tags.map(function (t) { var s = d.by_tag[t]; return '<tr><td>' + esc(t) + '</td><td class="num">' + s.count +
        '</td><td class="num">+' + s.avg_projected.toFixed(1) + '</td><td class="num ' + (s.avg_actual >= 0 ? 'pos' : 'neg') + '">' +
        (s.avg_actual >= 0 ? '+' : '') + s.avg_actual.toFixed(1) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<details style="margin-top:12px"><summary>Every graded pickup</summary><table><thead><tr><th>Pickup</th><th>With … out</th>' +
      '<th class="num">Proj.</th><th class="num">Actual</th></tr></thead><tbody>' +
      d.pickups.map(function (r) { return '<tr><td>' + esc(r.player) + '<div class="inj-meta">' + esc(r.date) + ' · ' + r.games +
        ' games</div></td><td>' + esc(r.injured) + '</td><td class="num">+' + r.projected.toFixed(1) + '</td><td class="num ' +
        (r.actual >= 0 ? 'pos' : 'neg') + '">' + (r.actual >= 0 ? '+' : '') + r.actual.toFixed(1) + '</td></tr>'; }).join('') +
      '</tbody></table></details>';
  }

  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (b) {
    b.setAttribute('aria-pressed', String(b.dataset.f === filter));
    b.addEventListener('click', function () {
      filter = b.dataset.f;
      try { localStorage.setItem('pickupsLeague', filter); } catch (e) {}
      Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) {
        c.setAttribute('aria-pressed', String(c === b));
      });
      renderBoard();
    });
  });

  function load() {
    fetch(API + '/public/pickups').then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        board = d;
        if (d.generated_at) {
          document.getElementById('updated').textContent = 'Updated ' + ago(d.generated_at);
        }
        renderBoard(); renderInjuries(); renderLosing();
        if (d.building && !d.pickups.length) setTimeout(load, 20000);
      })
      .catch(function () {
        document.getElementById('picks').innerHTML = '<li class="empty">Couldn\'t load pickups. Try again in a minute.</li>';
        document.getElementById('pick-count').textContent = '';
        document.getElementById('injuries').innerHTML = '<p class="empty">Couldn\'t load the injury list. Try again in a minute.</p>';
        document.getElementById('losing-sec').hidden = true;
        document.getElementById('jump-losing').hidden = true;
        document.getElementById('updated').textContent = 'Couldn\'t get the latest update';
      });
  }
  load();
  // Track record section held until calibrated pickups have been graded (Michael, 2026-11-11).
  // To bring it back: restore the #record section and call
  // fetch(API + '/public/track-record').then(r => r.json()).then(renderRecord)
})();
