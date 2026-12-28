/* League sync (desk D-65): the few values that change at launch. Nothing here is user data.
   Loaded only by the account pages and, for testers, on every page (the gate is in nav.js). */
window.NAI_SYNC_CONFIG = {
  // Google Identity Services web client ID (public). If it is ever empty, the sign-in screen shows
  // "Not available yet" in place of Google's button and no Google script is loaded.
  GOOGLE_CLIENT_ID: "953124451688-9t1f484h13hnnhe8j630uaahq6fn4gm8.apps.googleusercontent.com",
  // The API that serves /auth/*, /me/* and (for the Sleeper lookup) /public/roster/*. Only this host serves them.
  API: "https://api.naismithai.com",
  // The API the Tonight page already uses for /public/tonight and POST /public/status.
  TONIGHT_API: "https://naismith-api-production.up.railway.app",
  // "Sync now" calls POST /me/leagues/{link_id}/sync ({} body, CSRF + credentials): 200 link + roster, 404, 409 (pasted link),
  // 429, Sleeper down. Server route live from 12/3 night.
  SYNC_NOW_LIVE: true,
  // POST /me/leagues/paste takes an optional league_name (1-40 characters after trimming); the server keeps it.
  LEAGUE_NAME_TO_SERVER: true
};
