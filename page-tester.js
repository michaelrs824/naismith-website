/* ?tester=CODE: stored and removed from the address bar before anything else runs */
(function () { try { var q = new URLSearchParams(location.search); if (!q.has('tester')) return; var c = q.get('tester') || '';
  if (/^[A-Za-z0-9_-]{1,128}$/.test(c)) { window.__naiTester = c; try { localStorage.setItem('naismith.tester', c); } catch (e) {} }
  history.replaceState(null, '', location.pathname); } catch (e) {} })();
