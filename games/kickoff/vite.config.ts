import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { avatarFiles, preloadMain, serviceWorker } from '@joanagame/shared/vite';

// The sounds that are really in public/audio/sfx, for the game to ask for only those (src/audio/audio.ts). A copy of
// the game from its open repository has only some of them (MISSING_ASSETS.md says why and how to put the rest
// back), and asking for the others would only fill the console with failed requests.
function soundList(): Plugin {
  const id = 'virtual:sfx-list';
  const dir = fileURLToPath(new URL('./public/audio/sfx', import.meta.url));
  return {
    name: 'sfx-list',
    resolveId: (s) => (s === id ? `\0${id}` : null),
    load(s) {
      if (s !== `\0${id}`) return null;
      let names: string[] = [];
      try {
        names = readdirSync(dir).filter((f) => f.endsWith('.opus')).map((f) => f.slice(0, -5)).sort();
      } catch {
        // no folder: no sounds
      }
      return `export default ${JSON.stringify(names)};`;
    },
  };
}

// Fantasy mode's panda isn't in the open repository (MISSING_ASSETS.md). Without his animations there is no Fantasy mode;
// without his body a stand-in takes his place, and without his sprint he runs faster instead (src/render/panda.ts).
const has = (f: string): boolean => existsSync(fileURLToPath(new URL(`./public/panda/${f}`, import.meta.url)));
const panda = has('panda.glb') && has('panda.json');

export default defineConfig({
  // Relative asset paths: served from games/kickoff/ inside the tuckzed site.
  base: './',
  // One .env.local at the repository root serves every app.
  envDir: '../..',
  define: { PANDA_BODY: JSON.stringify(panda ? 'panda' : 'fighter'), PANDA_SPRINT: JSON.stringify(has('sprint.glb')), FANTASY: JSON.stringify(has('anims.glb')) },
  plugins: [soundList(), serviceWorker({ cachePrefix: 'kickoff', label: 'KICKOFF', lazyPublic: true }), preloadMain(), avatarFiles({ root: '../../' })],
  // the npm libraries' licence notices travel with every build (three.js, postprocessing)
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000, license: { fileName: 'THIRD-PARTY-NOTICES.md' },
    outDir: '../../dist/games/kickoff', emptyOutDir: true,
  },
  server: { host: '127.0.0.1', hmr: { overlay: false } },
});
