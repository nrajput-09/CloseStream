import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { saveBlobToVault } from '../../lib/mediaVault';
import { realtime } from '../../lib/realtime';
import type { Channel, User } from '../../types';

export function useMicLevel(localStream: MediaStream | null): number {
  const [micLevel, setMicLevel] = useState(0);

  useEffect(() => {
    if (!localStream || localStream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;
    let cancelled = false;
    let timer = 0;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      timer = window.setInterval(() => {
        if (cancelled) return;
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          peak = Math.max(peak, Math.abs(buf[i] - 128) / 128);
        }
        setMicLevel(Math.min(100, Math.round(peak * 220)));
      }, 90);
    } catch {
      // ignore AudioContext restriction
    }
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      ctx?.close().catch(() => {});
    };
  }, [localStream]);

  return micLevel;
}

export function useCallRecorder({
  user,
  channel,
  localStream,
  screenStream,
  setChannelRecorder,
  pushToast,
}: {
  user: User | null;
  channel: Channel;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  setChannelRecorder: (channelId: string, userId: string, active: boolean) => void;
  pushToast: (toast: {
    title: string;
    description?: string;
    tone: 'info' | 'success' | 'warning' | 'error';
  }) => void;
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSec(Math.floor((Date.now() - recordingStartRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const toggleRecording = async () => {
    if (!user) return;
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      setChannelRecorder(channel.id, user.id, false);
      realtime.send('voice.recording', { channelId: channel.id, userId: user.id, active: false });
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      pushToast({ title: 'Call recording is not supported in this browser', tone: 'error' });
      return;
    }

    try {
      let captureStream = screenStream || localStream;
      let fallbackCanvasStop: (() => void) | null = null;
      if (!captureStream || captureStream.getTracks().length === 0) {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        const interval = window.setInterval(() => {
          if (!ctx) return;
          ctx.fillStyle = '#14101A';
          ctx.fillRect(0, 0, 640, 360);
          ctx.fillStyle = '#FFB347';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText(`CloseStream Recording · ${channel.name}`, 32, 60);
          ctx.fillStyle = '#B8A9C9';
          ctx.font = '14px sans-serif';
          ctx.fillText(new Date().toLocaleTimeString(), 32, 92);
        }, 500);
        fallbackCanvasStop = () => window.clearInterval(interval);
        captureStream = canvas.captureStream(10);
      }

      const chunks: Blob[] = [];
      recordedChunksRef.current = chunks;
      const recorder = new MediaRecorder(captureStream);
      recorderRef.current = recorder;
      recordingStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        fallbackCanvasStop?.();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        const durationSec = Math.max(1, Math.round((Date.now() - recordingStartRef.current) / 1000));
        const vaultFileId = `rec-vault-${Date.now()}`;
        await saveBlobToVault(vaultFileId, blob);
        await api.addRecording({
          title: `${channel.name} · ${new Date().toLocaleDateString()}`,
          channelName: channel.name,
          durationSec,
          sizeBytes: blob.size,
          vaultFileId,
        });
        pushToast({
          title: 'Call recording saved',
          description: 'Open Settings → Recordings to play or download it.',
          tone: 'success',
        });
      };

      recorder.start(1000);
      setIsRecording(true);
      setChannelRecorder(channel.id, user.id, true);
      realtime.send('voice.recording', { channelId: channel.id, userId: user.id, active: true });
      pushToast({
        title: 'Recording started',
        description: 'Everyone in the room can see the recording banner.',
        tone: 'info',
      });
    } catch {
      pushToast({ title: 'Could not start recording', tone: 'error' });
    }
  };

  return { isRecording, recordingSec, toggleRecording };
}
