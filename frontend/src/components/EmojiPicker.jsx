import { useEffect, useRef } from "react";

const EMOJIS = [
  "😀", "😁", "😂", "🤣", "😊", "😍", "😘", "😜", "🤔", "😎",
  "😢", "😭", "😡", "😱", "😴", "🙄", "😇", "🤗", "🥳", "🤩",
  "👍", "👎", "👏", "🙏", "💪", "🤝", "👋", "✌️", "🤞", "👌",
  "❤️", "💔", "💯", "🔥", "✨", "🎉", "🎂", "🎁", "⭐", "☀️",
  "🌙", "☕", "🍕", "🍔", "🍎", "⚽", "🎵", "📷", "💬", "✅",
];

export default function EmojiPicker({ onSelect, onClose }) {
  const pickerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        onClose();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  return (
    <div className="emoji-picker" ref={pickerRef}>
      {EMOJIS.map((emoji) => (
        <button key={emoji} type="button" className="emoji-picker-item" onClick={() => onSelect(emoji)}>
          {emoji}
        </button>
      ))}
    </div>
  );
}
