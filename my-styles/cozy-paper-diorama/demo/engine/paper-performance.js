import { drawSafeSubtitle, stripVoiceTags, wrapThaiText } from '/core/lib.js';

export function paperSpeakerId(shot) {
  const visual = String(shot?.visual || '');
  if (/\[narrator\]/i.test(visual)) return null;
  return /\[actor:([a-z0-9][a-z0-9-]{0,63})\]/i.exec(visual)?.[1].toLowerCase() ?? null;
}

export function samplePaperPose(t, { turnAt = 0, turnSeconds = .28, walkUntil = Infinity, stepSeconds = .16, walkCards = 2 } = {}) {
  const fraction = Math.min(1, Math.max(0, (t - turnAt) / Math.max(.01, turnSeconds)));
  const eased = fraction * fraction * (3 - 2 * fraction);
  const side = fraction >= .5;
  const walkStart = turnAt + turnSeconds;
  const step = t >= walkStart && t < walkUntil
    ? Math.floor((t - walkStart) / Math.max(stepSeconds, .03)) % Math.max(2, walkCards) : null;
  return { pose: side ? 'profile' : 'front', turnY: Math.PI * (side ? eased - 1 : eased), step };
}

export function drawCozyLine(ctx, shot, t, { actorAnchor, ratio = '16:9', enabled = true } = {}) {
  const text = stripVoiceTags(shot?.voice ?? '');
  if (!enabled || !text) return null;
  const start = shot.voiceStart ?? shot.start;
  const end = Math.min(shot.end, (shot.voiceEnd ?? shot.end) + .25);
  if (!Number.isFinite(start) || !Number.isFinite(end) || t < start || t > end) return null;
  const speakerId = paperSpeakerId(shot);
  if (!speakerId) return drawSafeSubtitle(ctx, text, {
    ratio, bg:'rgba(33,28,34,.72)', color:'#f9e9ce', id:'narrator',
  });
  const anchor = actorAnchor?.(speakerId);
  if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return null;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const font = Math.max(12, Math.round(Math.min(w, h) * .046));
  const margin = Math.round(Math.min(w,h) * .07), pad = .68 * font;
  ctx.save();
  ctx.font = "600 " + font + "px 'IBM Plex Sans Thai', 'Noto Sans Thai', sans-serif";
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const textMax = Math.max(1,w*.62 - 2*pad);
  const lines = wrapThaiText(ctx, text, textMax, 3);
  if (!lines.length) { ctx.restore(); return null; }
  const lineH = 1.35*font;
  const width = Math.min(w-2*margin, Math.max(...lines.map(line => ctx.measureText(line).width)) + 2*pad);
  const height = lines.length*lineH + pad;
  const x = Math.max(margin, Math.min(w-width-margin, anchor.x-width*.5));
  const goodAbove = anchor.y-height-font >= margin;
  const y = Math.max(margin, Math.min(h-margin-height, goodAbove ? anchor.y-height-font : anchor.y+font));
  const side = goodAbove ? y+height : y;
  const tail = Math.max(x+font*.52, Math.min(x+width-font*.52, anchor.x));
  ctx.fillStyle='#efdfbd'; ctx.strokeStyle='#9e7b5b'; ctx.lineWidth=Math.max(1,font*.056);
  ctx.beginPath(); ctx.roundRect(x,y,width,height,Math.min(font*.4,height*.25)); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tail-font*.30,side);
  ctx.lineTo(tail+(anchor.x-tail)*.25, side+(goodAbove?1:-1)*font*.50);
  ctx.lineTo(tail+font*.30,side); ctx.fill(); ctx.stroke();
  ctx.fillStyle='#463333';
  lines.forEach((line,i)=>ctx.fillText(line,x+width/2,y+pad/2+(i+.5)*lineH,textMax));
  ctx.restore();
  return {id:'actor-'+speakerId,text,x0:x,y0:y,x1:x+width,y1:y+height};
}
