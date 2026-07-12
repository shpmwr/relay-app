import { useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import Avatar from "./Avatar.jsx";

export default function SettingsModal({ onClose }) {
  const { token, user, updateUser } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const [tab, setTab] = useState("profile");
  const [displayName, setDisplayName] = useState(user?.display_name || "");
  const [statusText, setStatusText] = useState(user?.status_text || "");
  const [lastSeenVisibility, setLastSeenVisibility] = useState(user?.last_seen_visibility || "everyone");
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(user?.read_receipts_enabled ?? true);
  const [notificationSoundEnabled, setNotificationSoundEnabled] = useState(
    user?.notification_sound_enabled ?? true
  );
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const fileInputRef = useRef(null);

  async function handleAvatarSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAvatar(true);
    setError("");
    try {
      const uploadResult = await api.uploadMedia(token, file);
      const updated = await api.updateMe(token, { avatar_url: uploadResult.media_url });
      updateUser(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to upload photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSavedMessage("");
    try {
      const updated = await api.updateMe(token, { display_name: displayName, status_text: statusText });
      updateUser(updated);
      setSavedMessage(t("profileSaved"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePrivacy() {
    setSaving(true);
    setError("");
    setSavedMessage("");
    try {
      const updated = await api.updateMe(token, {
        last_seen_visibility: lastSeenVisibility,
        read_receipts_enabled: readReceiptsEnabled,
        notification_sound_enabled: notificationSoundEnabled,
      });
      updateUser(updated);
      setSavedMessage(t("settingsSaved"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{t("settings")}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="settings-tabs">
          <button className={tab === "profile" ? "active" : ""} onClick={() => setTab("profile")}>
            {t("profileTab")}
          </button>
          <button className={tab === "privacy" ? "active" : ""} onClick={() => setTab("privacy")}>
            {t("privacyTab")}
          </button>
          <button className={tab === "language" ? "active" : ""} onClick={() => setTab("language")}>
            {t("languageTab")}
          </button>
        </div>

        {tab === "profile" && (
          <form onSubmit={handleSaveProfile} className="settings-panel">
            <div className="settings-avatar-row">
              <Avatar name={user?.display_name} url={user?.avatar_url} />
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  accept="image/*"
                  onChange={handleAvatarSelected}
                />
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                >
                  {uploadingAvatar ? t("uploading") : t("changePhoto")}
                </button>
              </div>
            </div>

            <label>
              {t("displayName")}
              <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
            </label>
            <label>
              {t("status")}
              <input type="text" value={statusText} onChange={(e) => setStatusText(e.target.value)} maxLength={140} />
            </label>

            {error && <div className="auth-error">{error}</div>}
            {savedMessage && <div className="settings-saved">{savedMessage}</div>}

            <button type="submit" className="auth-submit" disabled={saving}>
              {saving ? t("saving") : t("saveProfile")}
            </button>
          </form>
        )}

        {tab === "privacy" && (
          <div className="settings-panel">
            <label>
              {t("lastSeenVisibility")}
              <select value={lastSeenVisibility} onChange={(e) => setLastSeenVisibility(e.target.value)}>
                <option value="everyone">{t("everyone")}</option>
                <option value="nobody">{t("nobody")}</option>
              </select>
            </label>

            <label className="settings-toggle-row">
              <span>{t("sendReadReceipts")}</span>
              <input
                type="checkbox"
                checked={readReceiptsEnabled}
                onChange={(e) => setReadReceiptsEnabled(e.target.checked)}
              />
            </label>
            <p className="settings-hint">{t("readReceiptsHint")}</p>

            <label className="settings-toggle-row">
              <span>{t("playSoundNewMessages")}</span>
              <input
                type="checkbox"
                checked={notificationSoundEnabled}
                onChange={(e) => setNotificationSoundEnabled(e.target.checked)}
              />
            </label>

            {error && <div className="auth-error">{error}</div>}
            {savedMessage && <div className="settings-saved">{savedMessage}</div>}

            <button type="button" className="auth-submit" onClick={handleSavePrivacy} disabled={saving}>
              {saving ? t("saving") : t("saveSettings")}
            </button>
          </div>
        )}

        {tab === "language" && (
          <div className="settings-panel">
            <label>{t("interfaceLanguage")}</label>
            <div className="language-options">
              <button
                className={`language-option ${language === "en" ? "active" : ""}`}
                onClick={() => setLanguage("en")}
              >
                English
              </button>
              <button
                className={`language-option ${language === "he" ? "active" : ""}`}
                onClick={() => setLanguage("he")}
              >
                עברית
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
