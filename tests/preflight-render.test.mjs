import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TEST_FILM_HTML = `<!doctype html>
<html lang="th">
<head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:#0e131f;}canvas{display:block;width:100vw;height:100vh;}</style></head>
<body>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  window.DUR = 1.0;
  window.TEXTS = [{ text: 'ทดสอบระบบเรนเดอร์', t: 0.4, end: 0.9 }];
  window.EV = [{ t: 0.1, kind: 'whoosh' }, { t: 0.6, kind: 'chime' }];
  window.render = function(t) {
    const w = window.innerWidth, h = window.innerHeight;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx.fillStyle = '#0e131f';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(40 + t * 200, h * 0.35, 160, 90);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Lemo Preflight Test', 48, 84);
  };
  window.render(0);
  window.READY = true;
</script>
</body>
</html>`;

test('unified preflight.mjs (1 browser) + video.mjs --dur renders MP4 without probe browser', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lemo-preflight-test-'));
  try {
    const htmlPath = path.join(tmpDir, 'index.html');
    const stillsDir = path.join(tmpDir, 'stills');
    const eventsPath = path.join(tmpDir, 'events.json');
    const outMp4 = path.join(tmpDir, 'silent.mp4');
    await writeFile(htmlPath, TEST_FILM_HTML, 'utf8');

    // 1. Run unified preflight.mjs (stills + readcheck + events + DUR in ONE browser launch)
    const { stdout: preOut } = await execFileAsync(process.execPath, [
      path.join(root, 'core', 'render', 'preflight.mjs'),
      tmpDir,
      '--stills-dir', stillsDir,
      '--events-out', eventsPath,
      '--size', '640x360',
      '--times', '0.1,0.5,0.9',
      '--json',
    ], { cwd: root, timeout: 60000 });

    const pre = JSON.parse(preOut.trim().split('\n').pop());
    assert.equal(pre.dur, 1.0);
    assert.ok(!pre.glLost, `Unexpected WebGL context loss: ${pre.glLost}`);
    assert.equal(pre.eventsCount, 2);
    assert.equal(pre.stills.length, 3);
    assert.equal(pre.readcheck.passed, true);
    assert.ok((await stat(eventsPath)).size > 10);

    // 2. Run video.mjs --dur 1.0 with 2 parallel workers (verifies single-server memoization & clean exit!)
    await execFileAsync(process.execPath, [
      path.join(root, 'core', 'render', 'video.mjs'),
      tmpDir,
      '--out', outMp4,
      '--size', '640x360',
      '--fps', '12',
      '--workers', '2',
      '--dur', '1.0',
    ], { cwd: root, timeout: 60000 });

    const mp4Info = await stat(outMp4);
    assert.ok(mp4Info.size > 2000, `Expected non-empty MP4, got ${mp4Info.size} bytes`);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
