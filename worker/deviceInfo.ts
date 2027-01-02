export type ClientDeviceType = 'PC' | 'Mobile' | 'Tablet';

export interface ClientDeviceInfo {
  browser: string;
  os: string;
  deviceType: ClientDeviceType;
  platform: 'app' | 'web';
  label: string;
}

function cleanVersion(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/_/g, '.')
    .split('.')
    .slice(0, 2)
    .join('.');
}

function parseBrowserFromHeaders(ua: string, chUa: string): string {
  if (chUa.includes('Brave') || /Brave/i.test(ua)) return 'Brave';
  if (chUa.includes('Microsoft Edge') || /Edg(?:A|iOS)?\//i.test(ua)) return 'Edge';
  if (chUa.includes('Opera') || /OPR\/|Opera/i.test(ua)) return 'Opera';
  if (chUa.includes('Vivaldi') || /Vivaldi/i.test(ua)) return 'Vivaldi';
  if (/Firefox\/|FxiOS\//i.test(ua)) return 'Firefox';
  if (chUa.includes('Google Chrome') || /Chrome\/|CriOS\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Other';
}

export function inferDeviceTypeFromOs(os: string | null | undefined): ClientDeviceType {
  const lower = (os ?? '').toLowerCase();
  if (lower.includes('ipados')) return 'Tablet';
  if (lower.includes('ios') || lower.includes('iphone') || lower.includes('ipod')) return 'Mobile';
  if (lower.includes('android')) return lower.includes('tablet') ? 'Tablet' : 'Mobile';
  return 'PC';
}

export function parseClientDeviceInfo(request: Request): ClientDeviceInfo {
  const xClient = (request.headers.get('X-MD-Client') ?? '').trim().toLowerCase();
  const origin = request.headers.get('Origin') ?? '';
  const ua = request.headers.get('User-Agent') ?? '';
  const chUa = request.headers.get('Sec-CH-UA') ?? '';
  const chPlatVer = (request.headers.get('Sec-CH-UA-Platform-Version') ?? '').replace(/^"|"$/g, '').trim();

  if (
    xClient === 'app' ||
    origin.includes('tauri.localhost') ||
    origin.startsWith('tauri://') ||
    ua.includes('Tauri')
  ) {
    return {
      browser: 'MOUSE DECK アプリ',
      os: 'Windows',
      deviceType: 'PC',
      platform: 'app',
      label: 'MOUSE DECK アプリ (Windows)',
    };
  }

  const browser = parseBrowserFromHeaders(ua, chUa);

  let os = 'Other';
  let deviceType: ClientDeviceType = 'PC';

  // IMPORTANT: Check iPhone / iPad / iPod BEFORE "Mac OS X" because iOS UAs contain "like Mac OS X".
  const ipadMatch = ua.match(/iPad.*?(?:OS|CPU OS)\s+([\d_]+)/i);
  const iphoneMatch = ua.match(/(?:iPhone|iPod).*?OS\s+([\d_]+)/i);
  if (ipadMatch || /\biPad\b/i.test(ua)) {
    const ver = cleanVersion(ipadMatch?.[1]);
    os = ver ? `iPadOS ${ver}` : 'iPadOS';
    deviceType = 'Tablet';
  } else if (iphoneMatch || /\b(?:iPhone|iPod)\b/i.test(ua)) {
    const ver = cleanVersion(iphoneMatch?.[1]);
    os = ver ? `iOS ${ver}` : 'iOS';
    deviceType = 'Mobile';
  } else if (/Android/i.test(ua)) {
    const verMatch = ua.match(/Android\s+([\d.]+)/i);
    const ver = cleanVersion(verMatch?.[1]);
    os = ver ? `Android ${ver}` : 'Android';
    deviceType = /Mobile/i.test(ua) ? 'Mobile' : 'Tablet';
  } else if (/Windows NT/i.test(ua)) {
    deviceType = 'PC';
    if (/Windows NT 10\.0/i.test(ua)) {
      const major = Number(chPlatVer.split('.')[0] || '');
      if (Number.isFinite(major) && major >= 13) os = 'Windows 11';
      else if (Number.isFinite(major) && major > 0 && major < 13) os = 'Windows 10';
      else os = 'Windows 10/11';
    } else if (/Windows NT 6\.3/i.test(ua)) {
      os = 'Windows 8.1';
    } else if (/Windows NT 6\.1/i.test(ua)) {
      os = 'Windows 7';
    } else {
      os = 'Windows';
    }
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    const verMatch = ua.match(/Mac OS X\s+([\d_]+)/i);
    const ver = cleanVersion(verMatch?.[1]);
    os = ver ? `macOS ${ver}` : 'macOS';
    deviceType = 'PC';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
    deviceType = 'PC';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    deviceType = 'PC';
  }

  const label = os !== 'Other' ? `${browser} (${os})` : browser;
  return { browser, os, deviceType, platform: 'web', label };
}
