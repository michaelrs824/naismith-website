/* Friday to Sunday (ET) the feed has two weeks: keep the chips' room until they come */
if (/Fri|Sat|Sun/.test(new Date().toLocaleDateString('en-US', {weekday: 'short', timeZone: 'America/New_York'}))) {
  var wp = document.getElementById('wk-pick'); wp.hidden = false; wp.innerHTML = '<span class="sk-chip" aria-hidden="true"></span><span class="sk-chip" aria-hidden="true"></span>'; }
