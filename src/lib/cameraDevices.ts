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

export function cameraUnavailable(error: unknown): boolean {
  return error instanceof Error && ['NotFoundError', 'OverconstrainedError'].includes(error.name);
}

// A linked phone or an unanswered permission prompt can otherwise leave recovery
// disabled indefinitely. getUserMedia cannot be aborted; release late media.
export function captureMedia(constraints: MediaStreamConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => {
      finished = true;
      reject(new DOMException('Camera request timed out', 'TimeoutError'));
    }, 20000);
    try {
      navigator.mediaDevices.getUserMedia(constraints).then(stream => {
        if (finished) { stream.getTracks().forEach(track => track.stop()); return; }
        finished = true;
        clearTimeout(timer);
        resolve(stream);
      }, error => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(error);
      });
    } catch (error) {
      finished = true;
      clearTimeout(timer);
      reject(error);
    }
  });
}

export function cameraFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError') return 'Camera access is still waiting. Check the browser permission prompt or linked phone, then retry. In Safari, check Safari → Settings → Websites → Camera and Microphone.';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow camera access for this site in your browser, then retry.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'That camera is unavailable. Connect it or choose another camera.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'That camera could not start. Close other apps using it, or choose another camera.';
  return 'Could not open that camera. Check its connection and browser permissions, then retry or choose another camera.';
}
