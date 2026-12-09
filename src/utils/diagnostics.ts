import { APP_VERSION } from '../services/mouseApi';
import { DeviceSettings, MouseTelemetry } from '../types/mouse';

const ANONYMOUS_USER_ID_STORAGE_KEY = 'mouse_deck_anonymous_user_id_v1';

export function formatHexId(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 'N/A';
  }
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

function generateAnonymousUserId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall back below
  }
  const part = () => Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0');
  return `${part()}-${part().slice(0, 4)}-4${part().slice(1, 4)}-a${part().slice(1, 4)}-${part()}${part().slice(0, 4)}`;
}

export function resolveAnonymousUserId(settings?: DeviceSettings): string {
  const fromSettings = settings?.anonId?.trim();
  if (fromSettings) {
    return fromSettings;
  }

  if (typeof window === 'undefined') {
    return 'N/A';
  }

  try {
    const stored = window.localStorage.getItem(ANONYMOUS_USER_ID_STORAGE_KEY)?.trim();
    if (stored) {
      return stored;
    }
    const created = generateAnonymousUserId();
    window.localStorage.setItem(ANONYMOUS_USER_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'N/A';
  }
}

export function buildAppDiagnostics(
  telemetry: MouseTelemetry,
  settings?: DeviceSettings
): string {
  const userId = resolveAnonymousUserId(settings);
  const deviceName = telemetry.deviceName?.trim() || 'Unknown';
  const kind = telemetry.deviceKind ?? 'unknown';
  const mode = telemetry.connectionMode || 'Unknown';
  return `MOUSE DECK Diagnostics | App: ${APP_VERSION} | User ID: ${userId} | Device: ${deviceName} | Kind: ${kind} | Mode: ${mode} | VID: ${formatHexId(telemetry.vid)} | PID: ${formatHexId(telemetry.pid)}`;
}
