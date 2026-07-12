import { useCallback, useEffect, useRef, useState } from "react";
import { useSocket } from "../context/SocketContext";

// Public STUN server so browsers can discover their reachable network
// address for peer-to-peer connection. No TURN server is configured, so
// very restrictive/symmetric NATs may fail to connect directly - that's a
// real limitation of "just STUN, no extra infra", not a bug.
const ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }];

export function useCall(getChatById) {
  const { subscribe, send } = useSocket();
  const [callState, setCallState] = useState("idle"); // idle | outgoing | incoming | active
  const [activeChatId, setActiveChatId] = useState(null);
  const [remoteUserId, setRemoteUserId] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [muted, setMuted] = useState(false);
  const [callError, setCallError] = useState("");

  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const incomingOfferRef = useRef(null);

  const cleanup = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingCandidatesRef.current = [];
    incomingOfferRef.current = null;
    setRemoteStream(null);
    setMuted(false);
    setCallState("idle");
    setActiveChatId(null);
    setRemoteUserId(null);
  }, []);

  const createPeerConnection = useCallback(
    (chatId) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pc.onicecandidate = (e) => {
        if (e.candidate) {
          send("call_ice_candidate", chatId, { candidate: e.candidate });
        }
      };
      pc.ontrack = (e) => {
        setRemoteStream(e.streams[0]);
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "disconnected", "closed"].includes(pc.connectionState)) {
          if (pcRef.current === pc) cleanup();
        }
      };
      return pc;
    },
    [send, cleanup]
  );

  const startCall = useCallback(
    async (chatId, otherUserId) => {
      setCallError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        localStreamRef.current = stream;
        const pc = createPeerConnection(chatId);
        pcRef.current = pc;
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        setActiveChatId(chatId);
        setRemoteUserId(otherUserId);
        setCallState("outgoing");
        send("call_offer", chatId, { sdp: offer });
      } catch (err) {
        setCallError("Couldn't access your microphone.");
        cleanup();
      }
    },
    [createPeerConnection, send, cleanup]
  );

  const answerCall = useCallback(async () => {
    if (!incomingOfferRef.current) return;
    const { chatId, fromUserId, sdp } = incomingOfferRef.current;
    setCallError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      const pc = createPeerConnection(chatId);
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      for (const candidate of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      setActiveChatId(chatId);
      setRemoteUserId(fromUserId);
      setCallState("active");
      send("call_answer", chatId, { sdp: answer });
    } catch (err) {
      setCallError("Couldn't access your microphone.");
      cleanup();
    }
  }, [createPeerConnection, send, cleanup]);

  const declineCall = useCallback(() => {
    if (incomingOfferRef.current) {
      send("call_decline", incomingOfferRef.current.chatId, {});
    }
    cleanup();
  }, [send, cleanup]);

  const endCall = useCallback(() => {
    if (activeChatId) {
      send("call_end", activeChatId, {});
    }
    cleanup();
  }, [activeChatId, send, cleanup]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const newMuted = !muted;
    localStreamRef.current.getAudioTracks().forEach((track) => (track.enabled = !newMuted));
    setMuted(newMuted);
  }, [muted]);

  useEffect(() => {
    const unsubscribe = subscribe(async (event) => {
      if (event.type === "call_offer") {
        // Ignore a new incoming call if we're already on one.
        if (callState !== "idle") {
          send("call_decline", event.data.chat_id, {});
          return;
        }
        incomingOfferRef.current = {
          chatId: event.data.chat_id,
          fromUserId: event.data.from_user_id,
          sdp: event.data.payload.sdp,
        };
        setActiveChatId(event.data.chat_id);
        setRemoteUserId(event.data.from_user_id);
        setCallState("incoming");
      } else if (event.type === "call_answer" && event.data.chat_id === activeChatId) {
        if (pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(event.data.payload.sdp));
          for (const candidate of pendingCandidatesRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          }
          pendingCandidatesRef.current = [];
          setCallState("active");
        }
      } else if (event.type === "call_ice_candidate" && event.data.chat_id === activeChatId) {
        const candidate = event.data.payload.candidate;
        if (pcRef.current && pcRef.current.remoteDescription) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {
            // ignore malformed/late candidates
          }
        } else {
          pendingCandidatesRef.current.push(candidate);
        }
      } else if (
        (event.type === "call_end" || event.type === "call_decline") &&
        event.data.chat_id === activeChatId
      ) {
        cleanup();
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, callState, activeChatId, send, cleanup]);

  const chat = activeChatId ? getChatById(activeChatId) : null;

  return {
    callState,
    chat,
    remoteUserId,
    remoteStream,
    muted,
    callError,
    startCall,
    answerCall,
    declineCall,
    endCall,
    toggleMute,
  };
}
