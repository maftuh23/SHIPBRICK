"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type AppLang = "id" | "en";

const STORAGE_KEY = "shipbrick_lang";

interface I18nContextValue {
  lang: AppLang;
  isEn: boolean;
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  t: (idText: string, enText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "id",
  isEn: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (idText) => idText,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLang>("id");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "id") {
        setLangState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  const setLang = (next: AppLang) => {
    setLangState(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const toggleLang = () => setLang(lang === "id" ? "en" : "id");

  const t = (idText: string, enText: string) => (lang === "en" ? enText : idText);

  return (
    <I18nContext.Provider
      value={{
        lang,
        isEn: lang === "en",
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
