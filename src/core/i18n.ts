export type Lang = 'ko' | 'en';

const STORAGE_KEY = 'vgs_lang';
const listeners = new Set<(lang: Lang) => void>();

function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ko' || saved === 'en') {
      return saved;
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en';
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return 'ko';
}

let currentLang: Lang = detectInitialLang();

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang): void {
  if (currentLang === lang) return;
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage failures
  }
  listeners.forEach((cb) => cb(lang));
}

export function toggleLang(): Lang {
  const next: Lang = currentLang === 'ko' ? 'en' : 'ko';
  setLang(next);
  return next;
}

export function onLangChange(cb: (lang: Lang) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function t(ko: string, en: string): string {
  return currentLang === 'ko' ? ko : en;
}
