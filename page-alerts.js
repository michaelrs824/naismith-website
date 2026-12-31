(function () {
  var API = 'https://naismith-api-production.up.railway.app';
  var F = window.NaismithFeed, PAGE = 20, shown = 0, all = [], view = [];
  var state = {k: 'all', q: ''};   // newest first, always (spec 38: no sort menu)

  function dayLabel(iso) {
    var d = new Date(iso), today = new Date(), y = new Date();
    y.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'});
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function apply() {
    var q = norm(state.q.trim());
    view = all.filter(function (c) {
      if (state.k === 'mine') { if (!c.mine()) return false; }
      else if (state.k !== 'all' && c.kind !== state.k) return false;
      return !q || c.hay.indexOf(q) >= 0;
    });
    shown = 0;
    render();
  }
  function render() {
    shown = Math.min(view.length, shown + PAGE);
    var html = [], last = null;
    view.slice(0, shown).forEach(function (c) {
      // the day, once the list leaves today: today's cards say "9m ago" themselves
      var day = dayLabel(c.ts);
      if (day !== last) { if (day !== 'Today') html.push('<h2 class="day">' + F.esc(day) + '</h2>'); last = day; }
      html.push(c.html);
    });
    document.getElementById('list').innerHTML = view.length
      ? '<div class="feed" style="margin-top:0">' + html.join('') + '</div>'
      : emptyText();
    if (F.settleOver) F.settleOver(document.getElementById('list'), API);
    var more = document.getElementById('more');
    more.style.display = shown < view.length ? 'flex' : 'none';
    more.textContent = 'Show more (' + (view.length - shown) + ' left)';
  }
  function emptyText() {
    var q = state.q.trim();
    if (q && state.k === 'all') {
      return '<p class="msgc">No alerts for “' + F.esc(q) + '” in the last week. <a href="/app.html?player=' +
        F.esc(encodeURIComponent(q)) + '#lookup">Look up ' + F.esc(q) + '</a></p>';
    }
    if (state.k === 'mine' && !q) return '<p class="msgc">No alerts for your starred players in the last week.</p>';
    return '<p class="msgc">No alerts match. Try another filter or name.</p>';
  }
  function counts() {
    var n = {all: all.length, out: 0, gtd: 0, exit: 0, back: 0, mine: 0};
    all.forEach(function (c) { if (n[c.kind] !== undefined) n[c.kind]++; if (c.mine()) n.mine++; });
    Array.prototype.forEach.call(document.querySelectorAll('#filters .chip[data-k]'), function (b) {
      b.hidden = b.dataset.k !== 'all' && !n[b.dataset.k] && b.dataset.k !== state.k && !(b.dataset.k === 'mine' && window.NaismithWatch.names().length);  // no empty filters
      b.setAttribute('aria-pressed', String(b.dataset.k === state.k));
    });
  }

  document.getElementById('more').addEventListener('click', render);
  Array.prototype.forEach.call(document.querySelectorAll('#filters .chip[data-k]'), function (b) {
    b.addEventListener('click', function () { state.k = b.dataset.k; counts(); apply(); });
  });
  // The search box opens from the last chip; closing it clears the search
  var qBox = document.getElementById('q'), qBtn = document.getElementById('q-open');
  qBtn.addEventListener('click', function () {
    qBox.hidden = !qBox.hidden;
    qBtn.setAttribute('aria-expanded', String(!qBox.hidden));
    if (!qBox.hidden) qBox.focus();
    else if (qBox.value) { qBox.value = ''; state.q = ''; apply(); }
  });
  var qTimer;
  document.getElementById('q').addEventListener('input', function (e) {
    clearTimeout(qTimer); var v = e.target.value; qTimer = setTimeout(function () { state.q = v; apply(); }, 120);
  });
  if (location.hash === '#mine') state.k = 'mine';
  if (state.k === 'mine' && !window.NaismithWatch.names().length) state.k = 'all';
  document.addEventListener('watchchange', function () { if (all.length) { counts(); if (state.k === 'mine') apply(); } });
  fetch(API + '/public/alerts?site=true&hours=168&limit=200')
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(function (data) {
      F.useLook(data);  // look E: off unless the server's look_e is on
      (data.alerts || []).forEach(function (a) {
        var h = F.alertCard(a);
        if (!h) return;
        var p = F.info(a) || {}, ev = a.event || {};
        var kind = p.kind || (ev.event_type === 'INJURY_RETURN' ? 'back' : ev.event_type === 'INJURY_OUT' ? 'out' : 'gtd');
        var picks = (p.picks || []).map(function (x) { return x.name; }).join(' ');
        var people = [ev.player_name].concat((p.picks || []).map(function (x) { return x.name; }));
        all.push({ts: a.timestamp, html: h, kind: kind,
                  mine: function () { return people.some(function (x) { return window.NaismithWatch.has(x); }); },
                  hay: norm([ev.player_name, ev.player_team, picks].join(' '))});
      });
      counts();
      var on = document.querySelector('#filters [aria-pressed="true"]');
      if (on && on.dataset.k !== 'all') on.parentNode.scrollLeft = on.offsetLeft - 16;   // #mine: its chip in sight
      if (!all.length) { document.getElementById('list').innerHTML = '<p class="msgc">No alerts in the last week.</p>'; return; }
      apply();
    })
    .catch(function () {
      document.getElementById('list').innerHTML = '<p class="msgc">Couldn\'t load alerts. Try again in a minute.</p>';
    });
})();
