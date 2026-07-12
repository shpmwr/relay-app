import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { ApiError } from "../api/client";
import "../styles/auth.css";

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [usernameOrEmail, setUsernameOrEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(usernameOrEmail, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-panel">
        <div className="auth-brand">
          <RelayMark />
          <span>{t("appName")}</span>
        </div>
        <h1>{t("welcomeBack")}</h1>
        <p className="auth-subtitle">{t("signInSubtitle")}</p>

        <form onSubmit={handleSubmit} className="auth-form">
          <label>
            {t("usernameEmailPhone")}
            <input
              type="text"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              autoComplete="username"
              placeholder="e.g. yossi12 or +972501234567"
              required
            />
          </label>
          <label>
            {t("password")}
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? t("signingIn") : t("signIn")}
          </button>
        </form>

        <p className="auth-footer">
          {t("noAccount")} <Link to="/register">{t("createOne")}</Link>
        </p>
      </div>
      <div className="auth-visual" aria-hidden="true">
        <SignalPulse />
      </div>
    </div>
  );
}

export function RelayMark({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M6 22V10C6 7.79086 7.79086 6 10 6H16C19.3137 6 22 8.68629 22 12C22 15.3137 19.3137 18 16 18H11"
        stroke="#4F7CFF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="24" r="3" fill="#22D3B8" />
    </svg>
  );
}

export function SignalPulse() {
  return (
    <svg width="100%" height="100%" viewBox="0 0 400 400" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="200" cy="200" r="40" fill="#4F7CFF" fillOpacity="0.15" />
      <circle cx="200" cy="200" r="90" stroke="#4F7CFF" strokeOpacity="0.25" strokeWidth="1.5">
        <animate attributeName="r" values="60;140;60" dur="4s" repeatCount="indefinite" />
        <animate attributeName="stroke-opacity" values="0.5;0;0.5" dur="4s" repeatCount="indefinite" />
      </circle>
      <circle cx="200" cy="200" r="130" stroke="#22D3B8" strokeOpacity="0.15" strokeWidth="1.5">
        <animate attributeName="r" values="90;180;90" dur="5s" repeatCount="indefinite" />
        <animate attributeName="stroke-opacity" values="0.4;0;0.4" dur="5s" repeatCount="indefinite" />
      </circle>
      <circle cx="200" cy="200" r="26" fill="#0B0E14" stroke="#4F7CFF" strokeWidth="2" />
    </svg>
  );
}
