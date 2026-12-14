import path from 'node:path';
import { writeManifest } from './scripts/data-manifest.js';

const WATCHED = /\.(shp|dbf|prj|cpg|xml|geojson|json)$/i;

// Membuat public/data/manifest.json saat dev dan build, lalu memperbaruinya
// (dengan reload halaman) setiap kali berkas data ditambah, dihapus, atau diubah.
export default function dataManifest() {
  let publicDir = null;

  return {
    name: 'strata-data-manifest',
    configResolved(config) {
      publicDir = config.publicDir || null;
    },
    buildStart() {
      if (publicDir) writeManifest(publicDir);
    },
    configureServer(server) {
      if (!publicDir) return;
      const dataDir = path.join(publicDir, 'data');
      server.watcher.add(dataDir);

      let timer = null;
      const onChange = (file) => {
        const relative = path.relative(dataDir, file);
        if (relative.startsWith('..') || path.isAbsolute(relative)) return;
        if (!WATCHED.test(file) || path.basename(file).toLowerCase() === 'manifest.json') return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (writeManifest(publicDir)) server.ws.send({ type: 'full-reload' });
        }, 250); // gabungkan banyak berkas yang berubah bersamaan
      };
      ['add', 'unlink', 'change'].forEach((event) => server.watcher.on(event, onChange));
    }
  };
}