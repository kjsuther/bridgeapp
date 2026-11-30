import { forTeam, signed, type Team } from '@/lib/teamPerspective';
export function TeamImpResult({ imps, team }: { imps: number; team: Team | null }) {
  if (!team) return <span>Team A {signed(imps)} / Team B {signed(forTeam(imps, 'B'))} IMP</span>;
  const value = forTeam(imps, team);
  return <span className={value > 0 ? 'text-emerald-400' : value < 0 ? 'text-red-400' : 'text-slate-400'}>Team {team} {signed(value)} IMP</span>;
}
