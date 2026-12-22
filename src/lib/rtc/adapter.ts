import { realtime } from '../realtime';
import { api } from '../api';

export type RtcErrorKind =
  | 'permission-denied'
  | 'no-device'
  | 'device-in-use'
  | 'unsupported'
  | 'connection-failed'
  | 'unknown';

export interface RtcMediaError {
  kind: RtcErrorKind;
  message: string;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
}

export interface ScreenShareOptions {
  withAudio?: boolean;
  quality?: 'smooth' | 'crisp';
}

export interface RTCEvent {
  type: 'remote-stream' | 'remote-stream-removed' | 'speaking' | 'screen-ended' | 'error';
  userId?: string;
  stream?: MediaStream;
  speaking?: boolean;
  error?: RtcMediaError;
}

export interface RTCAdapter {
  join(
    channelId: string,
    userId: string,
    opts?: { audioDeviceId?: string; videoDeviceId?: string; withVideo?: boolean }
  ): Promise<{ localStream: MediaStream | null; error?: RtcMediaError }>;
  leave(): void;
  setAudioEnabled(enabled: boolean): void;
  setVideoEnabled(enabled: boolean, deviceId?: string): Promise<RtcMediaError | null>;
  startScreenShare(opts?: ScreenShareOptions): Promise<{ stream: MediaStream | null; error?: RtcMediaError }>;
  stopScreenShare(): void;
  switchAudioInput(deviceId: string): Promise<RtcMediaError | null>;
  listDevices(): Promise<MediaDeviceOption[]>;
  getLocalStream(): MediaStream | null;
  getScreenStream(): MediaStream | null;
  onEvent(listener: (ev: RTCEvent) => void): () => void;
}

function classifyMediaError(err: unknown): RtcMediaError {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return {
        kind: 'permission-denied',
        message: 'Microphone or camera permission was denied. Allow access in your browser settings and retry.',
      };
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return {
        kind: 'no-device',
        message: 'No microphone or camera was detected on this device.',
      };
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return {
        kind: 'device-in-use',
        message: 'Your microphone or camera is currently in use by another app.',
      };
    }
  }
  return {
    kind: 'unknown',
    message: 'Could not start media stream. Check your audio/video hardware and retry.',
  };
}

function buildIceServers(): RTCIceServer[] {
  const stun = (import.meta.env.VITE_STUN_URL || 'stun:stun.l.google.com:19302').trim();
  const servers: RTCIceServer[] = [{ urls: stun }];
  const turnUrl = (import.meta.env.VITE_TURN_URL || '').trim();
  const turnUser = (import.meta.env.VITE_TURN_USER || '').trim();
  const turnPass = (import.meta.env.VITE_TURN_PASS || '').trim();
  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(',').map((url: string) => url.trim()).filter(Boolean),
      username: turnUser || undefined,
      credential: turnPass || undefined,
    });
  }
  return servers;
}

class MeshWebRTCAdapter implements RTCAdapter {
  private channelId: string | null = null;
  private userId: string | null = null;
  private localStream: MediaStream | null = null;
  private screenStream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private iceServers = buildIceServers();
  private restartTimers = new Map<string, number>();
  private restartAttempts = new Map<string, number>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private makingOffer = new Set<string>();
  private ignoredOffers = new Set<string>();
  private settingRemoteAnswer = new Set<string>();
  private listeners = new Set<(ev: RTCEvent) => void>();
  private unsubSignal: (() => void) | null = null;
  private unsubJoin: (() => void) | null = null;
  private unsubLeave: (() => void) | null = null;
  private audioCtx: AudioContext | null = null;
  private speakingTimer: number | null = null;
  private lastSpeaking = false;

