let capturedOriginalIconHref: string | null = null;
let faviconRenderSeq = 0;

function stripCountPrefix(title: string): string {
  return title.replace(/^\(\d+\+?\)\s+/, '');
}

function getOrCreateIconLink(): HTMLLinkElement | null {
  if (typeof document === 'undefined') return null;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (capturedOriginalIconHref === null) {
    capturedOriginalIconHref = link.getAttribute('href') || '/favicon.ico';
  }
  return link;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawFallbackBaseIcon(ctx: CanvasRenderingContext2D, size: number) {
  const radius = size * 0.18;
  ctx.fillStyle = '#111113';
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(size - radius, 0);
  ctx.quadraticCurveTo(size, 0, size, radius);
  ctx.lineTo(size, size - radius);
  ctx.quadraticCurveTo(size, size, size - radius, size);
  ctx.lineTo(radius, size);
  ctx.quadraticCurveTo(0, size, 0, size - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FF5500';
  ctx.font = `800 ${Math.round(size * 0.56)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', size * 0.44, size * 0.56);
}

function drawUnreadBadge(ctx: CanvasRenderingContext2D, size: number, label: string) {
  const isWide = label.length >= 3;
  const cx = isWide ? size * 0.64 : size * 0.72;
  const cy = size * 0.28;
  const r = size * 0.27;
  const halfW = isWide ? size * 0.34 : r;

  ctx.save();
  ctx.fillStyle = '#EF4444';
  ctx.strokeStyle = '#111113';
  ctx.lineWidth = Math.max(2, Math.round(size * 0.05));

  ctx.beginPath();
  if (isWide) {
    const left = cx - halfW;
    const right = cx + halfW;
    const top = cy - r;
    const bottom = cy + r;
    ctx.moveTo(left + r, top);
    ctx.lineTo(right - r, top);
    ctx.arc(right - r, cy, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(left + r, bottom);
    ctx.arc(left + r, cy, r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  const fontSize = label.length >= 3 ? Math.round(size * 0.24) : label.length === 2 ? Math.round(size * 0.3) : Math.round(size * 0.34);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 1);
  ctx.restore();
}

export function applyUnreadTabBadge(unreadCount: number): void {
  if (typeof document === 'undefined') return;

  const safeCount = Number.isFinite(unreadCount) && unreadCount > 0 ? Math.floor(unreadCount) : 0;
  const label = safeCount > 99 ? '99+' : String(safeCount);

  // 1. Update document.title without duplicating prefix
  const baseTitle = stripCountPrefix(document.title || 'MOUSE DECK');
  const nextTitle = safeCount > 0 ? `(${label}) ${baseTitle}` : baseTitle;
  if (document.title !== nextTitle) {
    document.title = nextTitle;
  }

  // 2. Update favicon dynamically via offscreen canvas
  const link = getOrCreateIconLink();
  if (!link) return;

  const reqId = ++faviconRenderSeq;
  if (safeCount === 0) {
    const originalHref = capturedOriginalIconHref || '/favicon.ico';
    if (link.getAttribute('href') !== originalHref) {
      link.href = originalHref;
    }
    return;
  }

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const originalHref = capturedOriginalIconHref || '/favicon.ico';

  void (async () => {
    let baseImg = await loadImage(originalHref);
    if (!baseImg && originalHref !== '/favicon.svg') {
      baseImg = await loadImage('/favicon.svg');
    }
    if (!baseImg && originalHref !== '/brand/mouse-deck-symbol.svg') {
      baseImg = await loadImage('/brand/mouse-deck-symbol.svg');
    }
    if (reqId !== faviconRenderSeq) return;

    ctx.clearRect(0, 0, size, size);
    if (baseImg) {
      ctx.drawImage(baseImg, 0, 0, size, size);
    } else {
      drawFallbackBaseIcon(ctx, size);
    }
    drawUnreadBadge(ctx, size, label);

    try {
      link.href = canvas.toDataURL('image/png');
    } catch {
      // Ignore tainted canvas errors if any
    }
  })();
}
