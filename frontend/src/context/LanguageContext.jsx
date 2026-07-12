import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { translations, rtlLanguages } from "../i18n/translations";

const LanguageContext = createContext(null);

const STORAGE_KEY = "relay_language";

function detectDefaultLanguage() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && translations[stored]) return stored;
  const browserLang = (navigator.language || "en").slice(0, 2);
  return translations[browserLang] ? browserLang : "en";
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(detectDefaultLanguage);
  const dir = rtlLanguages.includes(language) ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = language;
  }, [dir, language]);

  function setLanguage(lang) {
    if (!translations[lang]) return;
    localStorage.setItem(STORAGE_KEY, lang);
    setLanguageState(lang);
  }

  const t = useMemo(() => {
    const dict = translations[language] || translations.en;
    return (key) => dict[key] ?? translations.en[key] ?? key;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, dir, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
