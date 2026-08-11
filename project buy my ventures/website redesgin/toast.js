// toast.js
//
// Every one of your 34 HTML pages has <script src="toast.js"></script>, but
// the file is not in the repository. Each page is currently throwing a 404
// and falling back to alert() wherever the code checks for window.showToast.
// This is that file.
//
// Plain script, not a module — it must define window.showToast before the
// inline page scripts run, so keep it loaded the way it already is.

(function () {
  'use strict';

  var HOST_ID = 'bmv-toast-host';

  function host() {
    var el = document.getElementById(HOST_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = HOST_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = [
      'position:fixed', 'z-index:99999', 'top:24px', 'right:24px',
      'display:flex', 'flex-direction:column', 'gap:10px',
      'max-width:min(380px,calc(100vw - 48px))', 'pointer-events:none'
    ].join(';');
    document.body.appendChild(el);
    return el;
  }

  var PALETTE = {
    success: { bar: '#2BC48F', glyph: '✓' },
    error:   { bar: '#EF4444', glyph: '!' },
    info:    { bar: '#E2A03F', glyph: 'i' }
  };

  window.showToast = function (message, kind, ms) {
    var tone = PALETTE[kind] || PALETTE.info;
    var t = document.createElement('div');
    t.style.cssText = [
      'pointer-events:auto', 'display:flex', 'align-items:flex-start', 'gap:12px',
      'background:#121C18', 'color:#EDF3F0',
      'border:1px solid #2A3833', 'border-left:3px solid ' + tone.bar,
      'border-radius:14px', 'padding:14px 16px',
      'font:500 14px/1.45 Inter,system-ui,sans-serif',
      'box-shadow:0 24px 48px -20px rgba(0,0,0,.85)',
      'opacity:0', 'transform:translateX(16px)',
      'transition:opacity .22s cubic-bezier(.22,.61,.36,1),transform .22s cubic-bezier(.22,.61,.36,1)'
    ].join(';');

    var badge = document.createElement('span');
    badge.textContent = tone.glyph;
    badge.style.cssText = [
      'flex:0 0 20px', 'height:20px', 'border-radius:50%',
      'background:' + tone.bar, 'color:#080C0B',
      'display:grid', 'place-items:center',
      'font:700 12px/1 Inter,sans-serif', 'margin-top:1px'
    ].join(';');

    var body = document.createElement('span');
    body.textContent = String(message);
    body.style.flex = '1';

    var close = document.createElement('button');
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Dismiss');
    close.style.cssText = [
      'background:none', 'border:0', 'color:#6B7873', 'cursor:pointer',
      'font-size:13px', 'padding:0', 'line-height:1'
    ].join(';');

    t.appendChild(badge); t.appendChild(body); t.appendChild(close);
    host().appendChild(t);

    requestAnimationFrame(function () {
      t.style.opacity = '1';
      t.style.transform = 'translateX(0)';
    });

    var timer = setTimeout(dismiss, ms || 4200);
    close.addEventListener('click', function () { clearTimeout(timer); dismiss(); });

    function dismiss() {
      t.style.opacity = '0';
      t.style.transform = 'translateX(16px)';
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 240);
    }
  };
})();
