import { useRef, useState } from 'react';
import { Avatar } from '../../components/ui/Primitives';
import type { User, VoiceParticipant } from '../../types';

export default function FloatingPipBubbles({
  participants,
  users,
}: {
  participants: VoiceParticipant[];
  users: User[];
}) {
  const [offset, setOffset] = useState({ x: 16, y: 16 });
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  if (participants.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Draggable friend camera bubbles"
      onPointerDown={(e) => {
        dragOriginRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origX: offset.x,
          origY: offset.y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragOriginRef.current) return;
        const dx = e.clientX - dragOriginRef.current.startX;
        const dy = e.clientY - dragOriginRef.current.startY;
        setOffset({
          x: Math.max(8, Math.min(480, dragOriginRef.current.origX + dx)),
          y: Math.max(8, Math.min(260, dragOriginRef.current.origY + dy)),
        });
      }}
      onPointerUp={() => {
        dragOriginRef.current = null;
      }}
      style={{ top: offset.y, left: offset.x }}
      className="absolute z-20 flex items-center gap-2 rounded-full bg-panel/95 border border-white/[0.12] px-2.5 py-1.5 shadow-xl cursor-grab active:cursor-grabbing select-none"
    >
      {participants.slice(0, 5).map((vp) => {
        const u = users.find((x) => x.id === vp.userId);
        return (
          <div key={vp.userId} className="relative" title={u?.displayName || vp.userId}>
            <Avatar src={u?.avatarUrl} alt={u?.displayName || vp.userId} sizeClass="w-9 h-9" />
            {vp.speaking && (
              <span className="absolute inset-0 rounded-full ring-2 ring-amber pointer-events-none" />
            )}
          </div>
        );
      })}
    </div>
  );
}
