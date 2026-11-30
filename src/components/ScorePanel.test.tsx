import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { scoreHand } from '@/lib/scoring';
const context = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/context/GameContext', () => ({ useGame: () => context.value }));
import { ScorePanel } from './ScorePanel';
it('retains IMPs alongside signed board and cumulative point differences', () => {
  const contract = { level: 4, strain: 'H', declarer: 'S', doubled: 0, tricksMade: 10 } as const;
  context.value = { phase: 'scoring', contract, lastScore: scoreHand(contract, 'none'), vulnerability: 'none', handNumber: 12,
    currentBoardNumber: 18, originalHandNumber: 24, replayHandNumber: 29, handRole: 'replay', matchState: { completedComparisons: 2, totalImpsA: 10, totalImpsB: -10, completedBoards: [] },
    matchPointDifference: 450, boardPointDifference: -170, replayOfHandNumber: null,
    currentHandId: 'hand-current', lastCompletedHandId: 'hand-123', lastCompletedHandNumber: 11,
    turnTimes: { N: 0, E: 0, S: 0, W: 0 }, gameTurnTimes: { N: 0, E: 0, S: 0, W: 0 } };
  const html = renderToStaticMarkup(<ScorePanel />);
  expect(html).toContain('Match Total');
  expect(html).toContain('Board 18');
  expect(html).toContain('Original hand 24');
  expect(html).toContain('Replay hand 29');
  expect(html).toContain('2 comparisons completed');
  expect(html).not.toContain('Board 2');
  expect(html).toContain('A -170 / B +170');
  expect(html).toContain('A +450 / B -450');
  expect(html).toContain('Score (N-S):');
  expect(html).toContain('Completed Hand');
});
