import { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useLanguage } from "../context/LanguageContext";
import { formatMessagePreview, formatTimestamp, getChatDisplayName, getOtherParticipant } from "../utils/chat";
import { RelayMark } from "../pages/Login.jsx";
import Avatar from "./Avatar.jsx";

export default function Sidebar({ chats, loading, activeChatId, currentUser, typingByChat, onSelectChat, onNewChat, onOpenSettings }) {
  const { logout } = useAuth();
  const { connected } = useSocket();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");

  const filteredChats = useMemo(() => {
    if (!query.trim()) return chats;
    const q = query.toLowerCase();
    return chats.filter((c) => getChatDisplayName(c, currentUser?.id).toLowerCase().includes(q));
  }, [chats, query, currentUser]);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-brand">
          <RelayMark />
          <span>{t("appName")}</span>
        </div>
        <div className={`presence-dot ${connected ? "online" : "offline"}`} title={connected ? "Connected" : "Reconnecting..."} />
      </div>

      <div className="sidebar-search">
        <input
          type="text"
          placeholder={t("searchConversations")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="new-chat-btn" onClick={onNewChat} title={t("newTitle")}>
          {t("newButton")}
        </button>
      </div>

      <div className="chat-list">
        {loading && <div className="chat-list-empty">{t("loadingConversations")}</div>}
        {!loading && filteredChats.length === 0 && (
          <div className="chat-list-empty">{t("noConversations")}</div>
        )}
        {filteredChats.map((chat) => {
          const name = getChatDisplayName(chat, currentUser?.id);
          const other = getOtherParticipant(chat, currentUser?.id);
          const isTyping = (typingByChat[chat.id] || []).length > 0;
          return (
            <button
              key={chat.id}
              className={`chat-list-item ${activeChatId === chat.id ? "active" : ""}`}
              onClick={() => onSelectChat(chat.id)}
            >
              <Avatar name={name} url={chat.is_group ? chat.avatar_url : other?.avatar_url} online={other?.is_online} />
              <div className="chat-list-item-body">
                <div className="chat-list-item-top">
                  <span className="chat-name">{name}</span>
                  {chat.last_message && (
                    <span className="chat-time">{formatTimestamp(chat.last_message.created_at)}</span>
                  )}
                </div>
                <div className="chat-list-item-bottom">
                  <span className={`chat-preview ${isTyping ? "typing" : ""}`}>
                    {isTyping ? t("typing") : formatMessagePreview(chat.last_message)}
                  </span>
                  {chat.unread_count > 0 && <span className="unread-badge">{chat.unread_count}</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <Avatar name={currentUser?.display_name} url={currentUser?.avatar_url} size="small" />
        <div className="sidebar-footer-name">{currentUser?.display_name}</div>
        <button className="logout-btn" onClick={onOpenSettings} title={t("settings")}>
          {t("settingsButton")}
        </button>
        <button className="logout-btn" onClick={logout} title={t("signOut")}>
          {t("signOut")}
        </button>
      </div>
    </aside>
  );
}
