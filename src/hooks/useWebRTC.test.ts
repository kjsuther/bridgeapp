import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mount just the hook lifecycle. Media devices, peer connections and Realtime
// are simulated; this checks signaling orchestration, not real network/video.
const harness = vi.hoisted(() => ({
  effects: [] as Array<() => void | (() => void)>,
  states: [] as unknown[],
  channel: vi.fn(),
  removeChannel: vi.fn(),
}));
vi.mock('react', () => ({
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => { harness.effects.push(fn); },
  useState: (initial: unknown) => {
    initial = typeof initial === 'function' ? initial() : initial;
    const slot = harness.states.length;
    harness.states.push(initial);
    return [initial, (value: unknown) => {
      harness.states[slot] = typeof value === 'function' ? value(harness.states[slot]) : value;
    }];
  },
}));
vi.mock('@/lib/supabase', () => ({ supabase: {
  channel: harness.channel, removeChannel: harness.removeChannel,
} }));
import { useWebRTC } from './useWebRTC';

class Track {
  enabled = true;
  stopped = false;
  contentHint = '';
  constructor(public kind: string, public id: string) {}
  stop() { this.stopped = true; }
}
class Stream {
  constructor(public tracks: Track[] = []) {}
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  addTrack(track: Track) { this.tracks.push(track); }
}
type Signal = { kind: string; target: string; from: string; data: RTCSessionDescriptionInit };
let channels: Channel[];
let pcs: Peer[];
let signals: Signal[];
let cleanups: Array<() => void>;
let streamQueue: Array<Stream | Promise<Stream>>;

