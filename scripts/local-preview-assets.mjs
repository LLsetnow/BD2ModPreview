import { loadEnv } from 'vite';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
const directory = loadEnv('development', process.cwd(), 'BD2_').BD2_ASSET_DIR;
export const assetRoot = directory && existsSync(directory) ? realpathSync(directory) : '';

export const localAssets = {
      name: 'local-preview-assets',
      apply: 'serve',
      configureServer(server) {
        if (!assetRoot) return;
        server.middlewares.use('/__bd2/', (req, res, next) => {
          const path = req.url?.split('?')[0].replace(/^\//, '') ?? '';
          if (req.method !== 'GET' || !/^(?:spine(?:-4\.2)?|audio\/dating)\/[a-zA-Z0-9_/-]+\.(?:skel|atlas|png|json|ogg)$/.test(path)) return next();
          try {
            const file = realpathSync(resolve(assetRoot, path));
            if (file.startsWith(assetRoot + sep) && statSync(file).isFile()) {
              res.setHeader('Content-Type', path.endsWith('.png') ? 'image/png' : 'application/octet-stream');
              createReadStream(file).on('error', next).pipe(res);
              return;
            }
          } catch { /* Missing local files use the public repository. */ }
          res.writeHead(302, { Location: 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/' + path });
          res.end();
        });
      },
    };
