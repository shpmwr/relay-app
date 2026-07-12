import { useLanguage } from "../context/LanguageContext";
import Avatar from "./Avatar.jsx";

export default function ContactInfoModal({ contact, isBlocked, onClose, onToggleBlock }) {
  const { t } = useLanguage();
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{t("contactInfo")}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="contact-info-body">
          <Avatar name={contact.display_name} url={contact.avatar_url} />
          <div className="contact-info-name">{contact.display_name}</div>
          <div className="contact-info-username">@{contact.username}</div>
          {contact.status_text && <div className="contact-info-status">{contact.status_text}</div>}
          {contact.last_seen && !contact.is_online && (
            <div className="contact-info-lastseen">
              {t("lastSeen")} {new Date(contact.last_seen).toLocaleString()}
            </div>
          )}
          {contact.is_online && <div className="contact-info-lastseen">{t("online")}</div>}
        </div>

        <button className="logout-btn" style={{ width: "100%", padding: "10px" }} onClick={onToggleBlock}>
          {isBlocked ? t("unblockContact") : t("blockContact")}
        </button>
      </div>
    </div>
  );
}
