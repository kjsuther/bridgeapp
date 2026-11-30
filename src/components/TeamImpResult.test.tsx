import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TeamImpResult } from './TeamImpResult';
import { teamForSeat, forTeam } from '@/lib/teamPerspective';
it('shows a Team A gain as a Team B loss, and reverses negative results for Team B',()=>{
  expect(renderToStaticMarkup(<TeamImpResult imps={4} team="B" />)).toContain('Team B -4 IMP');
  expect(renderToStaticMarkup(<TeamImpResult imps={-2} team="B" />)).toContain('Team B +2 IMP');
  expect(renderToStaticMarkup(<TeamImpResult imps={4} team="A" />)).toContain('Team A +4 IMP');
});
it('identifies both teams when no player seat is known and does not create negative zero',()=>{
  expect(renderToStaticMarkup(<TeamImpResult imps={4} team={null} />)).toContain('Team A +4 / Team B -4 IMP');
  expect(Object.is(forTeam(0,'B'),-0)).toBe(false);
  expect(['N','S','E','W'].map(seat=>teamForSeat(seat as 'N'|'S'|'E'|'W'))).toEqual(['A','A','B','B']);
});
