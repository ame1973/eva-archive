/*
 * Page loader.
 * The site is a single-page app: each view's markup lives in pages/<view>.html
 * as a partial. This loader fetches all partials, inserts them into the shell,
 * then loads data and logic scripts in order so shared state (language,
 * spoiler toggle, search, bookmarks, quiz, lightbox) works across views.
 * Requires HTTP(S) serving (GitHub Pages or a local server); fetch() does
 * not work from file:// URLs.
 */
(function () {
  'use strict';
  var SCRIPTS = [
  "data/i18n/ui.js",
  "data/i18n/home-story.js",
  "data/i18n/episodes-codex.js",
  "data/i18n/people-scenes.js",
  "data/i18n/analysis.js",
  "data/i18n/pilgrimage-manga.js",
  "data/i18n/rebuild.js",
  "data/i18n/episodes-detail.js",
  "data/i18n/scenes-detail.js",
  "data/i18n/behind-news-quiz.js",
  "data/i18n/impact.js",
  "data/i18n/news-records.js",
  "js/i18n.js",
  "data/navigation.js",
  "data/quiz.js",
  "js/app.js",
  "data/page-meta.js",
  "js/meta-bookmarks.js",
  "data/pilgrimage-places.js",
  "js/pilgrimage-map.js",
  "js/news-report.js"
];
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = function () { reject(new Error('Failed to load ' + src)); };
      document.body.appendChild(el);
    });
  }
  function loadPartial(el) {
    return fetch(el.getAttribute('data-src'))
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load ' + el.getAttribute('data-src'));
        return r.text();
      })
      .then(function (html) { el.outerHTML = html; });
  }
  var partials = Array.prototype.slice.call(document.querySelectorAll('[data-page-partial]'));
  Promise.all(partials.map(loadPartial))
    .then(function () {
      return SCRIPTS.reduce(function (chain, src) {
        return chain.then(function () { return loadScript(src); });
      }, Promise.resolve());
    })
    .catch(function (err) {
      console.error(err);
      var box = document.createElement('p');
      box.textContent = 'Failed to load site content. Please reload.';
      document.body.appendChild(box);
    });
})();
