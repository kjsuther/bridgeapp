import { TeamImpResult } from './TeamImpResult';
import { teamForSeat, teamPoints, type Team } from '@/lib/teamPerspective';
import { BoardIdentity } from './BoardIdentity';
import { boardHistory, type BoardHistoryHand } from '@/lib/boardHistory';
import { AuctionComparison } from './AuctionComparison';
import { useEffect, useState, useMemo, useCallback } from 'react';
import type { ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { loadHandDetail, loadSeatNames } from '@/lib/handReview';
import { alignedReplaySeats } from '@/lib/reviewAlignment';
import { ComparisonHandPanel } from './ComparisonHandPanel';
import type { HandDetail, SeatNames } from '@/types/review';
import type { Contract, Vulnerability, HandScore } from '@/types/bridge';
import { SUIT_SYMBOLS } from '@/types/bridge';
import { ArrowLeft, Scale, ChevronRight, ChevronLeft, Layers, Compass } from 'lucide-react';

interface HistoryProps {
  onBack: () => void;
  /** When provided, show only boards for this table. When omitted, show a table picker. */
  tableId?: string;
  /** When provided alongside tableId, show only boards for this specific game. */
  gameId?: string;
}

export interface HistoryBoard {
  viewerTeam?: Team | null;
  boardNumber: number;
  originalHandNumber: number | null;
  replayHandNumber: number | null;
  completed: boolean;
  scored: boolean;
  originalComplete: boolean;
  originalHandId: string | null;
  replayHandId: string | null;
  vulnerability: Vulnerability;
  originalContract: Contract | null;
  replayContract: Contract | null;
  originalScore: HandScore | null;
  replayScore: HandScore | null;
  imps: number;
  netPoints: number;
  tableName: string;
  tableId: string;
  createdAt: string;
}

interface TableSummary {
  tableId: string;
  tableName: string;
  boardCount: number;
  totalImpsA: number;
  totalImpsB: number;
}

export function History({ onBack, tableId, gameId }: HistoryProps) {
  const { profile } = useAuth();
  const [selectedBoard, setSelectedBoard] = useState<HistoryBoard | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(tableId ?? null);

  if (selectedBoard) {
    return (
      <BoardComparison
        board={selectedBoard}
        onBack={() => setSelectedBoard(null)}
      />
    );
  }

  if (selectedTable) {
    return (
      <TableHistory
        tableId={selectedTable}
        gameId={gameId}
        onBack={() => {
          if (tableId) {
            onBack();
          } else {
            setSelectedTable(null);
          }
        }}
      />
    );
  }

  return (
    <TablePicker
      profileId={profile?.id ?? ''}
      onSelectTable={(tid) => setSelectedTable(tid)}
      onBack={onBack}
    />
  );
}

/** Lobby entry point: tables with dealt boards, including those awaiting replay. */
function TablePicker({
  profileId,
  onSelectTable,
  onBack,
}: {
  profileId: string;
  onSelectTable: (tableId: string) => void;
  onBack: () => void;
}) {
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!profileId) {
        setLoading(false);
        return;
      }

      const { data: myTables } = await supabase
        .from('table_players')
        .select('table_id')
        .eq('user_id', profileId);

      if (!myTables || myTables.length === 0) {
        setLoading(false);
        return;
      }

      const tableIds = myTables.map((t) => t.table_id);

      const { data: tablesData } = await supabase
        .from('tables')
        .select('id, name')
        .in('id', tableIds);

      const tableNameMap: Record<string, string> = {};
      (tablesData || []).forEach((t) => { tableNameMap[t.id] = t.name; });

      const { data: games } = await supabase
        .from('games')
        .select('id, table_id, created_at')
        .in('table_id', tableIds)
        .order('created_at', { ascending: false });

      if (!games || games.length === 0) {
        setLoading(false);
        return;
      }

      const gameIdToTable: Record<string, { tableId: string; tableName: string; createdAt: string }> = {};
      for (const g of games) {
        gameIdToTable[g.id] = {
          tableId: g.table_id,
          tableName: tableNameMap[g.table_id] ?? 'Unknown Table',
          createdAt: g.created_at,
        };
      }

      const gameIds = games.map((g) => g.id);

      const { data: hands } = await supabase
        .from('hands')
        .select('id, game_id, board_number, hand_number, hand_role, original_hand_id, contract, score, imp_result, phase')
        .in('game_id', gameIds)
        .order('hand_number', { ascending: true });

      if (!hands) {
        setLoading(false);
        return;
      }

      const byTable: Record<string, TableSummary> = {};
      for (const hand of hands) {
        const gameInfo = gameIdToTable[hand.game_id];
        if (!gameInfo) continue;
        const summary = byTable[gameInfo.tableId] ?? (byTable[gameInfo.tableId] = {
          tableId: gameInfo.tableId, tableName: gameInfo.tableName,
          boardCount: 0, totalImpsA: 0, totalImpsB: 0,
        });
        summary.boardCount = new Set(hands.filter(row => gameIdToTable[row.game_id]?.tableId === gameInfo.tableId).map(row => row.board_number)).size;
        const imps = ['scoring', 'finished'].includes(hand.phase) ? hand.imp_result?.imps ?? 0 : 0;
        summary.totalImpsA += imps;
        summary.totalImpsB -= imps;
      }

      const tableList = Object.values(byTable).sort((a, b) => b.boardCount - a.boardCount);
      setTables(tableList);
      setLoading(false);
    })();
  }, [profileId]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">
      <div className="max-w-3xl mx-auto p-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Lobby
        </button>

        <div className="flex items-center gap-3 mb-6">
          <Layers className="w-6 h-6 text-emerald-400" />
          <h1 className="text-2xl font-bold text-white">Match History</h1>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          </div>
        ) : tables.length === 0 ? (
          <div className="bg-slate-800/40 rounded-xl border border-slate-700/30 p-12 text-center">
            <p className="text-slate-400">No boards have been dealt yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {tables.map((t) => (
              <button
                key={t.tableId}
                onClick={() => onSelectTable(t.tableId)}
                className="w-full text-left bg-slate-800/60 backdrop-blur rounded-xl border border-slate-700/50 p-5 hover:border-emerald-600/50 hover:bg-slate-800/80 transition-all group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Compass className="w-5 h-5 text-emerald-400" />
                    <div>
                      <h3 className="text-white font-medium">{t.tableName}</h3>
                      <span className="text-xs text-slate-400">{t.boardCount} board{t.boardCount !== 1 ? 's' : ''} dealt</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-sm">
                        <span className="text-emerald-300">A: <span className="font-bold">{t.totalImpsA > 0 ? '+' : ''}{t.totalImpsA}</span></span>
                      </div>
                      <div className="text-sm">
                        <span className="text-blue-300">B: <span className="font-bold">{t.totalImpsB > 0 ? '+' : ''}{t.totalImpsB}</span></span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Shows permanent board identities for every deal at a table. */
function TableHistory({
  tableId,
  gameId,
  onBack,
}: {
  tableId: string;
  gameId?: string;
  onBack: () => void;
}) {
  const { profile } = useAuth();
  const [boards, setBoards] = useState<HistoryBoard[]>([]);
  const [tableName, setTableName] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedBoard, setSelectedBoard] = useState<HistoryBoard | null>(null);

  useEffect(() => {
    (async () => {
      const { data: tableData } = await supabase
        .from('tables')
        .select('name')
        .eq('id', tableId)
        .maybeSingle();

      const { data: player } = profile?.id ? await supabase.from('table_players').select('seat')
        .eq('table_id', tableId).eq('user_id', profile.id).maybeSingle() : { data: null };
      const viewerTeam = teamForSeat(player?.seat);
      setTableName(tableData?.name ?? 'Table');

      let gameQuery = supabase
        .from('games')
        .select('id, table_id, created_at')
        .eq('table_id', tableId)
        .order('created_at', { ascending: false });

      if (gameId) {
        gameQuery = gameQuery.eq('id', gameId);
      }

      const { data: games } = await gameQuery;

      if (!games || games.length === 0) {
        setLoading(false);
        return;
      }

      const gameIds = games.map((g) => g.id);

      const { data: hands } = await supabase
        .from('hands')
        .select('id, game_id, board_number, hand_number, hand_role, original_hand_id, contract, score, imp_result, vulnerability, phase')
        .in('game_id', gameIds)
        .order('hand_number', { ascending: true });

      if (!hands) {
        setLoading(false);
        return;
      }

      const entries = boardHistory(hands as BoardHistoryHand[]);
      setBoards(entries.map(entry => ({
        viewerTeam,
        boardNumber: entry.boardNumber,
        originalHandNumber: entry.originalHandNumber,
        replayHandNumber: entry.replayHandNumber,
        completed: entry.completed,
        scored: entry.completed && entry.replay?.imp_result != null,
        originalComplete: !!entry.original && ['scoring', 'finished'].includes(entry.original.phase),
        originalHandId: entry.original?.id ?? null,
        replayHandId: entry.replay?.id ?? null,
        vulnerability: (entry.replay?.vulnerability ?? entry.original?.vulnerability ?? 'none') as Vulnerability,
        originalContract: entry.original?.contract ?? null,
        replayContract: entry.replay?.contract ?? null,
        originalScore: entry.original?.score ?? null,
        replayScore: entry.replay?.score ?? null,
        imps: entry.completed ? entry.replay?.imp_result?.imps ?? 0 : 0,
        netPoints: entry.completed ? entry.replay?.imp_result?.netPoints ?? 0 : 0,
        tableName: tableData?.name ?? 'Table', tableId,
        createdAt: games.find(game => game.id === (entry.original?.game_id ?? entry.replay?.game_id))?.created_at ?? '',
      })));
      setLoading(false);
    })();
  }, [tableId, gameId, tableName, profile?.id]);

  if (selectedBoard) {
    return (
      <BoardComparison
        board={selectedBoard}
        onBack={() => setSelectedBoard(null)}
      />
    );
  }

  const totalImpsA = boards.reduce((sum, b) => sum + b.imps, 0);
  const totalImpsB = boards.reduce((sum, b) => sum - b.imps, 0);
  const totalPointsA = boards.reduce((sum, b) => sum + b.netPoints, 0);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">
      <div className="max-w-3xl mx-auto p-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex items-center gap-3 mb-6">
          <Compass className="w-6 h-6 text-emerald-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">{tableName}</h1>
            <p className="text-sm text-slate-400">Match History</p>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          </div>
        ) : boards.length === 0 ? (
          <div className="bg-slate-800/40 rounded-xl border border-slate-700/30 p-12 text-center">
            <p className="text-slate-400">No boards have been dealt yet for this table.</p>
          </div>
        ) : (
          <>
            <div className="bg-slate-800/60 backdrop-blur rounded-xl border border-amber-700/30 p-4 mb-4">
              <div className="flex items-center gap-2 mb-3">
                <Scale className="w-4 h-4 text-amber-400" />
                <h2 className="text-white font-medium text-sm">Running IMP Total</h2>
                <span className="text-xs text-slate-500 ml-auto">{boards.filter(board => board.scored).length} comparisons completed · {boards.length} boards</span>
              </div>
              <div className="flex justify-between text-lg">
                <span className="text-emerald-300">Team A: <span className="font-bold">{totalImpsA > 0 ? '+' : ''}{totalImpsA}</span></span>
                <span className="text-blue-300">Team B: <span className="font-bold">{totalImpsB > 0 ? '+' : ''}{totalImpsB}</span></span>
              </div>
              <p className="mt-2 text-sm text-amber-200">Raw point difference: Team A {totalPointsA > 0 ? '+' : ''}{totalPointsA} / Team B {-totalPointsA > 0 ? '+' : ''}{-totalPointsA}</p>
            </div>

            <div className="space-y-3">
              {boards.map((board) => (
                <HistoryBoardCard key={`${board.originalHandId}-${board.replayHandId}`} board={board} onCompare={() => setSelectedBoard(board)} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function HistoryBoardCard({ board, onCompare }: { board: HistoryBoard; onCompare: () => void }) {
  return (
    <button
      disabled={!board.completed || !board.originalContract || !board.replayContract || !board.originalScore || !board.replayScore}
      onClick={onCompare}
      className="w-full text-left bg-slate-800/60 backdrop-blur rounded-xl border border-slate-700/50 p-5 hover:border-emerald-600/50 hover:bg-slate-800/80 transition-all group"
    >
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-white font-medium"><BoardIdentity {...board} /></h3>
          {!board.completed && <p className="mt-1 text-sm text-amber-300">{!board.originalHandId ? 'Original unavailable' : !board.originalComplete ? 'Original in progress' : board.replayHandId ? 'Replay in progress' : 'Awaiting replay'}</p>}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-lg font-bold ${board.imps > 0 ? 'text-emerald-400' : board.imps < 0 ? 'text-blue-400' : 'text-slate-400'}`}>
            {board.scored ? <TeamImpResult imps={board.imps} team={board.viewerTeam ?? null} /> : 'Not scored'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className={`rounded-lg p-2.5 border ${!board.originalScore ? 'border-slate-700/30 bg-slate-900/20' : board.originalScore.made ? 'border-emerald-700/30 bg-emerald-950/20' : 'border-red-800/30 bg-red-950/20'}`}>
          <div className="text-slate-500 mb-1">Original hand {board.originalHandNumber ?? 'unavailable'}</div>
          <div className="font-medium">
            {!board.originalHandId ? 'Original unavailable' : board.originalComplete ? contractWithResult(board.originalContract, board.originalScore) : 'In progress'}
          </div>
          <div className="text-slate-400 mt-1">{tricksLine(board.originalScore)}</div>
        </div>
        <div className={`rounded-lg p-2.5 border ${!board.replayScore ? 'border-slate-700/30 bg-slate-900/20' : board.replayScore.made ? 'border-emerald-700/30 bg-emerald-950/20' : 'border-red-800/30 bg-red-950/20'}`}>
          <div className="text-slate-500 mb-1">Replay hand {board.replayHandNumber ?? '—'} (swapped)</div>
          <div className="font-medium">
            {board.completed ? contractWithResult(board.replayContract, board.replayScore) : board.replayHandId ? 'In progress' : 'Awaiting replay'}
          </div>
          <div className="text-slate-400 mt-1">{tricksLine(board.replayScore)}</div>
        </div>
      </div>

      <div className="text-xs text-slate-500 mt-2 flex items-center gap-3">
        <span>Vul: <span className="text-slate-300">{vulLabel(board.vulnerability)}</span></span>
        <span>Net: <span className="text-slate-300">{board.scored ? `${teamPoints(board.netPoints, board.viewerTeam ?? null)} pts` : 'Awaiting comparison'}</span></span>
      </div>
    </button>
  );
}

function BoardComparison({ board, onBack }: { board: HistoryBoard; onBack: () => void }) {
  const [original, setOriginal] = useState<HandDetail | null>(null);
  const [replay, setReplay] = useState<HandDetail | null>(null);
  const [seatNames, setSeatNames] = useState<SeatNames>({ N: 'N', E: 'E', S: 'S', W: 'W' });
  const [cardIndex, setCardIndex] = useState(-1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [origData, replayData, namesData] = await Promise.all([
        board.originalHandId ? loadHandDetail(board.originalHandId) : Promise.resolve(null),
        board.replayHandId ? loadHandDetail(board.replayHandId) : Promise.resolve(null),
        loadSeatNames(board.tableId),
      ]);
      setOriginal(origData);
      setReplay(replayData);
      setSeatNames(namesData);
      setLoading(false);
    })();
  }, [board.originalHandId, board.replayHandId, board.tableId]);

  const replayLayout = useMemo(() => original && replay ? alignedReplaySeats(original.deal, replay.deal) : undefined, [original, replay]);

  const maxCards = useMemo(() => {
    const o = original?.playState.completedTricks.length ?? 0;
    const r = replay?.playState.completedTricks.length ?? 0;
    return Math.max(o, r) * 4;
  }, [original, replay]);

  const currentCardIndex = Math.max(-1, Math.min(cardIndex, Math.max(0, maxCards - 1)));
  const currentTrickNumber = currentCardIndex >= 0 ? Math.floor(currentCardIndex / 4) : -1;
  const cardInTrick = currentCardIndex >= 0 ? currentCardIndex % 4 : 0;

  const stepBack = useCallback(() => {
    setCardIndex(i => Math.max(-1, i - 1));
  }, []);

  const stepForward = useCallback(() => {
    setCardIndex(i => Math.min(maxCards - 1, i + 1));
  }, [maxCards]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!original || !replay) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center">
        <p className="text-slate-400">Could not load hand details.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">
      <div className="max-w-7xl mx-auto p-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to History
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 className="text-xl font-bold text-white"><BoardIdentity {...board} /> — Comparison</h1>
          <div className="flex items-center gap-4">
            <span className="text-xs text-slate-400">Vul: <span className="text-slate-200">{vulLabel(board.vulnerability)}</span></span>
            <span className={`text-lg font-bold ${board.imps > 0 ? 'text-emerald-400' : board.imps < 0 ? 'text-blue-400' : 'text-slate-400'}`}>
              {board.scored ? <TeamImpResult imps={board.imps} team={board.viewerTeam ?? null} /> : 'Not scored'}
            </span>
            <span className="text-sm text-amber-200">Raw point difference: {teamPoints(board.netPoints, board.viewerTeam ?? null)}</span>
          </div>
        </div>

        <AuctionComparison original={original} replay={replay} seatNames={seatNames} replaySeats={replayLayout} />

        {/* Card-by-card navigation */}
        <div className="flex items-center justify-center gap-4 mb-4 bg-slate-800/60 rounded-xl border border-slate-700/50 p-3">
          <button
            onClick={stepBack}
            disabled={currentCardIndex <= -1}
            className="p-2 rounded-lg bg-slate-700 text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-600 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center min-w-[160px]">
            <div className="text-sm text-white font-medium">
              {currentCardIndex < 0 ? 'Opening lead' : `Trick ${currentTrickNumber + 1} · Card ${cardInTrick + 1}`}
            </div>
            <div className="text-xs text-slate-500">
              {currentCardIndex < 0 ? `Card 0 / ${maxCards}` : `Card ${currentCardIndex + 1} / ${maxCards}`}
            </div>
          </div>
          <button
            onClick={stepForward}
            disabled={currentCardIndex >= maxCards - 1}
            className="p-2 rounded-lg bg-slate-700 text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-600 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Side-by-side comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ComparisonHandPanel
            showAuction={false}
            title="Original"
            subtitle="N+S vs E+W (normal seats)"
            detail={original}
            cardIndex={currentCardIndex}
            accent="emerald"
            seatNames={seatNames}
          />
          <ComparisonHandPanel
            showAuction={false}
            title="Replay (Aligned)"
            subtitle="Cards aligned to original; labels show actual seats"
            displaySeats={replayLayout}
            displayTrumpStrain={original.contract.strain}
            detail={replay}
            cardIndex={currentCardIndex}
            accent="blue"
            seatNames={seatNames}
          />
        </div>
      </div>
    </div>
  );
}

function contractText(c: Contract): string {
  const strain = c.strain === 'NT' ? 'NT' : SUIT_SYMBOLS[c.strain as keyof typeof SUIT_SYMBOLS] ?? c.strain;
  const dbl = c.doubled === 1 ? 'X' : c.doubled === 2 ? 'XX' : '';
  return `${c.level}${strain}${dbl} by ${c.declarer}`;
}

function contractWithResult(c: Contract | null, score: HandScore | null): ReactNode {
  if (!c) return 'No contract / passed out';
  if (!score) return contractText(c);
  const dbl = c.doubled === 1 ? 'X' : c.doubled === 2 ? 'XX' : '';
  const strainColor = c.strain === 'H' || c.strain === 'D' ? 'text-red-400' : c.strain === 'NT' ? 'text-amber-400' : 'text-slate-100';
  const resultText = score.made
    ? ` Made${score.overtricks > 0 ? ` +${score.overtricks}` : ''}`
    : ` Down ${score.undertricks}`;
  const resultColor = score.made ? 'text-emerald-400' : 'text-red-400';
  return (
    <span className="text-slate-200">
      {c.level}
      <span className={strainColor}>{c.strain === 'NT' ? 'NT' : SUIT_SYMBOLS[c.strain as keyof typeof SUIT_SYMBOLS]}</span>
      {dbl} by {c.declarer}
      <span className={resultColor}>{resultText}</span>
    </span>
  );
}

function tricksLine(score: HandScore | null): string {
  if (!score) return 'No scored contract';
  const required = 6 + score.contract.level;
  return `${score.contract.tricksMade} tricks / ${required} needed`;
}

function vulLabel(vul: Vulnerability): string {
  switch (vul) {
    case 'none': return 'None';
    case 'NS': return 'NS';
    case 'EW': return 'EW';
    case 'both': return 'Both';
  }
}
