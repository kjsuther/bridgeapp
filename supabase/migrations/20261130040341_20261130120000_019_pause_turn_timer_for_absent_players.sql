/*
# Pause/resume turn timer based on player presence

## Summary
Adds a new SECURITY DEFINER function `pause_turn_timer` that lets any
seated player pause or resume the server-side turn clock for a hand without
incrementing `state_version` or accumulating time for a seat. This is used
when fewer than 4 players are present at the table.

## New function: `pause_turn_timer(p_hand_id uuid, p_pause boolean)`
- When `p_pause = true`: sets `turn_started_at = NULL` (stops the clock).
  If the clock was already running, the elapsed time since the last turn
  transition is NOT attributed to any seat — the time is simply discarded.
- When `p_pause = false`: sets `turn_started_at = now()` (restarts the clock)
  only if the hand is still in bidding or playing phase.
- Does NOT increment `state_version`, so it does not interfere with
  optimistic concurrency on `update_bridge_hand`.
- Returns `true` on success, `false` if the hand was not found or is not
  in an active phase.

## Security
- SECURITY DEFINER with `search_path = public`.
- Callable by `authenticated` only (same as `update_bridge_hand`).
- Access is gated by `can_access_bridge_table` — same check used by
  `update_bridge_hand`.
- No schema changes, no new tables, no policy changes.
*/

CREATE OR REPLACE FUNCTION public.pause_turn_timer(
  p_hand_id uuid,
  p_pause boolean
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table_id uuid;
  v_phase text;
  v_current_turn_started_at timestamptz;
BEGIN
  SELECT g.table_id, h.phase, h.turn_started_at
  INTO v_table_id, v_phase, v_current_turn_started_at
  FROM public.hands h
  JOIN public.games g ON g.id = h.game_id
  WHERE h.id = p_hand_id;

  IF v_table_id IS NULL OR NOT public.can_access_bridge_table(v_table_id) THEN
    RAISE EXCEPTION 'Not authorized to update this hand';
  END IF;

  -- Only pause/resume during active phases
  IF v_phase NOT IN ('bidding', 'playing') THEN
    RETURN false;
  END IF;

  IF p_pause THEN
    -- Stop the clock: set turn_started_at to NULL.
    -- Elapsed time since last transition is discarded (not attributed to any seat).
    UPDATE public.hands
      SET turn_started_at = NULL
      WHERE id = p_hand_id;
  ELSE
    -- Resume the clock: set turn_started_at to now(), but only if it's currently NULL.
    IF v_current_turn_started_at IS NULL THEN
      UPDATE public.hands
        SET turn_started_at = now()
        WHERE id = p_hand_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.pause_turn_timer(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pause_turn_timer(uuid, boolean) TO authenticated;
