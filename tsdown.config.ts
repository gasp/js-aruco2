import { defineConfig, type UserConfig } from 'tsdown';

/** A self-contained IIFE bundle for <script> tags and CDNs. */
function browserBundle(name: string, globalName?: string): UserConfig {
  return {
    entry: { [name]: `src/browser/${name}.ts` },
    format: 'iife',
    globalName,
    platform: 'browser',
    target: 'es2020',
    outDir: 'dist/browser',
    outputOptions: { entryFileNames: '[name].js' },
    dts: false,
  };
}

export default defineConfig([
  {
    entry: ['src/index.ts', 'src/cv.ts', 'src/svd.ts', 'src/posit1.ts', 'src/posit2.ts', 'src/dictionaries/*.ts'],
    format: ['esm', 'cjs'],
    platform: 'neutral',
    target: 'es2020',
    dts: true,
    hash: false,
  },
  browserBundle('aruco', 'AR'),
  browserBundle('posit1', 'POS'),
  browserBundle('posit2', 'POS'),
  browserBundle('dictionaries'),
]);
