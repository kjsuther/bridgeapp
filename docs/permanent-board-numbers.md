## Permanent board numbers (migration 020)

A board identifies a unique deal at a table, including across multiple game
sessions. Hand numbers identify plays within a game. Every new original deal
gets the next permanent board number; a replay inherits its original board.
For example: Board 18, Original hand 24, Replay hand 29. Numbers no longer depend
on replay completion order, list sorting, or the completed-comparison counter.
The counter is labeled "comparisons completed". History includes originals
awaiting replay and replays in progress; unscored boards do not contribute IMPs.

Deployment order:
1. Merge this PR in GitHub.
2. In your claimed Supabase project's SQL Editor, run the entire file
   [`20261130130000_020_permanent_board_numbers.sql`](supabase/migrations/20261130130000_020_permanent_board_numbers.sql).
3. Confirm the verification queries below return no mismatches.
4. Sync main in Bolt and publish. Refresh existing game/history windows.

Bolt publishing does not apply this SQL automatically. The migration is additive
and compatible with existing deal RPCs and older clients, so apply it before
publishing. It preserves existing cards, seat rotation, vulnerability, timers,
scores, hand numbers, and match totals. It does not replace any existing RPC or
change RLS. Allocation is inside the deal transaction and serializes on the table
counter. A failed duplicate-hand insert rolls back its number allocation.

Existing originals are numbered by deal creation time, with deterministic tie
breaks, separately for each table. Existing replays inherit those numbers.
Passed-out and in-progress originals also receive numbers. Legacy orphan replays
whose originals were deleted retain a separate number; their original hand is
unavailable. Malformed links to a non-original or another game abort the migration
rather than silently inventing a pairing. Re-running the SQL preserves assigned
numbers and only backfills missing ones. Deleting a hand does not reset the
allocation counter or renumber remaining history.

Read-only verification (the first two queries should return zero rows):

```sql
SELECT id FROM public.hands WHERE board_number IS NULL OR board_number <= 0;

SELECT r.id, r.board_number, o.board_number AS original_board_number
FROM public.hands r JOIN public.hands o ON o.id = r.original_hand_id
WHERE r.hand_role = 'replay' AND r.board_number <> o.board_number;

SELECT t.name, h.board_number, h.hand_role, h.hand_number,
       o.hand_number AS original_hand_number
FROM public.hands h
JOIN public.games g ON g.id = h.game_id
JOIN public.tables t ON t.id = g.table_id
LEFT JOIN public.hands o ON o.id = h.original_hand_id
ORDER BY t.name, h.board_number, h.hand_number;
```