class Channel {
  handlers: Array<{ type: string; event: string; fn: (payload: never) => unknown }> = [];
  session: { sessionId: string } | null = null;
  status!: (status: string) => unknown;
  removed = false;
  constructor(public user: string) { channels.push(this); }
  on(type: string, filter: { event: string }, fn: (payload: never) => unknown) {
    this.handlers.push({ type, event: filter.event, fn }); return this;
  }
  emit(type: string, event: string, payload: unknown = {}) {
    for (const handler of this.handlers) {
      if (handler.type === type && handler.event === event) handler.fn(payload as never);
    }
  }
  subscribe(fn: (status: string) => unknown) { this.status = fn; void fn('SUBSCRIBED'); return this; }
  async track(session: { sessionId: string }) { this.session = session; syncPresence(); }
  presenceState() {
    return Object.fromEntries(channels.filter(c => !c.removed && c.session).map(c => [c.user, [c.session]]));
  }
  async send(packet: { event: string; payload: Signal }) {
    // Intentionally drop every hello: discovery must not depend on its timing.
    if (packet.event !== 'signal') return 'ok';
    signals.push(packet.payload);
    for (const channel of channels) {
      if (!channel.removed && channel.user === packet.payload.target) {
        channel.emit('broadcast', 'signal', { payload: packet.payload });
      }
    }
    return 'ok';
  }
}
function syncPresence() {
  for (const channel of channels) if (!channel.removed) channel.emit('presence', 'sync');
}
class Peer {
  owner = '';
  signalingState = 'stable';
  connectionState = 'new';
  iceConnectionState = 'new';
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  senders: Track[] = [];
  onnegotiationneeded?: () => void;
  ontrack?: (event: { streams: Stream[]; track: Track }) => void;
  oniceconnectionstatechange?: () => void;
  onconnectionstatechange?: () => void;
  onicecandidate?: unknown;
  candidateBeforeDescription = false;
  restartIce = vi.fn();
  rejectCamera: string | null = null;
  negotiationPending = false;
  constructor() { pcs.push(this); }
  addTrack(track: Track) {
    this.senders.push(track);
    this.owner = track.id.split(':')[0];
    if (!this.negotiationPending) {
      this.negotiationPending = true;
      queueMicrotask(() => { this.negotiationPending = false; this.onnegotiationneeded?.(); });
    }
  }
  getSenders() {
    const tracks = this.senders;
    return this.senders.map((_track, index) => ({
      get track() { return tracks[index]; },
      replaceTrack: async (track: Track) => {
        if (this.rejectCamera === track.id) throw new Error('Replacement failed');
        this.senders[index] = track;
      },
    }));
  }
  removeTrack(sender: { track: Track }) { this.senders = this.senders.filter(track => track !== sender.track); }
  async setLocalDescription() {
    await Promise.resolve();
    const type = this.signalingState === 'have-remote-offer' ? 'answer' : 'offer';
    this.localDescription = { type, sdp: this.owner };
    this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable';
    if (type === 'answer') this.connectionState = 'connected';
  }
  async setRemoteDescription(description: RTCSessionDescriptionInit) {
    await Promise.resolve();
    this.remoteDescription = description;
    this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
    if (description.type === 'answer') this.connectionState = 'connected';
    const remote = new Stream([new Track('audio', description.sdp + ':audio'), new Track('video', description.sdp + ':video')]);
    for (const track of remote.getTracks()) this.ontrack?.({ streams: [remote], track });
  }
  async addIceCandidate() {
    if (!this.remoteDescription) this.candidateBeforeDescription = true;
  }
  close() { this.connectionState = 'closed'; this.signalingState = 'closed'; }
}
async function settle() { for (let i = 0; i < 100; i++) await Promise.resolve(); }
function HookHarness(user: string, media: Stream | Promise<Stream> = new Stream([
  new Track('audio', user + ':audio'), new Track('video', user + ':video'),
])) {
  streamQueue.push(media);
  harness.effects = [];
  const stateOffset = harness.states.length;
  const api = useWebRTC({ tableId: 'same-table', userId: user, enabled: true });
  const effects = harness.effects.map(effect => effect());
  const cleanup = () => effects.forEach(effect => { if (effect) effect(); });
  cleanups.push(cleanup);
  return { cleanup, api, local: () => harness.states[stateOffset] as Stream,
    cameraError: () => harness.states[stateOffset + 10] as string | null,
    streams: () => harness.states[stateOffset + 1] as Map<string, Stream> };
}
beforeEach(() => {
  vi.useFakeTimers();
  channels = []; pcs = []; signals = []; cleanups = []; streamQueue = [];
  harness.states = [];
  harness.channel.mockImplementation((_name, options) => new Channel(options.config.presence.key));
  harness.removeChannel.mockImplementation(async (channel: Channel) => {
    channel.removed = true; syncPresence();
  });
  vi.stubGlobal('RTCPeerConnection', Peer);
  vi.stubGlobal('MediaStream', Stream);
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() });
  vi.stubGlobal('navigator', { mediaDevices: Object.assign(new EventTarget(), {
    getUserMedia: vi.fn(() => Promise.resolve(streamQueue.shift())),
    enumerateDevices: vi.fn(async () => [
      { kind: 'videoinput', deviceId: 'webcam', label: 'USB Webcam' },
      { kind: 'videoinput', deviceId: 'phone', label: 'Phone Camera' },
      { kind: 'audioinput', deviceId: 'mic', label: 'Microphone' },
    ]),
  }) });
});
afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks();
});

