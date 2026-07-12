import { api } from "../api/client";
import { getChatInitials } from "../utils/chat";

export default function Avatar({ name, url, size = "default", online }) {
  const sizeClass = size === "small" ? "avatar small" : "avatar";
  const resolvedUrl = url ? (url.startsWith("http") ? url : `${api.API_URL}${url}`) : null;

  return (
    <div className="avatar-wrap">
      {resolvedUrl ? (
        <img src={resolvedUrl} alt={name} className={sizeClass} style={{ objectFit: "cover" }} />
      ) : (
        <div className={sizeClass}>{getChatInitials(name)}</div>
      )}
      {online && <span className="online-badge" />}
    </div>
  );
}
