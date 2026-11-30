export type HandTransitionStage = 'playing' | 'final-trick' | 'summary' | 'advancing' | 'failed';
export const FINAL_TRICK_MS = 2000;
export const SUMMARY_MS = 2000;

export function scheduleHandTransition(hasFinalTrick: boolean, onStage: (stage: HandTransitionStage) => void, advance: () => Promise<boolean>) {
  let cancelled = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const advanceHand = async () => {
    if (cancelled) return;
    onStage('advancing');
    try {
      const success = await advance();
      if (!cancelled && !success) onStage('failed');
    } catch { if (!cancelled) onStage('failed'); }
  };
  const showSummary = () => {
    if (cancelled) return;
    onStage('summary');
    timers.push(setTimeout(advanceHand, SUMMARY_MS));
  };
  if (hasFinalTrick) {
    onStage('final-trick');
    timers.push(setTimeout(showSummary, FINAL_TRICK_MS));
  } else showSummary();
  return () => { cancelled = true; timers.forEach(clearTimeout); };
}
