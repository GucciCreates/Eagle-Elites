import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { openingMarkup } from './seal.ts';
import { WEBSITE } from './src/paths.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const website = here('../');

/** What the website's pages need changed to live inside an app. */
function websitePages(): Plugin {
  return {
    name: 'website-pages',
    enforce: 'pre',
    transformIndexHtml: (html) => html.replace('<!--opening-->', openingMarkup()),
    // Links in emails must open the website: inside the app "this address" is the phone itself.
    transform: (code, id) => (/\/(app|components)\/auth\//.test(id) && code.includes('window.location.origin') ? code.replaceAll('window.location.origin', JSON.stringify(WEBSITE)) : null),
    // Takes along only the pictures the pages use, not the website's whole public folder.
    generateBundle(_, bundle) {
      const code = Object.values(bundle).map((file) => (file.type === 'chunk' ? file.code : String(file.source))).join('\n');
      for (const path of new Set(code.match(/\/(?:brand|icons|institutions)\/[\w./-]+\.(?:png|jpe?g|svg|webp)/g))) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: readFileSync(`${website}public${path}`) });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  // The same public address and key as the website, from .env.local. Nothing secret goes into the app.
  const env = loadEnv(mode, website, 'NEXT_PUBLIC_SUPABASE_');
  const pick = (name: string) => {
    if (!env[name]) throw new Error(`${name} is missing. Add it to .env.local in the website's folder.`);
    return JSON.stringify(env[name]);
  };
  return {
    publicDir: false,
    plugins: [websitePages(), tailwindcss()],
    resolve: {
      alias: [
        { find: '@/lib/supabase/client', replacement: here('src/client.ts') },
        { find: '@/lib/student/saved-rides', replacement: here('src/saved-rides.ts') },
        { find: '@/lib/student/phone-alerts', replacement: here('src/phone-alerts.ts') },
        { find: '@/components/auth/google-auth-option', replacement: here('src/login-options.tsx') },
        // Driver and office logins stay on the website.
        { find: '@/components/auth/role-links', replacement: here('src/nothing.ts') },
        { find: /^next\/(navigation|link)$/, replacement: here('src/next.tsx') },
        { find: /^@\//, replacement: website },
      ],
    },
    define: {
      'process.env.NEXT_PUBLIC_SUPABASE_URL': pick('NEXT_PUBLIC_SUPABASE_URL'),
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': pick('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      'process.env.NEXT_PUBLIC_SITE_URL': JSON.stringify(WEBSITE),
      // Alerts need the Firebase file (docs/phone-apps.md). The browser tests turn them on without it.
      'process.env.ALERTS': JSON.stringify(process.env.ALERTS ?? (existsSync(here('android/app/google-services.json')) ? 'on' : 'off')),
      'process.env.NODE_ENV': '"production"',
      'process.env': '{}',
    },
    build: { outDir: 'www', emptyOutDir: true, target: ['es2022', 'safari16', 'chrome111'], chunkSizeWarningLimit: 1200,
      // Every website page says "use client", which means nothing in here.
      rolldownOptions: { onLog: (level, log, show) => { if (log.code !== 'MODULE_LEVEL_DIRECTIVE') show(level, log); } },
    },
  };
});
