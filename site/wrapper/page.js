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
  // (The Phase 1 fix of the note under the menu buttons is gone: the room stand-in gives the game a room, so the game
  // writes the website's own note.)
})();
