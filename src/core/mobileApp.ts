import type { Lang } from './i18n';

export interface MobileViewportOptions {
  canvas?: HTMLElement | null;
  onFirstUnlock?: () => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let viewportInitialized = false;

export function initMobileGameViewport(options: MobileViewportOptions = {}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const docEl = document.documentElement;
  const body = document.body;

  docEl.style.overscrollBehavior = 'none';
  if (body) {
    body.style.overscrollBehavior = 'none';
    (body.style as CSSStyleDeclaration & { webkitTouchCallout?: string }).webkitTouchCallout = 'none';
  }

  if (options.canvas) {
    const cStyle = options.canvas.style as CSSStyleDeclaration & {
      webkitTouchCallout?: string;
      webkitUserSelect?: string;
    };
    cStyle.touchAction = 'none';
    cStyle.webkitTouchCallout = 'none';
    cStyle.webkitUserSelect = 'none';
    cStyle.userSelect = 'none';
  }

  if (!viewportInitialized) {
    viewportInitialized = true;

    const blockGesture = (ev: Event) => {
      ev.preventDefault();
    };
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    document.addEventListener('gesturechange', blockGesture, { passive: false });
    document.addEventListener('gestureend', blockGesture, { passive: false });

    // Prevent pinch zoom or rubber-band body drag outside range/text inputs
    document.addEventListener(
      'touchmove',
      (ev) => {
        const target = ev.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.closest('[data-allow-scroll="true"]'))) {
          return;
        }
        if (ev.touches.length > 1 || options.canvas) {
          ev.preventDefault();
        }
      },
      { passive: false }
    );
  }

  if (options.onFirstUnlock) {
    const unlockFn = options.onFirstUnlock;
    const handleUnlock = () => {
      unlockFn();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });
    window.addEventListener('touchstart', handleUnlock, { once: true, passive: true });
  }
}

export function isIosLikeDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  );
}

export function setupPwaInstallButton(
  btn: HTMLButtonElement | null,
  onToast: (msg: string) => void,
  getLangFn: () => Lang
): void {
  if (!btn || typeof window === 'undefined') return;

  let deferredPrompt: BeforeInstallPromptEvent | null = null;

  const updateLabel = () => {
    const lang = getLangFn();
    if (isStandalonePwa()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    btn.textContent =
      lang === 'ko'
        ? '📲 아이폰·아이패드 앱으로 설치'
        : '📲 Install Web App (iPhone / iPad)';
  };

  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredPrompt = ev as BeforeInstallPromptEvent;
    updateLabel();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    updateLabel();
  });

  btn.addEventListener('click', async () => {
    const lang = getLangFn();
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        deferredPrompt = null;
        updateLabel();
      }
      return;
    }
    if (isIosLikeDevice()) {
      onToast(
        lang === 'ko'
          ? 'Safari 공유 버튼(□↑) -> "홈 화면에 추가"를 누르면 전체화면 앱으로 실행됩니다!'
          : 'Tap Safari Share (□↑) -> "Add to Home Screen" for fullscreen app mode!'
      );
      return;
    }
    onToast(
      lang === 'ko'
        ? '브라우저 메뉴(⋮ / 공유) -> "앱 설치" 또는 "홈 화면에 추가"를 눌러 설치하세요!'
        : 'Open browser menu -> "Install App" or "Add to Home Screen"!'
    );
  });

  updateLabel();
}
