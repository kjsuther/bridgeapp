# bridgeapp

[![Open in Bolt](https://bolt.new/static/open-in-bolt.svg)](https://bolt.new/~/sb1-5yzzvxkd)

A four-player rubber bridge table built with React, WebRTC, and Supabase.

For permanent board numbering, SQL backfill, and deployment order, see
[the migration guide](docs/permanent-board-numbers.md).

Browser tabs, saved shortcuts, and shared links use Bridge Club branding from
`public/bridge-icon-v1.svg`, the PNG/ICO icon fallbacks, and the 1200 by 630
`public/bridge-club-share-v1.png` image. Open Graph and Twitter metadata live in
`index.html` so preview crawlers can read them without signing in or running the app.
If the public domain changes, update the canonical and absolute preview URLs in
that file. Regenerate raster assets on Windows with
`powershell -NoProfile -File scripts/generate-branding.ps1`. When changing artwork
again, use a new image filename in metadata to help avoid old cached previews.

Table hosts assign each seat by entering the player's existing account email,
including their own. Player dropdowns and full-account-list loading are removed.
Email matching ignores case and surrounding spaces; unknown accounts and duplicate
seats produce an error without moving an already seated player. This assigns
existing accounts only and does not send invitation emails.

Board comparison includes paired auction tables above the card analysis. Columns
follow matching original/replay hands, with actual seat and player labels. Each
row reads left to right in auction order, with blank opening cells before the
first bidder and subsequent calls wrapping to the next row. Small numbers retain
chronological auction order. Difference highlights compare the matching hand's
corresponding calls even when opening offsets differ between auctions.
Differing calls and calls absent from the other auction are labeled and highlighted.

## Local development

```bash
npm install
npm run dev
```

Required environment variables:

```env
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

Optional TURN configuration for participants who cannot connect directly:

```env
VITE_TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
VITE_TURN_USERNAME=...
VITE_TURN_CREDENTIAL=...
```

Use time-limited TURN credentials in production. Vite variables are delivered
to the browser and therefore must not contain a permanent provider secret.

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Database migrations

Apply every migration in `supabase/migrations` in filename order. Migration
`010_private_hands_and_policy_fixes.sql` is required by this version of the
client. It:

- moves cards into seat-scoped rows so opponents cannot inspect hidden hands;
- generates new deals inside Postgres;
- adds optimistic version checks for simultaneous game actions;
- corrects table-player and play-history row-level security; and
- fixes the play-history timestamp used by undo.

Apply the migration before deploying the matching frontend. Existing hands are
migrated automatically and their legacy shared deal payload is cleared.

## Replay rotation deployment

Replays rotate the original board one seat clockwise: N's cards go to E,
E's to S, S's to W, and W's to N. Dealer and vulnerability follow the cards.
This exchanges partnerships while preserving bidding order and opening lead.

The first eight hands are new originals. After that, every deal advances the
dealer one seat from the most recent recorded hand, including in existing games
whose earlier dealers were irregular. The scheduler searches completed, unreplayed
originals oldest first and uses the first whose clockwise-rotated dealer matches
the next dealer. If no original fits, it deals a fresh hand. Replay vulnerability
still rotates with the original cards. The former alternating schedule and
replay-count controls are removed; the legacy database column is no longer used
to choose deals. Existing hands and scores are preserved.

The table identifies replays as "Replay of hand #...", and the admin next-deal
preview uses the same scheduling function as actual dealing. Refresh every player
after publishing so all clients use this rule. No additional SQL is required
when migration 015 is already applied.

Apply `supabase/migrations/20261025130000_015_rotate_replay_board_clockwise.sql`
to the existing database **before** deploying this frontend. The function
derives replay dealer and vulnerability from the original hand, rather than
trusting client parameters. Finish active replay hands before rollout and
have every player refresh onto the new frontend before starting another.
Earlier hands and recorded scores are not rewritten by the migration.

`npm test` includes replay order/scoring tests and runs the actual SQL function
in embedded PostgreSQL (PGlite) with a minimal schema. It does not verify the
full migration chain or Supabase authentication and RLS. Before live rollout,
verify a complete original/replay pair with four players in staging, including
a board where only one partnership is vulnerable.

For a Bolt-managed database, confirm database administration access before
applying SQL. GitHub source sync alone does not apply this migration.

## Double-dummy comparison

History's board comparison uses DDS through the pinned `bridge-dds` WebAssembly
package. Each panel loads its engine in a background Web Worker. One solve
returns all legal-card results; equivalent ranks are expanded so no legal card
is omitted. Visited positions are cached, obsolete queued requests are dropped,
and stalled workers time out with a retry option instead of blocking the page.

Dots use declarer's final trick total minus the tricks required by the contract:
red negative values for undertricks, green `=` for exactly making, and green
positive values for overtricks. Center cards retain the result immediately after
that card was played, before any later mistakes. No database migration is needed
for this comparison change. Completed-hand analysis opens in its own window and uses this same DDS worker engine.

`npm test` checks the DDS adapter against independent exhaustive endgames in
all strains and seat positions, forced plays, equivalent cards, center-card
values, and background request caching/cancellation/timeout recovery.
Upstream notices and the Apache 2.0 license are served in `public/dds-notices.txt`
and `public/dds-license.txt`.

## Audio behavior

Microphone mute and participant-audio mute are independent controls. Capture
requests echo cancellation, noise suppression, automatic gain control, and
mono speech audio when supported by the browser. When several players are in
the same physical room, use headphones or leave only one device's microphone
and speakers enabled.

## Live player information and camera startup

Each player can select a webcam in **Table Settings → Your camera**. The choice
is saved in that browser on that device and requested explicitly on future visits.
Choose **Browser default** to clear it. Camera names become available after the
browser grants media permission; use **Refresh camera list** after connecting a
device, or **Retry camera** to reconnect an unavailable selection.
The selector also works while initial camera access is pending, so a player can
escape a linked-phone request that has not finished connecting.

Switching replaces outgoing video for all connected peers and preserves the
existing microphone track and mute state. An audio-only session can add video
after selecting a working camera. Failed switches keep the previous selection;
camera errors expose a link back to settings instead of silently selecting another
device. Devices added/removed are refreshed through the browser's device-change
event. Real-camera behavior still needs a multiplayer check after publication.

Apply `supabase/migrations/20261026010000_016_realtime_profile_updates.sql`
in the Supabase SQL Editor when deploying the player-sync update. It adds
profiles to the Realtime publication without changing existing access policies.
Lobby, seating, and game views listen for profile edits and reload after joining
or reconnecting. A visible-tab check every 15 seconds and a focus check recover
missed events. These checks update player information without restarting cameras.

Camera discovery uses Realtime Presence, with a single initial caller per pair
and serialized offer/answer/ICE processing. Refreshed sessions replace stale peer
connections, and cancelled camera requests release their tracks. Capture targets
15 frames per second (maximum 20) to reduce four-player encoding load. TURN
configuration remains necessary on networks that cannot connect directly.

After publishing, all participants should reload once to use the new connection
protocol. Automated tests simulate four-player joins and refreshes; a live
four-person test across the participants' networks is still required.

## History windows, hand results, and card movement

History opens in a separate window so the current table and its media connections
stay mounted. Allow popups for the site if the browser blocks the history window.
The history URL retains the selected table and game and uses the existing login.

Each completed hand briefly shows its result and original cards before advancing
automatically, without opening an additional dialog.
Realtime updates, reconnect/focus reads, and a visible-tab
five-second recovery read keep all players current. The existing database card
visibility policies still control access; this update requires no new SQL.

Card play uses one animation of the card from its measured hand position. A
temporary flight layer survives removal of the center card at the next trick.
Card sizes use the original hand and turn outlines reserve constant padding,
avoiding resizing and layout shifts as turns change. The table's resize observer
attaches after loading, when the game area actually mounts.
Hidden opponents use the card-back position. Server echoes, stale snapshots, and
undo/replay of the same physical card do not replay its animation during that
hand. Animation preferences and reduced-motion settings are respected.

## Completed-hand analysis and automatic progression

The right sidebar and table result controls offer a separate double-dummy window
for the specific completed hand. Its fixed hand ID remains unchanged even when
new hands are dealt. Step through the recorded play or use the position slider.
Passed-out hands have no contract to analyze. Completed-hand reads retain the
existing database authorization checks and require all four starting hands.
The last completed hand remains available while playing the next hand, including
after a refresh. Narrow screens have the same action in the top bar.

Turn sounds follow the player who can act: dummy's turn alerts declarer, and
bidding alerts the actual bidder. Bidding also names the current player in a
persistent turn indicator. IMPs remain in use; the scoreboard and history also
show raw board/match point differences from existing completed comparison data.

Replay comparisons align matching 13-card sets to the original screen positions,
including the center trick. Both panels use the original suit display order.
Seat labels, contracts, scores, and all solver inputs remain the actual values.

Hands advance automatically: the final trick stays visible for two seconds,
then the completed-hand summary appears for two seconds before every seated
player joins the next hand. Passed-out hands show the summary for two seconds.
If advancing fails, the summary offers a retry button. Camera/audio stay mounted.
The right sidebar defaults to Current Hand when entering a new hand. Last Hand
keeps the previous completed result, original cards, and double-dummy action
available; History contains the match results and full-history link.
Individual IMP and net-point results follow the viewer's team: positive means
that team gains. Team A/Team B match totals and stored results remain unchanged.
This update requires no additional SQL after permanent-board migration 020.


### Safari camera recovery

If Table Settings only shows Browser default, click **Enable camera and find
devices** to request capture, then choose a camera once Safari exposes the device
list. Use the published site directly. In Safari > Settings > Websites, allow
the site under Camera and Microphone. The settings panel includes these steps.
Camera discovery refreshes after capture, on device changes, and when returning
to the browser after changing permissions.

Startup retries video independently when combined camera/microphone capture
fails, allowing video even when microphone access fails. An unavailable saved
camera ID falls back to the browser default on startup. Explicit camera switches
still retain the previous camera on failure. Capture requests time out after
20 seconds so a waiting phone camera cannot leave the selector disabled forever;
any media arriving after the timeout is stopped. A browser or OS permission
denial still requires the player to allow camera access. No SQL changes.
