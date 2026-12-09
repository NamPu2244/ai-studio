/**
 * Barrel export for Studio Jobs subsystem (refactored into clean single-responsibility modules under studio/jobs/).
 */
export { active, connection, snapshot, subscribeJob, resolveEffort, pickDefaultModel } from './jobs/runner.mjs';
export { ensureVoicePreview, previewShotVoice, voiceSignature, visualSignature, pacingOf, estimateSpeechSeconds } from './jobs/voice.mjs';
export { startJob, cancel, PLAN_JSON_SCHEMA, SPLIT_CHAPTER_SCHEMA } from './jobs/orchestrator.mjs';
