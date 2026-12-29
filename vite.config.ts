import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {execSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const configDir = import.meta.dirname;

function resolveAppVersion(): string {
  // 1. Primary source of truth: src-tauri/tauri.conf.json (kept in lockstep with Cargo.toml & Git release tags)
  try {
    const confPath = path.resolve(configDir, 'src-tauri/tauri.conf.json');
    const conf = JSON.parse(fs.readFileSync(confPath, 'utf-8')) as {version?: string};
    if (conf.version) {
      return conf.version.startsWith('v') ? conf.version : `v${conf.version}`;
    }
  } catch {
    // ignore
  }
  // 2. Fallback to latest Git tag
  try {
    const tag = execSync('git describe --tags --abbrev=0', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    if (/^v?\d+\.\d+\.\d+/.test(tag)) {
      return tag.startsWith('v') ? tag : `v${tag}`;
    }
  } catch {
    // ignore
  }
  return 'v1.15.2';
}

export default defineConfig(() => {
  const appVersion = resolveAppVersion();
  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-three',
                test: /node_modules[\\/]three[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-motion',
                test: /node_modules[\\/](motion|framer-motion)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-lucide',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 15,
              },
              {
                name: 'app-i18n',
                test: /src[\\/]i18n[\\/]/,
                priority: 12,
              },
              {
                name: 'app-finder',
                test: /src[\\/](components[\\/](MouseFinderPage|FinderGuideDiagrams)|utils[\\/]mouseFinderEngine)/,
                priority: 11,
              },
              {
                name: 'app-devices',
                test: /src[\\/](components[\\/](WebDevicesPage|HardwareSpecsView))/,
                priority: 10,
              },
              {
                name: 'app-compare',
                test: /src[\\/]components[\\/]WebComparePage/,
                priority: 10,
              },
              {
                name: 'app-export',
                test: /src[\\/](components[\\/]CollectionExportPage|utils[\\/]collectionExportRenderer)/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(configDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
