import { useRef, useState } from 'react';
import { api } from '../../lib/api';
import { saveBlobToVault } from '../../lib/mediaVault';
import type { Attachment } from '../../types';

export function useVoiceNote({
  channelId,
  serverId,
  canSend,
  onSendAttachment,
  pushToast,
}: {
  channelId: string;
  serverId?: string;
  canSend: boolean;
  onSendAttachment: (att: Attachment) => Promise<void>;
  pushToast: (t: { title: string; tone: 'info' | 'success' | 'warning' | 'error' }) => void;
}) {
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recWaveform, setRecWaveform] = useState<number[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recDragStartXRef = useRef<number | null>(null);

  const startVoiceRecording = async (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!canSend || recordingVoice) return;
    recDragStartXRef.current = e.clientX;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      voiceChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setRecordingVoice(true);
      setRecordingSec(0);
      setRecWaveform([25, 45, 70, 50]);

      recTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => {
          const next = s + 1;
          if (next >= 120) void stopAndSendVoiceRecording(false);
          return next;
        });
        setRecWaveform((w) => [...w.slice(-27), 20 + Math.round(Math.random() * 75)]);
      }, 1000);
    } catch {
      pushToast({ title: 'Microphone access is needed for voice notes', tone: 'warning' });
    }
  };

  const stopAndSendVoiceRecording = async (cancel: boolean) => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    setRecordingVoice(false);

    if (!mr) return;
    const duration = Math.max(1, recordingSec);
    const waveform = [...recWaveform];

    await new Promise<void>((resolve) => {
      mr.onstop = () => resolve();
      if (mr.state !== 'inactive') mr.stop();
      else resolve();
    });
    mr.stream.getTracks().forEach((t) => t.stop());

    if (cancel || voiceChunksRef.current.length === 0) {
      pushToast({ title: 'Voice note canceled', tone: 'info' });
      return;
    }

    const blob = new Blob(voiceChunksRef.current, { type: mr.mimeType || 'audio/webm' });
    const sharedFile = await api.uploadSharedFile({
      channelId,
      serverId,
      file: new File([blob], `voice-note-${duration}s.webm`, { type: blob.type }),
      kind: 'audio',
    });
    await saveBlobToVault(sharedFile.id, blob).catch((error) => {
      if (!sharedFile.fallbackUrl) throw error;
    });

    await onSendAttachment({
      id: `att-${Date.now()}`,
      name: `voice-note-${duration}s.webm`,
      mimeType: blob.type,
      sizeBytes: blob.size,
      url: sharedFile.fallbackUrl || '',
      vaultFileId: sharedFile.id,
      voiceMeta: { durationSec: duration, waveform },
    });
  };

  return {
    recordingVoice,
    recordingSec,
    recWaveform,
    recDragStartXRef,
    startVoiceRecording,
    stopAndSendVoiceRecording,
  };
}
