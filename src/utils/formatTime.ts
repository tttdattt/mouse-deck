export interface FormatRemainingHoursOptions {
  spaced?: boolean;
  prefix?: string;
  lang?: 'ja' | 'en';
}

/**
 * 推定残り駆動時間（時間単位の数値）を表示用文字列へフォーマットする。
 * - 1時間未満（四捨五入後の分 < 60）は分表示（0より大きく0分に丸まる場合は「1分未満」/「1 分未満」/「< 1 min」）
 * - 1時間以上は小数第1位の時間表示
 */
export function formatRemainingHours(
  hours: number,
  options?: FormatRemainingHoursOptions
): string {
  const lang = options?.lang ?? 'ja';
  const spaced = options?.spaced ?? false;
  const clampedHours = Math.max(0, hours);
  const mins = Math.round(clampedHours * 60);

  if (lang === 'en') {
    const prefix = options?.prefix ?? '~';
    if (mins < 60) {
      if (hours > 0 && mins === 0) {
        return '< 1 min';
      }
      return `${prefix}${mins} min`;
    }
    return `${prefix}${clampedHours.toFixed(1)} h`;
  }

  const prefix = options?.prefix ?? '約 ';
  const unitSpace = spaced ? ' ' : '';

  if (mins < 60) {
    if (hours > 0 && mins === 0) {
      return spaced ? '1 分未満' : '1分未満';
    }
    return `${prefix}${mins}${unitSpace}分`;
  }

  return `${prefix}${clampedHours.toFixed(1)}${unitSpace}時間`;
}

export function formatChargeMinutes(totalMinutes: number, lang: 'ja' | 'en' = 'ja'): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (lang === 'en') {
    if (safe < 60) {
      return `~${safe} min`;
    }
    const hours = Math.floor(safe / 60);
    const minutes = safe % 60;
    return `~${hours}h ${minutes}m`;
  }
  if (safe < 60) {
    return `約 ${safe} 分`;
  }
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  return `約 ${hours}時間 ${minutes}分`;
}

export function formatDurationHms(totalSeconds: number, lang: 'ja' | 'en' = 'ja'): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (lang === 'en') {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  return `${hours}時間${minutes}分${seconds}秒`;
}