describe('four-player camera startup', () => {
  it.each([['a', 'b', 'c', 'd'], ['d', 'c', 'b', 'a'], ['b', 'd', 'a', 'c']])(
    'connects all six pairs when joining in order %s %s %s %s without hello broadcasts', async (...order) => {
      const clients = order.map(user => HookHarness(user));
      await settle();
      expect(pcs).toHaveLength(12);
      expect(signals.filter(s => s.kind === 'offer')).toHaveLength(6);
      expect(signals.filter(s => s.kind === 'answer')).toHaveLength(6);
      expect(pcs.every(pc => pc.connectionState === 'connected')).toBe(true);
      for (const client of clients) {
        expect(client.streams().size).toBe(3);
        expect([...client.streams().values()].every(s => s.getVideoTracks().length === 1)).toBe(true);
      }
    },
  );

  it('connects a fourth player joining later and replaces a refreshed player', async () => {
    const first = HookHarness('a'); HookHarness('b'); HookHarness('c');
    await settle();
    const fourth = HookHarness('d');
    await settle();
    expect(first.streams().size).toBe(3);
    fourth.cleanup();
    await settle();
    expect(first.streams().size).toBe(2);
    const replacement = HookHarness('d');
    await settle();
    expect(first.streams().size).toBe(3);
    expect(replacement.streams().size).toBe(3);
    expect(pcs.filter(pc => pc.connectionState !== 'closed')).toHaveLength(12);
  });

  it('queues an ICE candidate behind the offer it belongs to', async () => {
    HookHarness('b'); await settle();
    channels[0].emit('broadcast', 'signal', { payload: { kind: 'offer', target: 'b', from: 'a', data: { type: 'offer', sdp: 'a' } } });
    channels[0].emit('broadcast', 'signal', { payload: { kind: 'ice', target: 'b', from: 'a', data: { candidate: 'candidate' } } });
    await settle();
    expect(pcs[0].remoteDescription?.type).toBe('offer');
    expect(pcs[0].candidateBeforeDescription).toBe(false);
  });

  it('stops media resolving after unmount without joining or touching the next session', async () => {
    let finish!: (stream: Stream) => void;
    const old = new Stream([new Track('video', 'a:old')]);
    const stale = HookHarness('a', new Promise(resolve => { finish = resolve; }));
    stale.cleanup();
    HookHarness('b');
    await settle();
    finish(old); await settle();
    expect(old.getTracks()[0].stopped).toBe(true);
    expect(channels.map(c => c.user)).toEqual(['b']);
  });
});

