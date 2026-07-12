import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import Avatar from "./Avatar.jsx";

const CONTACT_PICKER_SUPPORTED =
  typeof navigator !== "undefined" && "contacts" in navigator && "ContactsManager" in window;

export default function NewChatModal({ onClose, onCreated }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const [tab, setTab] = useState("chat"); // chat | group | contacts

  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState([]);
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const [phoneInput, setPhoneInput] = useState("");
  const [contactMatches, setContactMatches] = useState([]);
  const [matching, setMatching] = useState(false);
  const [contactSearched, setContactSearched] = useState(false);

  useEffect(() => {
    if (tab === "contacts" || !query.trim()) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .searchUsers(token, query)
        .then((data) => !cancelled && setResults(data))
        .catch(() => !cancelled && setResults([]));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, token, tab]);

  async function startChatWith(user) {
    setCreating(true);
    setError("");
    try {
      const chat = await api.createChat(token, { participant_ids: [user.id], is_group: false });
      onCreated(chat);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to start chat.");
    } finally {
      setCreating(false);
    }
  }

  function toggleSelect(user) {
    setSelected((prev) =>
      prev.some((u) => u.id === user.id) ? prev.filter((u) => u.id !== user.id) : [...prev, user]
    );
  }

  async function handleCreateGroup() {
    if (selected.length === 0) return;
    if (!groupName.trim()) {
      setError("Please name your group.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      const chat = await api.createChat(token, {
        participant_ids: selected.map((u) => u.id),
        is_group: true,
        name: groupName.trim(),
      });
      onCreated(chat);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create group.");
    } finally {
      setCreating(false);
    }
  }

  async function handleManualPhoneSearch(e) {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    setMatching(true);
    setError("");
    setContactSearched(true);
    try {
      const matches = await api.matchContacts(token, [phoneInput.trim()]);
      setContactMatches(matches);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to look up that number.");
    } finally {
      setMatching(false);
    }
  }

  async function handleDeviceContactPicker() {
    setError("");
    setMatching(true);
    setContactSearched(true);
    try {
      const picked = await navigator.contacts.select(["tel"], { multiple: true });
      const numbers = picked.flatMap((c) => c.tel || []);
      if (numbers.length === 0) {
        setContactMatches([]);
        return;
      }
      const matches = await api.matchContacts(token, numbers);
      setContactMatches(matches);
    } catch (err) {
      setError("Contact picker was cancelled or isn't available.");
    } finally {
      setMatching(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{t("newTitle")}</h3>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="settings-tabs">
          <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
            {t("newChatTab")}
          </button>
          <button className={tab === "group" ? "active" : ""} onClick={() => setTab("group")}>
            {t("newGroupTab")}
          </button>
          <button className={tab === "contacts" ? "active" : ""} onClick={() => setTab("contacts")}>
            {t("findContactsTab")}
          </button>
        </div>

        {tab === "chat" && (
          <>
            <input
              type="text"
              className="modal-search"
              placeholder={t("searchByUsername")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <div className="modal-results">
              {results.map((user) => (
                <button
                  key={user.id}
                  className="modal-result-item"
                  onClick={() => startChatWith(user)}
                  disabled={creating}
                >
                  <Avatar name={user.display_name} url={user.avatar_url} size="small" />
                  <div className="modal-result-text">
                    <div className="modal-result-name">{user.display_name}</div>
                    <div className="modal-result-username">@{user.username}</div>
                  </div>
                </button>
              ))}
              {query.trim() && results.length === 0 && <div className="chat-list-empty">{t("noUsersFound")}</div>}
            </div>
          </>
        )}

        {tab === "group" && (
          <>
            <input
              type="text"
              className="modal-search"
              placeholder={t("searchByUsername")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            {selected.length > 0 && (
              <div className="modal-selected-chips">
                {selected.map((u) => (
                  <span key={u.id} className="chip" onClick={() => toggleSelect(u)}>
                    {u.display_name} ✕
                  </span>
                ))}
              </div>
            )}
            <input
              type="text"
              className="modal-search"
              placeholder={t("groupNamePlaceholder")}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <div className="modal-results">
              {results.map((user) => {
                const isSelected = selected.some((u) => u.id === user.id);
                return (
                  <button
                    key={user.id}
                    className={`modal-result-item ${isSelected ? "selected" : ""}`}
                    onClick={() => toggleSelect(user)}
                  >
                    <Avatar name={user.display_name} url={user.avatar_url} size="small" />
                    <div className="modal-result-text">
                      <div className="modal-result-name">{user.display_name}</div>
                      <div className="modal-result-username">@{user.username}</div>
                    </div>
                    {isSelected && <span className="check-mark">✓</span>}
                  </button>
                );
              })}
              {query.trim() && results.length === 0 && <div className="chat-list-empty">{t("noUsersFound")}</div>}
            </div>
            <button className="auth-submit" disabled={selected.length === 0 || creating} onClick={handleCreateGroup}>
              {creating ? t("creating") : t("createGroup")}
            </button>
          </>
        )}

        {tab === "contacts" && (
          <>
            {CONTACT_PICKER_SUPPORTED ? (
              <button className="secondary-btn" style={{ width: "100%" }} onClick={handleDeviceContactPicker} disabled={matching}>
                {matching ? t("readingContacts") : t("selectDeviceContacts")}
              </button>
            ) : (
              <p className="settings-hint">{t("contactPickerUnsupported")}</p>
            )}
            <form onSubmit={handleManualPhoneSearch} className="modal-inline-form">
              <input
                type="tel"
                placeholder="+972501234567"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
              />
              <button type="submit" className="secondary-btn" disabled={matching}>
                {matching ? "..." : t("find")}
              </button>
            </form>

            <div className="modal-results">
              {contactMatches.map((user) => (
                <button key={user.id} className="modal-result-item" onClick={() => startChatWith(user)} disabled={creating}>
                  <Avatar name={user.display_name} url={user.avatar_url} size="small" />
                  <div className="modal-result-text">
                    <div className="modal-result-name">{user.display_name}</div>
                    <div className="modal-result-username">@{user.username}</div>
                  </div>
                  <span className="check-mark">{t("chat")}</span>
                </button>
              ))}
              {contactSearched && !matching && contactMatches.length === 0 && (
                <div className="chat-list-empty">{t("noContactsMatched")}</div>
              )}
            </div>
          </>
        )}

        {error && <div className="auth-error">{error}</div>}
      </div>
    </div>
  );
}
