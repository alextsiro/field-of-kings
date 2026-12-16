// Issue 117: the service worker, registered after the load (outside T3.6); offline, the online buttons are off.
(function () {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener('load', function () {
      setTimeout(function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); }, 4000);
    });
  }
  var menu = document.querySelector('#intro .menu');
  var note = document.createElement('p');
  note.id = 'siteOffline'; note.className = 'note'; note.style.display = 'none';
  note.textContent = 'You are offline: online play needs the network. Battles against the computer and the lesson play without it.';
  if (menu) menu.parentNode.insertBefore(note, menu.nextSibling);
  function line() {
    var off = navigator.onLine === false;
    note.style.display = off ? '' : 'none';
    ['hostBtn', 'joinBtn', 'findBtn'].forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) return;
      b.disabled = off;
      if (off) b.title = 'Online play needs the network'; else b.removeAttribute('title');
    });
  }
  addEventListener('online', line); addEventListener('offline', line);
  line();
  var about = document.querySelector('#siteAbout .version');
  if (about) {
    var p = document.createElement('p');
    p.textContent = 'To start without a connection, your browser also keeps a copy of this page and its lettering.';
    about.parentNode.insertBefore(p, about);
  }
})();
