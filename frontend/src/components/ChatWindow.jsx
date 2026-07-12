import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useLanguage } from "../context/LanguageContext";
import MessageBubble from "./MessageBubble.jsx";
import Avatar from "./Avatar.jsx";
import GroupInfoModal from "./GroupInfoModal.jsx";
import ContactInfoModal from "./ContactInfoModal.jsx";
import ChatOptionsMenu from "./ChatOptionsMenu.jsx";
import EmojiPicker from "./EmojiPicker.jsx";
import { getChatDisplayName, getOtherParticipant, formatDateDivider, isSameDay } from "../utils/chat";

let typingTimeout = null;

export default function ChatWindow({ chat, currentUser, typingUserIds, blockedUserIds, onChatUpdated, onChatLeft, onBlockChanged, onStartCall, callActive }) {
  const { token } = useAuth();
  const { subscribe, sendTyping } = useSocket();
  const { t } = useLanguage();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const composerInputRef = useRef(null);

  const chatId = chat?.id;

  const scrollToBottom = useCallback((behavior = "auto") => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior });
      }
    });
  }, []);

  const loadMessages = useCallback(() => {
    if (!chatId) return;
    setLoading(true);
    api
      .listMessages(token, chatId)
      .then((data) => {
        setMessages(data);
        scrollToBottom();
      })
      .finally(() => setLoading(false));
  }, [chatId, token, scrollToBottom]);

  useEffect(() => {
    if (!chatId) {
      setMessages([]);
      return;
    }
    setReplyingTo(null);
    loadMessages();
    api.markRead(token, chatId).then(onChatUpdated).catch(() => {});
  }, [chatId, token, loadMessages, onChatUpdated]);

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      if (event.type === "message" && event.data.chat_id === chatId) {
        setMessages((prev) => [...prev, event.data]);
        scrollToBottom("smooth");
        api.markRead(token, chatId).then(onChatUpdated).catch(() => {});
      } else if (event.type === "message_deleted" && event.data.chat_id === chatId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === event.data.message_id ? { ...m, is_deleted: true, content: null, media_url: null } : m
          )
        );
      }
    });
    return unsubscribe;
  }, [subscribe, chatId, scrollToBottom, token, onChatUpdated]);

  function handleDraftChange(value) {
    setDraft(value);
    if (!chatId) return;
    sendTyping(chatId, true);
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => sendTyping(chatId, false), 1500);
  }

  function handleEmojiSelect(emoji) {
    setDraft((prev) => prev + emoji);
    composerInputRef.current?.focus();
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!draft.trim() || !chatId || sending) return;
    setSending(true);
    setError("");
    const content = draft;
    const replyToId = replyingTo?.id;
    setDraft("");
    setReplyingTo(null);
    try {
      await api.sendMessage(token, chatId, {
        message_type: "text",
        content,
        reply_to_id: replyToId,
      });
      sendTyping(chatId, false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Message couldn't be sent.");
      setDraft(content);
    } finally {
      setSending(false);
    }
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !chatId) return;
    setSending(true);
    setError("");
    try {
      const uploadResult = await api.uploadMedia(token, file);
      const isImage = file.type.startsWith("image/");
      await api.sendMessage(token, chatId, {
        message_type: isImage ? "image" : "file",
        media_url: uploadResult.media_url,
        media_filename: uploadResult.media_filename,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteMessage(message) {
    try {
      await api.deleteMessage(token, chatId, message.id);
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? { ...m, is_deleted: true, content: null, media_url: null } : m))
      );
    } catch {
      setError("Failed to delete message.");
    }
  }

  async function handleToggleMute() {
    setShowOptionsMenu(false);
    try {
      await api.muteChat(token, chatId, !chat.muted);
      onChatUpdated();
    } catch {
      setError("Failed to update mute setting.");
    }
  }

  async function handleClearChat() {
    setShowOptionsMenu(false);
    try {
      await api.clearChat(token, chatId);
      loadMessages();
      onChatUpdated();
    } catch {
      setError("Failed to clear chat.");
    }
  }

  async function handleDeleteChat() {
    setShowOptionsMenu(false);
    try {
      await api.deleteChat(token, chatId);
      onChatLeft();
    } catch {
      setError("Failed to delete chat.");
    }
  }

  async function handleToggleBlock(otherUserId, currentlyBlocked) {
    try {
      if (currentlyBlocked) {
        await api.unblockUser(token, otherUserId);
      } else {
        await api.blockUser(token, otherUserId);
      }
      onBlockChanged();
    } catch {
      setError("Failed to update block status.");
    }
  }

  if (!chat) {
    return (
      <main className="chat-window empty-state">
        <div className="empty-state-content">
          <div className="empty-signal" />
          <h2>{t("noConversationSelected")}</h2>
          <p>{t("chooseConversation")}</p>
        </div>
      </main>
    );
  }

  const name = getChatDisplayName(chat, currentUser?.id);
  const other = getOtherParticipant(chat, currentUser?.id);
  const isTyping = typingUserIds.length > 0;
  const isBlocked = other ? blockedUserIds.has(other.id) : false;

  return (
    <main className="chat-window">
      <header className="chat-window-header">
        <div
          className="chat-window-header-clickable"
          onClick={() => (chat.is_group ? setShowGroupInfo(true) : setShowContactInfo(true))}
        >
          <Avatar name={name} url={chat.is_group ? chat.avatar_url : other?.avatar_url} />
          <div className="chat-window-header-text">
            <div className="chat-window-title">
              {name} {chat.muted && <span title="Muted">🔕</span>}
            </div>
            <div className="chat-window-subtitle">
              {isTyping ? (
                <span className="typing-indicator">{t("typing")}</span>
              ) : chat.is_group ? (
                `${chat.participants.length} ${t("membersTapInfo")}`
              ) : other?.is_online ? (
                t("online")
              ) : (
                t("offline")
              )}
            </div>
          </div>
        </div>

        <div style={{ position: "relative", display: "flex", gap: 4 }}>
          {!chat.is_group && (
            <button
              className="header-options-btn"
              onClick={() => other && onStartCall(chat.id, other.id)}
              title="Voice call"
              disabled={callActive || isBlocked}
            >
              📞
            </button>
          )}
          <button className="header-options-btn" onClick={() => setShowOptionsMenu((v) => !v)} title="Chat options">
            ⋮
          </button>
          {showOptionsMenu && (
            <ChatOptionsMenu
              isGroup={chat.is_group}
              isMuted={chat.muted}
              isBlocked={isBlocked}
              onClose={() => setShowOptionsMenu(false)}
              onToggleMute={handleToggleMute}
              onClearChat={handleClearChat}
              onDeleteChat={handleDeleteChat}
              onToggleBlock={() => {
                setShowOptionsMenu(false);
                if (other) handleToggleBlock(other.id, isBlocked);
              }}
              onOpenInfo={() => {
                setShowOptionsMenu(false);
                chat.is_group ? setShowGroupInfo(true) : setShowContactInfo(true);
              }}
            />
          )}
        </div>
      </header>

      <div className="message-list" ref={scrollRef}>
        {loading && <div className="chat-list-empty">{t("loadingMessages")}</div>}
        {!loading && messages.length === 0 && <div className="chat-list-empty">{t("sayHello")}</div>}
        {messages.map((message, idx) => {
          const prev = messages[idx - 1];
          const showSender = chat.is_group && (!prev || prev.sender.id !== message.sender.id);
          const showDateDivider = !prev || !isSameDay(prev.created_at, message.created_at);
          return (
            <div key={message.id}>
              {showDateDivider && (
                <div className="date-divider">
                  <span>{formatDateDivider(message.created_at)}</span>
                </div>
              )}
              <MessageBubble
                message={message}
                isOwn={message.sender.id === currentUser?.id}
                showSender={showSender}
                onReply={setReplyingTo}
                onDelete={handleDeleteMessage}
              />
            </div>
          );
        })}
      </div>

      {error && <div className="composer-error">{error}</div>}

      {replyingTo && (
        <div className="reply-banner">
          <div className="reply-banner-text">
            <span className="reply-banner-label">
              {t("replyingTo")} {replyingTo.sender.display_name}
            </span>
            <span className="reply-banner-preview">
              {replyingTo.content || (replyingTo.message_type === "image" ? t("photo") : t("file"))}
            </span>
          </div>
          <button onClick={() => setReplyingTo(null)}>{t("cancel")}</button>
        </div>
      )}

      <form className="composer" onSubmit={handleSend}>
        <input
          type="file"
          ref={fileInputRef}
          style={{ display: "none" }}
          onChange={handleFileSelected}
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.mp4,.mov,.mp3,.wav"
        />
        <button
          type="button"
          className="attach-btn"
          onClick={() => fileInputRef.current?.click()}
          title="Attach a file"
          disabled={sending}
        >
          📎
        </button>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="attach-btn"
            onClick={() => setShowEmojiPicker((v) => !v)}
            title="Emoji"
            disabled={sending}
          >
            😊
          </button>
          {showEmojiPicker && (
            <EmojiPicker onSelect={handleEmojiSelect} onClose={() => setShowEmojiPicker(false)} />
          )}
        </div>
        <input
          type="text"
          placeholder={t("typeMessage")}
          value={draft}
          onChange={(e) => handleDraftChange(e.target.value)}
          disabled={sending}
          ref={composerInputRef}
        />
        <button type="submit" className="send-btn" disabled={sending || !draft.trim()}>
          {t("send")}
        </button>
      </form>

      {showGroupInfo && (
        <GroupInfoModal
          chat={chat}
          onClose={() => setShowGroupInfo(false)}
          onUpdated={() => onChatUpdated()}
          onLeft={() => {
            setShowGroupInfo(false);
            onChatLeft();
          }}
        />
      )}

      {showContactInfo && other && (
        <ContactInfoModal
          contact={other}
          isBlocked={isBlocked}
          onClose={() => setShowContactInfo(false)}
          onToggleBlock={() => {
            handleToggleBlock(other.id, isBlocked);
            setShowContactInfo(false);
          }}
        />
      )}
    </main>
  );
}
