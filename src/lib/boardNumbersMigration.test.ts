import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const migration = readFileSync(new URL('../../supabase/migrations/20261130130000_020_permanent_board_numbers.sql', import.meta.url), 'utf8');
const tableA = '11111111-1111-4111-8111-111111111111';
const tableB = '22222222-2222-4222-8222-222222222222';
const gameA = '33333333-3333-4333-8333-333333333333';
const gameB = '44444444-4444-4444-8444-444444444444';
const gameC = '55555555-5555-4555-8555-555555555555';
let original: string;

async function insert(game: string, number: number, role = 'original', originalId: string | null = null) {
  const { rows } = await db.query<{ id: string; board_number: number }>(
    `INSERT INTO hands(game_id,hand_number,hand_role,original_hand_id) VALUES($1,$2,$3,$4) RETURNING id,board_number`, [game,number,role,originalId]);
  return rows[0];
}
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated;
    CREATE TABLE tables(id uuid PRIMARY KEY, match_board_number int DEFAULT 12);
    CREATE TABLE games(id uuid PRIMARY KEY, table_id uuid REFERENCES tables, created_at timestamptz DEFAULT now());
    CREATE TABLE hands(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), game_id uuid REFERENCES games,
      hand_number int, hand_role text DEFAULT 'original', original_hand_id uuid REFERENCES hands ON DELETE SET NULL,
      created_at timestamptz DEFAULT now(), dealer text DEFAULT 'N', vulnerability text DEFAULT 'none',
      deal jsonb, auction jsonb, phase text DEFAULT 'finished', score jsonb, UNIQUE(game_id,hand_number));
    CREATE TABLE hand_cards(hand_id uuid,seat text,cards jsonb);
    CREATE FUNCTION can_access_bridge_table(requested uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    INSERT INTO tables(id) VALUES ('${tableA}'),('${tableB}');
    INSERT INTO games(id,table_id) VALUES ('${gameA}','${tableA}'),('${gameB}','${tableA}'),('${gameC}','${tableB}');`);
  // Pre-migration history: two new deals, a replay, another new deal, another
  // session at the same table, and another table. IDs are deliberately unrelated.
  const { rows } = await db.query<{id: string}>(`INSERT INTO hands(game_id,hand_number,created_at) VALUES
    ($1,1,'2026-01-01'),($1,2,'2026-01-02') RETURNING id`,[gameA]);
  original = rows[0].id;
  await db.query<{id: string}>(`INSERT INTO hands(game_id,hand_number,hand_role,original_hand_id,created_at)
    VALUES($1,3,'replay',$2,'2026-01-03') RETURNING id`,[gameA,original]);

  await db.query(`INSERT INTO hands(game_id,hand_number,created_at,phase) VALUES
    ($1,4,'2026-01-04','bidding'),($2,1,'2026-01-05','finished'),($3,1,'2026-01-01','finished')`,[gameA,gameB,gameC]);
  await db.query(`INSERT INTO hands(game_id,hand_number,hand_role,created_at) VALUES($1,99,'replay','2026-01-02')`,[gameC]);
  await db.exec(migration);
},30000);
afterAll(async () => { await db.close(); });

it('backfills new deals in creation order, skips replays, and continues across games at a table', async () => {
  const {rows} = await db.query('SELECT hand_number, board_number FROM hands WHERE game_id=$1 ORDER BY hand_number',[gameA]);
  expect(rows).toEqual([{hand_number:1,board_number:1},{hand_number:2,board_number:2},{hand_number:3,board_number:1},{hand_number:4,board_number:3}]);
  expect((await db.query('SELECT board_number FROM hands WHERE game_id=$1',[gameB])).rows).toEqual([{board_number:4}]);
  expect((await db.query('SELECT board_number FROM hands WHERE game_id=$1 AND hand_number=1',[gameC])).rows).toEqual([{board_number:1}]);
  expect((await db.query('SELECT match_board_number FROM tables WHERE id=$1',[tableA])).rows).toEqual([{match_board_number:12}]);
});
it('reruns without changing existing numbers or completed-comparison counts', async () => {
  const before = (await db.query('SELECT * FROM hands ORDER BY id')).rows;
  await db.exec(migration);
  expect((await db.query('SELECT * FROM hands ORDER BY id')).rows).toEqual(before);
});
it('allocates new board numbers and inherits originals without consuming a board number for replay', async () => {
  expect((await insert(gameA,5)).board_number).toBe(5);
  expect((await insert(gameA,6,'replay',original)).board_number).toBe(1);
  expect((await insert(gameB,2)).board_number).toBe(6);
  expect((await insert(gameC,2)).board_number).toBe(3);
});
it('rolls back allocation when duplicate hand creation fails', async () => {
  await expect(insert(gameA,5)).rejects.toThrow();
  expect((await insert(gameA,7)).board_number).toBe(7);
});
it('prevents renumbering existing deals and rejects cross-game replay links', async () => {
  await expect(db.query('UPDATE hands SET board_number=99 WHERE id=$1',[original])).rejects.toThrow('Board identity is permanent');
  await expect(insert(gameB,3,'replay',original)).rejects.toThrow('same game');
});
it('keeps an assigned board number after its original is deleted and does not reuse deleted numbers', async () => {
  const newOriginal = await insert(gameA,8);
  const copy = await insert(gameA,9,'replay',newOriginal.id);
  await db.query('DELETE FROM hands WHERE id=$1',[newOriginal.id]);
  expect((await db.query('SELECT board_number,original_hand_id FROM hands WHERE id=$1',[copy.id])).rows).toEqual([{board_number:8,original_hand_id:null}]);
  expect((await insert(gameA,10)).board_number).toBe(9);
});
it('also assigns numbers through the existing deal RPC without changing rotation or cards', async () => {
  await db.exec(readFileSync(new URL('../../supabase/migrations/20261025130000_015_rotate_replay_board_clockwise.sql', import.meta.url),'utf8'));
  const result = await db.query<{id:string}>(`SELECT create_bridge_hand($1,11,'S','NS','original') AS id`,[gameA]);
  const id = result.rows[0].id;
  expect((await db.query('SELECT board_number,dealer,vulnerability FROM hands WHERE id=$1',[id])).rows).toEqual([{board_number:10,dealer:'S',vulnerability:'NS'}]);
  const cards = await db.query<{cards:string[]}>('SELECT cards FROM hand_cards WHERE hand_id=$1',[id]);
  expect(new Set(cards.rows.flatMap(row=>row.cards)).size).toBe(52);
  await db.query("UPDATE hands SET phase='finished' WHERE id=$1",[id]);
  const r = await db.query<{id:string}>(`SELECT create_bridge_hand($1,12,'N','none','replay',$2) AS id`,[gameA,id]);
  expect((await db.query('SELECT board_number,dealer,vulnerability FROM hands WHERE id=$1',[r.rows[0].id])).rows).toEqual([{board_number:10,dealer:'W',vulnerability:'EW'}]);
});

it('backfills a legacy orphan replay without inventing an original-hand link', async () => {
  expect((await db.query('SELECT board_number,original_hand_id FROM hands WHERE game_id=$1 AND hand_number=99',[gameC])).rows)
    .toEqual([{board_number:2,original_hand_id:null}]);
});
