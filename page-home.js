(function () {
  var API = 'https://naismith-api-production.up.railway.app';

  var F = window.NaismithFeed, esc = F.esc, ago = F.ago;

  // Your players: latest news for everyone starred on this device
  function renderMine() {
    var W = window.NaismithWatch, names = W.names(), box = document.getElementById('mine');
    if (!names.length) { box.hidden = true; return; }
    box.hidden = false;
    var list = document.getElementById('mine-list');
    if (!list.children.length) list.innerHTML = '<li class="what">Loading…</li>';
    Promise.all([
      // an error is an error, not "no injury news" (website QA DP-02)
      fetch(API + '/public/alerts?site=true&hours=168&limit=200').then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }),
      fetch(API + '/public/pickups').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      // each player's status now, the same answer as his page and the connector (DP-01)
      // The feed answers 30 names at a time. If it fails, the list says it couldn't load, never "no injury news" (RS-24)
      Promise.all(names.reduce(function (g, n, i) { if (i % 30) g[g.length - 1].push(n); else g.push([n]); return g; }, []).map(function (g) {
        return fetch(API + '/public/status?players=' + encodeURIComponent(g.join(','))).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); });
      })).then(function (all) { return {players: all.reduce(function (o, d) { return o.concat(d.players || []); }, [])}; })
    ]).then(function (res) {
      var alerts = res[0].alerts || [], board = res[1] || {}, now = {};
      ((res[2] || {}).players || []).forEach(function (p) { now[W.key(p.player)] = p; if (p.matched_from) now[W.key(p.matched_from)] = p; });
      var LABEL = {out: 'Out', doubtful: 'Doubtful', questionable: 'Questionable', probable: 'Probable'};
      list.innerHTML = names.map(function (n) {
        var k = W.key(n), latest = null, inj = null, pick = null, st = now[k];
        alerts.forEach(function (a) { if (!latest && W.key((a.event || {}).player_name) === k) latest = a; });
        (board.injuries || []).forEach(function (i) { if (W.key(i.player) === k) inj = i; });
        (board.pickups || []).forEach(function (p) { if (W.key(p.player) === k) pick = p; });
        var what, cls = 'quiet', len = '', when = '';
        if (st) {
          if (LABEL[st.status]) {
            what = LABEL[st.status];
            if (st.status === 'out' || st.status === 'doubtful') len = F.timelineWords({duration: st.timeline, out_length: st.out_length, reevaluation_was_due: st.reevaluation_was_due});   // "6 to 8 weeks", "to be re-evaluated around Dec 30": Tonight's words
            cls = {out: 'out', doubtful: 'dbt', questionable: 'gtd', probable: 'ok'}[st.status];
            if (latest) when = ago(latest.timestamp);
          } else if (st.stale) what = 'No report yet';   // last ruled on for a finished game: his page's answer (SA-24)
          else { what = st.status === 'available' ? 'Available' : (latest ? 'No current news' : 'No injury news this week'); if (st.status === 'available') cls = 'ok'; }
        } else if (inj) {
          what = inj.status === 'DOUBTFUL' ? 'Doubtful' : 'Out'; len = F.timelineWords(inj); cls = inj.status === 'DOUBTFUL' ? 'dbt' : 'out';
          if (latest) when = ago(latest.timestamp);
        } else if (latest) {
          var p = F.info(latest) || {};
          what = p.status || 'News';
          cls = p.kind === 'out' || p.kind === 'exit' ? 'out' : p.kind === 'gtd' ? 'gtd' : 'ok';
          when = ago(latest.timestamp);
        } else what = 'No injury news this week';
        var rv = pick && F.shownValue(pick);   // one number per pickup: his average since the absence began, or the gain
        var extra = rv && rv.num ? 'Pickup: ' + (rv.up ? '' : 'avg ') + rv.num + ' FPTS/g' + (rv.since ? ' since ' + rv.since : '') : '';
        // his page when the status feed gives one (no page, or an older feed: the name stays plain text)
        return '<li class="p-row"' + (rv && rv.form ? ' data-form' : '') + '>' + W.star(n) + '<div class="p-b">' + F.nameHtml(n, st && st.url ? F.pageUrl(st, n) : '') + '<span class="tgs">' + F.badge(what, cls, '', len) + F.tag(extra, rv && rv.up ? 'up' : '') + '</span></div>' +
          (when ? '<span class="p-e">' + F.tag(when) + '</span>' : '') + '</li>';
      }).join('');
    }).catch(function () { list.innerHTML = '<li class="what">Couldn\'t load your players. Try again in a minute.</li>'; });
  }
  renderMine();
  document.addEventListener('watchchange', function () { setTimeout(renderMine, 50); });

  fetch(API + '/public/alerts?site=true&hours=168&limit=20')
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (data) {
      F.useLook(data);  // look E: off unless the server's look_e is on
      if (data.last_alert_at) {
        var la = document.getElementById('live-text');
        la.textContent = 'Last alert ' + ago(data.last_alert_at); la.hidden = false;
      }
      var html = [], seen = {};
      (data.alerts || []).forEach(function (a) {  // newest first
        var ev = a.event || {}, who = ev.player_name;
        if (html.length >= 6 || seen[who]) return;  // phones show 5 (site.css)
        seen[who] = true;  // one card per player, his latest news
        // A back-in-game reply reads oddly on its own, and his earlier exit is stale.
        if (ev.event_type === 'INJURY_RETURN') return;
        var c = F.alertCard(a);
        if (c) html.push(c);
      });
      if (html.length) {
        var feed = document.getElementById('feed');
        feed.innerHTML = html.join('');
        if (F.settleOver) F.settleOver(feed, API);
      }
    })
    .catch(function () { /* keep the examples */ });

})();
