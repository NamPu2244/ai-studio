/**
 * Unified Hybrid Shot-Level Video Compositor
 * Usage: node core/render/assemble_hybrid.mjs <manifest.json> <out.mp4>
 *
 * Seamlessly assembles mixed shots on a single Audio-First Master Clock:
 *   - visualType: 'code'  -> slices exact segment from Lemo HTML5/Canvas base render
 *   - visualType: 'doc'   -> renders Data-Driven Netflix Doc / CCTV shot via core/doc/doc_engine.py
 *   - visualType: 'video' -> auto-fits Google Flow / Veo / uploaded .mp4 to exact voice duration
 *   - visualType: 'image' -> renders smooth Ken Burns zoom/pan from uploaded art / photo
 * Applies Shared Film Look (color grade + vignette) and Thai Kinetic Captions overlay on non-code shots,
 * and exports aligned clip audio + cinema SFX cues for the 3-layer -14 LUFS final mix.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
// On Windows .venv/bin/python is an sh shim node can't spawn: use Scripts/python.exe (with the UTF-8 env the shim sets).
const winPy = path.join(root, '.venv', 'Scripts', 'python.exe');
const isWin = process.platform === 'win32';
const venvPython = isWin && existsSync(winPy) ? winPy
  : existsSync(path.join(root, '.venv', 'bin', 'python'))
    ? path.join(root, '.venv', 'bin', 'python')
    : 'python3';

function runCmd(cmd, args, timeout = 180000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: root, env: isWin && cmd === winPy ? { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } : process.env });
    let out = '', err = '';
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} timeout`)); }, timeout);
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else reject(new Error(`${cmd} exited ${code}: ${(err || out).slice(-350)}`));
    });
  });
}

async function probeMedia(file) {
  const { out } = await runCmd('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file,
  ], 15000);
  const data = JSON.parse(out || '{}');
  const duration = Number(data?.format?.duration) || 0;
  const streams = Array.isArray(data?.streams) ? data.streams : [];
  const hasAudio = streams.some(s => s.codec_type === 'audio');
  return { duration, hasAudio };
}

function lookFilter(preset) {
  switch (preset) {
    case 'netflix-dark':
      return 'eq=contrast=1.06:saturation=0.90:brightness=-0.02,vignette=PI/5.5';
    case 'warm-cinema':
      return 'colorbalance=rs=0.04:gs=0.01:bs=-0.04,eq=contrast=1.04:saturation=1.05,vignette=PI/6';
    case 'vibrant-toon':
      return 'eq=contrast=1.05:saturation=1.13';
    case 'clean-editorial':
      return 'eq=contrast=1.03:saturation=0.98';
    default:
      return '';
  }
}

async function main() {
  const manifestPath = process.argv[2];
  const outMp4 = process.argv[3];
  if (!manifestPath || !outMp4) {
    console.error('Usage: node core/render/assemble_hybrid.mjs <manifest.json> <out.mp4>');
    process.exit(1);
  }
  const m = JSON.parse(await readFile(manifestPath, 'utf8'));
  const W = Number(m.width) || 1920;
  const H = Number(m.height) || 1080;
  const FPS = Number(m.fps) || 24;
  const workDir = m.workDir || path.join(path.dirname(outMp4), 'hybrid_work');
  await mkdir(workDir, { recursive: true });

  const look = lookFilter(m.lookPreset || 'auto');
  const segFiles = [];
  const audioTracks = [];
  const mergedCues = { duration: 0, boom: [], riser: [], whoosh: [], chat: [], thud: [], cctv: [] };

  for (let i = 0; i < m.shots.length; i++) {
    const sh = m.shots[i];
    const dur = Math.max(0.4, Number(sh.duration) || 3);
    const start = Number(sh.start) || 0;
    mergedCues.duration = Math.max(mergedCues.duration, start + dur);
    const vtype = sh.visualType || 'code';
    const rawSeg = path.join(workDir, `raw_${String(i).padStart(2, '0')}.mp4`);
    const finalSeg = path.join(workDir, `seg_${String(i).padStart(2, '0')}.mp4`);

    if (vtype === 'doc') {
      const cuesPath = path.join(workDir, `cues_${String(i).padStart(2, '0')}.json`);
      const specPath = path.join(workDir, `doc_${String(i).padStart(2, '0')}.json`);
      const docSpec = {
        width: W,
        height: H,
        fps: FPS,
        duration: dur,
        theme: sh.docSpec?.theme || sh.docPreset || 'crime',
        preset: sh.docSpec?.preset || sh.docPreset || 'crime',
        title: sh.docSpec?.title || sh.title || '',
        subtitle: sh.docSpec?.subtitle || '',
        body: sh.docSpec?.body || sh.voice || sh.visual || '',
        bgImage: sh.docSpec?.bgImage || '',
        photoImage: sh.docSpec?.photoImage || sh.clipPath || '',
        letterbox: sh.docSpec?.letterbox ?? (W > H),
        cuesOut: cuesPath,
      };
      await writeFile(specPath, JSON.stringify(docSpec, null, 2));
      await runCmd(venvPython, ['core/doc/doc_engine.py', specPath, rawSeg], 180000);
      if (existsSync(cuesPath)) {
        const sc = JSON.parse(await readFile(cuesPath, 'utf8'));
        for (const k of ['boom', 'whoosh', 'chat', 'thud']) {
          for (const ts of (sc[k] || [])) mergedCues[k].push(Math.round((start + Number(ts)) * 1000) / 1000);
        }
        for (const k of ['riser', 'cctv']) {
          for (const pair of (sc[k] || [])) {
            if (Array.isArray(pair) && pair.length >= 2) {
              mergedCues[k].push([Math.round((start + Number(pair[0])) * 1000) / 1000, Math.round((start + Number(pair[1])) * 1000) / 1000]);
            }
          }
        }
      }
    } else if (vtype === 'video' && sh.clipPath && existsSync(sh.clipPath)) {
      const info = await probeMedia(sh.clipPath);
      const clipDur = Math.max(0.5, info.duration || dur);
      const vfParts = [
        `scale=${W}:${H}:force_original_aspect_ratio=increase`,
        `crop=${W}:${H}`,
        'setsar=1',
      ];
      if (clipDur < dur - 0.05) {
        const stretch = Math.min(1.22, dur / clipDur);
        vfParts.push(`setpts=${stretch.toFixed(4)}*PTS`);
        const afterStretch = clipDur * stretch;
        if (afterStretch < dur - 0.02) {
          vfParts.push(`tpad=stop_mode=clone:stop_duration=${(dur - afterStretch + 0.25).toFixed(3)}`);
        }
      }
      vfParts.push(`fps=${FPS}`);
      await runCmd('ffmpeg', [
        '-y', '-loglevel', 'error', '-i', sh.clipPath,
        '-vf', vfParts.join(','), '-t', dur.toFixed(3), '-an',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        rawSeg,
      ], 180000);

      // Extract & align clip audio if requested ('sfx-duck' or 'keep')
      const mode = sh.clipAudioMode || 'mute';
      if ((mode === 'sfx-duck' || mode === 'keep') && info.hasAudio) {
        const audPath = path.join(workDir, `aud_${String(i).padStart(2, '0')}.wav`);
        const vol = mode === 'sfx-duck' ? 0.24 : 0.88;
        const fadeOutStart = Math.max(0, dur - 0.15);
        await runCmd('ffmpeg', [
          '-y', '-loglevel', 'error', '-i', sh.clipPath, '-vn',
          '-t', dur.toFixed(3),
          '-af', `aresample=48000,aformat=channel_layouts=stereo,volume=${vol},afade=t=in:st=0:d=0.08,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.14`,
          '-c:a', 'pcm_s16le', audPath,
        ], 60000);
        audioTracks.push({ path: audPath, delayMs: Math.round(start * 1000) });
      }
    } else if (vtype === 'image' && sh.clipPath && existsSync(sh.clipPath)) {
      const frames = Math.max(1, Math.round(dur * FPS));
      // Smooth Ken Burns zoom-in 1.0 -> 1.09 centered
      const vf = [
        `scale=${Math.round(W * 1.25)}:${Math.round(H * 1.25)}:force_original_aspect_ratio=increase`,
        `crop=${Math.round(W * 1.25)}:${Math.round(H * 1.25)}`,
        `zoompan=z='min(1.09,1+0.09*on/${frames})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS}`,
        'setsar=1',
      ].join(',');
      await runCmd('ffmpeg', [
        '-y', '-loglevel', 'error', '-loop', '1', '-i', sh.clipPath,
        '-vf', vf, '-t', dur.toFixed(3), '-an',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        rawSeg,
      ], 180000);
    } else if (m.codeVideoPath && existsSync(m.codeVideoPath)) {
      // Slice exact segment from Lemo base video
      await runCmd('ffmpeg', [
        '-y', '-loglevel', 'error', '-ss', start.toFixed(3), '-i', m.codeVideoPath,
        '-t', dur.toFixed(3),
        '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS}`,
        '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        rawSeg,
      ], 180000);
    } else {
      // Fallback: render clean doc card if no clip/code video exists
      const specPath = path.join(workDir, `fb_${String(i).padStart(2, '0')}.json`);
      await writeFile(specPath, JSON.stringify({
        width: W, height: H, fps: FPS, duration: dur,
        theme: 'news', preset: 'news',
        title: sh.title || `ฉาก ${i + 1}`,
        body: sh.voice || sh.visual || '',
        letterbox: W > H,
      }, null, 2));
      await runCmd(venvPython, ['core/doc/doc_engine.py', specPath, rawSeg], 120000);
    }

    // Apply Shared Look & Kinetic Captions Overlay to non-code shots (code shots already render captions inside canvas)
    const needsCap = Boolean(m.captions && vtype !== 'code' && String(sh.voice || '').trim());
    const needsLook = Boolean(look && vtype !== 'code');
    if (needsCap) {
      let capWords = Array.isArray(sh.words) ? sh.words : [];
      if (!capWords.length && String(sh.voice || '').trim()) {
        // Segment Thai words cleanly using V8's built-in Intl.Segmenter('th') so word-by-word Kinetic highlight works even without Whisper!
        let segs = [];
        try {
          const seg = new Intl.Segmenter('th', { granularity: 'word' });
          segs = [...seg.segment(String(sh.voice).trim())].filter(x => x.isWordLike || /\S/.test(x.segment)).map(x => x.segment.trim()).filter(Boolean);
        } catch {
          segs = String(sh.voice).trim().split(/\s+/).filter(Boolean);
        }
        const t0 = Math.max(0.05, Number(sh.voiceStart ?? (start + 0.08)));
        const t1 = Math.max(t0 + 0.35, Number(sh.voiceEnd ?? (start + dur - 0.12)));
        const totalC = Math.max(1, segs.reduce((s, w) => s + w.length, 0));
        let cur = t0;
        capWords = segs.map(w => {
          const wd = (t1 - t0) * (w.length / totalC);
          const item = { word: w, start: Math.round(cur * 1000) / 1000, end: Math.round((cur + wd) * 1000) / 1000 };
          cur += wd;
          return item;
        });
      }
      const capSpecPath = path.join(workDir, `cap_${String(i).padStart(2, '0')}.json`);
      await writeFile(capSpecPath, JSON.stringify({
        width: W,
        height: H,
        fps: FPS,
        start,
        duration: dur,
        voiceStart: sh.voiceStart,
        voiceEnd: sh.voiceEnd,
        voice: sh.voice || '',
        words: capWords,
        captionStyle: m.captionStyle || 'kinetic',
        lookFilter: needsLook ? look : '',
      }, null, 2));
      await runCmd(venvPython, ['core/render/kinetic_overlay.py', capSpecPath, rawSeg, finalSeg], 180000);
      segFiles.push(finalSeg);
    } else if (needsLook) {
      await runCmd('ffmpeg', [
        '-y', '-loglevel', 'error', '-i', rawSeg,
        '-vf', look, '-an',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        finalSeg,
      ], 180000);
      segFiles.push(finalSeg);
    } else {
      segFiles.push(rawSeg);
    }
    console.log(`HYBRID_SHOT ${i + 1}/${m.shots.length} (${vtype}, ${dur.toFixed(2)}s)`);
  }

  // Concat all segments cleanly
  const listPath = path.join(workDir, 'concat.txt');
  await writeFile(listPath, segFiles.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  await mkdir(path.dirname(path.resolve(outMp4)), { recursive: true });
  await runCmd('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listPath,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
    '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-movflags', '+faststart', outMp4,
  ], 300000);

  // Merge any extracted clip audio tracks aligned to shot start timestamps
  if (m.clipAudioOut && audioTracks.length) {
    const args = ['-y', '-loglevel', 'error'];
    const filters = [];
    const labels = [];
    for (let k = 0; k < audioTracks.length; k++) {
      args.push('-i', audioTracks[k].path);
      const d = audioTracks[k].delayMs;
      filters.push(`[${k}:a]adelay=${d}|${d}[ca${k}]`);
      labels.push(`[ca${k}]`);
    }
    filters.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,apad=whole_dur=${mergedCues.duration.toFixed(3)}[aout]`);
    args.push('-filter_complex', filters.join(';'), '-map', '[aout]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', m.clipAudioOut);
    await runCmd('ffmpeg', args, 120000);
  }

  // Write merged doc cinema SFX cues if any doc shot existed
  const hasDocCues = ['boom', 'riser', 'whoosh', 'chat', 'thud', 'cctv'].some(k => mergedCues[k].length > 0);
  if (m.docCuesOut && hasDocCues) {
    await writeFile(m.docCuesOut, JSON.stringify(mergedCues, null, 2));
  }

  console.log(`HYBRID_ASSEMBLE_OK ${outMp4} (${segFiles.length} shots, ${mergedCues.duration.toFixed(2)}s)`);
}

main().catch(e => {
  console.error('assemble_hybrid.mjs failed:', e.message);
  process.exit(1);
});