describe('camera selection', () => {
  it('allows a saved webcam choice while initial phone capture is still pending', async () => {
    let resolve!: (stream: Stream) => void;
    const waiting = HookHarness('a', new Promise(done => { resolve = done; }));
    await waiting.api.selectCamera('webcam');
    expect(localStorage.setItem).toHaveBeenCalledWith('bridge-camera-device-id', 'webcam');
    expect(harness.states[8]).toBe('webcam');
    // Restarting the capture effect cancels the old session. Late phone media
    // must be released instead of replacing the newly requested webcam.
    waiting.cleanup();
    const latePhone = new Track('video', 'a:phone');
    resolve(new Stream([latePhone]));
    await settle();
    expect(latePhone.stopped).toBe(true);
    expect(channels).toHaveLength(0);
  });
  it('lists cameras and switches all three outgoing videos without replacing the microphone or peers', async () => {
    const microphone = new Track('audio', 'a:audio');
    microphone.enabled = false;
    const oldVideo = new Track('video', 'a:old');
    const a = HookHarness('a', new Stream([microphone, oldVideo]));
    HookHarness('b'); HookHarness('c'); HookHarness('d');
    await settle();
    const originalPeers = pcs.filter(pc => pc.owner === 'a');
    expect(originalPeers).toHaveLength(3);
    const camera = new Track('video', 'a:usb');
    streamQueue.push(new Stream([camera]));
    await a.api.selectCamera('webcam');
    expect(a.local().getVideoTracks()).toEqual([camera]);
    expect(a.local().getAudioTracks()).toEqual([microphone]);
    expect(microphone.enabled).toBe(false);
    expect(microphone.stopped).toBe(false);
    expect(oldVideo.stopped).toBe(true);
    expect(originalPeers.every(pc => pc.senders.includes(camera))).toBe(true);
    expect(pcs).toHaveLength(12);
    expect(channels).toHaveLength(4);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenLastCalledWith({ audio: false, video: expect.objectContaining({ deviceId: { exact: 'webcam' } }) });
    expect(localStorage.setItem).toHaveBeenCalledWith('bridge-camera-device-id', 'webcam');
    expect(harness.states.some(state => Array.isArray(state) && state.length === 2 && state.every(item => item.kind === 'videoinput'))).toBe(true);
  });

  it('uses the saved camera on startup and preserves an explicitly paused camera when switching', async () => {
    vi.mocked(localStorage.getItem).mockReturnValue('webcam');
    const a = HookHarness('a');
    await settle();
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'webcam' } }) }));
    a.api.toggleVideo();
    const camera = new Track('video', 'a:phone');
    streamQueue.push(new Stream([camera]));
    await a.api.selectCamera('phone');
    expect(camera.enabled).toBe(false);
  });

  it('keeps the current camera and preference when a different device cannot be opened', async () => {
    const a = HookHarness('a');
    await settle();
    const previous = a.local();
    streamQueue.push(Promise.reject(new DOMException('Gone', 'NotFoundError')));
    await a.api.selectCamera('missing');
    expect(a.local()).toBe(previous);
    expect(previous.getVideoTracks()[0].stopped).toBe(false);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(a.cameraError()).toContain('unavailable');
  });

  it('rolls successful peers back if another peer rejects the new camera', async () => {
    const a = HookHarness('a'); HookHarness('b'); HookHarness('c');
    await settle();
    const previous = a.local();
    const originalPeers = pcs.filter(pc => pc.owner === 'a');
    originalPeers[1].rejectCamera = 'a:bad';
    const bad = new Track('video', 'a:bad');
    streamQueue.push(new Stream([bad]));
    await a.api.selectCamera('phone');
    expect(originalPeers.every(pc => pc.senders.includes(previous.getVideoTracks()[0]))).toBe(true);
    expect(previous.getVideoTracks()[0].stopped).toBe(false);
    expect(previous.getAudioTracks()[0].stopped).toBe(false);
    expect(bad.stopped).toBe(true);
    expect(a.local()).toBe(previous);
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('adds video to existing audio-only peers when the chosen camera succeeds', async () => {
    const a = HookHarness('a', Promise.reject(new DOMException('Unavailable', 'NotReadableError')));
    streamQueue.push(Promise.reject(new DOMException('Unavailable', 'NotReadableError')));
    streamQueue.push(new Stream([new Track('audio', 'a:audio')]));
    await settle();
    HookHarness('b');
    await settle();
    const camera = new Track('video', 'a:usb');
    streamQueue.push(new Stream([camera]));
    await a.api.selectCamera('webcam');
    expect(a.local().getVideoTracks()).toEqual([camera]);
    expect(pcs.find(pc => pc.owner === 'a')!.senders).toContain(camera);
    expect(camera.enabled).toBe(true);
  });

  it('stops a camera that resolves after leaving and never saves that pending selection', async () => {
    const a = HookHarness('a');
    await settle();
    let resolve!: (stream: Stream) => void;
    const camera = new Track('video', 'a:late');
    streamQueue.push(new Promise(done => { resolve = done; }));
    const switching = a.api.selectCamera('phone');
    a.cleanup();
    resolve(new Stream([camera]));
    await switching;
    expect(camera.stopped).toBe(true);
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('refreshes device options on plug/unplug and removes that listener when leaving', async () => {
    const a = HookHarness('a');
    await settle();
    vi.mocked(navigator.mediaDevices.enumerateDevices).mockClear();
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    await settle();
    expect(navigator.mediaDevices.enumerateDevices).toHaveBeenCalledTimes(1);
    a.cleanup();
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    expect(navigator.mediaDevices.enumerateDevices).toHaveBeenCalledTimes(1);
  });
});


describe('Safari camera discovery recovery', () => {
  it('starts video and reveals device IDs even when microphone permission is denied', async () => {
    const video = new Track('video', 'a:mac');
    vi.mocked(navigator.mediaDevices.enumerateDevices).mockImplementation(async () => [
      { kind: 'videoinput', deviceId: video.stopped ? '' : 'mac', label: 'Mac Camera' } as MediaDeviceInfo,
    ]);
    const a = HookHarness('a', Promise.reject(new DOMException('Microphone denied', 'NotAllowedError')));
    streamQueue.push(new Stream([video]), Promise.reject(new DOMException('Denied', 'NotAllowedError')));
    await settle();
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenNthCalledWith(2, {
      video: expect.any(Object), audio: false,
    });
    expect(a.local().getVideoTracks()).toEqual([video]);
    expect(video.stopped).toBe(false);
    expect(a.cameraError()).toBe(null);
    expect(harness.states[3]).toBe(false);
    expect(harness.states[7]).toEqual([expect.objectContaining({ deviceId: 'mac' })]);
    expect(channels).toHaveLength(1);
  });

  it('recovers a saved camera ID that Safari no longer recognizes using the browser default', async () => {
    vi.mocked(localStorage.getItem).mockReturnValue('expired-id');
    const a = HookHarness('a', Promise.reject(new DOMException('ID changed', 'OverconstrainedError')));
    const video = new Track('video', 'a:default');
    const microphone = new Track('audio', 'a:audio');
    streamQueue.push(new Stream([video]), new Stream([microphone]));
    await settle();
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenNthCalledWith(2, {
      video: expect.not.objectContaining({ deviceId: expect.anything() }), audio: false,
    });
    expect(a.local().getTracks()).toEqual([video, microphone]);
    expect(localStorage.removeItem).toHaveBeenCalledWith('bridge-camera-device-id');
    expect(harness.states[8]).toBe('');
  });

  it('keeps the camera permission error when both camera and microphone are blocked', async () => {
    const a = HookHarness('a', Promise.reject(new DOMException('Denied', 'NotAllowedError')));
    streamQueue.push(Promise.reject(new DOMException('Denied', 'NotAllowedError')),
      Promise.reject(new DOMException('Denied', 'NotAllowedError')));
    await settle();
    expect(a.local().getTracks()).toHaveLength(0);
    expect(a.cameraError()).toContain('Camera access is blocked');
  });

  it('releases video when leaving while the independent microphone request is pending', async () => {
    let finish!: (stream: Stream) => void;
    const video = new Track('video', 'a:mac');
    const microphone = new Track('audio', 'a:audio');
    const a = HookHarness('a', Promise.reject(new DOMException('Combined failure', 'NotFoundError')));
    streamQueue.push(new Stream([video]), new Promise(resolve => { finish = resolve; }));
    await settle();
    a.cleanup();
    finish(new Stream([microphone]));
    await settle();
    expect(video.stopped).toBe(true);
    expect(microphone.stopped).toBe(true);
    expect(channels).toHaveLength(0);
  });
});


it('releases switching controls after a hanging camera and keeps the previous call intact', async () => {
  const a = HookHarness('a');
  await settle();
  const previous = a.local();
  let finish!: (stream: Stream) => void;
  streamQueue.push(new Promise(resolve => { finish = resolve; }));
  const pending = a.api.selectCamera('phone');
  await vi.advanceTimersByTimeAsync(20000);
  await pending;
  expect(a.local()).toBe(previous);
  expect(previous.getTracks().every(track => !track.stopped)).toBe(true);
  expect(harness.states[9]).toBe(false);
  expect(a.cameraError()).toContain('still waiting');
  const late = new Track('video', 'a:late-phone');
  finish(new Stream([late]));
  await settle();
  expect(late.stopped).toBe(true);
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it('refreshes cameras when returning from Safari permission settings and removes the focus listener', async () => {
  const browser = new EventTarget();
  vi.stubGlobal('addEventListener', browser.addEventListener.bind(browser));
  vi.stubGlobal('removeEventListener', browser.removeEventListener.bind(browser));
  const a = HookHarness('a');
  await settle();
  vi.mocked(navigator.mediaDevices.enumerateDevices).mockClear();
  browser.dispatchEvent(new Event('focus'));
  await settle();
  expect(navigator.mediaDevices.enumerateDevices).toHaveBeenCalledOnce();
  a.cleanup();
  browser.dispatchEvent(new Event('focus'));
  expect(navigator.mediaDevices.enumerateDevices).toHaveBeenCalledOnce();
});
