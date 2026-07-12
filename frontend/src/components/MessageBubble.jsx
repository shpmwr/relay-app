import { useState } from "react";
import { api } from "../api/client";
import { useLanguage } from "../context/LanguageContext";
import { formatFullDateTime } from "../utils/chat";

export default function MessageBubble({ message, isOwn, showSender, onReply, onDelete }) {
  const { t } = useLanguage();
  const [showActions, setShowActions] = useState(false);
  const time = new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const fullDateTime = formatFullDateTime(message.created_at);

  if (message.is_deleted) {
    return (
      <div className={`message-row ${isOwn ? "own" : ""}`}>
        <div className={`message-bubble ${isOwn ? "own" : "other"} deleted`}>
          <div className="message-text deleted-text">{t("messageDeleted")}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`message-row ${isOwn ? "own" : ""}`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      {showActions && (
        <div className={`message-actions ${isOwn ? "own" : "other"}`}>
          <button onClick={() => onReply(message)} title={t("reply")}>
            ↩
          </button>
          {isOwn && (
            <button onClick={() => onDelete(message)} title={t("delete")}>
              🗑
            </button>
          )}
        </div>
      )}

      <div className={`message-bubble ${isOwn ? "own" : "other"}`}>
        {showSender && !isOwn && <div className="message-sender">{message.sender.display_name}</div>}

        {message.reply_to && (
          <div className="message-reply-quote">
            <div className="message-reply-quote-name">{message.reply_to.sender_display_name}</div>
            <div className="message-reply-quote-text">{message.reply_to.preview_text}</div>
          </div>
        )}

        {message.message_type === "image" && message.media_url && (
          <img
            src={`${api.API_URL}${message.media_url}`}
            alt={message.media_filename || "Shared image"}
            className="message-image"
          />
        )}

        {message.message_type === "file" && message.media_url && (
          <a
            href={`${api.API_URL}${message.media_url}`}
            target="_blank"
            rel="noopener noreferrer"
            className="message-file"
          >
            📎 {message.media_filename || "Download file"}
          </a>
        )}

        {message.content && <div className="message-text">{message.content}</div>}

        <div className="message-meta">
          <span className="message-time" title={fullDateTime}>{time}</span>
        </div>
      </div>
    </div>
  );
}
