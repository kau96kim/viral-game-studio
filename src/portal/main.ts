import { getLang, onLangChange, t, toggleLang } from '../core/i18n';
import { MonetizationManager } from '../core/monetization';
import { copyChallengeLink } from '../core/share';
import { getGameStats } from '../core/storage';

const monetization = new MonetizationManager();

const langBtn = document.getElementById('btn-lang') as HTMLButtonElement;
const statsPulseEl = document.getElementById('stats-pulse')!;
const statsPixelEl = document.getElementById('stats-pixel')!;
const copyPulseBtn = document.getElementById('copy-pulse') as HTMLButtonElement;
const copyPixelBtn = document.getElementById('copy-pixel') as HTMLButtonElement;
const hubAdSlot = document.getElementById('hub-ad-slot')!;
const toastEl = document.getElementById('toast')!;

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function renderPortal(): void {
  const lang = getLang();
  langBtn.textContent = lang === 'ko' ? 'EN' : 'KO';

  document.querySelectorAll<HTMLElement>('[data-ko]').forEach((el) => {
    const val = lang === 'ko' ? el.dataset.ko : el.dataset.en;
    if (val !== undefined) el.textContent = val;
  });

  const pulse = getGameStats('pulse-hero');
  statsPulseEl.innerHTML = `
    <span>${t('최고 점수', 'BEST')}: ${pulse.bestScore.toLocaleString('en-US')}</span>
    <span>${t('랭크', 'RANK')}: ${pulse.lastRank}</span>
  `;

  const pixel = getGameStats('pixel-beat-10');
  statsPixelEl.innerHTML = `
    <span>${t('최고 점수', 'BEST')}: ${pixel.bestScore.toLocaleString('en-US')}</span>
    <span>${t('랭크', 'RANK')}: ${pixel.lastRank}</span>
  `;

  monetization.renderMenuBannerSlot(hubAdSlot, lang);
}

langBtn.addEventListener('click', () => {
  toggleLang();
});

copyPulseBtn.addEventListener('click', () => {
  const url = new URL('./pulse-hero/', window.location.href).toString();
  void copyChallengeLink(url, getLang(), showToast);
});

copyPixelBtn.addEventListener('click', () => {
  const url = new URL('./pixel-beat-10/', window.location.href).toString();
  void copyChallengeLink(url, getLang(), showToast);
});

onLangChange(() => renderPortal());
renderPortal();
