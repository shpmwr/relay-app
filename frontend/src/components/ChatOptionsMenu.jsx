import { useEffect, useRef } from "react";
import { useLanguage } from "../context/LanguageContext";

export default function ChatOptionsMenu({
  isGroup,
  isMuted,
  isBlocked,
  onClose,
  onToggleMute,
  onClearChat,
  onDeleteChat,
  onToggleBlock,
  onOpenInfo,
}) {
  const { t } = useLanguage();
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  return (
    <div className="options-menu" ref={menuRef}>
      <button onClick={onOpenInfo}>{isGroup ? t("groupInfo") : t("contactInfo")}</button>
      <button onClick={onToggleMute}>{isMuted ? t("unmuteNotifications") : t("muteNotifications")}</button>
      <button onClick={onClearChat}>{t("clearChat")}</button>
      <button onClick={onDeleteChat}>{t("deleteChat")}</button>
      {!isGroup && (
        <button className="danger" onClick={onToggleBlock}>
          {isBlocked ? t("unblockContact") : t("blockContact")}
        </button>
      )}
    </div>
  );
}