  async join(
    channelId: string,
    userId: string,
    opts?: { audioDeviceId?: string; videoDeviceId?: string; withVideo?: boolean }
  ): Promise<{ localStream: MediaStream | null; error?: RtcMediaError }> {
    this.leave();
    this.channelId = channelId;
    this.userId = userId;

    // Production TURN credentials come from the authenticated API.
    // Local development can continue using its configured STUN/TURN fallback.
    this.iceServers = buildIceServers();
    try {
      const remote = await api.getVoiceIceServers();
      if (this.channelId !== channelId || this.userId !== userId) return { localStream: null };
      if (remote.length > 0) {
        const hasRelay = (server: RTCIceServer) => [server.urls].flat().some((url) => /^turns?:/i.test(url));
        this.iceServers = remote.some(hasRelay)
          ? remote
          : [...remote, ...this.iceServers.filter(hasRelay)];
      }
    } catch {
      if (this.channelId !== channelId || this.userId !== userId) return { localStream: null };
    }
    this.bindSignaling();

    if (!navigator.mediaDevices?.getUserMedia) {
      const error: RtcMediaError = {
        kind: 'unsupported',
        message: 'Your browser does not support WebRTC audio/video capture.',
      };
      this.emit({ type: 'error', error });
      return { localStream: null, error };
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio: opts?.audioDeviceId
          ? { deviceId: { exact: opts.audioDeviceId } }
          : true,
        video: opts?.withVideo
          ? opts.videoDeviceId
            ? { deviceId: { exact: opts.videoDeviceId } }
            : true
          : false,
      };
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
      this.startSpeakingMonitor(this.localStream);
      return { localStream: this.localStream };
    } catch (err) {
      const error = classifyMediaError(err);
      this.emit({ type: 'error', error });
      return { localStream: null, error };
    }
  }

  leave(): void {
    this.stopSpeakingMonitor();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.stopScreenShare();
    for (const timer of this.restartTimers.values()) window.clearTimeout(timer);
    this.restartTimers.clear();
    this.restartAttempts.clear();
    for (const [, pc] of this.peers) {
      pc.close();
    }
    this.peers.clear();
    this.pendingIce.clear();
    this.makingOffer.clear();
    this.ignoredOffers.clear();
    this.settingRemoteAnswer.clear();
    this.unsubSignal?.();
    this.unsubJoin?.();
    this.unsubLeave?.();
    this.unsubSignal = null;
    this.unsubJoin = null;
    this.unsubLeave = null;
    this.channelId = null;
    this.userId = null;
  }

  setAudioEnabled(enabled: boolean): void {
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
  }

  async setVideoEnabled(enabled: boolean, deviceId?: string): Promise<RtcMediaError | null> {
    if (!this.localStream) {
      if (!enabled) return null;
      if (!navigator.mediaDevices?.getUserMedia) {
        return { kind: 'unsupported', message: 'Camera is not supported in this browser.' };
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
        });
        this.localStream = stream;
        for (const pc of this.peers.values()) {
          for (const track of stream.getTracks()) pc.addTrack(track, stream);
        }
        return null;
      } catch (err) {
        return classifyMediaError(err);
      }
    }

    const existing = this.localStream.getVideoTracks();
    if (!enabled) {
      existing.forEach((t) => {
        for (const pc of this.peers.values()) {
          const sender = pc.getSenders().find((s) => s.track === t);
          if (sender) pc.removeTrack(sender);
        }
        t.stop();
        this.localStream?.removeTrack(t);
      });
      return null;
    }

    if (existing.length > 0) {
      existing.forEach((t) => {
        t.enabled = true;
      });
      return null;
    }

    try {
      const cam = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
      });
      const track = cam.getVideoTracks()[0];
      if (track) {
        this.localStream.addTrack(track);
        for (const pc of this.peers.values()) {
          pc.addTrack(track, this.localStream);
        }
      }
      return null;
    } catch (err) {
      return classifyMediaError(err);
    }
  }

  async startScreenShare(
    opts?: ScreenShareOptions
  ): Promise<{ stream: MediaStream | null; error?: RtcMediaError }> {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return {
        stream: null,
        error: {
          kind: 'unsupported',
          message: 'Screen sharing is not supported in this browser.',
        },
      };
    }
    try {
      this.stopScreenShare();
      const videoConstraint: MediaTrackConstraints =
        opts?.quality === 'smooth'
          ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }
          : { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: videoConstraint,
        audio: Boolean(opts?.withAudio),
      });
      this.screenStream = stream;
      const tracks = stream.getTracks();
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stopScreenShare();
          this.emit({ type: 'screen-ended' });
        };
      }
      for (const pc of this.peers.values()) {
        for (const track of tracks) {
          pc.addTrack(track, stream);
        }
      }
      return { stream };
    } catch (err) {
      return { stream: null, error: classifyMediaError(err) };
    }
  }

  stopScreenShare(): void {
    const tracks = this.screenStream?.getTracks() || [];
    for (const pc of this.peers.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track && tracks.includes(sender.track)) pc.removeTrack(sender);
      }
    }
    this.screenStream?.getTracks().forEach((t) => t.stop());
    this.screenStream = null;
  }

  async switchAudioInput(deviceId: string): Promise<RtcMediaError | null> {
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
      });
      const newTrack = fresh.getAudioTracks()[0];
      if (!newTrack) return null;
      if (this.localStream) {
        const previousTrack = this.localStream.getAudioTracks()[0];
        for (const pc of this.peers.values()) {
          const sender = pc.getSenders().find((s) => s.track === previousTrack);
          if (sender) await sender.replaceTrack(newTrack);
        }
        this.localStream.getAudioTracks().forEach((t) => {
          t.stop();
          this.localStream?.removeTrack(t);
        });
        this.localStream.addTrack(newTrack);
      } else {
        this.localStream = fresh;
      }
      this.startSpeakingMonitor(this.localStream);
      return null;
    } catch (err) {
      return classifyMediaError(err);
    }
  }

  async listDevices(): Promise<MediaDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const list = await navigator.mediaDevices.enumerateDevices();
    return list.map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label || `${d.kind.replace('input', ' Input').replace('output', ' Output')} ${idx + 1}`,
      kind: d.kind,
    }));
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  getScreenStream(): MediaStream | null {
    return this.screenStream;
  }

  onEvent(listener: (ev: RTCEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(ev: RTCEvent): void {
    for (const cb of this.listeners) cb(ev);
  }

  private bindSignaling(): void {
    this.unsubJoin = realtime.on('voice.join', ({ participant }) => {
      if (!this.channelId || !this.userId) return;
      if (participant.channelId !== this.channelId || participant.userId === this.userId) return;
      // The existing participant receives the newcomer event, regardless of ID order.
      if (!this.peers.has(participant.userId)) {
        this.ensurePeer(participant.userId);
      }
    });

    this.unsubLeave = realtime.on('voice.leave', ({ channelId, userId }) => {
      if (channelId !== this.channelId) return;
      const pc = this.peers.get(userId);
      if (pc) {
        this.clearRestart(userId);
        this.restartAttempts.delete(userId);
        pc.close();
        this.peers.delete(userId);
        this.pendingIce.delete(userId);
        this.makingOffer.delete(userId);
        this.ignoredOffers.delete(userId);
        this.settingRemoteAnswer.delete(userId);
      }
      this.emit({ type: 'remote-stream-removed', userId });
    });

    this.unsubSignal = realtime.on('signal', async (sig) => {
      if (!this.channelId || !this.userId) return;
      if (sig.channelId !== this.channelId || sig.toUserId !== this.userId) return;
      const pc = this.ensurePeer(sig.fromUserId);
      try {
        if (sig.kind === 'offer' || sig.kind === 'answer') {
          const desc = JSON.parse(sig.payload) as RTCSessionDescriptionInit;
          const remoteId = sig.fromUserId;
          const isOffer = sig.kind === 'offer';
          const readyForOffer = !this.makingOffer.has(remoteId) &&
            (pc.signalingState === 'stable' || this.settingRemoteAnswer.has(remoteId));
          const collision = isOffer && !readyForOffer;
          // Both users can offer at the same time. One deterministic peer yields.
          const polite = this.userId > remoteId;
          if (collision && !polite) {
            this.ignoredOffers.add(remoteId);
            this.pendingIce.delete(remoteId);
            return;
          }
          this.ignoredOffers.delete(remoteId);
          if (!isOffer && pc.signalingState !== 'have-local-offer') return;
          if (!isOffer) this.settingRemoteAnswer.add(remoteId);
          try {
            await pc.setRemoteDescription(desc);
          } finally {
            this.settingRemoteAnswer.delete(remoteId);
          }
          await this.flushIce(sig.fromUserId, pc);
          if (!isOffer) return;
          await pc.setLocalDescription();
          if (pc.localDescription) realtime.send('signal', {
            channelId: this.channelId,
            fromUserId: this.userId,
            toUserId: sig.fromUserId,
            kind: 'answer',
            payload: JSON.stringify(pc.localDescription),
          });
        } else if (sig.kind === 'ice') {
          if (this.ignoredOffers.has(sig.fromUserId)) return;
          const candidate = JSON.parse(sig.payload) as RTCIceCandidateInit;
          if (pc.remoteDescription) await pc.addIceCandidate(candidate);
          else this.pendingIce.set(sig.fromUserId, [...(this.pendingIce.get(sig.fromUserId) || []), candidate]);
        }
      } catch {
        // Ignore transient ICE negotiation errors
      }
    });
  }

  private async flushIce(userId: string, pc: RTCPeerConnection): Promise<void> {
    const candidates = this.pendingIce.get(userId) || [];
    this.pendingIce.delete(userId);
    for (const candidate of candidates) await pc.addIceCandidate(candidate).catch(() => {});
  }

  private ensurePeer(remoteUserId: string): RTCPeerConnection {
    const existing = this.peers.get(remoteUserId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.peers.set(remoteUserId, pc);
    pc.onnegotiationneeded = () => void this.initiateOffer(remoteUserId);
    pc.oniceconnectionstatechange = () => {
      if (this.peers.get(remoteUserId) !== pc) return;
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        this.clearRestart(remoteUserId);
        this.restartAttempts.delete(remoteUserId);
      } else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        this.scheduleIceRestart(remoteUserId, pc);
      }
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }
    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) pc.addTrack(track, this.screenStream);
    }

    pc.onicecandidate = (e) => {
      if (e.candidate && this.channelId && this.userId) {
        realtime.send('signal', {
          channelId: this.channelId,
          fromUserId: this.userId,
          toUserId: remoteUserId,
          kind: 'ice',
          payload: JSON.stringify(e.candidate.toJSON()),
        });
      }
    };

    const remoteTracks: MediaStreamTrack[] = [];
    const updateRemoteStream = () => {
      if (this.peers.get(remoteUserId) !== pc) return;
      const available = remoteTracks.filter((track) => track.readyState === 'live' && !track.muted);
      const audio = available.filter((track) => track.kind === 'audio');
      // Prefer the newest video track (screen share), falling back to camera when it ends.
      const video = available.filter((track) => track.kind === 'video').at(-1);
      const stream = new MediaStream(video ? [...audio, video] : audio);
      this.emit({ type: 'remote-stream', userId: remoteUserId, stream });
    };
    pc.ontrack = (e) => {
      remoteTracks.push(e.track);
      e.track.addEventListener('mute', updateRemoteStream);
      e.track.addEventListener('unmute', updateRemoteStream);
      e.track.addEventListener('ended', updateRemoteStream);
      updateRemoteStream();
    };

    return pc;
  }

  private clearRestart(remoteUserId: string): void {
    const timer = this.restartTimers.get(remoteUserId);
    if (timer !== undefined) window.clearTimeout(timer);
    this.restartTimers.delete(remoteUserId);
  }

  private scheduleIceRestart(remoteUserId: string, pc: RTCPeerConnection): void {
    if (this.restartTimers.has(remoteUserId)) return;
    const attempts = this.restartAttempts.get(remoteUserId) || 0;
    const timer = window.setTimeout(() => {
      this.restartTimers.delete(remoteUserId);
      if (this.peers.get(remoteUserId) !== pc || pc.connectionState === 'connected') return;
      if (attempts >= 3) {
        this.emit({ type: 'error', error: { kind: 'connection-failed', message: 'The media connection could not be restored. Rejoin the room to retry.' } });
        return;
      }
      this.restartAttempts.set(remoteUserId, attempts + 1);
      pc.restartIce();
      this.scheduleIceRestart(remoteUserId, pc);
    }, 8000 * (attempts + 1));
    this.restartTimers.set(remoteUserId, timer);
  }

  private async initiateOffer(remoteUserId: string): Promise<void> {
    if (!this.channelId || !this.userId) return;
    const pc = this.ensurePeer(remoteUserId);
    if (pc.signalingState !== 'stable' || this.makingOffer.has(remoteUserId)) return;
    this.makingOffer.add(remoteUserId);
    try {
      await pc.setLocalDescription();
      if (pc.localDescription?.type !== 'offer' || this.peers.get(remoteUserId) !== pc) return;
      realtime.send('signal', {
        channelId: this.channelId,
        fromUserId: this.userId,
        toUserId: remoteUserId,
        kind: 'offer',
        payload: JSON.stringify(pc.localDescription),
      });
    } catch {
      // A concurrent media change may already be negotiating this peer.
    } finally {
      this.makingOffer.delete(remoteUserId);
    }
  }

  private startSpeakingMonitor(stream: MediaStream): void {
    this.stopSpeakingMonitor();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || stream.getAudioTracks().length === 0) return;

    try {
      const ctx = new AudioCtx();
      this.audioCtx = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let lastAudibleAt = 0;

      this.speakingTimer = window.setInterval(() => {
        const audioTrack = stream.getAudioTracks()[0];
        if (!audioTrack || !audioTrack.enabled) {
          if (this.lastSpeaking) {
            this.lastSpeaking = false;
            this.emit({ type: 'speaking', userId: this.userId || undefined, speaking: false });
          }
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const val = (data[i] - 128) / 128;
          sum += val * val;
        }
        const rms = Math.sqrt(sum / data.length);
        const now = Date.now();
        if (rms > 0.025) lastAudibleAt = now;
        // Keep the speaking indicator active across brief gaps in speech.
        // Without this, short pauses generate a flood of voice.state frames.
        const speaking = now - lastAudibleAt < 1500;
        if (speaking !== this.lastSpeaking) {
          this.lastSpeaking = speaking;
          this.emit({ type: 'speaking', userId: this.userId || undefined, speaking });
        }
      }, 300);
    } catch {
      // AudioContext blocked or unavailable
    }
  }

  private stopSpeakingMonitor(): void {
    if (this.speakingTimer !== null) {
      window.clearInterval(this.speakingTimer);
      this.speakingTimer = null;
    }
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.lastSpeaking = false;
  }
}

export const rtcAdapter: RTCAdapter = new MeshWebRTCAdapter();
