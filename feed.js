/* Shared by the homepage and /alerts.html: posted alerts as site cards (read back from the tweet text). */
// Calls to the Naismith API give up after 15 s, so a hung request ends in each page's existing
// "Couldn't load…" message instead of "Loading…" forever (website QA DP-08, L-07).
(function () {
  var f = window.fetch;
  if (!f || !window.AbortController) return;
  window.fetch = function (url, opts) {
    var u = String((url && url.url) || url);
    if ((opts && opts.signal) || u.indexOf('naismith-api-production') < 0) return f.apply(this, arguments);
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 15000);
    return f.call(this, url, Object.assign({}, opts || {}, {signal: c.signal})).finally(function () { clearTimeout(t); });
  };
})();
(function () {
  var X = 'https://x.com/NaismithAIApp/status/';
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function body(text) {
    // Hashtags are for X; on the site they're clutter.
    return esc(text.replace(/(\n\s*)?(#[A-Za-z0-9_]+\s*)+$/, '').trim());
  }
  function ago(iso) {
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }
  // His player page, /players/<slug> (same rule as slugify() in server/site_pages.py and search.js)
  function slug(name) {
    var s = String(name || '');
    try { s = s.normalize('NFKD'); } catch (e) {}
    return s.replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  // A reported timeline in plain words, the same cases as server/site_pages.py _plain_duration (/injuries):
  // 'out indefinitely' -> 'indefinitely', 'day-to-day' -> 'day to day', '6-8 weeks' -> '6 to 8 weeks',
  // 'most or all of season' -> 'most or all of the season'. '' for none.
  var SEASON = ['season-ending', 'season ending', 'rest of season', 'rest of the season', 'remainder of season',
                'remainder of the season', 'for the season', 'the season', 'season'];
  function plainDuration(duration) {
    var d = String(duration == null ? '' : duration).replace(/\s+/g, ' ').trim();
    d = d.replace(/^(?:out|sidelined)\s+(?:for\s+)?/i, '');
    var low = d.toLowerCase().replace(/\.+$/, '');
    if (!d || ['none', 'none reported', 'unknown', 'tbd'].indexOf(low) >= 0) return '';
    if (/^indefinite(?:ly)?$/.test(low)) return 'indefinitely';
    if (/^day[- ]to[- ]day$/.test(low)) return 'day to day';
    if (/^week[- ]to[- ]week$/.test(low)) return 'week to week';
    if (SEASON.indexOf(low) >= 0) return 'for the rest of the season';
    d = d.replace(/\b(most|all|rest|part) of season\b/gi, '$1 of the season');
    return d.replace(/\b(\d+)\s*-\s*(\d+)\b/g, '$1 to $2');
  }
  // His page for a name a feed sent: the feed's own path when it has the field ("url" beside "player",
  // "player_url" beside an alert event's "player_name"; null means the site has no page for that spelling,
  // so the name stays plain text); for JSON from before the field, the slug rule above.
  function pageUrl(o, name, key) {
    key = key || 'url';
    if (o && Object.prototype.hasOwnProperty.call(o, key)) {
      var u = o[key];
      return typeof u === 'string' && /^\/players\/[a-z0-9-]+$/.test(u) ? u : null;
    }
    var s = slug(name);
    return s ? '/players/' + s : null;
  }
  // A player's name as a link to his page (class "pn", site.css), keeping the element's own class;
  // without a page, the same element as plain text.
  function nameLink(name, url, cls) {
    if (url) return '<a class="' + (cls ? cls + ' ' : '') + 'pn" href="' + esc(url) + '">' + esc(name) + '</a>';
    return cls ? '<span class="' + cls + '">' + esc(name) + '</span>' : esc(name);
  }
  function lookupLink(name, url) {
    return '<a class="ac-look" href="' + esc(url || '/players/' + slug(name)) + '">Look up ' + esc(name) + '</a>';
  }
  function card(text, link, when, linkLabel, look) {
    return '<article class="tweet">' +
      '<div class="tweet-head"><div class="logo">N</div><div class="tweet-who"><b>Naismith AI</b><span>@NaismithAIApp</span></div></div>' +
      '<div class="tweet-body">' + body(text) + '</div>' +
      '<div class="tweet-foot"><span>' + esc(when || '') + '</span>' + (look || '') +
      (link ? '<a href="' + link + '" target="_blank" rel="noopener">' + esc(linkLabel || 'View on X') + ' →</a>' : '') +
      '</div></article>';
  }

  // Alerts posted before tweet text was saved: rebuild only the first line,
  // the same way the X poster does, and send readers to X for the pickups.
  var EMOJI = {INJURY_OUT: '🚨', INJURY_DOUBTFUL: '🔴', INJURY_QUESTIONABLE: '⚠️'};
  var LABEL = {INJURY_OUT: 'OUT', INJURY_DOUBTFUL: 'Doubtful', INJURY_QUESTIONABLE: 'Questionable'};
  var DONE = /\b(did not return|won'?t return|will not return|ruled out for the (rest|remainder))\b/i;
  var EXIT = /locker room|\bexited\b|\bleft\b[^.()]{0,60}\bgame\b|\b(helped|carted|stretchered) off\b/i;
  function headline(a) {
    var ev = a.event || {}, t = ev.event_type, d = ev.detail || '';
    if (!LABEL[t]) return null;
    var emoji = EMOJI[t], label = LABEL[t];
    if (DONE.test(d)) { emoji = '🚑'; label = "Won't return"; }
    else if (EXIT.test(d)) { emoji = '🚑'; label = 'Left game'; }
    var s = emoji + ' ' + ev.player_name + (ev.player_team ? ' (' + ev.player_team + ')' : '') + ' — ' + label;
    var dur = plainDuration(ev.duration_estimate);
    if (dur) s += ' (' + dur + ')';
    if (a.avg_fpts >= 10) s += ' | ' + Math.round(a.avg_fpts) + ' FPTS/g';
    return s;
  }


  // ── My players: a watchlist kept on this device (no account) ──
  var KEY = 'naismith.watch';
  function nkey(n) { return String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); }
  // When storage is blocked (private mode, some in-app browsers) the list lives in memory for this page view,
  // so the star still works; nothing is shown about it (device QA, Nov 26).
  var mem = null;
  var W = {
    load: function () {
      if (mem) return mem.slice();
      try { var l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
    },
    save: function (l) {
      try { localStorage.setItem(KEY, JSON.stringify(l)); mem = null; return true; }
      catch (e) { mem = l.slice(); return true; }
    },
    key: nkey,
    has: function (n) { var k = nkey(n); return W.load().some(function (x) { return nkey(x) === k; }); },
    names: function () { return W.load(); },
    toggle: function (n) {
      var k = nkey(n), l = W.load(), i = -1;
      l.forEach(function (x, j) { if (nkey(x) === k) i = j; });
      if (i >= 0) l.splice(i, 1); else l.push(n);
      W.save(l);  // falls back to memory when storage is blocked
      document.dispatchEvent(new CustomEvent('watchchange', {detail: {player: n, on: i < 0}}));
      return i < 0;
    },
    star: function (n) {
      var on = W.has(n);
      // one fixed name; aria-pressed carries the state (website QA SA-16)
      return '<button type="button" class="star" data-player="' + esc(n) + '" aria-pressed="' + on + '" aria-label="' +
        esc(n) + ' in Your players" title="' + (on ? 'In Your players' : 'Add to Your players') + '">' +
        (on ? '★' : '☆') + '</button>';
    }
  };
  // One click handler for every star on the page
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.star');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var n = b.getAttribute('data-player'), on = W.toggle(n);
    Array.prototype.forEach.call(document.querySelectorAll('.star'), function (s) {
      if (nkey(s.getAttribute('data-player')) === nkey(n)) {
        s.setAttribute('aria-pressed', String(on)); s.textContent = on ? '★' : '☆';
        s.setAttribute('aria-label', n + ' in Your players');  // fixed name; aria-pressed carries the state (SA-16)
        s.title = on ? 'In Your players' : 'Add to Your players';
      }
    });
  });
  window.NaismithWatch = W;

  // Stars already in the page's HTML (the server-rendered player page): show the saved state.
  // They ship hidden, so a visitor without JavaScript never sees a button that does nothing.
  function syncStars() {
    Array.prototype.forEach.call(document.querySelectorAll('.star[data-player]'), function (s) {
      var on = W.has(s.getAttribute('data-player'));
      s.setAttribute('aria-pressed', String(on)); s.textContent = on ? '★' : '☆';
      s.title = on ? 'In Your players' : 'Add to Your players';
      s.hidden = false;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-watch-ui][hidden]'), function (el) { el.hidden = false; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncStars); else syncStars();
  window.addEventListener('storage', function (e) { if (e.key === KEY) syncStars(); });  // starred in another tab

  // Read a posted tweet back into its parts: headline, news, pickups, source.
  var HEAD = /^(\S+)\s+(.+?)\s+\(([A-Z]{2,4})\)\s+—\s+(.+?)(?:\s+\|\s+(\d+(?:\.\d)?)\s+(?:proj\.\s+)?FPTS\/g)?$/;  // also reads '34.6 proj. FPTS/g' (QA-074)
  var PICK = /^(🔥|🎯|👀)\s+(.+?)\s+(?:\((?:PG|SG|SF|PF|C)(?:\/(?:PG|SG|SF|PF|C))*\)\s+)?\((?:\+([\d.]+) FPTS\/g|(more minutes))\)\s+—\s+(.+)$/;  // '(more minutes)': no number for a gain under +3 (D-22); an optional position (12/12)
  // Status-first alert text (Michael 12/11 and 12/12; Dev alert-fixes-1212). The old patterns above stay for older posts.
  // "🚨 OUT tonight vs ATL: Cade Cunningham (DET, PG) · knee, at least 2 weeks"
  var HEAD2 = /^(\S+)\s+([^:]+):\s+(.+?)\s+\(([A-Z]{2,4})(?:,\s*([A-Z]{1,2}(?:\/[A-Z]{1,2})*))?\)(?:\s+·\s+(.+))?$/;
  // "🎯 Add: Baylor Scheierman (SF), +6.3 FPTS/g (12+ team leagues) · 61% rostered"
  // a pickup hurt himself is marked before the share: "... (deep leagues) · Questionable Sun · 61% rostered" (x_pick_own_status)
  var PICK2 = /^(🎯|👀)\s+(Add|Watch):\s+(.+?)(?:\s+\(([A-Z]{1,2}(?:\/[A-Z]{1,2})*)\))?,\s+(?:\+([\d.]+) FPTS\/g|(more minutes))(?:\s+\((all leagues|12\+ team leagues|deep leagues)\))?(?:\s+·\s+(?:(?:Questionable|Probable|Doubtful)(?: (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun))?|No ruling yet))?(?:\s+·\s+(\d+)% rostered)?$/;
  // spec 29 G role pick on X (12/18+): "👀 Kris Murray (PF), 20.4 FPTS/g since Nov 21", with or without "Add:"/"Watch:"
  // and a tag/rostered tail. No date (D-346, then always with its Add or Watch): his current form, "👀 Watch: Clint Capela (C), 16.8 FPTS/g". Unread, these lines fell into the card's news paragraph and the picks showed twice (12/20).
  var PICK3 = /^(🔥|🎯|👀)\s+(?:(Add|Watch):\s+)?(.+?)(?:\s+\(([A-Z]{1,2}(?:\/[A-Z]{1,2})*)\))?,\s+([\d.]+) FPTS\/g(?: since ([A-Z][a-z]{2} \d{1,2}))?(?:\s+\((all leagues|12\+ team leagues|deep leagues)\))?(?:\s+·\s+(?:(?:Questionable|Probable|Doubtful)(?: (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun))?|No ruling yet))?(?:\s+·\s+(\d+)% rostered)?$/;
  var VERB = {Add: 'Add', Watch: 'Watch'};  // the server's verb for a pick (as X prints it); anything else: no verb
  var TAG2 = {'all leagues': 'All leagues', '12+ team leagues': '12+ team', 'deep leagues': 'Deep league'};
  var SOURCE2 = /^Source:\s+(.+?)(?:\s+·\s+#\w+)?$/;
  var SKIP2 = /^No clear pickup (?:while he's out|if he sits)\.$|^See more:/;
  var NEXT2 = /^🗓️\s*Next game:\s+(.+)$/;
  var BACK2 = /^✅\s+Back in the game:\s+(.+?)\s+\(([A-Z]{2,4})(?:,[^)]*)?\)$/;
  var KIND = {'🚨': 'out', '🔴': 'gtd', '⚠️': 'gtd', '🚑': 'exit', '✅': 'back'};
  var BACK = /^✅\s+Update:\s+(.+?)(?:\s+\(([A-Z]{2,4})\))?\s+is back\.?$/;
  function parse(text) {
    var lines = text.replace(/(\n\s*)?(#[A-Za-z0-9_]+\s*)+$/, '').trim().split('\n');
    var first = (lines[0] || '').trim(), m = first.match(HEAD), a;
    if (m) {
      // "OUT (6-8 weeks)" -> "OUT (6 to 8 weeks)": the plain timeline words used across the site
      var sw = m[4].replace(/\s*\(([^()]*)\)$/, function (x, d) { var p = plainDuration(d); return p ? ' (' + p + ')' : ''; });
      a = {kind: KIND[m[1]] || 'info', player: m[2], team: m[3], status: sw, fpts: m[5] || null,
           news: [], picks: [], source: null};
    } else if ((m = first.match(BACK))) {  // back-in-game reply: "✅ Update: Name (TEAM) is back."
      a = {kind: 'back', player: m[1], team: m[2] || '', status: 'Back in the game', fpts: null, news: [], picks: [], source: null};
    } else if ((m = first.match(BACK2))) {  // status-first back reply: "✅ Back in the game: Name (TEAM, PG)"
      a = {kind: 'back', player: m[1], team: m[2], status: 'Back in the game', fpts: null, news: [], picks: [], source: null};
    } else if ((m = first.match(HEAD2))) {  // status-first: "🚨 OUT tonight vs ATL: Name (TEAM, PG) · knee"
      a = {kind: KIND[m[1]] || 'info', player: m[3], team: m[4], status: m[2] + (m[6] ? ' · ' + m[6] : ''), word: m[2], tail: m[6] || '', fpts: null,
           news: [], picks: [], source: null};
    } else {
      return null;
    }
    lines.slice(1).forEach(function (raw) {
      var l = raw.trim(), p;
      if (!l) return;
      if ((p = l.match(PICK))) a.picks.push({name: p[2], delta: p[3] || null, more: !!p[4], tag: p[5]});
      else if ((p = l.match(PICK2))) a.picks.push({name: p[3], delta: p[5] || null, more: !!p[6], tag: TAG2[p[7]] || '', verb: p[2], owned: p[8]});
      else if ((p = l.match(PICK3)) && (p[6] || p[2])) a.picks.push({name: p[3], delta: null, more: false, tag: TAG2[p[7]] || '',
                                                   role: {num: p[5], since: p[6] || '', text: p[5] + ' FPTS/g' + (p[6] ? ' since ' + p[6] : '')}, verb: p[2] || '', owned: p[8]});
      else if (/^📰/.test(l)) a.source = cleanSource(l.replace(/^📰\s*/, ''));
      else if ((p = l.match(SOURCE2))) a.source = cleanSource(p[1].replace(/\s*·\s*$/, ''));  // the hashtag strip leaves " ·"
      else if (SKIP2.test(l)) return;
      else if ((p = l.match(NEXT2))) a.news.push('Next game: ' + p[1]);
      else a.news.push(l);
    });
    return a;
  }
  // "Underdog NBA (Underdog)" -> "Underdog NBA"; "RotoWire RSS" -> "RotoWire"
  function cleanSource(src) {
    src = String(src || '').trim();
    var m = src.match(/^(.*?)\s*\(([^)]+)\)$/);
    if (m && m[1].toLowerCase().indexOf(m[2].toLowerCase()) >= 0) src = m[1];
    if (/^NBA Official Injury Report$/i.test(src)) return 'NBA injury report';   // one name, the posts' (SW-25)
    return src.replace(/\s+RSS$/, '');
  }
  // Look E (spec 22 C2; Michael 12/16: built now, behind the server's `look_e` switch, which he turns on). Off, or
  // with no image_base, nothing below adds a byte: cards are exactly today's. On: the injured player's headshot with
  // his name as alt text, the NBA logo tile with the team's name, and the team colour only as a 4px left stripe and
  // a thin ring (D-202). A missing id hides that image; an image that fails to load is removed.
  var LOOK = null;
  var TEAM_NAMES = {ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BKN: 'Brooklyn Nets', CHA: 'Charlotte Hornets', CHI: 'Chicago Bulls',
    CLE: 'Cleveland Cavaliers', DAL: 'Dallas Mavericks', DEN: 'Denver Nuggets', DET: 'Detroit Pistons', GSW: 'Golden State Warriors',
    HOU: 'Houston Rockets', IND: 'Indiana Pacers', LAC: 'LA Clippers', LAL: 'Los Angeles Lakers', MEM: 'Memphis Grizzlies',
    MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves', NOP: 'New Orleans Pelicans', NYK: 'New York Knicks',
    OKC: 'Oklahoma City Thunder', ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHX: 'Phoenix Suns', POR: 'Portland Trail Blazers',
    SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs', TOR: 'Toronto Raptors', UTA: 'Utah Jazz', WAS: 'Washington Wizards'};
  // D-274: a team's page, /teams/<full name> (the same slug rule as player pages; /teams/raptors is a 404).
  // An abbreviation we don't know (a TBD opponent) stays plain text, never a dead link.
  function teamUrl(t) { return TEAM_NAMES[t] ? '/teams/' + slug(TEAM_NAMES[t]) : ''; }
  // "Pistons", "Trail Blazers": the team without its city
  function teamNick(t) { return (/(?:Trail )?\S+$/.exec(TEAM_NAMES[t] || '') || [''])[0]; }
  function teamLink(t) {
    var u = teamUrl(t);
    return u ? '<a class="tlink" href="' + u + '" aria-label="' + esc(t + ', ' + TEAM_NAMES[t]) + '">' + esc(t) + '</a>' : esc(t);
  }
  // Spec 29 role picks (picks_engine_on): a pick with no gain ("fpts_delta": null) whose own average since the injured
  // player's absence began is the point: basis "role" with role_since, or the same-position projection with
  // absence_start. Approved shape (copy lane 12/15, Michael's 12/15 spec): "30.0 FPTS/g since Oct 26", no "+".
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? MON[+m[2] - 1] + ' ' + (+m[3]) : '';
  }
  function roleValue(p) {
    if (!p || (p.fpts_delta != null && p.fpts_delta !== '')) return null;
    // a same-position backup's current form, until the absence has three games (D-346): one number and no date
    var form = Number(p.current_fpts_per_game);
    if (p.basis === 'projected' && p.fppg_since_absence == null && form > 0 && isFinite(form)) return {num: form.toFixed(1), since: '', form: true, text: form.toFixed(1) + ' FPTS/g'};
    var v = Number(p.fppg_since_absence), day = shortDay(p.role_since || p.absence_start);
    if (!isFinite(v) || !day || (p.basis !== 'role' && p.basis !== 'projected')) return null;
    return {num: v.toFixed(1), since: day, text: v.toFixed(1) + ' FPTS/g since ' + day};
  }
  // ── One row, one shape (spec 38) ──
  // The number at the right: his average since an absence began, in white, when the server knows it (average_since, the
  // same on every row that names him; or the role pick's own); else the gain, green with a plus. Never both.
  function shownValue(p) {
    var a = p && p.average_since, v = a ? Number(a.fppg) : NaN, day = a ? a.day || shortDay(a.since) : '';
    if (isFinite(v) && day) return {num: v.toFixed(1), since: day};
    var rv = roleValue(p);
    if (rv) return {num: rv.num, since: rv.since, form: rv.form};
    if (p && p.more_minutes === true) return {words: 'more minutes'};
    if (!p || p.fpts_delta == null || p.fpts_delta === '' || !isFinite(Number(p.fpts_delta)) || Number(p.fpts_delta) < 0.05) return null;   // nothing gained: no number
    return {num: '+' + Number(p.fpts_delta).toFixed(1), up: true};
  }
  function valueHtml(p) {
    var x = shownValue(p);
    if (!x) return '';
    if (x.words) return '<span class="v words">' + esc(x.words) + '</span>';
    // an average says so (D-354): white and green stood in one list with nothing in sight to tell them apart
    return '<span class="v' + (x.up ? ' up' : '') + '"' + (x.form ? ' data-form' : '') + '>' + esc(x.num) + '<span class="vh"> FPTS/g' + (x.up ? '' : ', average' + (x.since ? ' since ' + esc(x.since) : '')) + '</span>' + (x.up ? '' : '<span class="avg" aria-hidden="true">Avg</span>') + '</span>';
  }
  function initials(name) {
    var w = String(name || '').replace(/\b(Jr|Sr|II|III|IV)\.?$/i, '').trim().split(/\s+/);
    return ((w[0] || '').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  // His face with the team's ring; his initials while it loads, when the site has no photo, or with look E off
  function face(id, name, team) {
    var c = LOOK && LOOK.colors[team];
    return '<span class="av"' + (/^#[0-9A-Fa-f]{6}$/.test(c || '') ? ' style="--team:' + c + '"' : '') + '><span aria-hidden="true">' + esc(initials(name)) + '</span>' +
      (LOOK ? lookImg(LOOK.img, id, '', name) : '') + '</span>';
  }
  function faceStar(id, name, team) { return '<span class="av-w">' + face(id, name, team) + W.star(name) + '</span>'; }
  // Ligaments in capitals; the server sends the injury in the card's words ("left ankle")
  function injuryWords(s) { return String(s || '').replace(/\b(mcl|acl|pcl|lcl|ucl)\b/gi, function (m) { return m.toUpperCase(); }); }
  // "Until mid to late January"; a minimum the team gave says its day ("to be re-evaluated around Dec 30", the server's
  // out_length, as X and the app: "at least 1 week" is stale a day later); once the day is past, "Re-evaluation was due Dec 23"
  function timelineWords(p) {
    var due = shortDay(p.reevaluation_was_due), len = String(p.out_length || '');
    return due ? 'Re-evaluation was due ' + due : /^to be re-evaluated around /i.test(len) ? len : plainDuration(p.duration);
  }
  function etDay(s) {   // the day in New York, as the server counts an absence; a bare date is that day already
    var t = Date.parse(s || '');
    return isNaN(t) ? '' : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date(t).toLocaleDateString('en-CA', {timeZone: 'America/New_York'});
  }
  // A pickup under one absence (D-360, the Injury report's rule): his average since this very absence when the list has it
  // (Flemings 24.4 since McCollum went out, not 27.4 since Johnson did); his average since another one shows only when this
  // one began no later than a day after that average starts; otherwise what he gains here. No gain to show: the average stays.
  function forAbsence(k, since) {
    if (k && k.average_since && roleValue(k)) return Object.assign({}, k, {average_since: null});
    var a = k && k.average_since, day = etDay(since), start = a ? etDay(a.since) : '';
    if (!a || !start || (day && Date.parse(day) - Date.parse(start) <= 864e5)) return k;
    var gain = Object.assign({}, k, {average_since: null}), x = shownValue(gain);
    return x && x.up ? gain : k;
  }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  // Gold means a doubt; Probable is green, as on his own badge (product, 12/30)
  function doubt(words) { return /^probable\b/i.test(words) ? 'ok' : 'gtd'; }
  // His own status for his next game, "Questionable for Sat vs MEM" -> "Questionable Sat"; rostered in more than half of
  // ESPN's leagues: said, because the first name can be one nobody can add
  function pickNotes(p) {
    var d = String(p.status_detail || '').replace(/^(\w+) for (\w+)\b.*$/, '$1 $2');
    if (!d && /^(questionable|probable|doubtful)$/i.test(p.own_injury_status || '')) d = cap(String(p.own_injury_status).toLowerCase());
    var o = Number(p.owned);
    return (d ? '<span class="own ' + doubt(d) + '">' + esc(d) + '</span>' : '') + (o > 50 ? '<span class="own">' + Math.round(o) + '% rostered</span>' : '');
  }
  // ── No text that looks typed underneath (spec 40): the pieces, styled in site.css ──
  function tag(text, cls) { return text ? '<span class="tg' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>' : ''; }
  function tags(list) { var t = list.filter(Boolean).join(''); return t ? '<span class="tgs">' + t + '</span>' : ''; }
  // "Out" on red, "calf · at least 1 week" on its tint. "Out", "back" side by side reads as he's back: "back injury" (D-354)
  // length: a string, or a list (the timeline, then the game)
  // "re-evaluated" and "Dec 30" each stay on one line in a narrow badge
  function unsplit(s) { return esc(s).replace(/re-evaluat(?:ed|ion)/gi, '<span class="nb">$&</span>').replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d)/g, '$1\u00a0$2'); }
  function badge(word, cls, injury, length) {
    var i = injuryWords(injury), w = [/^back$/i.test(i.trim()) ? i + ' injury' : i].concat(length || []).filter(Boolean).map(unsplit);
    return '<span class="bdg ' + cls + '"><span class="s">' + esc(word) + '</span>' +
      (w.length ? '<span class="w"><span><span class="vh">, </span>' + w.join('<span aria-hidden="true"> · </span><span class="vh">, </span>') + '</span></span>' : '') + '</span>';
  }
  // His name, the link to his page over the whole row or panel; smaller from 19 letters on
  function nameHtml(name, url) {
    var c = 'p-nm' + (String(name).length >= 19 ? ' long' : '');
    return url ? '<a class="' + c + ' all" href="' + esc(url) + '">' + esc(name) + '</a>' : '<b class="' + c + '">' + esc(name) + '</b>';
  }
  // A pickup in its own panel: green for Add and If out, grey for Watch
  // url: his page when the caller knows it (null: no page), else the feed's or the slug rule
  // His own status for his next game, and rostered over half of ESPN's leagues, as tags. bare: "Questionable", where the game is above him
  function ownParts(k, bare) {
    var d = String(k.status_detail || '').replace(/^(\w+) for (\w+)\b.*$/, bare ? '$1' : '$1 $2'), o = Number(k.owned);
    if (!d && /^(questionable|probable|doubtful)$/i.test(k.own_injury_status || '')) d = cap(String(k.own_injury_status).toLowerCase());
    return [tag(d, doubt(d)), o > 50 ? tag(Math.round(o) + '% rostered') : ''];
  }
  function ownTags(k) { return tags(ownParts(k, true)); }
  function pickPanel(k, word, green, url) {
    return '<div class="pkp' + (green ? ' add' : '') + '">' + face(k.nba_id, k.player, k.team) + '<div class="p-b"><span class="vbs">' + (word ? '<span class="vb' + (green ? ' add' : '') + '">' + esc(word) + '</span>' : '') +
      ownParts(k).join('') + '</span>' + nameHtml(k.player, url === undefined ? pageUrl(k, k.player) : url) + '</div>' + valueHtml(k) + '</div>';
  }
  // cells: [label, value]; a zero is dimmer. all: the full box score's column widths
  function strip(cells, all) {
    return cells.length ? '<dl class="bx' + (all ? '' : ' some') + '">' + cells.map(function (c) {
      return '<div' + (/^0(-0)?$/.test(String(c[1])) ? ' class="z"' : '') + '><dt>' + esc(c[0]) + '</dt><dd>' + esc(String(c[1])) + '</dd></div>'; }).join('') + '</dl>' : '';
  }
  function dayPill(iso, words) {
    return '<time class="pill-d" datetime="' + esc(iso) + '"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>' + esc(words) + '</time>';
  }
  function useLook(d) {
    FACTS = !!(d && (d.alerts || []).some(function (x) { return x && x.event && x.event.injury; }));
    LOOK = (d && d.look_e === true && typeof d.image_base === 'string' && d.image_base) ?
      {img: d.image_base, logo: typeof d.logo_base === 'string' ? d.logo_base.replace('/global/L/', '/global/D/') : '', colors: d.team_colors || {}} : null;
    return !!LOOK;
  }
  function lookImg(tpl, id, cls, alt) {
    if (!tpl || !id) return '';
    return '<img class="' + cls + '" src="' + esc(tpl.replace('{id}', String(id))) + '" alt="' + esc(alt) +
      '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';   // nav.js takes away one that doesn't load
  }
  function addLook(parts, a) {
    if (!LOOK || !parts) return;
    var ev = a.event || {};
    var c = LOOK.colors[parts.team || ev.player_team];
    parts.look = {head: ev.nba_id, logo: ev.nba_team_id, color: /^#[0-9A-Fa-f]{6}$/.test(c || '') ? c : ''};
  }
  // The line under a card whose injury isn't current any more (feed injury_over, C-07). That flag also comes on when a
  // ruling was only for a game that is over, and then nobody has said he is back (SW-20: Anthony Davis, the morning after).
  // 'back': he has played or been cleared, with the green dot of a back card. 'norule': his page's words, no dot.
  // Until his status is read ('ask') the line keeps its height and says nothing.
  var OVER = {};   // nkey(name) -> 'back', 'norule' or '' (his status fits neither: no line); 'ask' while it is being read
  function overLine(kind, name) {
    if (kind === 'back') return '<p class="ac-over"><i></i>No longer out. No pickups now.</p>';
    if (kind === 'norule') return '<p class="ac-over">No ruling yet for the next game.</p>';
    return '<p class="ac-over" data-over="' + esc(name) + '">&nbsp;</p>';
  }
  // This feed doesn't say why a row is stale, and the official report for a game (out from the evening before) may list him
  // available or leave him out. So "No ruling yet" is said only while his next game is after tomorrow; nearer, no line.
  // now: a Date, only for tests.
  function rulingDue(st, now) {
    var m = /^(\d\d)\/(\d\d) /.exec(st.next_game || '');   // "12/26 at UTA, 5:00 PM ET"
    if (!m) return true;
    var d = {};
    new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric'})
      .formatToParts(now || new Date()).forEach(function (p) { d[p.type] = +p.value; });
    var today = Date.UTC(d.year, d.month - 1, d.day), game = Date.UTC(d.year, m[1] - 1, +m[2]);
    if (game < today - 60 * 864e5) game = Date.UTC(d.year + 1, m[1] - 1, +m[2]);   // December to January
    return game - today <= 864e5;
  }
  function overKind(st) {
    if (st.stale) return rulingDue(st) ? '' : 'norule';
    return st.status === 'available' || st.status === 'no_current_injury_news' ? 'back' : '';
  }
  // Call after putting cards in the page: fills the blank lines in root from /public/status (30 names at a time), once
  // per player and visit. If it can't be read the line goes, until the next visit: never "No longer out" unread.
  function settleOver(root, api) {
    function each(fn) {
      Array.prototype.forEach.call(root.querySelectorAll('.ac-over[data-over]'), function (el) { fn(el, nkey(el.getAttribute('data-over'))); });
    }
    function paint() {
      each(function (el, k) {
        if (OVER[k] === 'ask') return;
        if (OVER[k]) el.outerHTML = overLine(OVER[k]); else el.remove();
      });
    }
    var names = [];
    each(function (el, k) {
      if (OVER[k] === undefined) { OVER[k] = 'ask'; names.push(el.getAttribute('data-over')); }
    });
    paint();
    for (var i = 0; i < names.length; i += 30) (function (g) {
      fetch(api + '/public/status?players=' + encodeURIComponent(g.join(',')))
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (d) {
          (d.players || []).forEach(function (p) { OVER[nkey(p.player)] = overKind(p); if (p.matched_from) OVER[nkey(p.matched_from)] = overKind(p); });
          g.forEach(function (n) { if (OVER[nkey(n)] === 'ask') OVER[nkey(n)] = ''; });
          paint();
        })
        .catch(function () {
          g.forEach(function (n) { if (OVER[nkey(n)] === 'ask') OVER[nkey(n)] = ''; });
          paint();
        });
    })(names.slice(i, i + 30));
  }
  // His name over one badge (status, injury, timeline, game), team and time as tags, up to three pickups in their panels
  // with one number each, and the source, which opens the original post (spec 40). The rest is on a player's page.
  function structured(a, link, when, linkLabel) {
    // nobody has ruled on a questionable or doubtful player: his pickups are for if he's out, as on Tonight and the Injury report
    var L = a.look, src = a.source || linkLabel, b = a.badge, ruled = a.kind !== 'gtd';
    var cls = a.kind === 'back' ? 'ok' : a.kind === 'out' || a.kind === 'exit' ? 'out' : a.kind === 'gtd' ? (/^doubtful/i.test(b.s) ? 'dbt' : 'gtd') : 'quiet';
    return '<article class="acard n40 k-' + a.kind + (L ? ' look-e' : '') + '"' + (L && L.color ? ' style="--team:' + L.color + '"' : '') + '>' +
      '<div class="p-row">' + faceStar(L && L.head, a.player, a.team) + '<div class="p-b">' + nameHtml(a.player, a.url) + '<span class="tgs">' + badge(b.s, cls, b.injury, b.rest) + '</span></div>' +
        '<span class="p-e tgs">' + tag(a.team) + tag(when) + '</span></div>' +
      a.picks.slice(0, 3).map(function (p) {
        return pickPanel(Object.assign({}, p.row, {player: p.name, team: p.row.team || a.team}), ruled ? p.verb : p.verb && 'If out', p.verb === 'Add' || !ruled, p.url || null);
      }).join('') +
      // no pickups now: he's back from this injury, or his last ruling was for a finished game (SW-20)
      (a.over ? overLine(a.over, a.player) : '') +
      (src ? '<div class="ac-src">' + (link ? '<a class="tg src" href="' + link + '" target="_blank" rel="noopener">' + esc(src) + (a.source ? '<span class="vh">, original post</span>' : '') + '</a>' : a.source ? tag(a.source) : '') + '</div>' : '') +
      '</article>';
  }
  // "OUT Sat vs MEM" and the feed's facts as a badge: "Out" | "knee · at least 1 week · Sat vs MEM". The injury is the
  // server's (D-327: an illness or a personal reason only when the league's report gives it). A feed from before that field
  // (no alert in it has one): the words the post has, as before.
  var FACTS = false;
  // at: when it was posted. "tonight" is that day's game: once the day has turned, its weekday ("Sat vs DET")
  function statusParts(parts, ev, at) {
    var et = function (d, o) { return d.toLocaleDateString('en-US', Object.assign({timeZone: 'America/New_York'}, o)); }, d = new Date(at || NaN);
    var w = String(parts.word || parts.status || '').replace(/\btonight\b/i, function (x) { return isNaN(d) || et(d) === et(new Date()) ? x : et(d, {weekday: 'short'}); }), tl = timelineWords({duration: ev.duration_estimate, out_length: ev.out_length, reevaluation_was_due: ev.reevaluation_was_due}), m = w.match(/^(.*?)\s*\(([^()]*)\)$/);
    if (m) { w = m[1]; tl = tl || m[2]; }
    m = w.match(/^(out|doubtful|questionable|probable|won'?t return|left (?:the )?game|back in the game)\b[\s·,]*(.*)$/i);
    var s = cap((m ? m[1] : w).toLowerCase()), game = m ? m[2] : '';
    if (!FACTS && parts.tail) return {s: s, injury: parts.tail, rest: [game]};
    return {s: s, injury: injuryWords(ev.injury), rest: [parts.kind === 'out' || parts.kind === 'gtd' ? tl : '', game]};
  }

  // The unserved Pickups page's note (alert cards no longer show category lines: spec 38, they are on his page)
  var CAT_NOTE = 'Categories: our projected extra stats per game while the injured player is out.';
  // Each name on a card gets its page: the alert's player from event.player_url, each pickup from the
  // url of the recommendation with his name (nkey). A name the feed doesn't list: no link once the feed
  // has the fields; the slug rule for older JSON.
  function addUrls(parts, a) {
    var ev = a.event || {}, recs = a.recommendations || [];
    var fresh = Object.prototype.hasOwnProperty.call(ev, 'player_url');
    function find(name, list, key, nameKey) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && nkey(list[i][nameKey]) === nkey(name)) return pageUrl(list[i], name, key);
      }
      return fresh ? null : pageUrl(null, name);
    }
    parts.url = find(parts.player, [ev], 'player_url', 'player_name');
    parts.picks.forEach(function (p) { p.url = find(p.name, recs, 'url', 'player'); });
  }
  // QA-119 (Michael's priority 12/14; spec 29 G, first step): a card's pickups come from the feed's own fields
  // when the server marks them as exactly the card's ("card_picks", /public/alerts?site=true): recommendations[]
  // in their order, the tag's mark (D-198), the gain to one decimal or "more minutes" ("more_minutes": true) and
  // each name's page. So an alert that was never posted shows its pickups too. Older JSON (no card_picks): the
  // pickups are read back from the post's text, as before.
  function recPicks(recs) {
    var out = [];
    (Array.isArray(recs) ? recs : []).forEach(function (r) {
      if (!r || !r.player) return;
      var tag = r.tag || '', d = Number(r.fpts_delta || 0), more = r.more_minutes === true;
      var rv = roleValue(r);
      if (!more && !rv && !isFinite(d)) return;
      out.push({name: r.player, row: r, delta: more || rv ? null : d.toFixed(1), more: more, role: rv, tag: tag,
                url: pageUrl(r, r.player), verb: VERB[r.verb] || ''});  // spec 29 G: the X verb (Michael 12/20: cards follow Add/Watch)
    });
    return out;
  }
  function cardParts(a) {
    var parts = parse(a.tweet_text || headline(a) || '');
    if (parts && a.card_picks === true) {
      var said = parts.picks;   // the post's own lines: their rostered share, for a row that comes without one
      parts.picks = recPicks(a.recommendations);
      parts.picks.forEach(function (p) {
        var s = p.row.owned == null && said.filter(function (x) { return x.owned && nkey(x.name) === nkey(p.name); })[0];
        if (s) p.row = Object.assign({}, p.row, {owned: s.owned});
      });
    }
    return parts;
  }
  // A game on tonight's list that was called off: its own state, or ESPN's word for it in the detail
  function calledOff(g) { return !!g && (g.state === 'postponed' || /^(postponed|cancell?ed)$/i.test(g.detail || '')); }

  // Pages that start with class "loading" (site.css, "Pages hold still"): what follows the list shows once the list has
  // changed for the first time, rows or a message. The callback runs before the browser paints.
  (function () {
    var root = document.documentElement, el = document.querySelectorAll('[data-load]');
    if (!el.length || !window.MutationObserver) { root.classList.remove('loading'); return; }
    var seen = new MutationObserver(function () { root.classList.remove('loading'); seen.disconnect(); });
    Array.prototype.forEach.call(el, function (n) { seen.observe(n, {childList: true}); });
  })();

  // The i's sentence on white numbers, as it opens: with a current-form number on the page (data-form) it says so too (D-346)
  var WHITE = 'Green with a plus is a gain. White is the player\'s average since the absence began', FORM = ', or current form in its first two games';
  document.addEventListener('click', function (e) {
    var s = e.target.closest && e.target.closest('details.info > summary');
    if (!s) return;
    var says = WHITE + (document.querySelector('[data-form]') ? FORM : '') + '.';
    Array.prototype.forEach.call(s.parentNode.querySelectorAll('li'), function (li) {
      if ((li.textContent === WHITE + '.' || li.textContent === WHITE + FORM + '.') && li.textContent !== says) li.textContent = says;
    });
  }, true);

  window.NaismithFeed = {
    tag: tag, tags: tags, badge: badge, nameHtml: nameHtml, pickPanel: pickPanel, strip: strip, dayPill: dayPill,
    CAT_NOTE: CAT_NOTE,
    catNote: function () { return '<p class="cat-note">' + esc(CAT_NOTE) + '</p>'; },
    esc: esc, ago: ago, calledOff: calledOff, card: card, X: X, parse: parse, cleanSource: cleanSource, slug: slug, plainDuration: plainDuration,
    pageUrl: pageUrl, nameLink: nameLink, teamUrl: teamUrl, teamLink: teamLink,
    // Look E: pass each /public/alerts response before drawing its cards; off unless look_e is true (spec 22 C2)
    useLook: useLook,
    // spec 29 role picks: {num, since, text} for a no-gain pick, else null
    roleValue: roleValue, teamUrl: teamUrl, teamNick: teamNick, ownTags: ownTags, doubt: doubt, injuryWords: injuryWords, slug: slug,
    // spec 38: one number, a face, the injury and the timeline in the site's words
    shownValue: shownValue, valueHtml: valueHtml, face: face, faceStar: faceStar, injuryWords: injuryWords, timelineWords: timelineWords, forAbsence: forAbsence, pickNotes: pickNotes, cap: cap,
    // Look E pieces for pages that draw their own rows (Tonight): '' while the switch is off
    lookHead: function (id, name, cls) { return LOOK ? lookImg(LOOK.img, id, cls || 'ac-ph', name) : ''; },
    lookLogo: function (id, team) { return LOOK ? lookImg(LOOK.logo, id, 'ac-logo', TEAM_NAMES[team] || team) : ''; },
    lookColor: function (team) { var c = LOOK && LOOK.colors[team]; return LOOK && /^#[0-9A-Fa-f]{6}$/.test(c || '') ? c : ''; },
    // After drawing cards: the lines that need the player's status (SW-20)
    settleOver: settleOver, rulingDue: rulingDue,
    // The parsed parts behind a card (also for alerts posted before tweet text was saved)
    info: function (a) { return cardParts(a); },
    // One posted alert as a card; null when there's nothing to show.
    // opts.when: replaces the "4h ago" text (the alerts page adds the day when it isn't sorted by time)
    // opts.lookup: adds a "Look up <player>" link to his player page, /players/<slug> (alerts page)
    alertCard: function (a, opts) {
      opts = opts || {};
      var text = a.tweet_text || headline(a);
      if (!text) return null;
      var link = /^\d+$/.test(a.tweet_id || '') ? X + a.tweet_id : null, label = 'Original post';  // its numbers are as posted (C-07)
      var parts = cardParts(a), when = opts.when || ago(a.timestamp);
      var who = (parts && parts.player) || (a.event || {}).player_name;
      if (parts) addUrls(parts, a);
      var lookUrl = parts ? parts.url : pageUrl(a.event, who, 'player_url');
      var look = opts.lookup && who && lookUrl ? lookupLink(who, lookUrl) : '';  // never a link to a page that 404s
      if (parts && !parts.source) parts.source = cleanSource((a.event || {}).source);  // the tweet had no room for it, or predates saved text
      // the feed's own no_ruling_yet (true or false) settles which line it is; without it, settleOver asks
      if (parts && !parts.picks.length) {
        if (a.no_ruling_yet === true) parts.over = 'norule';
        else if (a.injury_over === true) parts.over = a.no_ruling_yet === false ? 'back' : 'ask';
      }
      if (parts) {
        // never posted: the game's day comes from the report's sentence, "is out for Saturday's game." -> "Out Sat" (SW-25)
        var gd = !a.tweet_text && !/ /.test(parts.word || parts.status || '') && /\bfor (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day's game\b/.exec((a.event || {}).detail || '');
        if (gd) parts.word = (parts.word || parts.status) + ' ' + gd[1].slice(0, 3);
        parts.badge = statusParts(parts, a.event || {}, a.timestamp);
        // a pickup read back from an older post: its own words as the row, with today's row for his status and rostered share
        parts.picks.forEach(function (p) {
          if (p.row) return;
          var now = (a.recommendations || []).filter(function (x) { return x && nkey(x.player) === nkey(p.name); })[0] || {};
          p.row = {fpts_delta: p.delta, more_minutes: p.more, status_detail: now.status_detail, own_injury_status: now.own_injury_status, owned: now.owned == null ? p.owned : now.owned, average_since: now.average_since};
          if (p.role && !p.role.since) { p.row.average_since = null; p.row.basis = 'projected'; p.row.current_fpts_per_game = p.role.num; }
          else if (p.role && !p.row.average_since) p.row.average_since = {fppg: p.role.num, day: p.role.since};
        });
      }
      addLook(parts, a);
      return parts ? structured(parts, link, when, label) : card(text, link, when, label, look);
    }
  };
})();
