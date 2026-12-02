// Runs in the head, before the game's script (step 1.9). build.mjs puts `window.__BUILD = "..."` on the line above.
// A script error shows a message with a Reload button: an error inside the game's frame loop stops the game,
// and without this the page would just freeze. The game counts errors in window.__stats itself.
(function () {
  var box = null;
  function show(detail) {
    if (box) return;
    var put = function () {
      if (box) return;
      box = document.createElement('div');
      box.id = 'siteError';
      box.setAttribute('role', 'alert');
      box.innerHTML = '<b>The game hit an error and may have stopped.</b>' +
        '<p>Reload the page to carry on. Your menu choices are kept.</p><p class="detail"></p>' +
        '<div class="row"><button type="button" data-act="reload">Reload the page</button>' +
        '<button type="button" class="ghost" data-act="close">Close</button></div>';
      box.querySelector('.detail').textContent = String(detail || '').slice(0, 200);
      box.addEventListener('click', function (e) {
        var act = e.target && e.target.getAttribute && e.target.getAttribute('data-act');
        if (act === 'reload') location.reload();
        else if (act === 'close') box.hidden = true;
      });
      document.body.appendChild(box);
      box.querySelector('button').focus();
    };
    if (document.body) put(); else addEventListener('DOMContentLoaded', put);
  }
  addEventListener('error', function (e) {
    // Errors from browser extensions come from other addresses: not the game's, so not shown.
    if (e.filename && e.filename.indexOf(location.origin) !== 0) return;
    show(e.message);
  });
  addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    show(r && r.message || r);
  });
})();
