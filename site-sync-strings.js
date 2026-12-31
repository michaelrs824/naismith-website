/* League sync (desk D-65): every customer-facing string of the sign-in, My leagues, Delete account and
   "Your players, tonight" screens. The pages read text only from here.
   Keys s1..s47 are the numbered strings of the approved mock (Wording for approval, 12/2; those the redraws of 12/28 no
   longer show are gone), s_age is legal's line next to the Google button. {braces} are filled with real values by the page (times, names, counts).
   The copy lane owns this file. Sections:
     1. numbered strings (approved, with legal's two corrections at #28 and #44)
     2. reused strings (already approved elsewhere; listed at the bottom of the mock)
     3. NEW strings the mock did not have (n_ and e_ keys): approved by Michael 12/4 (desk D-84) with product's two edits.
     4. NEW Fantrax Secret ID strings, approved 12/5 (desk D-95).
     5. NEW (spec 18): approved as written 12/7 (desk D-111). */
window.NAI_STRINGS = {

  /* ===== 1. Tonight, signed out ===== */
  // #1  header link and button to sign in
  s1: "Sign in",
  // #2  sub-heading of the starred list when signed out
  s2: "Starred on this browser",
  // #7  the Sync a league box
  s7: "Sign in to bring in your Sleeper or Fantrax league, or paste your team from ESPN or Yahoo. Starred players keep working without an account.",

  /* ===== 2. Sign in ===== */
  // #8
  s8: "Sign in to sync your leagues and see your players on any browser.",
  // #9  heading
  s9: "What we keep",
  // #10 (legal checks this against the privacy redraft)
  s10: "Only an account number from Google. Not your email, name or photo. One cookie keeps you signed in.",
  // #11
  s11: "No account needed to star players or read the site.",
  // legal's line next to the Google button; the words "Terms" and "Privacy Policy" become links (/terms.html, /privacy.html)
  s_age: "By continuing, you confirm you're 18 or older and agree to the Terms and Privacy Policy.",

  /* ===== 3. My leagues ===== */
  // #12 heading and header link
  s12: "My leagues",
  // #13
  s13: "Sign out",
  // #14 {time} = "9:41 PM ET"
  s14: "Synced {time}",
  // #15
  s15: "Sync now",
  // #16
  s16: "Unlink",
  // #18 {n} = 1 (more than one: n_18_plural below)
  s18: "We couldn't match {n} name:",
  // #19
  s19: "Did you mean",
  // #20
  s20: "Paste again",
  // #22
  s22: "Sleeper username",
  // #25 beside a league that is already linked
  s25: "already added",
  // #26
  s26: "Add league",
  // #27
  s27: "Paste your team",
  // #29
  s29: "League name (optional)",
  // #30
  s30: "Add team",
  // #32 link to the delete screen
  s32: "Delete account",

  /* ===== 4. Your players, tonight ===== */
  // #34 {time} = "9:41 PM ET"
  s34: "updated {time}",
  s35_bench: "bench in {league}",
  // #36 before the bench player's name
  s36: "If out: start",
  // #38 {league}
  s38: "Starter in {league}",
  // #42 (legal checks this against the privacy redraft)
  s42: "Starred players stay on this browser. They aren't added to your account.",
  // #43
  s43: "Nothing to do tonight. All your players with a game are expected to play.",

  /* ===== 5. Delete account ===== */
  // #44 legal's correction replaces the mock's text
  s44: "This deletes your account, your linked leagues and their saved rosters. You'll be signed out. Backup copies are gone within 27 days.",
  // #45
  s45: "Players you starred stay on this browser. You can still use the site without an account.",
  // #46
  s46: "Delete my account",
  // #47
  s47: "Your account is deleted.",

  /* ===== 2. Reused, already approved (bottom of the mock's Wording page) ===== */
  r_tonights_games: "Tonight's games",            // menu name (wording guide)
  r_your_players: "Your players, tonight.",       // app batch 4, approved 12/1
  r_sync_a_league: "Sync a league",               // app batch 4
  // the header once signed in, and the home page's list with synced teams (Michael 12/17, spec 32 section 7)
  n_your_players: "Your players",
  e_players_load: "Couldn't load your players. Try again in a minute.",   // the home page's own line
  n_link_line: "Link your league and get answers for your own team.",   // the home page's card (D-155)
  r_who_to_add: "Who to add instead",             // app batch 4
  r_not_available: "Not available yet",           // app batch 4
  r_playing_tonight: "Playing tonight",           // app home sections
  r_not_playing_tonight: "Not playing tonight",   // app home sections
  r_ans_no_report: "No report yet",               // player page answers (guide)
  r_star_line: "Star a player to save it on this device. Starred players show under Your players on the home page and on Tonight.", // Star line (guide; "Your players" everywhere, Michael 12/11)
  r_cancel: "Cancel",                             // standard

  /* ===== 3. NEW: not in the mock; approved 12/4 (desk D-84). "We'll keep trying." only where true (Sleeper links). ===== */
  // labels the mock showed but did not number
  n_sleeper: "Sleeper",                                   // league card: "Hoops · Sleeper · Team Docs"
  n_pasted_team: "Pasted team",                           // a pasted team with no league name given
  n_players: "{n} players",                               // "13 players"
  n_player_one: "1 player",
  n_teams: "{n} teams",                                   // "12 teams" beside a Sleeper league in the list
  n_yahoo: "Yahoo",                                       // "Yahoo: Not available yet"
  n_18_plural: "We couldn't match {n} names:",            // #18 for 2 or more
  n_and: "and",                                           // "Hoops and Work league"
  // slot phrases the mock had no case for
  n_slot_il: "on IL in {league}",                         // "Starter in Hoops · on IL in Work league"
  n_slot_none: "in {league}",                             // a pasted team has no slots: "In Work league"
  n_bench_end: "from your {league} bench",                // "If out: start Isaiah Joe from your Hoops bench"
  n_replaces: "This replaces your {league} team.",         // note above the paste box after "Paste again"
  // loading, retry
  n_loading: "Loading…",
  n_retry: "Try again",
  // tester (only shown while a tester code is saved on this browser)
  n_tester_saved: "A tester code is saved on this browser.",
  n_tester_forget: "Forget the code",
  // account-page errors in plain words (the server's own messages are never shown)
  e_generic: "That didn't work. Try again in a minute.",
  e_signin: "We couldn't sign you in. Try again.",
  e_signin_down: "Sign-in isn't available right now. Try again later.",
  e_google_load: "Google sign-in didn't load. Check your connection and try again.",
  e_too_many: "Too many tries. Wait a minute and try again.",
  e_username_bad: "Sleeper usernames use letters, numbers and underscores.",
  e_username_none: "We couldn't find that Sleeper username.",
  e_no_leagues: "That Sleeper account has no NBA leagues this season.",
  e_sleeper_down: "Sleeper isn't answering right now. Try again in a minute.",
  e_league_none: "We couldn't find your team in that league.",
  e_loading_list: "We're still loading players. Try again in a minute.",
  e_paste_empty: "Paste your team first.",
  e_paste_big: "That's too much text. Paste just your team page.",
  e_paste_bad: "We couldn't read that. Copy the text from your team page and paste it again.",
  e_ten: "You can add up to 10 leagues. Unlink one first.",
  e_pick_league: "Choose a league first.",
  e_link_error: "We couldn't update this league. We'll keep trying.",
  e_sync: "We couldn't sync this league. Try again in a minute.",
  e_replace_lost: "Your old team was removed, but the new one wasn't added. Paste it again.", // Paste again at 10 leagues, add failed
  e_sync_paste: "Paste again when your team changes.",  // 409 on Sync now for a pasted team (tail of #17)

  /* ===== 4. NEW (Fantrax Secret ID, legal D-61 amended): approved as written 12/5 (desk D-95) ===== */
  n_fantrax: "Fantrax",                                   // league card: "Hoops · Fantrax · My Squad"
  n_fx_label: "Fantrax Secret ID",                        // label of the password-type field
  n_fx_help: "We use it only to read your team, then discard it. We never keep it.",   // under the field (legal's line; "once" dropped 12/6, desk D-103)
  n_fx_where: "Where to find your Secret ID",             // link to Fantrax's profile page
  n_fx_find: "Find my leagues",                           // button (the Sleeper one is #23, "Find leagues")
  n_fx_resync: "Re-enter your Secret ID to sync again.",  // on a Fantrax card, in place of Sync now
  e_fx_bad: "That doesn't look like a Fantrax Secret ID.",
  e_fx_refused: "Fantrax didn't accept that Secret ID.",
  e_fx_down: "Fantrax isn't answering right now. Try again later.",
  e_fx_none: "No NBA leagues came back for that Secret ID.",
  e_fx_many: "Too many tries. Wait an hour and try again.",

  /* ===== 5. NEW (spec 18): approved as written by Michael 12/7 (desk D-111, option a) ===== */
  // Fantrax help, under n_fx_where ("Where to find your Secret ID"): a button that opens Fantrax's profile page in a new tab
  n_fx_open: "Open Fantrax",
  // the three numbered steps under the heading
  n_fx_step1: "Sign in to Fantrax.",
  n_fx_step2: "Copy your Secret ID from your profile.",
  n_fx_step3: "Come back and tap Paste.",
  // button: fills the Secret ID field from the clipboard (if the browser says no, the field takes a paste by hand)
  n_fx_paste: "Paste",
  // result screen right after a link, under the league and team name: {n} = players we found and added
  n_added: "{n} players added",
  n_added_one: "1 player added",                           // n_added for exactly one
  // result screen: button to Tonight, opened on this team's tab
  n_to_tonight: "See this team tonight",
  // Tonight, 2 or more linked teams: the tab with every team's players merged (today's list)
  n_all_teams: "All teams",

  /* ===== 6. The sync pages as five screens (spec 43, desk D-373 and D-374, approved as drawn by Michael 12/28) ===== */
  n_choose: "Choose your leagues",
  n_add_many: "Add {n} leagues",                           // 2 or more ticked; one is #26, "Add league"
  n_account: "Account",
  n_espn: "ESPN",
  // ESPN and Yahoo, above the box; the third step is n_fx_step3
  n_step_espn: "Open your team page on ESPN.",
  n_step_yahoo: "Open your team page on Yahoo.",
  n_step_copy: "Select all and copy.",
  n_paste_keep: "We keep the players we find and the league name you give, never the text you paste.",   // legal's line, the end of the old #28
  n_pasted_on: "Pasted {date}",                            // a pasted team's tag; {date} = "Dec 28"
  // a player's tags: his status (the site's badge words) and his slot on this one team
  n_out: "Out", n_doubtful: "Doubtful", n_questionable: "Questionable", n_probable: "Probable",
  n_no_ruling: "No ruling yet",
  n_starter: "Starter", n_bench: "Bench", n_on_il: "On IL",
  // Your players on Home and Tonight, as the app's approved screen (D-348)
  n_injured: "Injured",
  n_add: "Add", n_watch: "Watch", n_if_out: "If out",

  /* ===== 7. The tools inside a league: approved words (desk D-216, D-264 to D-266, D-293, D-299, D-305, D-306, D-321, D-323; D-400 of 12/30) ===== */
  n_who_to_add: "Who to add",
  n_best_move: "Best move",
  n_preview: "Preview",
  n_games: "{n} games", n_game_one: "1 game",
  n_drop_him: "Drop {player}",
  n_drop: "Drop",
  n_fpts: "FPTS",
  n_next_week: "Next week, {from} to {to}",
  n_nobody_week: "Nobody free helps next week.",
  n_nobody_now: "Nobody free helps right now.",
  n_long_term: "Long term", n_weak: "Weak", n_overall: "Overall",
  n_search: "Search players",
  n_pick_drop: "Pick someone to drop",
  n_start: "Start",                                        // Preview: who else comes into the lineup (n_bench: who leaves it)
  n_role_ends: "Role ends {day}",
  n_in_ir: "Healthy, still in IR",
  n_open_sleeper: "Open Sleeper",
  n_to: "to",                                              // read aloud for the arrow between two numbers
  n_how: "How this works",
  n_i_fpts: "Your best lineup each week, on current form",
  n_i_weak: "The bottom third of your league",
  n_sync_again: "Sync this league again to see who's free.",   // Fantrax: a read lasts a day
  // Preview, gold tags on the player who goes out: what the move costs
  n_starting: "Starting this week, {n}\u00a0games\u00a0left", n_starting_one: "Starting this week, 1\u00a0game\u00a0left",
  n_top_150: "Top 150 in Rankings",
  // Matchup (D-264; You and Them: D-293; No changes needed: D-266)
  n_matchup: "Matchup",
  n_on_pace: "On pace", n_i_pace: "The week so far, plus current form for the games left.",
  n_i_pace_left_out: "Double-doubles and bonuses in those games aren't counted.",   // only where the league scores them
  n_no_matchup: "No matchup to show this week", n_no_numbers_starter: "No numbers yet for a starter",
  n_now: "Now", n_games_left: "Games left", n_too_early: "Too early to call", n_rest_week: "Rest of this week",
  n_you: "You", n_them: "Them",
  n_next_lineup: "Next week's lineup",
  n_bench_him: "Bench {player}",
  n_no_changes: "No changes needed",
  // Trade finder (D-293, D-299, D-305, D-306, D-321). Never "fair", never a team number
  n_trade_finder: "Trade finder", n_best_trade: "Best trade", n_compare_any: "Compare any trade",
  n_get: "Get", n_give: "Give", n_give_one: "Give {player}", n_give_two: "Give {a} and {b}",
  n_lineup: "Lineup", n_your_lineup: "Your lineup", n_their_lineup: "Their lineup", n_fpts_week: "FPTS a week",
  n_your_team: "Your team", n_their_team: "Their team", n_your_cats: "Your categories",
  n_open_spot: "Open spot", n_today: "Today", n_healthy: "Healthy", n_fpts_g: "{n} FPTS/g",
  n_add_player: "Add a player", n_remove: "Remove {player}",   // the second is only read aloud
  n_no_trade: "No trade helps both teams right now.",
  n_i_overall: "Your place in the league, all categories together", n_i_them: "The team that has the player", n_i_open_spot: "The best player free in your league",
  n_cant: "Can't compare yet",
  n_c_no_date: "No return date: {player}", n_c_few: "Not enough games this season: {player}", n_c_role: "Role ends {day}: {player}",
  n_c_role_open: "Filling in, no end date: {player}", n_c_no_team: "No team right now: {player}", n_c_no_pos: "No position listed: {player}",
  n_c_not_theirs: "{player} isn't on another team", n_c_two_teams: "Pick players from one team", n_c_taxi: "{player} is on a taxi squad",
  n_c_no_drop: "No one to drop", n_c_season: "No games left this season",
  e_trades_busy: "Trade finder is busy right now. Try again in a minute.",
  // we can't say: never "nobody helps"
  e_lineup: "Couldn't read your lineup",
  e_league_read: "Couldn't read your league",
  e_schedule: "Couldn't load the schedule",
  e_over_limit: "Your team is over its roster limit",
  e_not_free: "{player} isn't free in your league",
  e_on_team: "{player} is already on your team",
  e_not_on_team: "{player} isn't on your team",
  e_not_matched: "Couldn't match {player} in your league",
  e_no_numbers: "No numbers yet: {player}"
};
