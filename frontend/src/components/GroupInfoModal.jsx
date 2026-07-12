import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import Avatar from "./Avatar.jsx";

export default function GroupInfoModal({ chat, onClose, onUpdated, onLeft }) {
  const { token, user: currentUser } = useAuth();
  const { t } = useLanguage();
  const [name, setName] = useState(chat.name || "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [addingIds, setAddingIds] = useState([]);

  const myMembership = chat.participants.find((p) => p.user.id === currentUser?.id);
  const isAdmin = myMembership?.role === "admin";

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .searchUsers(token, query)
        .then((data) => {
          if (cancelled) return;
          const existingIds = new Set(chat.participants.map((p) => p.user.id));
          setResults(data.filter((u) => !existingIds.has(u.id)));
        })
        .catch(() => !cancelled && setResults([]));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, token, chat.participants]);

  async function handleRename(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateChat(token, chat.id, { name: name.trim() });
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to rename group.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAvatar(true);
    setError("");
    try {
      const uploadResult = await api.uploadMedia(token, file);
      const updated = await api.updateChat(token, chat.id, { avatar_url: uploadResult.media_url });
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update group photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleAddMember(userId) {
    setAddingIds((prev) => [...prev, userId]);
    setError("");
    try {
      const updated = await api.addParticipants(token, chat.id, [userId]);
      onUpdated(updated);
      setQuery("");
      setResults([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add member.");
    } finally {
      setAddingIds((prev) => prev.filter((id) => id !== userId));
    }
  }

  async function handleRemoveMember(userId) {
    setError("");
    try {
      const updated = await api.removeParticipant(token, chat.id, userId);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove member.");
    }
  }

  async function handleLeave() {
    setError("");
    try {
      await api.removeParticipant(token, chat.id, currentUser.id);
      onLeft();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to leave group.");
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{t("groupInfo")}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="settings-avatar-row">
          <Avatar name={chat.name} url={chat.avatar_url} />
          {isAdmin && (
            <label className="secondary-btn" style={{ cursor: uploadingAvatar ? "wait" : "pointer" }}>
              {uploadingAvatar ? t("uploading") : t("changeGroupPhoto")}
              <input type="file" accept="image/*" style={{ display: "none" }} onChange={handleAvatarChange} />
            </label>
          )}
        </div>

        {isAdmin ? (
          <form onSubmit={handleRename} className="modal-inline-form">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            <button type="submit" className="secondary-btn" disabled={saving}>
              {saving ? t("saving") : t("rename")}
            </button>
          </form>
        ) : (
          <p style={{ fontWeight: 600 }}>{chat.name}</p>
        )}

        {isAdmin && (
          <>
            <input
              type="text"
              className="modal-search"
              placeholder={t("addMemberPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {results.length > 0 && (
              <div className="modal-results">
                {results.map((u) => (
                  <button
                    key={u.id}
                    className="modal-result-item"
                    onClick={() => handleAddMember(u.id)}
                    disabled={addingIds.includes(u.id)}
                  >
                    <Avatar name={u.display_name} url={u.avatar_url} size="small" />
                    <div className="modal-result-text">
                      <div className="modal-result-name">{u.display_name}</div>
                      <div className="modal-result-username">@{u.username}</div>
                    </div>
                    <span className="check-mark">{addingIds.includes(u.id) ? "..." : "+"}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        <div className="modal-results" style={{ maxHeight: 220 }}>
          <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "4px 10px" }}>
            {chat.participants.length} {t("members")}
          </div>
          {chat.participants.map((p) => (
            <div key={p.user.id} className="modal-result-item" style={{ cursor: "default" }}>
              <Avatar name={p.user.display_name} url={p.user.avatar_url} size="small" online={p.user.is_online} />
              <div className="modal-result-text">
                <div className="modal-result-name">
                  {p.user.display_name} {p.user.id === currentUser?.id && t("you")}
                </div>
                <div className="modal-result-username">{p.role === "admin" ? t("admin") : t("member")}</div>
              </div>
              {isAdmin && p.user.id !== currentUser?.id && (
                <button className="chip" onClick={() => handleRemoveMember(p.user.id)}>
                  {t("remove")}
                </button>
              )}
            </div>
          ))}
        </div>

        {error && <div className="auth-error">{error}</div>}

        <button className="logout-btn" style={{ width: "100%", padding: "10px" }} onClick={handleLeave}>
          {t("leaveGroup")}
        </button>
      </div>
    </div>
  );
}
