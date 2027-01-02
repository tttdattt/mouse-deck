import * as mouseApiModule from '../services/mouseApi';
import { DeviceSettings, MouseTelemetry } from '../types/mouse';

export interface HidDiagnosticEntry {
  vid: string;
  pid: string;
  usagePage: string;
  usage: string;
  interfaceNumber: number;
  busType: string;
  productString?: string | null;
  manufacturerString?: string | null;
  matchedSpecId?: string | null;
  supportLevel?: string | null;
  connectionMode?: string | null;
}

export interface HidDiagnosticSnapshot {
  schemaVersion: number;
  os: string;
  arch: string;
  totalHidInterfaces: number;
  mouseInterfaceCount: number;
  entries: HidDiagnosticEntry[];
}

const APP_VERSION =
  typeof mouseApiModule.APP_VERSION === 'string' ? mouseApiModule.APP_VERSION : 'v1.20.1';

const defaultFetchHidSnapshot = async (): Promise<HidDiagnosticSnapshot | null> => {
  const fn = (
    mouseApiModule as {
      getHidDiagnosticSnapshot?: () => Promise<HidDiagnosticSnapshot | null>;
    }
  ).getHidDiagnosticSnapshot;
  return typeof fn === 'function' ? await fn() : null;
};

const ANONYMOUS_USER_ID_STORAGE_KEY = 'mouse_deck_anonymous_user_id_v1';
export const DIAGNOSTICS_MAX_LENGTH = 8000;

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

export function formatHidDiagnosticEntry(entry: HidDiagnosticEntry): string {
  const names = [entry.manufacturerString?.trim(), entry.productString?.trim()]
    .filter((v): v is string => Boolean(v))
    .join(' / ');
  const nameSegment = names ? ` | ${names}` : '';

  let specSegment = 'spec:unmatched';
  if (entry.matchedSpecId) {
    const details = [entry.supportLevel, entry.connectionMode].filter(Boolean).join(', ');
    specSegment = details
      ? `spec:${entry.matchedSpecId} (${details})`
      : `spec:${entry.matchedSpecId}`;
  } else if (entry.connectionMode) {
    specSegment = `spec:unmatched (${entry.connectionMode})`;
  }

  return `- ${entry.vid}:${entry.pid} | UP:${entry.usagePage} U:${entry.usage} IF:${entry.interfaceNumber} | ${entry.busType}${nameSegment} | ${specSegment}`;
}

export function formatHidDiagnosticSnapshot(
  snapshot?: HidDiagnosticSnapshot | null,
  maxLength?: number
): string {
  if (!snapshot) {
    return '';
  }

  const header = `HID Snapshot (v${snapshot.schemaVersion}, ${snapshot.os}/${snapshot.arch}, mouse_if: ${snapshot.mouseInterfaceCount}/${snapshot.totalHidInterfaces}):`;
  const entries = Array.isArray(snapshot.entries) ? snapshot.entries : [];

  if (entries.length === 0) {
    const emptyText = `${header}\n- (no mouse-relevant HID interfaces detected)`;
    return typeof maxLength === 'number' && maxLength > 0 && emptyText.length > maxLength
      ? emptyText.slice(0, maxLength)
      : emptyText;
  }

  const lines: string[] = [header];
  let currentLength = header.length;

  for (let i = 0; i < entries.length; i++) {
    const line = formatHidDiagnosticEntry(entries[i]);
    const remainingAfter = entries.length - i - 1;
    const truncationReserve =
      remainingAfter > 0 ? `\n- ... (+${remainingAfter + 1} more interfaces truncated)`.length : 0;

    if (
      typeof maxLength === 'number' &&
      maxLength > 0 &&
      currentLength + 1 + line.length + (remainingAfter > 0 ? truncationReserve : 0) > maxLength
    ) {
      const skipped = entries.length - i;
      const notice = `- ... (+${skipped} more interfaces truncated)`;
      if (currentLength + 1 + notice.length <= maxLength) {
        lines.push(notice);
      }
      break;
    }

    lines.push(line);
    currentLength += 1 + line.length;
  }

  const output = lines.join('\n');
  if (typeof maxLength === 'number' && maxLength > 0 && output.length > maxLength) {
    return output.slice(0, maxLength);
  }
  return output;
}

export function buildAppDiagnostics(
  telemetry: MouseTelemetry,
  settings?: DeviceSettings,
  hidSnapshot?: HidDiagnosticSnapshot | null
): string {
  const userId = resolveAnonymousUserId(settings);
  const deviceName = telemetry.deviceName?.trim() || 'Unknown';
  const kind = telemetry.deviceKind ?? 'unknown';
  const mode = telemetry.connectionMode || 'Unknown';
  const baseLine = `MOUSE DECK Diagnostics | App: ${APP_VERSION} | User ID: ${userId} | Device: ${deviceName} | Kind: ${kind} | Mode: ${mode} | VID: ${formatHexId(telemetry.vid)} | PID: ${formatHexId(telemetry.pid)}`;

  if (!hidSnapshot) {
    return baseLine;
  }

  const remainingBudget = Math.max(0, DIAGNOSTICS_MAX_LENGTH - baseLine.length - 1);
  if (remainingBudget === 0) {
    return baseLine;
  }

  const formattedSnapshot = formatHidDiagnosticSnapshot(hidSnapshot, remainingBudget);
  return formattedSnapshot ? `${baseLine}\n${formattedSnapshot}` : baseLine;
}

export async function buildAppDiagnosticsWithHidSnapshot(
  telemetry: MouseTelemetry,
  settings?: DeviceSettings,
  fetchSnapshot: () => Promise<HidDiagnosticSnapshot | null> = defaultFetchHidSnapshot
): Promise<string> {
  let snapshot: HidDiagnosticSnapshot | null = null;
  try {
    snapshot = await fetchSnapshot();
  } catch {
    snapshot = null;
  }
  return buildAppDiagnostics(telemetry, settings, snapshot);
}
