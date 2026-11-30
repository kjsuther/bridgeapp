export interface CameraSettingsProps {
  cameras: Pick<MediaDeviceInfo, 'deviceId' | 'label'>[];
  selectedCameraId: string;
  cameraReady: boolean;
  cameraSwitching: boolean;
  cameraError: string | null;
  activeCameraLabel?: string;
  selectCamera: (deviceId: string) => Promise<void>;
  refreshCameras: () => Promise<void>;
}

export function CameraSettings({ cameras, selectedCameraId, cameraReady, cameraSwitching, cameraError, activeCameraLabel, selectCamera, refreshCameras }: CameraSettingsProps) {
  const missing = selectedCameraId && !cameras.some(camera => camera.deviceId === selectedCameraId);
  return <section className="mb-4 border-b border-slate-700/50 pb-4" aria-label="Camera settings">
    <label htmlFor="player-camera" className="mb-2 block text-sm font-medium text-white">Your camera</label>
    <select id="player-camera" value={selectedCameraId} disabled={cameraSwitching}
      onChange={event => { void selectCamera(event.target.value); }}
      className="w-full rounded-lg border border-slate-600 bg-slate-800 p-2 text-sm text-white disabled:opacity-50">
      <option value="">Browser default</option>
      {missing && <option value={selectedCameraId}>Saved camera (unavailable)</option>}
      {cameras.filter(camera => camera.deviceId).map((camera, index) => <option key={camera.deviceId} value={camera.deviceId}>{camera.label || `Camera ${index + 1}`}</option>)}
    </select>
    <p className="mt-2 text-xs text-slate-400">Your choice is remembered on this device. Choose your webcam here if the browser is using a phone camera.</p>
    {activeCameraLabel && <p className="mt-2 break-words text-xs text-emerald-300">Current camera: {activeCameraLabel}</p>}
    <p role="status" aria-live="polite" className="mt-2 text-xs text-slate-300">{cameraSwitching ? 'Switching camera…' : !cameraReady ? 'Starting camera access… You can choose another camera while waiting. Allow access if your browser asks.' : ''}</p>
    {cameraError && <p role="alert" className="mt-2 text-xs text-amber-300">{cameraError}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button onClick={() => { void refreshCameras(); }} disabled={cameraSwitching} className="rounded bg-slate-700 px-3 py-1.5 text-xs text-white disabled:opacity-50">Refresh camera list</button>
      <button onClick={() => { void selectCamera(selectedCameraId); }} disabled={cameraSwitching} className="rounded bg-slate-700 px-3 py-1.5 text-xs text-white disabled:opacity-50">Retry camera</button>
    </div>
  </section>;
}
