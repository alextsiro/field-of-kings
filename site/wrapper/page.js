// Runs after the game's HTML and before the game's script.
(function () {
  // ---- 1.7 Phones and small windows: the game needs room on the screen ----
  // With a mouse: a window at least 800 by 500. Touch only (issue 26, a proposal put to the owner): a tablet, a screen
  // whose shorter side is at least 700 pixels and longer side at least 1000 (an iPad mini upright, 744 x 1133, plays;
  // every phone, upright or turned, gets the notice).
  var notice = document.getElementById('siteNotice');
  var noticeText = document.getElementById('siteNoticeText');
  var fine = matchMedia('(any-pointer: fine)'), hover = matchMedia('(any-hover: hover)');
  var blocked = false;
  function check() {
    var touchOnly = !fine.matches && !hover.matches;
    var small = touchOnly ? Math.min(innerWidth, innerHeight) < 700 || Math.max(innerWidth, innerHeight) < 1000
      : innerWidth < 800 || innerHeight < 500;
    blocked = small;
    notice.hidden = !blocked;
    noticeText.textContent = touchOnly
      ? 'This screen is too small for the game. Open this page on a tablet or a computer to play.'
      : 'This game needs a mouse and keyboard, and a window at least 800 by 500 pixels. Make the window larger to play.';
    // Nothing behind the notice can be clicked, focused or read out while it shows.
    for (var el = document.body.firstElementChild; el; el = el.nextElementSibling) {
      if (el !== notice && el.tagName !== 'SCRIPT') el.inert = blocked;
    }
  }
  // Keys go to the game's own listeners; stop them while the notice shows.
  ['keydown', 'keyup'].forEach(function (t) {
    addEventListener(t, function (e) { if (blocked) e.stopImmediatePropagation(); }, true);
  });
  addEventListener('resize', check);
  if (fine.addEventListener) { fine.addEventListener('change', check); hover.addEventListener('change', check); }
  check();
  // The game appends elements later (the debug overlay, toasts): keep them inert too while the notice shows.
  new MutationObserver(function () { if (blocked) check(); }).observe(document.body, { childList: true });

  // ---- 1.8 About this game, a small link on the main menu ----
  var card = document.querySelector('#intro .card');
  var about = document.getElementById('siteAbout');
  if (card && about) {
    var p = document.createElement('p');
    p.className = 'note siteLinks';
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'siteAboutBtn'; b.textContent = 'About this game';
    b.addEventListener('click', function () { about.showModal(); });
    p.appendChild(b);
    card.appendChild(p);
    about.querySelector('[data-act="close"]').addEventListener('click', function () { about.close(); });
    // A click on the dark backdrop closes it too.
    about.addEventListener('click', function (e) { if (e.target === about) about.close(); });
    var v = about.querySelector('.version');
    if (v) v.textContent = 'Version ' + (window.__BUILD || 'dev');
  }
  // ---- Visitor counts (issue 30): one page view, a bodyless POST to this site's /v, counted by the Worker as a daily
  // total. It sends nothing about the visitor, and any failure is ignored: the page loads and plays the same without it.
  try { fetch('/v', { method: 'POST', keepalive: true, credentials: 'omit', cache: 'no-store' }).catch(function () {}); } catch (e) { /* not counted */ }
  // ---- Battle counts (issue 130): on the page that runs a battle (solo, or the host's page; never a friend's or a
  // watcher's), one bodyless POST /b?started-<play>-<mode> when it starts and one POST /b?finished-<play>-<mode> when its
  // end screen first shows, so at most two requests a battle. The game file is left as it is: once its script has run,
  // its own startBattle, startBattleN and showEnd (global functions, so the game's calls reach these) are wrapped here,
  // and the mode is read from its globals (KIND, tut, chal) just after the start, where the lesson and a challenge have
  // set theirs. Offline nothing is sent and nothing is kept for later; any failure is ignored.
  var KINDS = ['solo-classic', 'solo-team', 'solo-bots', 'solo-ffa', 'solo-challenge', 'solo-lesson', 'online-classic', 'online-team', 'online-bots', 'online-ffa'];
  var fought = null;   // the battle this page runs: { k: its kind once known, done: its finish sent }
  // true when the request went out (so a battle started offline never sends a finish without its start)
  function sendBattle(what) {
    if (navigator.onLine === false) return false;
    try { fetch('/b?' + what, { method: 'POST', keepalive: true, credentials: 'omit', cache: 'no-store' }).catch(function () {}); return true; } catch (e) { return false; }
  }
  function battleKind(m) {
    try {
      /* global KIND, tut, chal */
      var k = (m === 'host' ? 'online-' : 'solo-') + (tut ? 'lesson' : chal ? 'challenge' : KIND);
      return KINDS.indexOf(k) >= 0 ? k : null;
    } catch (e) { return null; }
  }
  addEventListener('DOMContentLoaded', function () {
    ['startBattle', 'startBattleN'].forEach(function (name) {
      var start = window[name];
      if (typeof start !== 'function') return;
      window[name] = function (m) {
        var out = start.apply(this, arguments);
        var b = fought = m === 'solo' || m === 'host' ? { k: null, done: false } : null;
        if (b) setTimeout(function () { var k = fought === b && battleKind(m); if (k && sendBattle('started-' + k)) b.k = k; }, 0);
        return out;
      };
    });
    var end = window.showEnd;
    if (typeof end === 'function') window.showEnd = function () {
      var out = end.apply(this, arguments), b = fought;
      if (b && b.k && !b.done) { b.done = true; sendBattle('finished-' + b.k); }
      return out;
    };
  });
  // (The Phase 1 fix of the note under the menu buttons is gone: the room stand-in gives the game a room, so the game
  // writes the website's own note.)
})();
