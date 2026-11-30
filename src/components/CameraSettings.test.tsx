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

it('explains permission-hidden Safari devices and offers capture instead of just enumeration', () => {
  const html = renderToStaticMarkup(<CameraSettings {...props} cameras={[{ deviceId: '', label: '' }]} cameraError="Camera blocked" cameraReady={false} />);
  expect(html).toContain('Enable camera and find devices');
  expect(html).toContain('Safari may hide camera choices');
  expect(html).toContain('Camera help for Safari on Mac');
  expect(html).not.toContain('Starting camera access');
  expect(html).not.toContain('Camera 1');
});
