import { useEffect, useRef, useState } from 'react';
import { scheduleHandTransition, type HandTransitionStage } from '@/lib/handTransition';
export function useHandTransition(handId: string | null, complete: boolean, passedOut: boolean, enabled: boolean, advance: () => Promise<boolean>) {
  const callback = useRef(advance);
  callback.current = advance;
  const [state, setState] = useState<{ id: string | null; stage: HandTransitionStage }>({id:null,stage:'playing'});
  useEffect(() => {
    if (!complete || !handId || !enabled) return;
    return scheduleHandTransition(!passedOut, stage => setState({id:handId,stage}), () => callback.current());
  }, [handId, complete, passedOut, enabled]);
  return !complete ? 'playing' : !enabled ? 'summary' : state.id === handId ? state.stage : passedOut ? 'summary' : 'final-trick';
}
