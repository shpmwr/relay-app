// If VITE_API_URL is explicitly set, use it as-is. Otherwise, derive the
// backend address from whatever host was used to load this page (so opening
// the app via a LAN IP or a real domain automatically talks to the backend
// on the same host, on port 8080, with no manual config needed).
const API_URL =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:8080`;

class ApiError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request(path, { method = "GET", body, token, isFormData = false } = {}) {
  const headers = {};
  if (!isFormData) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: isFormData ? body : body ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    let message = response.statusText || "Request failed";
    if (data && typeof data.detail === "string") {
      message = data.detail;
    } else if (data && Array.isArray(data.detail)) {
      message = data.detail.map((d) => d.msg || JSON.stringify(d)).join(" ");
    }
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const api = {
  API_URL,
  register: (payload) => request("/api/auth/register", { method: "POST", body: payload }),
  login: (identifier, password) => request("/api/auth/login", { method: "POST", body: { identifier, password } }),
  me: (token) => request("/api/auth/me", { token }),
  updateMe: (token, payload) => request("/api/users/me", { method: "PATCH", body: payload, token }),
  searchUsers: (token, q) => request(`/api/users/search?q=${encodeURIComponent(q)}`, { token }),
  matchContacts: (token, phoneNumbers) =>
    request("/api/users/match-contacts", { method: "POST", body: { phone_numbers: phoneNumbers }, token }),
  listBlocked: (token) => request("/api/users/blocked", { token }),
  blockUser: (token, userId) => request(`/api/users/${userId}/block`, { method: "POST", token }),
  unblockUser: (token, userId) => request(`/api/users/${userId}/block`, { method: "DELETE", token }),
  listChats: (token) => request("/api/chats", { token }),
  createChat: (token, payload) => request("/api/chats", { method: "POST", body: payload, token }),
  listMessages: (token, chatId, before) =>
    request(`/api/chats/${chatId}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`, { token }),
  sendMessage: (token, chatId, payload) =>
    request(`/api/chats/${chatId}/messages`, { method: "POST", body: payload, token }),
  deleteMessage: (token, chatId, messageId) =>
    request(`/api/chats/${chatId}/messages/${messageId}`, { method: "DELETE", token }),
  markRead: (token, chatId) => request(`/api/chats/${chatId}/read`, { method: "PATCH", token }),
  updateChat: (token, chatId, payload) => request(`/api/chats/${chatId}`, { method: "PATCH", body: payload, token }),
  muteChat: (token, chatId, muted) =>
    request(`/api/chats/${chatId}/mute`, { method: "PATCH", body: { muted }, token }),
  clearChat: (token, chatId) => request(`/api/chats/${chatId}/clear`, { method: "POST", token }),
  deleteChat: (token, chatId) => request(`/api/chats/${chatId}`, { method: "DELETE", token }),
  addParticipants: (token, chatId, userIds) =>
    request(`/api/chats/${chatId}/participants`, { method: "POST", body: { user_ids: userIds }, token }),
  removeParticipant: (token, chatId, userId) =>
    request(`/api/chats/${chatId}/participants/${userId}`, { method: "DELETE", token }),
  uploadMedia: (token, file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/api/media/upload", { method: "POST", body: formData, token, isFormData: true });
  },
};

export { ApiError };
