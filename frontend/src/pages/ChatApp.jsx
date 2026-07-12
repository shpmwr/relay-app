import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import Sidebar from "../components/Sidebar.jsx";
import ChatWindow from "../components/ChatWindow.jsx";
import NewChatModal from "../components/NewChatModal.jsx";
import SettingsModal from "../components/SettingsModal.jsx";
import CallPanel from "../components/CallPanel.jsx";
import { useCall } from "../hooks/useCall";
import { playMessageChime } from "../utils/sound";
import "../styles/app.css";

export default function ChatApp() {
  const { token, user } = useAuth();
  const { subscribe } = useSocket();
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [loadingChats, setLoadingChats] = useState(true);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [typingByChat, setTypingByChat] = useState({});
  const [blockedUserIds, setBlockedUserIds] = useState(new Set());
  const activeChatIdRef = useRef(null);
  const chatsRef = useRef([]);
  const userRef = useRef(user);
  activeChatIdRef.current = activeChatId;
  userRef.current = user;

  const refreshChats = useCallback(async () => {
    const data = await api.listChats(token);
    setChats(data);
    chatsRef.current = data;
  }, [token]);

  const refreshBlocked = useCallback(async () => {
    const data = await api.listBlocked(token);
    setBlockedUserIds(new Set(data.map((u) => u.id)));
  }, [token]);

  useEffect(() => {
    setLoadingChats(true);
    Promise.all([refreshChats(), refreshBlocked()]).finally(() => setLoadingChats(false));
  }, [refreshChats, refreshBlocked]);

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type === "message") {
        const msg = event.data;
        const isActiveChat = msg.chat_id === activeChatIdRef.current;
        const isOwnMessage = msg.sender.id === userRef.current?.id;
        const chatMeta = chatsRef.current.find((c) => c.id === msg.chat_id);
        const isMuted = chatMeta?.muted;

        if (!isActiveChat && !isOwnMessage && !isMuted && userRef.current?.notification_sound_enabled) {
          playMessageChime();
        }

        setChats((prev) => {
          const idx = prev.findIndex((c) => c.id === msg.chat_id);
          if (idx === -1) {
            refreshChats();
            return prev;
          }
          const updated = [...prev];
          const chat = { ...updated[idx], last_message: msg };
          if (!isActiveChat && !isOwnMessage) {
            chat.unread_count = (chat.unread_count || 0) + 1;
          }
          updated.splice(idx, 1);
          updated.unshift(chat);
          chatsRef.current = updated;
          return updated;
        });
      } else if (event.type === "chat_created" || event.type === "chat_updated") {
        refreshChats();
      } else if (event.type === "chat_removed") {
        const removedId = event.data.chat_id;
        setChats((prev) => prev.filter((c) => c.id !== removedId));
        if (activeChatIdRef.current === removedId) {
          setActiveChatId(null);
        }
      } else if (event.type === "typing") {
        const { chat_id, user_id, is_typing } = event.data;
        setTypingByChat((prev) => {
          const current = new Set(prev[chat_id] || []);
          if (is_typing) current.add(user_id);
          else current.delete(user_id);
          return { ...prev, [chat_id]: Array.from(current) };
        });
      }
    });
    return unsubscribe;
  }, [subscribe, refreshChats]);

  function handleSelectChat(chatId) {
    setActiveChatId(chatId);
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unread_count: 0 } : c)));
  }

  function handleChatCreated(chat) {
    setShowNewChat(false);
    refreshChats().then(() => setActiveChatId(chat.id));
  }

  function handleChatLeft() {
    setActiveChatId(null);
    refreshChats();
  }

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  const call = useCall(useCallback((id) => chats.find((c) => c.id === id) || null, [chats]));

  return (
    <div className="app-shell">
      <Sidebar
        chats={chats}
        loading={loadingChats}
        activeChatId={activeChatId}
        currentUser={user}
        typingByChat={typingByChat}
        onSelectChat={handleSelectChat}
        onNewChat={() => setShowNewChat(true)}
        onOpenSettings={() => setShowSettings(true)}
      />
      <ChatWindow
        chat={activeChat}
        currentUser={user}
        typingUserIds={(activeChatId && typingByChat[activeChatId]) || []}
        blockedUserIds={blockedUserIds}
        onChatUpdated={refreshChats}
        onChatLeft={handleChatLeft}
        onBlockChanged={refreshBlocked}
        onStartCall={call.startCall}
        callActive={call.callState !== "idle"}
      />
      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onCreated={handleChatCreated}
        />
      )}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      <CallPanel
        callState={call.callState}
        chat={call.chat}
        remoteUserId={call.remoteUserId}
        remoteStream={call.remoteStream}
        muted={call.muted}
        callError={call.callError}
        onAccept={call.answerCall}
        onDecline={call.declineCall}
        onHangUp={call.endCall}
        onToggleMute={call.toggleMute}
      />
    </div>
  );
}
