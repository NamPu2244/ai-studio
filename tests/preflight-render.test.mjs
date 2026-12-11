import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { writeCinema25dIndex } from '../core/render/build_cinema25d.mjs';
import { renderAndMux } from '../studio/jobs/media.mjs';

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
  window.EV = [
    { t: 0.1, kind: 'whoosh', autoTransition: true },
    { t: 0.6, kind: 'knock', material: 'wood', distance: 'far', accent: true },
  ];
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
    assert.deepEqual(JSON.parse(await readFile(eventsPath, 'utf8')).ev, [
      { t: .1, type: 'whoosh', autoTransition: true },
      { t: .6, type: 'knock', material: 'wood', distance: 'far', accent: true },
    ]);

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

test('default Studio Foley shares the mixer across AI Cinema and Documentary shots', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lemo-story-audio-test-'));
  try {
    const source = path.join(tmpDir, 'source');
    const out = path.join(tmpDir, 'out');
    await mkdir(source);
    const timeline = { totalDuration: 3, shots: [
      { start: 0, end: 1.5, seconds: 1.5, title: 'Paper', visual: 'Room',
        foley: [{ at: .4, type: 'paper_flip', material: 'paper', accent: true }] },
      { start: 1.5, end: 3, seconds: 1.5, title: 'Case file', visual: 'Archive',
        visualType: 'doc', docPreset: 'crime' },
    ] };
    await writeCinema25dIndex(source, { timeline, captions: false });
    const job = { id: 'story-audio-test', log: [] };
    const project = {
      id: 'p-audio-test', ratio: '16:9', quality: 'hd', fps: 24,
      voice: 'none', assets: [], bgmMode: 'none', captions: false,
    };
    const result = await renderAndMux(job, project, {}, { slug: 'news', grain: 0 }, source, out, null, timeline, { preflightDur: 3 });
    assert.equal(result.audioMode, 'story');
    const { events } = JSON.parse(await readFile(path.join(out, 'events-list.json'), 'utf8'));
    assert.deepEqual(events.map(ev => ev.type), ['paper_flip', 'paper_rustle', 'knock']);
    assert.equal(events[0].accent, true);
    assert.ok(job.log.some(line => /3 recorded cues, 0 designed cues/.test(line)));
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name,sample_rate', '-of', 'json', path.join(out, 'film.mp4')]);
    assert.deepEqual(JSON.parse(stdout).streams[0], { codec_name: 'aac', sample_rate: '48000' });
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});
