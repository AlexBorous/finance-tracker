import { defineConfig } from 'vite';
import vinext from 'vinext';
import { cloudflare } from '@cloudflare/vite-plugin';
import path from 'node:path';

// Keep the Node CLI/local Next.js workflows while swapping only platform storage.
export default defineConfig({
  resolve: {alias: ['db','config-store'].flatMap(name => [
    {find: `@/lib/${name}`, replacement: path.resolve('worker', `${name}.ts`)},
    {find: path.resolve('lib', `${name}.ts`), replacement: path.resolve('worker', `${name}.ts`)},
    {find: path.resolve('lib', name), replacement: path.resolve('worker', `${name}.ts`)},
  ])},
  plugins: [
    {
      name: 'finance-cloud-storage', enforce: 'pre',
      resolveId(source, importer) {
        const name = source === '@/lib/db' || (source === './db' && importer?.includes('/lib/')) ? 'db'
          : source === '@/lib/config-store' || (source === './config-store' && importer?.includes('/lib/')) ? 'config-store' : null;
        if (name) return path.resolve('worker', `${name}.ts`);
      },
    },
    vinext(),
    cloudflare({ viteEnvironment: {name: 'rsc', childEnvironments: ['ssr']} }),
  ],
});
