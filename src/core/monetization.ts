import { getLang, type Lang } from './i18n';

interface ExternalSdkWindow extends Window {
  PokiSDK?: {
    commercialBreak?: () => Promise<void>;
    rewardedBreak?: () => Promise<boolean>;
    gameplayStart?: () => void;
    gameplayStop?: () => void;
  };
  CrazyGames?: {
    SDK?: {
      ad?: {
        requestAd?: (type: 'midgame' | 'rewarded', callbacks?: { adFinished?: () => void; adError?: () => void }) => void;
      };
      game?: {
        gameplayStart?: () => void;
        gameplayStop?: () => void;
      };
    };
  };
}

export class MonetizationManager {
  private rewardUsedThisRun = false;
  private runsCompleted = 0;
  private lastInterstitialAt = 0;

  resetRun(): void {
    this.rewardUsedThisRun = false;
  }

  canUseRewardedBoost(): boolean {
    return !this.rewardUsedThisRun;
  }

  signalGameplayStart(): void {
    const w = window as ExternalSdkWindow;
    try {
      w.PokiSDK?.gameplayStart?.();
      w.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // Safe no-op
    }
  }

  signalGameplayStop(): void {
    const w = window as ExternalSdkWindow;
    try {
      w.PokiSDK?.gameplayStop?.();
      w.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // Safe no-op
    }
  }

  async showRewardedBoost(labelKo: string, labelEn: string): Promise<boolean> {
    if (this.rewardUsedThisRun) return false;
    const w = window as ExternalSdkWindow;

    if (w.PokiSDK?.rewardedBreak) {
      try {
        const ok = await w.PokiSDK.rewardedBreak();
        if (ok) this.rewardUsedThisRun = true;
        return Boolean(ok);
      } catch {
        return false;
      }
    }

    if (w.CrazyGames?.SDK?.ad?.requestAd) {
      const ok = await new Promise<boolean>((resolve) => {
        w.CrazyGames?.SDK?.ad?.requestAd?.('rewarded', {
          adFinished: () => resolve(true),
          adError: () => resolve(false)
        });
      });
      if (ok) this.rewardUsedThisRun = true;
      return ok;
    }

    // Built-in safe local/static preview modal (2.0s non-intrusive boost preview)
    const ok = await this.openPreviewBoostModal(getLang(), labelKo, labelEn);
    if (ok) this.rewardUsedThisRun = true;
    return ok;
  }

  async maybeShowInterstitial(): Promise<void> {
    this.runsCompleted += 1;
    const now = Date.now();
    if (this.runsCompleted < 2 || now - this.lastInterstitialAt < 90_000) {
      return;
    }
    const w = window as ExternalSdkWindow;
    if (w.PokiSDK?.commercialBreak) {
      this.lastInterstitialAt = now;
      try {
        await w.PokiSDK.commercialBreak();
      } catch {
        // Ignore ad blocker / SDK error
      }
    } else if (w.CrazyGames?.SDK?.ad?.requestAd) {
      this.lastInterstitialAt = now;
      await new Promise<void>((resolve) => {
        w.CrazyGames?.SDK?.ad?.requestAd?.('midgame', {
          adFinished: () => resolve(),
          adError: () => resolve()
        });
      });
    }
  }

  renderMenuBannerSlot(container: HTMLElement, lang: Lang): void {
    container.innerHTML = '';
    const slot = document.createElement('div');
    slot.dataset.adSlot = 'menu-banner';
    slot.style.cssText =
      'width:min(100%,320px);height:50px;margin:10px auto 0;border-radius:10px;border:1px dashed rgba(255,255,255,0.2);background:rgba(255,255,255,0.04);display:flex;align-items:center;justify-content:center;font-size:11px;letter-spacing:0.06em;color:rgba(255,255,255,0.5);user-select:none;';
    slot.textContent =
      lang === 'ko'
        ? 'AD SLOT (320x50 · 메뉴/결과 화면 전용)'
        : 'AD SLOT (320x50 · MENU & RESULT ONLY)';
    container.appendChild(slot);
  }

  private openPreviewBoostModal(lang: Lang, labelKo: string, labelEn: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:9999;background:rgba(5,7,18,0.88);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;';

      const card = document.createElement('div');
      card.style.cssText =
        'width:min(100%,360px);border-radius:18px;background:#10162b;border:2px solid #00f5d4;padding:22px;text-align:center;color:#fff;font-family:system-ui,-apple-system,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,0.65);';

      const tag = document.createElement('div');
      tag.style.cssText =
        'font-size:11px;font-weight:800;letter-spacing:0.12em;color:#00f5d4;margin-bottom:8px;';
      tag.textContent = lang === 'ko' ? 'REWARDED BOOST PREVIEW' : 'REWARDED BOOST PREVIEW';

      const title = document.createElement('div');
      title.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:14px;';
      title.textContent = lang === 'ko' ? labelKo : labelEn;

      const barTrack = document.createElement('div');
      barTrack.style.cssText =
        'width:100%;height:10px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;margin-bottom:14px;';
      const barFill = document.createElement('div');
      barFill.style.cssText =
        'width:0%;height:100%;background:linear-gradient(90deg,#00f5d4,#ff2e93);transition:width 0.1s linear;';
      barTrack.appendChild(barFill);

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.style.cssText =
        'background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#cbd5e1;padding:8px 16px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;';
      cancelBtn.textContent = lang === 'ko' ? '취소' : 'Cancel';

      card.appendChild(tag);
      card.appendChild(title);
      card.appendChild(barTrack);
      card.appendChild(cancelBtn);
      overlay.appendChild(card);
      document.body.appendChild(overlay);

      let done = false;
      const start = performance.now();
      const durationMs = 1800;
      const timer = window.setInterval(() => {
        if (done) return;
        const pct = Math.min(100, ((performance.now() - start) / durationMs) * 100);
        barFill.style.width = `${pct.toFixed(1)}%`;
        if (pct >= 100) {
          done = true;
          window.clearInterval(timer);
          overlay.remove();
          resolve(true);
        }
      }, 45);

      cancelBtn.addEventListener('click', () => {
        if (done) return;
        done = true;
        window.clearInterval(timer);
        overlay.remove();
        resolve(false);
      });
    });
  }
}
