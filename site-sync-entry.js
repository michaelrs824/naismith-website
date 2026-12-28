/* Sign in on every page, and the home page's "Sync a league" card (spec 32). Loaded by nav.js after site-sync-config.js,
   -strings.js and -core.js, only for a browser that holds a tester code; tonight.html has site-sync-tonight.js instead and the
   account pages their own script. Draws nothing unless the API serves sign-in (GET /me/roster answers 200 or 401).
   Nobody's name, league or player is drawn or kept here: only whether somebody is signed in, and whether he has a league. */
(function () {
  'use strict';
  var N = window.NaiSync; if (!N) return;
  var h = N.h, t = N.t, HOME = /^\/(index\.html)?$/.test(location.pathname);
  var state = '', leagues = 0, card = null, seq = 0, loaded = false;

  // Your players on the home page: the card is the section's last line; with nobody starred it stands where the section would
  function place() {
    var mine = document.getElementById('mine'); if (!mine) return;
    if (!state || (state === 'in' && leagues)) { if (card && card.parentNode) card.parentNode.removeChild(card); return; }
    if (!card) card = h('div', {class: 'nai-link-card', id: 'nai-link-card'}, h('p', null, t('n_link_line')), h('a', {class: 'nai-btn', href: '/account.html'}, t('r_sync_a_league')));
    if (mine.hidden) { if (card.previousElementSibling !== mine) mine.parentNode.insertBefore(card, mine.nextSibling); }
    else if (card.parentNode !== mine) mine.appendChild(card);
  }
  function draw() {
    N.header(state);
    if (!HOME) return;
    place();
    if (state === 'in' && leagues && !loaded) {   // his teams' players, as Tonight lists them
      loaded = true;
      var s = document.createElement('script'); s.src = '/site-sync-tonight.js'; document.body.appendChild(s);
    }
  }
  function look(fresh) {
    var my = ++seq;
    N.me(fresh).then(function (res) {
      if (my !== seq) return;      // somebody signed in or out since: a newer question is on its way
      if (res.status !== 200 && res.status !== 401) return;   // no answer: what the header says stays
      state = res.status === 200 ? 'in' : 'out';
      leagues = ((res.data && res.data.leagues) || []).length;
      N.css(draw);
    });
  }

  look();
  // No answer after a moment: Sign in, and the button follows the answer when it comes
  setTimeout(function () { if (!state) N.css(function () { if (!state) N.header('out'); }); }, 1200);
  if (HOME && window.MutationObserver && document.getElementById('mine'))   // the first star, or the last one gone
    new MutationObserver(place).observe(document.getElementById('mine'), {attributes: true, attributeFilter: ['hidden']});
  // Another tab signed in or out, or linked a league; or this page came back from the browser's cache
  window.addEventListener('storage', function (e) { if (e.key === N.CHANGED_KEY) look(true); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) look(true); });
  // The home page's list (site-sync-tonight.js) asks every 2 minutes: what it learns goes for the button and the card too
  document.addEventListener('nairoster', function (e) { seq++; state = e.detail.state; leagues = e.detail.leagues; N.css(draw); });
})();
