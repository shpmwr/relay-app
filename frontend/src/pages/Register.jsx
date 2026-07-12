import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { ApiError } from "../api/client";
import { RelayMark, SignalPulse } from "./Login.jsx";
import "../styles/auth.css";

export default function Register() {
  const { register } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", email: "", phone_number: "", display_name: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        email: form.email.trim() || null,
        phone_number: form.phone_number.trim() || null,
      };
      await register(payload);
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
        <h1>{t("createAccount")}</h1>
        <p className="auth-subtitle">{t("createAccountSubtitle")}</p>

        <form onSubmit={handleSubmit} className="auth-form">
          <label>
            {t("displayName")}
            <input
              type="text"
              value={form.display_name}
              onChange={(e) => update("display_name", e.target.value)}
              required
            />
          </label>
          <label>
            {t("username")}
            <input
              type="text"
              value={form.username}
              onChange={(e) => update("username", e.target.value)}
              pattern="^[a-zA-Z0-9_\.]+$"
              minLength={3}
              maxLength={32}
              required
            />
          </label>
          <label>
            {t("email")}
            <input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} />
          </label>
          <label>
            {t("phoneNumber")}
            <input
              type="tel"
              value={form.phone_number}
              onChange={(e) => update("phone_number", e.target.value)}
              placeholder="+972501234567"
            />
          </label>
          <p className="auth-hint">{t("emailOrPhoneHint")}</p>
          <label>
            {t("password")}
            <input
              type="password"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              minLength={8}
              autoComplete="new-password"
              required
            />
          </label>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? t("creatingAccount") : t("createAccount")}
          </button>
        </form>

        <p className="auth-footer">
          {t("haveAccount")} <Link to="/login">{t("signIn")}</Link>
        </p>
      </div>
      <div className="auth-visual" aria-hidden="true">
        <SignalPulse />
      </div>
    </div>
  );
}
