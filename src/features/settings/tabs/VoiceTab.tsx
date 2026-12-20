import { useEffect, useRef, useState } from 'react';
import { rtcAdapter, type MediaDeviceOption } from '../../../lib/rtc/adapter';
import { startVirtualBgLoop } from '../../../lib/virtualBackground';
import { useAppStore } from '../../../store/useAppStore';

export function VoiceTab() {
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const pushToast = useAppStore((s) => s.pushToast);

  const [devices, setDevices] = useState<MediaDeviceOption[]>([]);
  const [capturingPtt, setCapturingPtt] = useState(false);
  const [camPreviewOn, setCamPreviewOn] = useState(false);
  const camPreviewVideoRef = useRef<HTMLVideoElement>(null);
  const camPreviewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    rtcAdapter.listDevices().then(setDevices).catch(() => {});
  }, []);

  useEffect(() => {
    if (!camPreviewOn) return;
    let stream: MediaStream | null = null;
    let stopLoop: (() => void) | null = null;
    let active = true;

    navigator.mediaDevices
      ?.getUserMedia({ video: true })
      .then((s) => {
        if (!active) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (camPreviewVideoRef.current && camPreviewCanvasRef.current) {
          camPreviewVideoRef.current.srcObject = s;
          stopLoop = startVirtualBgLoop(camPreviewVideoRef.current, camPreviewCanvasRef.current, () => ({
            mode: preferences.virtualBg,
            customUrl: preferences.customBgUrl,
          }));
        }
      })
      .catch(() => {
        setCamPreviewOn(false);
        pushToast({ title: 'Camera preview unavailable', tone: 'warning' });
      });

    return () => {
      active = false;
      stopLoop?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camPreviewOn, preferences.virtualBg, preferences.customBgUrl, pushToast]);

  useEffect(() => {
    if (!capturingPtt) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      updatePreferences({ pushToTalkKey: e.code || e.key });
      setCapturingPtt(false);
      pushToast({ title: `Push-to-talk key set to ${e.code || e.key}`, tone: 'success' });
    };
    window.addEventListener('keydown', onKey, { once: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [capturingPtt, updatePreferences, pushToast]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5">Microphone</label>
          <select
            value={preferences.defaultInputDeviceId}
            onChange={(e) => updatePreferences({ defaultInputDeviceId: e.target.value })}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream"
          >
            <option value="">System default</option>
            {devices
              .filter((d) => d.kind === 'audioinput')
              .map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5">Camera</label>
          <select
            value={preferences.defaultCameraDeviceId}
            onChange={(e) => updatePreferences({ defaultCameraDeviceId: e.target.value })}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream"
          >
            <option value="">System default</option>
            {devices
              .filter((d) => d.kind === 'videoinput')
              .map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
          </select>
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <label className="flex items-center justify-between text-sm text-cream cursor-pointer">
          <span>Noise suppression</span>
          <input
            type="checkbox"
            checked={preferences.noiseSuppression}
            onChange={(e) => updatePreferences({ noiseSuppression: e.target.checked })}
            className="accent-amber"
          />
        </label>
        <label className="flex items-center justify-between text-sm text-cream cursor-pointer">
          <span>Echo cancellation</span>
          <input
            type="checkbox"
            checked={preferences.echoCancellation}
            onChange={(e) => updatePreferences({ echoCancellation: e.target.checked })}
            className="accent-amber"
          />
        </label>
        <div className="flex items-center justify-between gap-2 text-sm">
          <label className="flex items-center gap-2 text-cream cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.pushToTalk}
              onChange={(e) => updatePreferences({ pushToTalk: e.target.checked })}
              className="accent-amber"
            />
            <span>Push-to-talk</span>
          </label>
          <button
            type="button"
            onClick={() => setCapturingPtt(true)}
            className="px-3 py-1 rounded-[6px] bg-base border border-white/[0.1] text-amber font-mono text-xs cursor-pointer"
          >
            {capturingPtt ? 'Press a key...' : preferences.pushToTalkKey}
          </button>
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-cream">Camera preview</p>
          <button
            type="button"
            onClick={() => setCamPreviewOn((v) => !v)}
            className="px-3 py-1.5 rounded-[6px] bg-base border border-white/[0.08] text-xs text-amber cursor-pointer"
          >
            {camPreviewOn ? 'Stop preview' : 'Test camera'}
          </button>
        </div>
        {camPreviewOn && (
          <div className="relative aspect-video rounded-[6px] overflow-hidden bg-black">
            <video ref={camPreviewVideoRef} autoPlay playsInline muted className="hidden" />
            <canvas ref={camPreviewCanvasRef} width={480} height={270} className="w-full h-full object-cover" />
          </div>
        )}
      </div>
    </div>
  );
}
