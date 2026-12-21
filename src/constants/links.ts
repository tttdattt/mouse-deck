import type React from 'react';
import { mouseApi } from '../services/mouseApi';

export const DISCORD_INVITE_URL = 'https://discord.com/invite/A6dXuFXMvm';

type MouseApiWithExternalUrl = typeof mouseApi & {
  openExternalUrl?: (url: string) => Promise<void> | void;
};

/**
 * Opens an external URL using the desktop app's native browser handler when running in Tauri,
 * and falls back to normal `<a target="_blank" rel="noopener noreferrer">` navigation on the web.
 */
export function handleExternalLinkClick(
  e: React.MouseEvent<HTMLAnchorElement>,
  url: string
): void {
  const api = mouseApi as MouseApiWithExternalUrl;
  if (typeof api.openExternalUrl === 'function') {
    e.preventDefault();
    void api.openExternalUrl(url);
  }
}
