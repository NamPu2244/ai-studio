/**
 * Shared 2D Canvas Studio Runtime Helper (/core/studio_shell.js)
 * Handles responsive canvas, ./timeline.json loading, document.fonts.ready,
 * Thai Kinetic/Clean captions, and window.DUR / window.EV / window.TEXTS / window.READY wiring.
 */
import { clamp, drawKineticCaption, drawSafeSubtitle } from '/core/lib.js';

export async function bootCanvas2d({
  timelineUrl = './timeline.json',
  ratio = '16:9',
  captions = true,
  captionStyle = 'kinetic',
  background = '#090c14',
  setup = null,
  drawShot,
  events = [],
}) {
  const TL = await fetch(timelineUrl).then(r => r.json());
  const shots = Array.isArray(TL.shots) ? TL.shots : [];
  const totalDur = Number(TL.totalDuration) || (shots.length ? shots[shots.length - 1].end : 10);

  const W = Math.max(320, Math.round(window.innerWidth || 1920));
  const H = Math.max(320, Math.round(window.innerHeight || 1080));

  document.documentElement.style.cssText = `margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${background}`;
  document.body.style.cssText = `margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${background}`;

  const canvas = document.createElement('canvas');
  canvas.id = 'c';
  canvas.width = W;
  canvas.height = H;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  await document.fonts.ready;
  const state = typeof setup === 'function' ? await setup({ ctx, canvas, W, H, TL, shots, ratio }) : {};

  function findShot(t) {
    for (let i = 0; i < shots.length; i++) {
      const sh = shots[i];
      if (t >= sh.start && (t < sh.end || i === shots.length - 1)) {
        return { shot: sh, idx: i };
      }
    }
    return shots.length ? { shot: shots[0], idx: 0 } : { shot: null, idx: 0 };
  }

  let lastTexts = [];

  function renderFrame(rawT) {
    const t = clamp(Number(rawT) || 0, 0, totalDur);
    const { shot, idx } = findShot(t);
    const localT = shot ? Math.max(0, t - shot.start) : t;
    const dur = shot ? Math.max(0.1, shot.end - shot.start) : Math.max(0.1, totalDur);
    const frac = clamp(localT / dur, 0, 1);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
    const extra = typeof drawShot === 'function'
      ? drawShot(ctx, { t, shot, idx, localT, frac, W, H, TL, shots, ratio, state })
      : null;
    ctx.restore();

    const texts = Array.isArray(extra) ? extra.filter(Boolean) : [];
    if (captions && shot && shot.voice) {
      const box = captionStyle === 'clean'
        ? (t >= (shot.voiceStart ?? shot.start) - 0.04 && t <= Math.min(shot.end - 0.08, (shot.voiceEnd ?? shot.end) + 0.30)
            ? drawSafeSubtitle(ctx, shot.voice, { width: W, height: H, ratio })
            : null)
        : drawKineticCaption(ctx, shot, t, { width: W, height: H, ratio });
      if (box) texts.push(box);
    }
    lastTexts = texts;
  }

  const autoEvents = Array.isArray(state?.events) && state.events.length
    ? state.events
    : (events.length ? events : shots.slice(1).map(sh => ({ t: Math.max(0, Number(sh.start) - 0.06), type: 'whoosh', gain: 0.22, autoTransition: true })));

  window.DUR = totalDur;
  window.EV = autoEvents;
  window.TEXTS = t => {
    if (typeof t === 'number') renderFrame(t);
    return lastTexts;
  };
  window.render = renderFrame;

  renderFrame(0);
  window.READY = true;
  return { TL, shots, canvas, ctx, state, renderFrame };
}
