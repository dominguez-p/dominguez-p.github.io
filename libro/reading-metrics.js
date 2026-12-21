/* First-party aggregate counts; no cookies, IDs, referrer or browser storage. */
(() => {
  'use strict';
  const endpoint = 'https://libro-feedback.pablo-dominguezb.workers.dev/readings';
  const lang = document.documentElement.lang === 'en' ? 'en' : 'es';
  const test = new URLSearchParams(location.search).get('metrics-test') === '1';
  const registry = new Map();
  const canCount = () => document.visibilityState === 'visible' &&
    !document.prerendering && navigator.globalPrivacyControl !== true &&
    navigator.doNotTrack !== '1' && window.doNotTrack !== '1';
  const chapters = document.querySelectorAll('main .book-section');
  if (typeof fetch !== 'function' || !chapters.length) return;

  for (const section of chapters) {
    for (const [selector, version, minimum] of [
      ['.prose.short', 'corta', 12_000], ['.prose.long', 'larga', 25_000]
    ]) {
      const prose = section.querySelector(selector);
      if (!prose || !prose.lastElementChild) continue;
      registry.set(prose, {
        section, prose, version, minimum, time: 0, last: null,
        opened: false, finished: false
      });
    }
  }

  function record(state, event) {
    return fetch(endpoint, {
      method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true,
      referrerPolicy: 'no-referrer', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chapter: state.section.id, lang, version: state.version, event, test})
    }).then(reply => reply.ok, () => false);
  }

  function countVisible() {
    const now = performance.now(), available = canCount();
    for (const state of registry.values()) {
      if (!available || state.section.hidden || state.finished ||
          state.prose.closest('details:not([open])')) {
        state.last = null;
        continue;
      }
      if (!state.opened) {
        // Count each opened version once per page load; start requests precede finishes.
        state.opened = true;
        state.openRequest = record(state, 'open');
      }
      const frame = state.prose.getBoundingClientRect();
      if (frame.bottom <= 0 || frame.top >= window.innerHeight || !frame.height) {
        state.last = null;
        continue;
      }
      if (state.last !== null) state.time += Math.min(now - state.last, 1250);
      state.last = now;
      const bottom = state.prose.lastElementChild.getBoundingClientRect().bottom;
      if (state.time >= state.minimum && bottom > 0 && bottom <= window.innerHeight) {
        state.finished = true;
        state.openRequest.then(openRecorded => { if (openRecorded) record(state, 'finish'); });
      }
    }
  }

  // Reset the dwell clock on visibility changes, not the per-load deduplication.
  document.addEventListener('visibilitychange', () => {
    for (const state of registry.values()) state.last = null;
    countVisible();
  });
  document.addEventListener('bookpagechange', countVisible);
  for (const detail of document.querySelectorAll('details.expanded'))
    detail.addEventListener('toggle', countVisible);
  window.addEventListener('pageshow', countVisible);
  setInterval(countVisible, 1000);
  countVisible();
})();
