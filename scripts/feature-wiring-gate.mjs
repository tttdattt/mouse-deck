#!/usr/bin/env node
/**
 * Lv.3 Anti-Stub / Feature Wiring Gate for MOUSE DECK.
 * Blocks releases whenever UI controls, cloud-sync keys, D1 settings,
 * API routes, CustomEvents, error codes, or email builders are left unwired.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mouseDeckRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(mouseDeckRoot, '..');
const adminRoot = path.join(workspaceRoot, 'データ管理サイト', 'mouse-deck-telemetry-admin');

const errors = [];

function readText(absPath) {
  return fs.readFileSync(absPath, 'utf8');
}

function fail(code, msg) {
  errors.push(`[${code}] ${msg}`);
}

// 1. DeviceSettings bidirectional wiring check (TS -> Rust struct -> update_device_settings)
{
  const commandsRs = readText(path.join(mouseDeckRoot, 'src-tauri', 'src', 'commands.rs'));
  const modelsRs = readText(path.join(mouseDeckRoot, 'src-tauri', 'src', 'models.rs'));
  const accountTicketApiTs = readText(path.join(mouseDeckRoot, 'src', 'services', 'accountTicketApi.ts'));
  const accountTicketsWorker = readText(path.join(mouseDeckRoot, 'worker', 'accountTickets.ts'));

  const updateFnStart = commandsRs.indexOf('pub async fn update_device_settings');
  const updateFnBody = updateFnStart >= 0 ? commandsRs.slice(updateFnStart, updateFnStart + 3200) : '';
  const requiredRustFields = [
    'low_battery_notify',
    'low_battery_threshold',
    'full_battery_notify',
    'tray_resident_mode',
    'taskbar_show_battery',
    'taskbar_show_dpi',
    'taskbar_show_polling',
    'taskbar_click_through',
    'auto_start',
    'auto_start_mode',
    'charge_target_enabled',
    'charge_target_pct',
    'update_notify_enabled',
    'support_desktop_notify',
    'telemetry_opt_in',
    'startup_behavior',
    'collection_gray_offline',
    'collection_hide_offline',
    'collection_gallery_mode',
  ];
  for (const field of requiredRustFields) {
    if (!modelsRs.includes(`pub ${field}:`)) {
      fail('settings-rust-missing', `models.rs DeviceSettings missing field: ${field}`);
    }
    if (!updateFnBody.includes(`guard.${field} =`)) {
      fail('settings-rust-unassigned', `commands.rs::update_device_settings does not assign guard.${field}`);
    }
  }

  // Ensure TS & Worker CLOUD_SAFE_SETTING_KEYS stay aligned (including updateNotify)
  const extractCloudKeys = (src) => {
    const m = src.match(/CLOUD_SAFE_SETTING_KEYS\s*=\s*(?:new Set\()?\[([^\]]+)\]/s);
    if (!m) return new Set();
    return new Set([...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  };
  const tsCloud = extractCloudKeys(accountTicketApiTs);
  const wkCloud = extractCloudKeys(accountTicketsWorker);
  if (!tsCloud.has('updateNotify') || !wkCloud.has('updateNotify')) {
    fail('cloud-key-missing', `CLOUD_SAFE_SETTING_KEYS must include 'updateNotify' in both TS and Worker`);
  }
  for (const k of tsCloud) {
    if (!wkCloud.has(k)) fail('cloud-key-drift', `Key '${k}' in TS CLOUD_SAFE_SETTING_KEYS missing in Worker`);
  }
  for (const k of wkCloud) {
    if (!tsCloud.has(k)) fail('cloud-key-drift', `Key '${k}' in Worker CLOUD_SAFE_SETTING_KEYS missing in TS`);
  }
}

// 2. D1 discord_settings read/write pair check
{
  const mainWorker = readText(path.join(mouseDeckRoot, 'worker', 'index.ts'));
  const discordVerify = readText(path.join(mouseDeckRoot, 'worker', 'discordVerify.ts'));
  const adminWorker = readText(path.join(adminRoot, 'worker', 'index.ts'));
  const combinedConsumers = `${mainWorker}\n${discordVerify}\n${adminWorker}`;
  const requiredKeys = [
    'release_notify_config',
    'discord_verify_config',
    'discord_contact_config',
    'discord_community_panels',
  ];
  for (const key of requiredKeys) {
    const writeRe = new RegExp(`setDiscordSetting\\([^)]*'${key}'`);
    if (!writeRe.test(adminWorker)) {
      fail('d1-setting-no-writer', `Admin worker never writes discord_settings key '${key}'`);
    }
    const readCount = (combinedConsumers.match(new RegExp(`'${key}'`, 'g')) || []).length;
    if (readCount < 2) {
      fail('d1-setting-unused', `discord_settings key '${key}' appears only ${readCount} time(s) (missing consumer)`);
    }
  }
}

// 3. Export presets CustomEvent wiring check
{
  const exportPage = readText(path.join(mouseDeckRoot, 'src', 'components', 'CollectionExportPage.tsx'));
  const apiTs = readText(path.join(mouseDeckRoot, 'src', 'services', 'accountTicketApi.ts'));
  const appTsx = readText(path.join(mouseDeckRoot, 'src', 'App.tsx'));
  if (exportPage.includes('md-export-presets-local-updated') && !appTsx.includes('md-export-presets-local-updated')) {
    fail('event-unheard', `CollectionExportPage emits 'md-export-presets-local-updated' but App.tsx does not listen`);
  }
  if (!apiTs.includes('md-export-presets-local-updated') || !apiTs.includes('md-export-presets-changed')) {
    fail('event-mismatch', `accountTicketApi.ts must dispatch both md-export-presets-changed and md-export-presets-local-updated`);
  }
}

// 4. Ticket error codes & personal notification linkUrl wiring
{
  const accountTicketsWorker = readText(path.join(mouseDeckRoot, 'worker', 'accountTickets.ts'));
  const createTicketModal = readText(path.join(mouseDeckRoot, 'src', 'components', 'CreateTicketModal.tsx'));
  for (const code of ['ticket_blocked', 'daily_limit']) {
    if (!accountTicketsWorker.includes(`'${code}'`)) {
      fail('error-code-worker', `Worker accountTickets.ts missing error code '${code}'`);
    }
    if (!createTicketModal.includes(code)) {
      fail('error-code-ui', `CreateTicketModal.tsx does not handle error code '${code}'`);
    }
  }
  if (!/SELECT[\s\S]{0,160}link_url[\s\S]{0,80}FROM personal_notifications/i.test(accountTicketsWorker)) {
    fail('personal-notif-link-url', `GET /api/notifications/personal SELECT does not include link_url`);
  }
}

// 5. Email builder usage check (no dead build*Email functions)
{
  const mailerTs = readText(path.join(mouseDeckRoot, 'worker', 'mailer.ts'));
  const allWorkerCode = [
    mailerTs,
    readText(path.join(mouseDeckRoot, 'worker', 'accountTickets.ts')),
    readText(path.join(mouseDeckRoot, 'worker', 'discordVerify.ts')),
    readText(path.join(mouseDeckRoot, 'worker', 'index.ts')),
  ].join('\n');
  const builders = [...mailerTs.matchAll(/export function (build[A-Za-z0-9]+Email)\b/g)].map((m) => m[1]);
  for (const name of builders) {
    const refs = (allWorkerCode.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    if (refs < 2) {
      fail('unused-email-builder', `mailer.ts exports '${name}' but it is never called`);
    }
  }
}

// 6. Admin frontend /api/* endpoint existence check in Admin Worker
{
  const adminApp = readText(path.join(adminRoot, 'src', 'App.tsx'));
  const adminWorker = [
    readText(path.join(adminRoot, 'worker', 'index.ts')),
    readText(path.join(adminRoot, 'worker', 'ticketsAdmin.ts')),
  ].join('\n');
  const apiPaths = [...new Set([...adminApp.matchAll(/['"`](\/api\/[a-z0-9/-]+)/gi)].map((m) => m[1].replace(/\/$/, '')))];
  for (const apiPath of apiPaths) {
    if (!adminWorker.includes(apiPath)) {
      fail('admin-api-missing', `Admin App.tsx calls '${apiPath}' but Admin Worker does not implement it`);
    }
  }
}

// 7. Remote dongle overrides consumer check in Rust
{
  const collectionRs = readText(path.join(mouseDeckRoot, 'src-tauri', 'src', 'collection.rs'));
  const libRs = readText(path.join(mouseDeckRoot, 'src-tauri', 'src', 'lib.rs'));
  if (!collectionRs.includes('/api/device-id-overrides') || !libRs.includes('refresh_remote_dongle_overrides_from_server')) {
    fail('remote-overrides-unwired', `Rust app must fetch and apply /api/device-id-overrides`);
  }
}

// 8. Hover menu delay constant & wiring check (MenuShowDelay = 400ms)
{
  const timingPath = path.join(mouseDeckRoot, 'src', 'constants', 'menuTiming.ts');
  if (!fs.existsSync(timingPath)) {
    fail('menu-timing-missing', `Missing src/constants/menuTiming.ts`);
  } else {
    const timingSrc = readText(timingPath);
    if (!timingSrc.includes('MENU_SHOW_DELAY_MS') || !timingSrc.includes('MENU_HIDE_DELAY_MS')) {
      fail('menu-timing-export', `menuTiming.ts must export MENU_SHOW_DELAY_MS and MENU_HIDE_DELAY_MS`);
    }
  }
  for (const rel of [
    'WebSiteHeader.tsx',
    'AccountMenuButton.tsx',
    'Header.tsx',
    'ConnectionGate.tsx',
    'WebComparePage.tsx',
  ]) {
    const src = readText(path.join(mouseDeckRoot, 'src', 'components', rel));
    if (!src.includes('menuTiming')) {
      fail('menu-timing-unused', `src/components/${rel} must import shared menuTiming constants`);
    }
  }
}

// 9. Global Japanese phrase line-break protection (auto-phrase) in both apps
{
  for (const [label, cssPath] of [
    ['mouse-deck', path.join(mouseDeckRoot, 'src', 'index.css')],
    ['admin', path.join(adminRoot, 'src', 'index.css')],
  ]) {
    const css = readText(cssPath);
    if (!css.includes('auto-phrase')) {
      fail('css-auto-phrase-missing', `${label} src/index.css must include word-break: auto-phrase`);
    }
  }
}

// 10. Discord Interactions Endpoint sync & no fake release toggles / removed FAQ buttons
{
  const adminWorker = readText(path.join(adminRoot, 'worker', 'index.ts'));
  const adminView = readText(path.join(adminRoot, 'src', 'components', 'AnnouncementsDiscordView.tsx'));
  if (!adminWorker.includes('/api/discord/sync-interactions-url') || !adminWorker.includes('interactionsEndpointOk')) {
    fail('discord-endpoint-sync-missing', `Admin worker must expose /api/discord/sync-interactions-url and interactionsEndpointOk`);
  }
  if (/releaseDraft\.channels\.(app|web)\b/.test(adminView)) {
    fail('admin-fake-release-toggle', `AnnouncementsDiscordView.tsx must not contain unwired releaseDraft.channels.app/web toggles`);
  }
  if (adminWorker.includes('md_help_account') || adminWorker.includes('md_help_connection') || adminWorker.includes('md_help_battery')) {
    fail('admin-unrequested-faq-btn', `Admin worker must not post unrequested FAQ buttons (md_help_*)`);
  }
}

// 11. AI Studio [AUX] reverse-sync & static @tauri-apps import guard
{
  const syncGateRes = spawnSync(
    process.execPath,
    [path.join(__dirname, 'sync-aistudio-aux.mjs'), '--gate'],
    { cwd: mouseDeckRoot, encoding: 'utf8' }
  );
  if (syncGateRes.status !== 0) {
    const detail = [syncGateRes.stdout, syncGateRes.stderr].filter(Boolean).join('\n').trim();
    fail('aistudio-aux-sync-gate', detail || 'sync-aistudio-aux.mjs --gate failed');
  }
}

if (errors.length > 0) {
  console.error(`❌ [feature-wiring-gate] ${errors.length} wiring defect(s) detected:`);
  for (const e of errors) console.error(`   - ${e}`);
  process.exit(1);
}

console.log('✅ [feature-wiring-gate] All settings, D1 configs, events, error codes, mail builders, Admin APIs, remote overrides, menu timing, CSS wrapping, and Discord panel rules are wired.');
