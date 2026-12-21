import type { Lang } from './i18n';

export interface ShareCardOptions {
  gameId: string;
  title: string;
  subtitle: string;
  theme: 'cyber' | 'pixel';
  accentColor: string;
  secondaryColor: string;
  score: number;
  rank: string;
  stats: Array<{ label: string; value: string }>;
  challengeUrl: string;
  lang: Lang;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderShareCardPng(opts: ShareCardOptions): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D unavailable');
  }

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (opts.theme === 'cyber') {
    bg.addColorStop(0, '#070918');
    bg.addColorStop(0.55, '#120b2e');
    bg.addColorStop(1, '#061527');
  } else {
    bg.addColorStop(0, '#18142b');
    bg.addColorStop(0.55, '#241b3d');
    bg.addColorStop(1, '#122238');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle geometric grid
  ctx.save();
  ctx.strokeStyle = opts.theme === 'cyber' ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = opts.theme === 'cyber' ? 2 : 3;
  const step = opts.theme === 'cyber' ? 72 : 54;
  for (let x = 0; x <= W; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();

  // Accent glow orb
  const glow = ctx.createRadialGradient(W * 0.5, 420, 40, W * 0.5, 420, 460);
  glow.addColorStop(0, `${opts.accentColor}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  drawRoundedRect(ctx, 52, 52, W - 104, H - 104, opts.theme === 'pixel' ? 14 : 36);
  ctx.fillStyle = 'rgba(10, 14, 30, 0.72)';
  ctx.fill();
  ctx.lineWidth = opts.theme === 'pixel' ? 6 : 4;
  ctx.strokeStyle = opts.accentColor;
  ctx.stroke();

  // Header badge
  drawRoundedRect(ctx, 320, 108, W - 640, 56, 28);
  ctx.fillStyle = opts.accentColor;
  ctx.fill();
  ctx.fillStyle = '#070914';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    opts.lang === 'ko' ? '공식 기록 인증 카드' : 'OFFICIAL SCORE CARD',
    W / 2,
    136
  );

  // Title & subtitle
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 66px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.title, W / 2, 238);

  ctx.fillStyle = opts.secondaryColor;
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.subtitle, W / 2, 294);

  // Rank Circle / Badge
  drawRoundedRect(ctx, W / 2 - 140, 348, 280, 118, opts.theme === 'pixel' ? 12 : 28);
  const rankGrad = ctx.createLinearGradient(W / 2 - 140, 348, W / 2 + 140, 466);
  rankGrad.addColorStop(0, opts.accentColor);
  rankGrad.addColorStop(1, opts.secondaryColor);
  ctx.fillStyle = rankGrad;
  ctx.fill();
  ctx.fillStyle = '#070914';
  ctx.font = '900 64px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.rank, W / 2, 408);

  // Score hero
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '800 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.lang === 'ko' ? 'FINAL SCORE' : 'FINAL SCORE', W / 2, 535);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 120px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.score.toLocaleString('en-US'), W / 2, 642);

  // Stats grid (up to 4 items)
  const cardW = 420;
  const cardH = 152;
  const gap = 36;
  const startX = (W - (cardW * 2 + gap)) / 2;
  const startY = 760;

  const statsToShow = opts.stats.slice(0, 4);
  for (let i = 0; i < statsToShow.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = startX + col * (cardW + gap);
    const y = startY + row * (cardH + gap);

    drawRoundedRect(ctx, x, y, cardW, cardH, opts.theme === 'pixel' ? 10 : 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(statsToShow[i].label, x + cardW / 2, y + 48);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.fillText(statsToShow[i].value, x + cardW / 2, y + 104);
  }

  // Call to action banner
  drawRoundedRect(ctx, 102, 1126, W - 204, 112, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  ctx.fillStyle = opts.accentColor;
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    opts.lang === 'ko'
      ? `이 점수 깰 수 있겠어? 도전장 받기!`
      : `THINK YOU CAN BEAT ${opts.score.toLocaleString('en-US')}?`,
    W / 2,
    1168
  );

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  const displayUrl = opts.challengeUrl.replace(/^https?:\/\//, '').slice(0, 62);
  ctx.fillText(displayUrl, W / 2, 1212);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode share card'));
    }, 'image/png');
  });
}

export async function copyChallengeLink(
  url: string,
  lang: Lang,
  onToast: (msg: string) => void
): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    onToast(lang === 'ko' ? '도전장 링크가 복사되었습니다!' : 'Challenge link copied!');
  } catch {
    onToast(lang === 'ko' ? '링크 복사에 실패했습니다.' : 'Could not copy link.');
  }
}

export async function shareOrDownloadCard(
  opts: ShareCardOptions,
  onToast: (msg: string) => void
): Promise<void> {
  try {
    const blob = await renderShareCardPng(opts);
    const file = new File([blob], `${opts.gameId}-score-${opts.score}.png`, { type: 'image/png' });
    const text =
      opts.lang === 'ko'
        ? `[${opts.title}] ${opts.score.toLocaleString('en-US')}점 (${opts.rank}) 달성! 내 기록 깰 수 있어?`
        : `[${opts.title}] Scored ${opts.score.toLocaleString('en-US')} (${opts.rank})! Can you beat me?`;

    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };

    if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
      await nav.share({
        title: opts.title,
        text,
        url: opts.challengeUrl,
        files: [file]
      });
      onToast(opts.lang === 'ko' ? '공유 완료!' : 'Shared!');
      return;
    }

    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${opts.gameId}-score-${opts.score}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    await copyChallengeLink(opts.challengeUrl, opts.lang, onToast);
    onToast(
      opts.lang === 'ko'
        ? '기록 카드 이미지 저장 + 도전장 링크 복사 완료!'
        : 'Score card saved & challenge link copied!'
    );
  } catch {
    await copyChallengeLink(opts.challengeUrl, opts.lang, onToast);
  }
}
