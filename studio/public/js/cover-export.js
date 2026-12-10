/** Entry for the headless cover export page (kept as a file: the Studio CSP forbids inline scripts). */
import { mountCover } from './cover-layout.js';

try {
  window.COVER_INFO = await mountCover(document.getElementById('root'), window.__COVER_SPEC || {});
  window.READY = true;
} catch (e) {
  window.COVER_ERROR = String((e && e.message) || e);
}
