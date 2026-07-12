export function getChatDisplayName(chat, currentUserId) {
  if (!chat) return "";
  if (chat.is_group) return chat.name || "Unnamed group";
  const other = chat.participants.find((p) => p.user.id !== currentUserId);
  return other ? other.user.display_name : chat.name || "Direct message";
}

export function getOtherParticipant(chat, currentUserId) {
  if (!chat || chat.is_group) return null;
  return chat.participants.find((p) => p.user.id !== currentUserId)?.user || null;
}

export function getChatInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatTimestamp(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatMessagePreview(message) {
  if (!message) return "No messages yet";
  if (message.message_type === "image") return "📷 Photo";
  if (message.message_type === "file") return `📎 ${message.media_filename || "File"}`;
  return message.content || "";
}

export function formatFullDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString([], {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateDivider(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString([], sameYear ? { month: "long", day: "numeric" } : { month: "long", day: "numeric", year: "numeric" });
}

export function isSameDay(isoA, isoB) {
  return new Date(isoA).toDateString() === new Date(isoB).toDateString();
}
