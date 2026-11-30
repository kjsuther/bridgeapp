-- Permanent deal identifiers, numbered independently at each table across games.
-- Run once in Supabase SQL Editor BEFORE publishing the matching application.
-- Safe to rerun: existing non-null board numbers are never renumbered.
BEGIN;
LOCK TABLE public.tables, public.games, public.hands IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.tables ADD COLUMN IF NOT EXISTS last_board_number integer NOT NULL DEFAULT 0;
ALTER TABLE public.hands ADD COLUMN IF NOT EXISTS board_number integer;

-- Originals (including passed-out/in-progress hands) receive numbers in deal
-- creation order. A legacy replay whose original was deleted retains its own
-- identifiable deal, rather than dropping that history record.
WITH existing AS (
  SELECT g.table_id, COALESCE(max(h.board_number), 0) AS last_number
  FROM public.games g LEFT JOIN public.hands h ON h.game_id = g.id GROUP BY g.table_id
), numbered AS (
  SELECT h.id, e.last_number + row_number() OVER (
    PARTITION BY g.table_id ORDER BY h.created_at, g.created_at, h.hand_number, h.id
  ) AS number
  FROM public.hands h JOIN public.games g ON g.id = h.game_id
  JOIN existing e ON e.table_id = g.table_id
  WHERE h.board_number IS NULL AND (h.hand_role = 'original' OR h.original_hand_id IS NULL)
)
UPDATE public.hands h SET board_number = n.number FROM numbered n WHERE h.id = n.id;

UPDATE public.hands replay SET board_number = original.board_number
FROM public.hands original
WHERE replay.board_number IS NULL AND replay.original_hand_id = original.id
  AND replay.game_id = original.game_id AND original.hand_role = 'original';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.hands WHERE board_number IS NULL) THEN
    RAISE EXCEPTION 'Cannot backfill board numbers: a replay has an invalid original link. No changes applied; inspect original_hand_id before retrying.';
  END IF;
END $$;
ALTER TABLE public.hands ALTER COLUMN board_number SET NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.hands'::regclass AND conname = 'hands_positive_board_number') THEN
    ALTER TABLE public.hands ADD CONSTRAINT hands_positive_board_number CHECK (board_number > 0);
  END IF;
END $$;
UPDATE public.tables t SET last_board_number = greatest(t.last_board_number, counts.last_number)
FROM (
  SELECT g.table_id, max(h.board_number) AS last_number FROM public.hands h
  JOIN public.games g ON g.id = h.game_id GROUP BY g.table_id
) counts WHERE t.id = counts.table_id;
CREATE INDEX IF NOT EXISTS hands_game_board_number_idx ON public.hands(game_id, board_number);

-- Allocation happens in the database transaction, including calls from older
-- Bolt clients. Updating the table counter serializes concurrent new deals;
-- failed/duplicate-hand inserts roll the allocation back automatically.
-- Existing RPCs, timer logic, RLS, cards and scoring are deliberately preserved.
CREATE OR REPLACE FUNCTION public.assign_bridge_board_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_table_id uuid; v_original_game uuid; v_original_role text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.board_number IS DISTINCT FROM OLD.board_number OR NEW.game_id IS DISTINCT FROM OLD.game_id
       OR NEW.hand_role IS DISTINCT FROM OLD.hand_role
       OR (NEW.original_hand_id IS DISTINCT FROM OLD.original_hand_id AND NEW.original_hand_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Board identity is permanent';
    END IF;
    RETURN NEW;
  END IF;
  SELECT table_id INTO v_table_id FROM public.games WHERE id = NEW.game_id;
  IF v_table_id IS NULL THEN RAISE EXCEPTION 'Game not found for board'; END IF;
  IF NEW.hand_role = 'replay' THEN
    SELECT board_number, game_id, hand_role INTO NEW.board_number, v_original_game, v_original_role
    FROM public.hands WHERE id = NEW.original_hand_id;
    IF NEW.board_number IS NULL OR v_original_game IS DISTINCT FROM NEW.game_id OR v_original_role <> 'original' THEN
      RAISE EXCEPTION 'A replay requires an original board in the same game';
    END IF;
  ELSE
    UPDATE public.tables SET last_board_number = last_board_number + 1
    WHERE id = v_table_id RETURNING last_board_number INTO NEW.board_number;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_bridge_board_number() FROM PUBLIC;
DROP TRIGGER IF EXISTS assign_bridge_board_number ON public.hands;
CREATE TRIGGER assign_bridge_board_number BEFORE INSERT OR UPDATE ON public.hands
FOR EACH ROW EXECUTE FUNCTION public.assign_bridge_board_number();
COMMENT ON COLUMN public.hands.board_number IS 'Permanent deal number within a table; replays inherit their original board number.';
COMMENT ON COLUMN public.tables.last_board_number IS 'Last allocated unique deal number; persists across games. Not a completed comparison count.';
COMMENT ON COLUMN public.tables.match_board_number IS 'Legacy column: number of completed scored comparisons, NOT a board identifier.';
COMMIT;
