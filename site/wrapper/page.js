// Runs after the game's HTML and before the game's script.
(function () {
  // ---- 1.7 Phones and small windows: the game needs a mouse, a keyboard and room on the screen ----
  var notice = document.getElementById('siteNotice');
  var noticeText = document.getElementById('siteNoticeText');
  var fine = matchMedia('(any-pointer: fine)'), hover = matchMedia('(any-hover: hover)');
  var blocked = false;
  function check() {
    var touchOnly = !fine.matches && !hover.matches;
    var small = innerWidth < 800 || innerHeight < 500;
    blocked = touchOnly || small;
    notice.hidden = !blocked;
    noticeText.textContent = touchOnly
      ? 'This game needs a mouse and keyboard. Open this page on a computer to play.'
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

  // ---- The note under the menu buttons, until online play comes to the site (Phase 2) ----
  // Without a room the game says online play works on the published page when signed in: wrong here.
  var note = document.getElementById('mpNote');
  var ARTIFACT_NOTE = 'Online play with a friend works on the published page, when you are both signed in.';
  if (note) {
    var fix = function () { if (note.textContent === ARTIFACT_NOTE) note.textContent = 'Online play is not on this site yet.'; };
    new MutationObserver(fix).observe(note, { childList: true, characterData: true, subtree: true });
    fix();
  }
})();
