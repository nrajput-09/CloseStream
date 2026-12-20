import {
  Circle,
  Image as ImageIcon,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Music2,
  PhoneOff,
  SlidersHorizontal,
  Square,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';

export default function VoiceControlsBar({
  micMuted,
  deafened,
  cameraOn,
  screenSharing,
  virtualBgActive,
  bgMenuOpen,
  soundboardOpen,
  isRecording,
  onToggleMic,
  onToggleDeafen,
  onToggleCamera,
  onToggleScreenShare,
  onToggleBgMenu,
  onToggleSoundboard,
  onToggleRecording,
  onToggleDevices,
  onLeave,
}: {
  micMuted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  virtualBgActive: boolean;
  bgMenuOpen: boolean;
  soundboardOpen: boolean;
  isRecording: boolean;
  onToggleMic: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleBgMenu: () => void;
  onToggleSoundboard: () => void;
  onToggleRecording: () => void;
  onToggleDevices: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 rounded-full bg-raised/90 backdrop-blur-md border border-white/[0.1] px-3 py-2 shadow-2xl shadow-black/75 flex items-center gap-1.5 sm:gap-2">
      <button
        type="button"
        onClick={onToggleMic}
        title={micMuted ? 'Unmute' : 'Mute'}
        aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          micMuted ? 'bg-coral text-base' : 'bg-panel hover:bg-high text-cream'
        }`}
      >
        {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
      </button>

      <button
        type="button"
        onClick={onToggleDeafen}
        title={deafened ? 'Undeafen' : 'Deafen'}
        aria-label={deafened ? 'Undeafen' : 'Deafen'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          deafened ? 'bg-coral text-base' : 'bg-panel hover:bg-high text-cream'
        }`}
      >
        {deafened ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      <button
        type="button"
        onClick={onToggleCamera}
        title={cameraOn ? 'Turn off camera' : 'Turn on camera'}
        aria-label={cameraOn ? 'Turn off camera' : 'Turn on camera'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          cameraOn ? 'bg-amber text-base' : 'bg-panel hover:bg-high text-cream'
        }`}
      >
        {cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
      </button>

      <button
        type="button"
        onClick={onToggleScreenShare}
        title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
        aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          screenSharing ? 'bg-amber text-base' : 'bg-panel hover:bg-high text-cream'
        }`}
      >
        {screenSharing ? <MonitorOff className="w-5 h-5" /> : <Monitor className="w-5 h-5" />}
      </button>

      <button
        type="button"
        onClick={onToggleBgMenu}
        title="Camera backdrop"
        aria-label="Virtual backgrounds and blur"
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          virtualBgActive || bgMenuOpen
            ? 'bg-amber/15 text-amber'
            : 'bg-panel hover:bg-high text-secondary hover:text-cream'
        }`}
      >
        <ImageIcon className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={onToggleSoundboard}
        title="Soundboard"
        aria-label="Open soundboard"
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          soundboardOpen
            ? 'bg-amber/15 text-amber'
            : 'bg-panel hover:bg-high text-secondary hover:text-cream'
        }`}
      >
        <Music2 className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={onToggleRecording}
        title={isRecording ? 'Stop recording' : 'Record call'}
        aria-label={isRecording ? 'Stop call recording' : 'Start call recording'}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          isRecording
            ? 'bg-dnd text-cream'
            : 'bg-panel hover:bg-high text-secondary hover:text-cream'
        }`}
      >
        {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Circle className="w-4 h-4 text-dnd" />}
      </button>

      <button
        type="button"
        onClick={onToggleDevices}
        title="Audio and devices"
        aria-label="Audio and camera device settings"
        className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
      >
        <SlidersHorizontal className="w-5 h-5" />
      </button>

      <div className="w-px h-6 bg-white/10 mx-0.5" />

      <button
        type="button"
        onClick={onLeave}
        title="Leave call"
        aria-label="Leave voice room"
        className="px-4 h-10 sm:h-11 rounded-full bg-dnd hover:opacity-90 text-cream font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
      >
        <PhoneOff className="w-4 h-4" />
        <span className="hidden sm:inline">Leave</span>
      </button>
    </div>
  );
}
