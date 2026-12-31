// ═══════════════════════════════════════════
//  CONFIG
// ═══════════════════════════════════════════
const API_BASE = 'https://naismith-api-production.up.railway.app';
// Text typed by a visitor is shown as text, never as HTML (website QA L-04).
const escH = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Every request gives up after 15 s, so a hung server can't leave "Loading..." forever (L-07).
const fetchT = (url, ms = 15000) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, {signal: ctl.signal}).finally(() => clearTimeout(t));
};

// ═══════════════════════════════════════════
//  TAB NAVIGATION
// ═══════════════════════════════════════════
document.querySelectorAll('.nav-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const page = tab.dataset.page;
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll(`.nav-tab[data-page="${page}"]`).forEach(t => t.classList.add('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(`page-${page}`).classList.add('active');
    // keep the address in step, so the top menu's Lookup link always switches back here
    if (location.hash !== '#' + page) history.replaceState(null, '', location.search + '#' + page);
    // the top menu's "Lookup" is only current on the Lookup tab (website QA L-16)
    document.querySelectorAll('a[href="/app.html#lookup"]').forEach(a => {
      if (page === 'lookup') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  });
});

// The injury feed now lives on /alerts.html (same alerts, new cards, with filters and search)
if (location.hash === '#injuries') location.replace('/alerts.html');
// Deep links from the homepage, e.g. /app.html#lookup; #whatif and #what-if open What-If (L-13)
const tabFor = h => ({'whatif': 'simulator', 'what-if': 'simulator'}[h.toLowerCase()] || h.toLowerCase());
(function () {
  const page = tabFor((location.hash || '').slice(1));
  const tab = page && document.querySelector(`.nav-tab[data-page="${page}"]`);
  if (tab && document.getElementById(`page-${page}`)) tab.click();
})();
window.addEventListener('hashchange', function () {
  if (location.hash === '#injuries') { location.replace('/alerts.html'); return; }
  const page = tabFor((location.hash || '').slice(1));
  const tab = page && document.querySelector(`.nav-tab[data-page="${page}"]`);
  if (tab && document.getElementById(`page-${page}`)) tab.click();
});

// ═══════════════════════════════════════════
//  LAST ALERT (the dot beside the tabs)
// ═══════════════════════════════════════════
// The injury feed itself lives on /alerts.html. Its old hidden copy here drew the feed's text as HTML (RS-09): removed.
async function fetchAlerts() {
  try {
    const res = await fetchT(`${API_BASE}/public/alerts?tweeted_only=true`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    try { if (window.NaismithFeed && NaismithFeed.useLook) NaismithFeed.useLook(data); } catch (e) {}  // look E for Compare (12/20)

    document.getElementById('statusDot').classList.remove('offline');
    // Show when the last alert went out, so a quiet night doesn't look like a dead feed
    let live = 'Live';
    if (data.last_alert_at) {  // same wording as the other pages
      const mins = Math.max(0, Math.round((Date.now() - new Date(data.last_alert_at).getTime()) / 60000));
      live = mins < 60 ? `Last alert ${mins}m ago` : mins < 1440 ? `Last alert ${Math.round(mins / 60)}h ago` : `Last alert ${Math.round(mins / 1440)}d ago`;
    }
    document.getElementById('statusText').textContent = live;
  } catch (err) {
    console.error('Feed fetch error:', err);
    document.getElementById('statusDot').classList.add('offline');
    document.getElementById('statusText').textContent = 'Offline';
  }
}

// ═══════════════════════════════════════════
//  PLAYER SEARCH (uses /search/players — same as iOS app)
// ═══════════════════════════════════════════
async function searchPlayers(query) {
  if (!query || query.trim().length < 2) return [];
  try {
    const res = await fetchT(`${API_BASE}/public/search?q=${encodeURIComponent(query.trim())}&limit=8`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map(p => ({
      name: p.name,
      team: p.team || '',
      position: p.position || '',
      avg_fpts: p.avg_fpts || 0,
      avg_min: p.avg_min || 0,
      status: p.status || '',
    }));
  } catch (e) {
    console.error('Player search error:', e);
    return [];
  }
}

// Current status for one name from /public/status (null if it fails)
async function fetchStatus(name) {
  try {
    const res = await fetchT(`${API_BASE}/public/status?players=${encodeURIComponent(name)}`);
    if (!res.ok) return null;
    const d = await res.json();
    return (d.players && d.players[0]) || null;
  } catch (e) { return null; }
}

async function fetchPlayerData(name) {
  try {
    // apostrophes are dropped, not turned into '-' ("De'Aaron" -> "deaaron"; L-03, L-14)
    const slug = name.toLowerCase().replace(/['\u2018\u2019\u02bc]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const res = await fetchT(`${API_BASE}/public/player/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    console.error('Player fetch error:', e);
    return null;
  }
}

function setupAutocomplete(inputId, listId) {
  const input = document.getElementById(inputId);
  const list = document.getElementById(listId);
  let debounceTimer = null;

  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (q.length < 2) { list.classList.remove('visible'); return; }

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      const matches = await searchPlayers(q);
      // a late answer for an input that's no longer focused or has changed stays closed (L-08)
      if (document.activeElement !== input || input.value.trim() !== q) return;

      if (matches.length === 0) { list.classList.remove('visible'); return; }

      list.innerHTML = matches.map(p => {
        const statusBadge = p.status && !/^(active|available)$/i.test(p.status)
          ? `<span style="color: var(--accent-red); font-size: 0.7rem; font-weight: 600; margin-left: 4px;">${escH(p.status)}</span>`
          : '';
        return `<div class="autocomplete-item" data-name="${escH(p.name)}" data-team="${escH(p.team)}">
          ${escH(p.name)} <span class="autocomplete-item-team">${escH(p.team)}${p.position ? ' · ' + escH(p.position) : ''}</span>${statusBadge}
        </div>`;
      }).join('');

      list.classList.add('visible');

      list.querySelectorAll('.autocomplete-item').forEach(item => {
        item.addEventListener('click', () => {
          input.value = item.dataset.name;
          list.classList.remove('visible');
        });
      });
    }, 250); // 250ms debounce like iOS app
  });

  input.addEventListener('keydown', ev => { if (ev.key === 'Escape') list.classList.remove('visible'); });
  input.addEventListener('blur', () => {
    setTimeout(() => list.classList.remove('visible'), 200);
  });
}

// ═══════════════════════════════════════════
//  COMPARE AND WHAT-IF: shared helpers
// ═══════════════════════════════════════════
// His page, /players/<slug> (same rule as slugify() in server/site_pages.py and search.js)
const pslug = n => (window.NaismithSearch && NaismithSearch.slug) ? NaismithSearch.slug(n)
  : String(n || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pageUrl = n => '/players/' + pslug(n);
const plink = n => `<a class="pl-link" href="${escH(pageUrl(n))}">${escH(n)}</a>`;
const cleanName = v => String(v || '').replace(/[‘’ʼ]/g, "'").replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
// Timelines in the plain words used across the site ("6 to 8 weeks", "day to day": feed.js plainDuration)
const plainTl = st => (st && window.NaismithFeed ? NaismithFeed.plainDuration(st.timeline) : ((st && st.timeline) || ''));
// Out for the season only when the report says season-ending / rest of the season, not "most or all of season" (C-12)
const isSeasonOut = st => !!(st && st.status === 'out' && plainTl(st) === 'for the rest of the season');
const hasTimeline = st => !!plainTl(st);

// Who is this name? /public/status matches nicknames and misspellings and gives his status.
// -> {st} | {notFound: true} | {error: true}
async function resolvePlayer(name) {
  try {
    const res = await fetchT(`${API_BASE}/public/status?players=${encodeURIComponent(cleanName(name))}`);
    if (!res.ok) return {error: true};
    const d = await res.json();
    const st = d.players && d.players[0];
    return st && st.player ? {st} : {notFound: true};
  } catch (e) { return {error: true}; }
}

// A badge only when he has a status: "Out" | "knee · at least 2 weeks"
function statusRow(st) {
  const w = {out: ['Out', 'out'], doubtful: ['Doubtful', 'dbt'], questionable: ['Questionable', 'gtd'], probable: ['Probable', 'ok']}[st && st.status];
  if (!w) return '';
  const inj = st.injury && !/^not reported$/i.test(st.injury) ? injCaps(st.injury) : '';
  // "to be re-evaluated around Dec 30" where the team gave only a minimum, as on Tonight
  const said = window.NaismithFeed ? NaismithFeed.timelineWords({duration: st.timeline, out_length: st.out_length, reevaluation_was_due: st.reevaluation_was_due}).replace(/^Re-/, 're-') : plainTl(st);
  const len = st.reevaluation_was_due || w[1] === 'out' || w[1] === 'dbt' ? said : '';
  return NaismithFeed.badge(w[0], w[1], inj, len);
}
// Known knee/elbow ligament abbreviations in capitals ("mcl" -> "MCL"); other words stay as they are
function injCaps(s) { return String(s).replace(/\b(mcl|acl|pcl|lcl|ucl)\b/gi, m => m.toUpperCase()); }

function setBusy(btn, busy, idle, working) {
  btn.disabled = busy;
  if (busy) btn.innerHTML = `<span class="inline-spinner"></span>${working}`; else btn.textContent = idle;
}

// ═══════════════════════════════════════════
//  COMPARE
// ═══════════════════════════════════════════
const CMP_ROWS = [
  {key: 'avg_fpts', label: 'FPTS/g'},
  {key: 'avg_min', label: 'Minutes'},
  {key: 'avg_pts', label: 'Points'},
  {key: 'avg_reb', label: 'Rebounds'},
  {key: 'avg_ast', label: 'Assists'},
  {key: 'avg_stl', label: 'Steals'},  // split 12/20 (Michael): category leagues count them apart
  {key: 'avg_blk', label: 'Blocks'},
];
// From GET /public/compare, because its paragraph names them (product 12/26). A row neither player has a number for is left out.
const CMP_MORE = [
  {key: 'threes_per_game', label: '3-pointers'},
  {key: 'fg_percent', label: 'FG%'},
  {key: 'ft_percent', label: 'FT%'},
  {key: 'turnovers_per_game', label: 'Turnovers', low: true},   // fewer is better
];

// The Analysis paragraph under the table (spec 38, 3a). Written by the server from its own numbers (GET /public/compare); the
// page types none of it. On since 12/26: product approved the words and the pairs, and the route is live.
const ANALYSIS_ON = true;
async function fetchAnalysis(a, b) {
  if (!ANALYSIS_ON) return null;
  try {
    const res = await fetchT(`${API_BASE}/public/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`, 5000);   // late: the table alone
    return res.ok ? await res.json() : null;
  } catch (e) { return null; }
}
function showForm(on) { document.getElementById('compareForm').hidden = !on; }

async function runComparison() {
  const inA = document.getElementById('comparePlayerA'), inB = document.getElementById('comparePlayerB');
  const nameA = cleanName(inA.value), nameB = cleanName(inB.value);
  const hint = document.getElementById('compareHint');
  const results = document.getElementById('compareResults');
  hint.classList.remove('neutral');
  if (!nameA || !nameB) {  // L-19
    results.classList.remove('visible'); results.innerHTML = '';  // the last comparison goes (C-12)
    hint.textContent = 'Enter two players to compare.';
    (nameA ? inB : inA).focus();
    return;
  }
  hint.textContent = '';
  const btn = document.getElementById('compareBtn');
  setBusy(btn, true, 'Compare', 'Comparing...');
  try {
    const [rA, rB] = await Promise.all([resolvePlayer(nameA), resolvePlayer(nameB)]);
    if (rA.error || rB.error) {
      results.classList.remove('visible'); results.innerHTML = '';
      hint.textContent = "Couldn't load player data right now. Try again in a minute.";
      return;
    }
    const missing = [[rA, nameA, inA], [rB, nameB, inB]].filter(x => x[0].notFound);
    if (missing.length) {
      results.classList.remove('visible'); results.innerHTML = '';
      hint.textContent = missing.map(x => `Couldn't find "${x[1]}".`).join(' ') + ' Check the spelling or pick a name from the list.';
      missing[0][2].focus();
      return;
    }
    const stA = rA.st, stB = rB.st;
    if (stA.player === stB.player) {
      results.classList.remove('visible'); results.innerHTML = '';
      hint.textContent = `That's ${stA.player} twice. Pick two different players.`;
      inB.focus();
      return;
    }
    const typed = [[stA, nameA], [stB, nameB]].filter(([st, n]) => st.matched_from && cleanName(st.matched_from).toLowerCase() !== st.player.toLowerCase());
    if (typed.length) { hint.textContent = typed.map(([st, n]) => `Showing ${st.player} for "${n}".`).join(' '); hint.classList.add('neutral'); }
    const [dA, dB] = await Promise.all([fetchPlayerData(stA.player), fetchPlayerData(stB.player)]);
    const A = buildPlayerStats(stA, dA), B = buildPlayerStats(stB, dB);
    const both = A.hasStats && B.hasStats;

    // With the paragraph on, the table's FPTS/g is the one the paragraph uses, so the two can't disagree
    const an = both ? await fetchAnalysis(stA.player, stB.player) : null;
    const isN = v => typeof v === 'number' && isFinite(v);
    [A, B].forEach(P => {
      const x = an && (an.players || []).find(y => y.player === P.name);
      if (x && an.analysis && isN(x.fpts_per_game)) P.avg_fpts = x.fpts_per_game;
      CMP_MORE.forEach(r => { P[r.key] = x && isN(x[r.key]) ? x[r.key] : null; });
    });
    const more = CMP_MORE.filter(r => A[r.key] !== null || B[r.key] !== null);
    // Green for the higher FPTS/g only when neither is out (L-11); games played is not a contest
    const noneOut = stA.status !== 'out' && stB.status !== 'out';
    const F1 = window.NaismithFeed;
    const head = (P, side) => `<div class="cmp-p ${side}">${F1.face(P.pid, P.name, P.team)}
        <div class="cmp-name">${plink(P.name)}</div>
        <div class="tgs">${F1.tag(P.team)}${statusRow(P.st)}</div></div>`;
    const cell = (P, O, r) => {
      if (!P.hasStats || P[r.key] === null) return '<td>–</td>';
      const v = P[r.key].toFixed(1), o = O.hasStats && O[r.key] !== null ? O[r.key].toFixed(1) : null, lead = o !== null && (r.low ? +v < +o : +v > +o);
      return `<td class="${lead ? (r.key === 'avg_fpts' && noneOut ? 'hi top' : 'hi') : o === null || v === o ? 'hi' : ''}">${v}${lead ? `<span class="vh"> (${r.low ? 'lower' : 'higher'})</span>` : ''}</td>`;
    };
    const notes = [A, B].filter(P => !P.hasStats).map(P => `${escH(P.name)} has no stats yet.`)
      .concat([A, B].filter(P => P.hasStats && P.games_current === 0).map(P => `${escH(P.name)}: no games this season. These numbers are from earlier seasons.`));
    results.innerHTML = `
      <div class="cmp">
        <div class="cmp-heads">${head(A, 'a')}${head(B, 'b')}</div>
        <div class="cmp-box"><table class="cmp-t"><caption class="vh">${escH(A.name)} and ${escH(B.name)}, per game</caption><tbody>
          ${CMP_ROWS.concat(more).map(r => `<tr>${cell(A, B, r)}<th scope="row">${r.label}</th>${cell(B, A, r)}</tr>`).join('')}
          <tr><td class="hi">${A.hasStats ? A.games_current : '–'}</td><th scope="row">Games</th><td class="hi">${B.hasStats ? B.games_current : '–'}</td></tr>
        </tbody></table></div>
        ${notes.length ? `<p class="msgc cmp-note">${notes.join(' ')}</p>` : ''}
        ${an && an.analysis ? `<section class="cmp-an" aria-labelledby="cmp-an-h"><h3 id="cmp-an-h">Analysis</h3><p>${escH(an.analysis)}</p></section>` : ''}
        <button type="button" class="cmp-change" id="cmpChange">Change players</button>
      </div>
      <section class="tab-more" aria-labelledby="more-h">
        <h3 class="sec40" id="more-h">More</h3>
        <ul class="lrows"><li><a href="/rankings">Rankings</a></li><li><a href="/alerts.html">Latest alerts</a></li></ul>
      </section>`;
    showForm(false);
    document.getElementById('cmpChange').addEventListener('click', () => { showForm(true); inA.focus(); inA.select(); document.getElementById('page-compare').scrollIntoView({block: 'start'}); });
    results.classList.add('visible');
    window.scrollTo(0, 0);
  } finally {
    setBusy(btn, false, 'Compare', 'Comparing...');
  }
}

function buildPlayerStats(st, apiData) {
  const ri = (apiData && apiData.roster_index && typeof apiData.roster_index === 'object') ? apiData.roster_index : {};
  const n = v => (typeof v === 'number' && isFinite(v)) ? v : 0;
  const games = n(ri.games_played_current);  // this season (L-11)
  const basis = ri.stats_basis || '';
  const hasStats = !!ri.name && (n(ri.avg_fpts) > 0 || n(ri.avg_min) > 0);
  return {
    st, hasStats, basis,
    name: st.player || ri.name || '',
    team: ri.team || st.team || '',
    position: ri.position || '',
    avg_fpts: n(ri.avg_fpts), avg_min: n(ri.avg_min), avg_pts: n(ri.avg_pts), avg_reb: n(ri.avg_reb), avg_ast: n(ri.avg_ast),
    avg_stl: n(ri.avg_stl), avg_blk: n(ri.avg_blk),
    pid: ri.player_id || null,  // NBA person id: the headshot (look E)
    games_current: games,
  };
}

// ═══════════════════════════════════════════
//  WHAT-IF
// ═══════════════════════════════════════════
// The gains are read from the player's own page (/players/<slug>, the server's get_injury_impact),
// so What-If and the page always show the same numbers. /public/lookup has different ones.
// What stands behind a gain, as tags: "15 → 31 min (3 games)", "based on few games", "88% rostered" (over half of ESPN's
// leagues, as on every list), after the league label his page shows. The rest is on his page.
function gainTags(shown, why, label) {
  if (label && !shown.includes(label)) shown = [label].concat(shown);
  const out = [], parts = String(why || '').split(' · ').filter(Boolean);
  parts.forEach(p => {
    const m = /^Minutes: ([\d.]+) with .+?, ([\d.]+) without \((\d+ games?)\)$/.exec(p), o = /^Rostered in (\d+)% of ESPN leagues$/.exec(p);
    // the minutes as his page rounds them, when it shows them (16.5 can be 16.46)
    if (m) out.push(`${shown.find(t => /→/.test(t)) || `${Math.round(m[1])} → ${Math.round(m[2])} min`} (${m[3]})`);
    else if (o) { if (+o[1] > 50) out.push(`${o[1]}% rostered`); }
    else if (!/^Rostered in/.test(p)) out.push(p);
  });
  const has = t => /→/.test(t) ? out.some(x => /→/.test(x)) : out.some(x => x.toLowerCase() === t.toLowerCase());
  return shown.filter(t => t && !has(t)).concat(out);
}
async function fetchGains(name) {
  const slug = pslug(name);
  const onSite = /(^|\.)naismithai\.com$/.test(location.hostname);
  const url = onSite ? `/players/${encodeURIComponent(slug)}` : `${API_BASE}/public/site/players/${encodeURIComponent(slug)}`;
  try {
    const res = await fetchT(url);
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const sec = doc.querySelector('section[aria-labelledby="fan-h"]');
    const rows = sec ? [...sec.querySelectorAll('li[data-gain]')] : [];   // spec 38's page carries them as data
    // the number, its colour and the tags as his page shows them: an average (white, Avg) once the player is out, else the gain
    const gains = rows.length ? rows.map(li => {
      const v = li.querySelector('.v'), img = li.querySelector('.av img'), num = v && v.firstChild ? v.firstChild.textContent.trim() : '';
      const sub = li.querySelector('.rw-l'), id = img && /\/(\d+)\.png/.exec(img.getAttribute('src') || '');
      return {name: li.dataset.name, gain: num || li.dataset.gain, up: num ? v.classList.contains('up') : /^\+/.test(li.dataset.gain), form: !!v && v.hasAttribute('data-form'), id: id && id[1],
        tags: gainTags(sub ? sub.textContent.split(/,\s+/) : [...li.querySelectorAll('.tgs .tg:not(.gtd):not(.ok)')].map(t => t.textContent.trim()), li.dataset.why, li.dataset.tag)};
    })
      : sec ? [...sec.querySelectorAll('ul.gains li')].filter(li => li.querySelector('.g') && li.querySelector('a.pl')).map(li => ({
      name: li.querySelector('a.pl').textContent.trim(),
      tags: [(li.querySelector('.tag') || {}).textContent || ''],
      gain: (li.querySelector('.g').firstChild || {textContent: ''}).textContent.replace(/\s*FPTS\/g/i, '').trim(), up: true,
    })) : [];
    let proj = (doc.querySelector('[data-proj]') || {getAttribute: () => null}).getAttribute('data-proj') || null;   // spec 38's page
    if (!proj)        doc.querySelectorAll('.facts span').forEach(s => { if (/Projected fantasy points/i.test(s.textContent) && s.querySelector('b')) proj = s.querySelector('b').textContent.trim(); });
    return {found: !!sec || !!proj, gains, losersOnly: !!(sec && !gains.length && sec.querySelector('.l, .gains.l')), proj};
  } catch (e) { return null; }
}

const DUR = {
  'tonight': {label: 'out tonight', line: "Out tonight is one game, so each number is a teammate's expected gain for that game."},
  '1-2games': {label: 'out 1-2 games', line: 'These are per game: each teammate gains this much in every missed game.'},
  '1-2weeks': {label: 'out 1-2 weeks', line: 'These are per game. The total depends on how many games are missed.'},
  '3-4weeks': {label: 'out 3-4 weeks', line: 'These are per game. The total depends on how many games are missed.'},
  'indefinite': {label: 'out indefinitely', line: 'These are per game. The total depends on how many games are missed.'},
};

async function runSimulation() {
  const inp = document.getElementById('simPlayer');
  const name = cleanName(inp.value);
  const duration = document.getElementById('simDuration').value;
  const hint = document.getElementById('simHint');
  const results = document.getElementById('simResults');
  if (!name) { hint.textContent = "Enter a player's name."; inp.focus(); return; }
  hint.textContent = '';
  const btn = document.getElementById('simBtn');
  setBusy(btn, true, 'Show who gains', 'Loading...');
  const fail = msg => { results.classList.remove('visible'); results.innerHTML = ''; hint.textContent = msg; };
  try {
    const r = await resolvePlayer(name);
    if (r.error) return fail("Couldn't load the numbers right now. Try again in a minute.");
    if (r.notFound) { inp.focus(); return fail(`Couldn't find "${name}". Check the spelling or pick a name from the list.`); }
    const st = r.st, full = st.player;
    const g = await fetchGains(full);
    if (!g) return fail("Couldn't load the numbers right now. Try again in a minute.");
    const dur = DUR[duration] || DUR['1-2weeks'];
    const already = st.status === 'out';
    const typed = st.matched_from && cleanName(st.matched_from).toLowerCase() !== full.toLowerCase();

    const F1 = window.NaismithFeed;
    const facts = [statusRow(st) || F1.tag('No injury reported right now'), F1.tag(st.team), g.proj ? F1.tag(`Projected for ${g.proj} FPTS/g`) : '',
      already && !hasTimeline(st) ? F1.tag('No return date reported') : ''].join('');
    const list = g.gains.length ? `
      <h4 class="sec40 sim-list-h">Teammates who gain</h4>
      <ul class="rows40">
        ${g.gains.map(x => `<li><div class="p-row">${F1.face(x.id, x.name, st.team)}<div class="p-b">${F1.nameHtml(x.name, pageUrl(x.name))}${F1.tags(x.tags.map(t => F1.tag(t)))}</div>
          <span class="v${x.up ? ' up' : ''}"${x.form ? ' data-form' : ''}>${escH(x.gain)}<span class="vh"> FPTS/g${x.up ? '' : ', average'}</span>${x.up || !x.gain ? '' : '<span class="avg" aria-hidden="true">Avg</span>'}</span></div></li>`).join('')}
      </ul>
      <p class="msgc sim-per">${already ? 'These are per game. The total depends on how many games are missed.' : dur.line}</p>
      `
      : `<p class="msgc sim-per">${g.losersOnly
          ? "Just back from an absence: the player page lists who loses value now."
          : 'No teammate is projected to gain from this absence.'}</p>`;

    results.innerHTML = `
      <div class="sim-out">
        <h3 class="sec40">${already ? `${plink(full)} is out` : `If ${plink(full)} is ${escH(dur.label)}`}</h3>
        ${typed ? `<p class="form-hint neutral">Showing ${escH(full)} for "${escH(name)}".</p>` : ''}
        <div class="tgs">${facts}</div>
        ${list}
        <a class="btn sim-page" href="${escH(pageUrl(full))}">Player page: injury news and recent games</a>
      </div>
      <section class="tab-more" aria-labelledby="more-h2">
        <h3 class="sec40" id="more-h2">More</h3>
        <ul class="lrows"><li><a href="/rankings">Rankings</a></li><li><a href="/alerts.html">Latest alerts</a></li></ul>
      </section>`;
    results.classList.add('visible');
    setTimeout(() => results.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  } finally {
    setBusy(btn, false, 'Show who gains', 'Loading...');
  }
}

// ═══════════════════════════════════════════
//  PLAYER LOOKUP
// ═══════════════════════════════════════════
// The box is upgraded by /search.js (form[data-player-search]): suggestions as you type, and every
// search opens the player's page, /players/<slug>. The old result card is retired (owner, 2026-11-26).

// ═══════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════
fetchAlerts();
// Suggestions don't wait for the alerts feed (they use /public/search)
setupAutocomplete('comparePlayerA', 'acListA');
setupAutocomplete('comparePlayerB', 'acListB');
setupAutocomplete('simPlayer', 'acListSim');
// Enter submits both forms (L-15); the suggestion lists close first
const closeLists = () => {
  document.querySelectorAll('.autocomplete-list.visible').forEach(l => l.classList.remove('visible'));
  // a suggestion answer still on its way stays closed (it only opens for the focused box); also hides the phone keyboard
  if (document.activeElement && document.activeElement.matches('.compare-input, .sim-input')) document.activeElement.blur();
};
document.getElementById('compareForm').addEventListener('submit', ev => { ev.preventDefault(); closeLists(); if (!document.getElementById('compareBtn').disabled) runComparison(); });
document.getElementById('simForm').addEventListener('submit', ev => { ev.preventDefault(); closeLists(); if (!document.getElementById('simBtn').disabled) runSimulation(); });
// /app.html?player=Name (old links, shared links, the home search without JavaScript):
// open that player's page. No match: stay here with the name in the box and the not-found message.
(function () {
  let q = null;
  try { q = new URLSearchParams(location.search).get('player'); } catch (e) {}
  if (!q || !q.trim()) return;
  // ?player=Name#compare keeps the Compare tab; only Lookup (or no tab) opens the page (L-13)
  const h = tabFor((location.hash || '').slice(1));
  if (h && h !== 'lookup' && document.getElementById(`page-${h}`)) return;
  const tab = document.querySelector('.nav-tab[data-page="lookup"]');
  if (tab && !tab.classList.contains('active')) tab.click();
  if (window.NaismithSearch) NaismithSearch.run(document.getElementById('lookupForm'), q, true);
  else document.getElementById('lookupInput').value = q;
})();

// /app.html?a=Name#compare (from a player's page): Compare opens with him as Player A.
(function () {
  let a = null;
  try { a = new URLSearchParams(location.search).get('a'); } catch (e) {}
  if (!a || !a.trim()) return;
  const inp = document.getElementById('comparePlayerA');
  if (!inp) return;
  inp.value = a.trim().slice(0, 40);
  const tab = document.querySelector('.nav-tab[data-page="compare"]');
  if (tab && !tab.classList.contains('active')) tab.click();
  const b = document.getElementById('comparePlayerB');
  const hint = document.getElementById('compareHint');
  if (hint) { hint.textContent = `${inp.value} is Player A. Type a second player, then Compare.`; hint.classList.add('neutral'); }
  if (b) b.focus();
})();

// Refresh the "Last alert" line every 2 minutes
setInterval(() => {
  fetchAlerts();
}, 120000);
