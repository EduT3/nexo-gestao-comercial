import { expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { Duplex } from 'node:stream';
import { createServer } from 'vite';

function get(server: Awaited<ReturnType<typeof createServer>>, url: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, done) { chunks.push(chunk); done(); },
    });
    const req = new IncomingMessage(socket as Socket);
    req.method = 'GET';
    req.url = url;
    req.headers.host = 'localhost';
    const res = new ServerResponse(req);
    res.assignSocket(socket as Socket);
    res.on('error', reject);
    res.on('finish', () => {
      resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') });
      socket.destroy();
    });
    server.middlewares(req, res, (error?: unknown) => {
      if (error) reject(error);
      else { res.statusCode = 404; res.end(); }
    });
  });
}

it('Vite serve o recurso comum e bloqueia credenciais fictícias em URLs diretas e de filesystem', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'nexo-vite-credential-'));
  const configFile = path.resolve('vite.config.ts');
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    await mkdir(path.join(root, '.local'));
    const fixture = 'senha fictícia deste teste';
    await writeFile(path.join(root, '.local', 'seed-credentials.txt'), fixture);
    await writeFile(path.join(root, 'seed-credentials.txt'), fixture);
    await writeFile(path.join(root, '.env'), fixture);
    await writeFile(path.join(root, 'asset.txt'), 'recurso público fictício');
    server = await createServer({ root, configFile, logLevel: 'silent', server: { middlewareMode: true, hmr: false },
      optimizeDeps: { noDiscovery: true, include: [] } });
    const ordinary = await get(server, '/asset.txt');
    expect(ordinary.status).toBe(200);
    expect(ordinary.body).toContain('recurso público fictício');
    const absolute = path.join(root, '.local', 'seed-credentials.txt').replaceAll('\\', '/');
    for (const url of ['/.local/seed-credentials.txt', '/%2elocal/seed-credentials.txt', '/seed-credentials.txt',
      '/.env', '/@fs/' + encodeURI(absolute).replaceAll('#', '%23')]) {
      const denied = await get(server, url);
      if (url === '/.local/seed-credentials.txt') expect(denied.status).toBe(403);
      else expect([403, 404], url).toContain(denied.status);
      expect(denied.body).not.toContain(fixture);
    }
  } finally {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
