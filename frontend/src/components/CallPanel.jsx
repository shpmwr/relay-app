import { useEffect, useRef } from "react";
import { useLanguage } from "../context/LanguageContext";
import Avatar from "./Avatar.jsx";

export default function CallPanel({ callState, chat, remoteUserId, remoteStream, muted, callError, onAccept, onDecline, onHangUp, onToggleMute }) {
  const { t } = useLanguage();
  const audioRef = useRef(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream]);

  if (callState === "idle" || !chat) return null;

  const otherParticipant = chat.participants.find((p) => p.user.id === remoteUserId)?.user;
  const displayName = otherParticipant?.display_name || "Unknown";

  return (
    <div className="call-panel">
      <audio ref={audioRef} autoPlay />
      <Avatar name={displayName} url={otherParticipant?.avatar_url} />
      <div className="call-panel-name">{displayName}</div>
      <div className="call-panel-status">
        {callState === "outgoing" && "Calling..."}
        {callState === "incoming" && "Incoming call..."}
        {callState === "active" && "On call"}
      </div>
      {callError && <div className="auth-error">{callError}</div>}

      <div className="call-panel-actions">
        {callState === "incoming" && (
          <>
            <button className="call-btn accept" onClick={onAccept} title="Accept">
              📞
            </button>
            <button className="call-btn decline" onClick={onDecline} title="Decline">
              ✕
            </button>
          </>
        )}
        {callState === "outgoing" && (
          <button className="call-btn decline" onClick={onHangUp} title="Cancel">
            ✕
          </button>
        )}
        {callState === "active" && (
          <>
            <button className="call-btn mute" onClick={onToggleMute} title={muted ? "Unmute" : "Mute"}>
              {muted ? "🔇" : "🎙"}
            </button>
            <button className="call-btn decline" onClick={onHangUp} title="Hang up">
              ✕
            </button>
          </>
        )}
      </div>
    </div>
  );
}
