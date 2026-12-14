import { paperSpeakerId } from './paper-performance.js';

// Ordered cues are shot-relative and specify at, pose, expression and speaking.
const viewOf = pose => pose === 'walk' ? 'profile' : pose === 'glance' ? 'front' : pose;

export function samplePaperActing(t, cues) {
  let active = 0;
  while (active + 1 < cues.length && t >= cues[active + 1].at) active++;
  const cue = cues[active] ?? { at: 0, pose: 'front' };
  const previous = cues[active - 1] ?? cue;
  const duration = cue.turnSeconds ?? .32;
  const elapsed = Math.max(0, t - cue.at);
  const previousView = viewOf(previous.pose);
  const view = viewOf(cue.pose);
  const changesView = previousView !== view;
  const progress = changesView && duration > 0 ? Math.min(1, elapsed / duration) : 1;
  const eased = progress * progress * (3 - 2 * progress);
  const direction = view === 'left-profile' || (view === 'front' && previousView !== 'left-profile') ? 1 : -1;
  const oldFace = changesView && duration > 0 && t < cue.at + duration / 2;
  const turnY = progress === 1 ? 0 : direction * Math.PI * (oldFace ? eased : eased - 1);
  const current = oldFace ? previous : cue;
  const walkClock = Math.max(0, elapsed - (changesView ? duration : 0));
  const step = Math.floor(walkClock / Math.max(.06, cue.stepSeconds ?? .20)) % 2;
  const pose = current.pose === 'walk'
    ? (current === cue && progress === 1 ? ['step-a', 'step-b'][step] : 'profile')
    : current.pose;
  return { pose, turnY, speaking: current.speaking === true, expression: current.expression ?? 'happy' };
}

// Apply the approved pose deck using the same visual speaker marker as the speech bubble.
export function updatePaperActor(actor, t, { id, shot, cues, heading = 0, contacts } = {}) {
  const shotStart = shot?.start ?? 0;
  const state = samplePaperActing(Math.max(0, t - shotStart), cues ?? []);
  const voiceStart = shot?.voiceStart ?? shotStart;
  const voiceEnd = shot?.voiceEnd ?? shot?.end;
  const speaking = state.speaking && Boolean(id && shot?.voice) && paperSpeakerId(shot) === id &&
    t >= voiceStart && t < voiceEnd;
  actor.update(t, { ...state, heading, speaking, contacts });
  return { ...state, speaking };
}
