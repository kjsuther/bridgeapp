import { afterEach, expect, it, vi } from 'vitest';
import { scheduleHandTransition } from './handTransition';
afterEach(()=>vi.useRealTimers());
it('holds the final trick for two seconds, then the summary for two seconds, and advances once', async()=>{
  vi.useFakeTimers();const stages=vi.fn(),advance=vi.fn(async()=>true);
  scheduleHandTransition(true,stages,advance);
  expect(stages).toHaveBeenLastCalledWith('final-trick');
  await vi.advanceTimersByTimeAsync(1999);expect(advance).not.toHaveBeenCalled();
  expect(stages).toHaveBeenLastCalledWith('final-trick');
  await vi.advanceTimersByTimeAsync(1);expect(stages).toHaveBeenLastCalledWith('summary');
  await vi.advanceTimersByTimeAsync(1999);expect(advance).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);expect(stages).toHaveBeenLastCalledWith('advancing');expect(advance).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(10000);expect(advance).toHaveBeenCalledOnce();
});
it('shows a passed-out summary for two seconds without waiting for a nonexistent final trick', async()=>{
  vi.useFakeTimers();const stage=vi.fn(),advance=vi.fn(async()=>true);
  scheduleHandTransition(false,stage,advance);expect(stage).toHaveBeenLastCalledWith('summary');
  await vi.advanceTimersByTimeAsync(2000);expect(advance).toHaveBeenCalledOnce();
});
it('cancels both timers when leaving or changing hands', async()=>{
  vi.useFakeTimers();const stage=vi.fn(),advance=vi.fn(async()=>true);
  const cancel=scheduleHandTransition(true,stage,advance);
  await vi.advanceTimersByTimeAsync(1000);cancel();
  await vi.advanceTimersByTimeAsync(5000);expect(advance).not.toHaveBeenCalled();expect(stage).toHaveBeenCalledOnce();
});
it('shows a retry state after an advance failure without repeatedly dealing', async()=>{
  vi.useFakeTimers();const stage=vi.fn(),advance=vi.fn(async()=>false);
  scheduleHandTransition(true,stage,advance);await vi.advanceTimersByTimeAsync(4000);
  expect(stage).toHaveBeenLastCalledWith('failed');await vi.advanceTimersByTimeAsync(10000);expect(advance).toHaveBeenCalledOnce();
});
it('does not update an unmounted view when an advance request resolves late', async()=>{
  vi.useFakeTimers();const stage=vi.fn();let finish!:(value:boolean)=>void;
  const cancel=scheduleHandTransition(true,stage,()=>new Promise(resolve=>{finish=resolve;}));
  await vi.advanceTimersByTimeAsync(4000);cancel();finish(false);await Promise.resolve();
  expect(stage).toHaveBeenLastCalledWith('advancing');
});
