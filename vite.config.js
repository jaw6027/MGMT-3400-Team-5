import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig, normalizePath } from 'vite';

function accountEnvironment(root) {
  const env = {};
  for (const filename of ['.env', '.env.local']) {
    try {
      Object.assign(env, parseEnv(readFileSync(resolve(root, filename), 'utf8')));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return { ...env, ...process.env };
}

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  const root = process.cwd();
  const env = accountEnvironment(root);
  const databasePath = env.CND_DATABASE && env.CND_DATABASE !== ':memory:'
    ? resolve(root, env.CND_DATABASE)
    : null;
  if (databasePath && ['public', 'dist', 'docs'].some(directory => {
    const output = resolve(root, directory);
    return databasePath === output || databasePath.startsWith(output + sep);
  })) {
    throw new Error('Set CND_DATABASE outside public, dist, and docs.');
  }

  const privateFiles = [
    '.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**',
    '*.sqlite', '*.sqlite-wal', '*.sqlite-shm', '*.sqlite-journal',
  ];
  if (databasePath) {
    const name = normalizePath(databasePath).replace(/([*?{}()[\]!+@])/g, '\\$1');
    privateFiles.push(name, `${name}-{wal,shm,journal}`);
  }

  async function addAccounts(server) {
    const { createAccountApi } = await import('./server/account-api.js');
    const api = createAccountApi({
      databasePath: env.CND_DATABASE,
      employeePassword: env.CND_EMPLOYEE_PASSWORD,
      origin: env.CND_ORIGIN,
      secureCookies: env.CND_SECURE_COOKIES === '1',
    });
    server.middlewares.use(api);
    server.httpServer?.once('close', () => api.close?.());
  }

  return {
    define: { __CND_DEMO__: demo },
    server: { fs: { deny: privateFiles } },
    plugins: demo ? [] : [{
      name: 'craftndetail-accounts',
      configureServer: addAccounts,
      configurePreviewServer: addAccounts,
    }],
  };
});
