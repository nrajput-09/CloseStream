import { useEffect, useRef } from 'react';
import { startVirtualBgLoop } from '../../lib/virtualBackground';
import type { VirtualBgMode } from '../../types';

export default function StreamVideo({
  stream,
  muted,
  volume = 1,
  className = '',
  videoRefOut,
  virtualBgMode = 'none',
  customBgUrl,
}: {
  stream: MediaStream;
  muted?: boolean;
  volume?: number;
  className?: string;
  videoRefOut?: React.RefObject<HTMLVideoElement | null>;
  virtualBgMode?: VirtualBgMode;
  customBgUrl?: string;
}) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = videoRefOut || internalRef;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.volume = Math.min(1, Math.max(0, volume));
  }, [stream, ref, volume]);

  useEffect(() => {
    const videoEl = ref.current;
    const canvasEl = canvasRef.current;
    if (!videoEl || !canvasEl || virtualBgMode === 'none') return;
    const stop = startVirtualBgLoop(videoEl, canvasEl, () => ({
      mode: virtualBgMode,
      customUrl: customBgUrl,
    }));
    return stop;
  }, [ref, virtualBgMode, customBgUrl]);

  return (
    <>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={`${className} ${virtualBgMode !== 'none' ? 'opacity-0 pointer-events-none' : ''}`}
      />
      {virtualBgMode !== 'none' && (
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          className={className}
        />
      )}
    </>
  );
}
