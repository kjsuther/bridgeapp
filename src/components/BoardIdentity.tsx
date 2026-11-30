export interface BoardIdentityProps {
  boardNumber: number | null;
  originalHandNumber: number | null;
  replayHandNumber?: number | null;
}

export function BoardIdentity({ boardNumber, originalHandNumber, replayHandNumber }: BoardIdentityProps) {
  return <span className="inline-flex flex-wrap gap-x-3 gap-y-1" aria-label="Board and hand numbers">
    <span>Board {boardNumber ?? '—'}</span>
    <span>Original hand {originalHandNumber ?? 'unavailable'}</span>
    <span>Replay hand {replayHandNumber ?? '—'}</span>
  </span>;
}
