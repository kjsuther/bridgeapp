import type { Seat } from '@/types/bridge';
export type Team = 'A' | 'B';
export function teamForSeat(seat: Seat | null | undefined): Team | null {
  return seat ? (seat === 'N' || seat === 'S' ? 'A' : 'B') : null;
}
export function forTeam(value: number, team: Team): number { return team === 'B' && value !== 0 ? -value : value; }
export function signed(value: number): string { return `${value > 0 ? '+' : ''}${value}`; }
export function teamPoints(value: number, team: Team | null): string {
  return team ? `Team ${team}: ${signed(forTeam(value, team))}` : `Team A: ${signed(value)} / Team B: ${signed(forTeam(value, 'B'))}`;
}
