import { afterEach, expect, it, vi } from 'vitest';
import { captureMedia, cameraFailure } from './cameraDevices';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('times out a hanging phone capture and stops tracks if it resolves later', async () => {
  vi.useFakeTimers();
  let finish!: (stream: MediaStream) => void;
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(() => new Promise<MediaStream>(resolve => { finish = resolve; })) } });
  const pending = captureMedia({ video: true, audio: false });
  const failure = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
  await vi.advanceTimersByTimeAsync(20000);
  await failure;
  const stop = vi.fn();
  finish({ getTracks: () => [{ stop }] } as unknown as MediaStream);
  await Promise.resolve();
  expect(stop).toHaveBeenCalledOnce();
  expect(cameraFailure(new DOMException('', 'TimeoutError'))).toContain('Safari');
});

it('clears the timeout on success and passes through camera permission failures', async () => {
  vi.useFakeTimers();
  const stream = { getTracks: () => [] } as unknown as MediaStream;
  const getUserMedia = vi.fn().mockResolvedValueOnce(stream).mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  await expect(captureMedia({ video: true })).resolves.toBe(stream);
  expect(vi.getTimerCount()).toBe(0);
  await expect(captureMedia({ video: true })).rejects.toMatchObject({ name: 'NotAllowedError' });
  expect(vi.getTimerCount()).toBe(0);
});
