import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { BoardIdentity } from './BoardIdentity';
it('distinguishes permanent board, original hand, and replay hand numbers', () => {
  const html=renderToStaticMarkup(<BoardIdentity boardNumber={18} originalHandNumber={24} replayHandNumber={29} />);
  expect(html).toContain('Board 18'); expect(html).toContain('Original hand 24'); expect(html).toContain('Replay hand 29');
});
it('does not invent a replay number before replay is dealt', () => {
  expect(renderToStaticMarkup(<BoardIdentity boardNumber={18} originalHandNumber={24} />)).toContain('Replay hand —');
});
