import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "./AuthContext";

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { token } = useAuth();
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const listenersRef = useRef(new Set());
  const reconnectTimerRef = useRef(null);

  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
      return;
    }

    let cancelled = false;

    function connect() {
      if (cancelled) return;
      const wsUrl = api.API_URL.replace(/^http/, "ws");
      const socket = new WebSocket(`${wsUrl}/ws?token=${encodeURIComponent(token)}`);

      socket.onopen = () => setConnected(true);
      socket.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          reconnectTimerRef.current = setTimeout(connect, 2000);
        }
      };
      socket.onerror = () => {
        socket.close();
      };
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          listenersRef.current.forEach((listener) => listener(payload));
        } catch {
          // ignore malformed frames
        }
      };

      socketRef.current = socket;
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimerRef.current);
      if (socketRef.current) socketRef.current.close();
    };
  }, [token]);

  function subscribe(listener) {
    listenersRef.current.add(listener);
    return () => listenersRef.current.delete(listener);
  }

  function sendTyping(chatId, isTyping) {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: "typing", chat_id: chatId, is_typing: isTyping }));
    }
  }

  function send(type, chatId, payload) {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type, chat_id: chatId, payload }));
    }
  }

  return (
    <SocketContext.Provider value={{ connected, subscribe, sendTyping, send }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used within SocketProvider");
  return ctx;
}
