const CAMERA_KEY = 'bridge-camera-device-id';

export function savedCameraId(): string {
  try { return localStorage.getItem(CAMERA_KEY) ?? ''; } catch { return ''; }
}

export function rememberCamera(id: string) {
  try {
    if (id) localStorage.setItem(CAMERA_KEY, id);
    else localStorage.removeItem(CAMERA_KEY);
  } catch { /* Private browsing/storage restrictions must not prevent a call. */ }
}

export function cameraConstraints(id: string): MediaTrackConstraints {
  return { width: 320, height: 240, frameRate: { ideal: 15, max: 20 }, ...(id ? { deviceId: { exact: id } } : {}) };
}

export function cameraFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow camera access for this site in your browser, then retry.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'That camera is unavailable. Connect it or choose another camera.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'That camera could not start. Close other apps using it, or choose another camera.';
  return 'Could not open that camera. Check its connection and browser permissions, then retry or choose another camera.';
}
