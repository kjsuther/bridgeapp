import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CameraSettings, type CameraSettingsProps } from './CameraSettings';
const props: CameraSettingsProps = { cameras: [{ deviceId: 'usb', label: 'USB Webcam' }, { deviceId: 'phone', label: 'Phone Camera' }],
  selectedCameraId: 'usb', cameraReady: true, cameraSwitching: false, cameraError: null,
  selectCamera: async () => {}, refreshCameras: async () => {} };
it('offers named devices and the browser default, with a visible saved-device fallback', () => {
  const html = renderToStaticMarkup(<CameraSettings {...props} selectedCameraId="disconnected" />);
  expect(html).toContain('Browser default');
  expect(html).toContain('USB Webcam');
  expect(html).toContain('Phone Camera');
  expect(html).toContain('selected="">Saved camera (unavailable)');
});
it('disables switching controls while busy and provides an accessible camera error', () => {
  const html = renderToStaticMarkup(<CameraSettings {...props} cameraSwitching cameraError="Camera blocked" />);
  expect(html).toContain('disabled=""');
  expect(html).toContain('Switching camera');
  expect(html).toContain('role="alert"');
  expect(html).toContain('Camera blocked');
});
