import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(baseUrl + '/api/voices');
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error('Server did not become ready in time');
}

test('live server serves modular JS, CRUD APIs, SSE stream handshake, and shuts down cleanly on SIGINT', async () => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(root, 'studio', 'server.mjs')], {
    cwd: root,
    env: { ...process.env, LEMO_STUDIO_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let createdId = '';
  try {
    await waitForServer(baseUrl);

    // 1. Modular frontend static assets
    for (const file of ['/', '/studio.js', '/js/state.js', '/js/views.js', '/js/modals.js', '/js/app.js']) {
      const res = await fetch(baseUrl + file);
      assert.equal(res.status, 200, `Expected 200 for ${file}`);
    }

    // 2. Bootstrap API
    const bootRes = await fetch(baseUrl + '/api/bootstrap');
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.ok(Array.isArray(boot.styles) && boot.styles.length >= 90);
    assert.ok(Array.isArray(boot.voices) && boot.voices.length >= 2);

    // 3. Create project & verify SSE init event
    const createRes = await fetch(baseUrl + '/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Lemo-Studio': '1', Origin: baseUrl },
      body: JSON.stringify({ title: '__sse_smoke_test__', type: 'standalone' }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    createdId = created.id;
    assert.equal(created.audioMode, 'story');
    const configPath = path.join(root, 'films', 'studio-' + createdId, 'studio.json');
    const oldProject = JSON.parse(await readFile(configPath, 'utf8'));
    delete oldProject.audioMode;
    await writeFile(configPath, JSON.stringify(oldProject));
    const projectUrl = baseUrl + `/api/projects/${encodeURIComponent(createdId)}`;
    assert.equal((await fetch(projectUrl).then(res => res.json())).audioMode, 'story');
    assert.equal(JSON.parse(await readFile(configPath, 'utf8')).audioMode, undefined);
    const updated = await fetch(baseUrl + `/api/projects/${encodeURIComponent(createdId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Lemo-Studio': '1', Origin: baseUrl },
      body: JSON.stringify({ audioMode: 'classic', musicPalette: 'suspense', shots: [{
        title: 'Latch', seconds: 4, scoreBeat: 'hold', ambience: 'rain-inside',
        foley: [{ at: .5, type: 'latch', material: 'metal', distance: 'near', accent: true }],
      }] }),
    });
    assert.equal(updated.status, 200);
    const saved = await fetch(projectUrl).then(res => res.json());
    assert.equal(saved.audioMode, 'classic');
    assert.equal(saved.musicPalette, 'suspense');
    assert.equal(saved.shots[0].scoreBeat, 'hold');
    assert.equal(saved.shots[0].ambience, 'rain-inside');
    assert.equal(saved.shots[0].foley[0].type, 'latch');

    const ac = new AbortController();
    const sseRes = await fetch(baseUrl + `/api/projects/${encodeURIComponent(createdId)}/events`, {
      signal: ac.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    const reader = sseRes.body.getReader();
    const firstChunk = await reader.read();
    const chunkText = new TextDecoder().decode(firstChunk.value || new Uint8Array());
    assert.match(chunkText, /event: init/, `Expected SSE init event, got: ${chunkText}`);
    ac.abort();

    // 4. Clean up created project
    const delRes = await fetch(baseUrl + `/api/projects/${encodeURIComponent(createdId)}`, {
      method: 'DELETE',
      headers: { 'X-Lemo-Studio': '1', Origin: baseUrl },
    });
    assert.equal(delRes.status, 200);
    createdId = '';
  } finally {
    if (createdId) {
      await fetch(baseUrl + `/api/projects/${encodeURIComponent(createdId)}`, {
        method: 'DELETE',
        headers: { 'X-Lemo-Studio': '1', Origin: baseUrl },
      }).catch(() => {});
    }
    const exitPromise = new Promise(resolve => child.once('exit', code => resolve(code)));
    child.kill('SIGINT');
    const code = await Promise.race([
      exitPromise,
      new Promise(resolve => setTimeout(() => { child.kill('SIGKILL'); resolve(-1); }, 5000)),
    ]);
    assert.equal(code, 0, `Expected clean SIGINT exit code 0, got ${code}`);
  }
});
