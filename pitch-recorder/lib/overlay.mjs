// Injected fake-cursor overlay: an SVG arrow pointer that glides via CSS
// transitions plus a click ripple. The ripple style is parametrizable so the
// demo recording can match final_registration_demo.html exactly while the old
// pitch stays pixel-identical (LEGACY_STYLE).
// The portal is a SPA (client-side routing keeps the document alive), but the
// injection is self-healing anyway: ensureOverlay() re-creates it if missing.

export const LEGACY_STYLE = {
  ripple: `
    .pitch-ripple {
      position: fixed; width: 14px; height: 14px; margin: -7px 0 0 -7px;
      border-radius: 50%; border: 3px solid rgba(16, 185, 129, 0.9);
      pointer-events: none; z-index: 2147483646;
      animation: pitch-ripple 650ms ease-out forwards;
    }
    @keyframes pitch-ripple {
      0%   { transform: scale(0.6); opacity: 0.95; }
      100% { transform: scale(4.2); opacity: 0; }
    }
  `,
};

// Mirrors the mock's #cursor .ripple: 40px circle, 2px emerald border,
// scale(.2)→scale(1) over 0.5s ease-out.
export const DEMO_CURSOR_STYLE = {
  ripple: `
    .pitch-ripple {
      position: fixed; width: 40px; height: 40px; margin: -20px 0 0 -20px;
      border-radius: 50%; border: 2px solid #10b981;
      pointer-events: none; z-index: 2147483646;
      animation: pitch-ripple 500ms ease-out forwards;
    }
    @keyframes pitch-ripple {
      0%   { transform: scale(0.2); opacity: 0.9; }
      100% { transform: scale(1); opacity: 0; }
    }
  `,
};

function makeSnippet(style) {
  return `
(() => {
  const run = () => {
  if (document.getElementById('pitch-cursor')) return;

  const style = document.createElement('style');
  style.id = 'pitch-cursor-style';
  style.textContent = \`
    #pitch-cursor {
      position: fixed; left: 0; top: 0; width: 22px; height: 22px;
      margin: -3px 0 0 -5px;
      pointer-events: none; z-index: 2147483647;
      opacity: 0; transition: transform 600ms cubic-bezier(.5,.05,.2,1), opacity 400ms ease;
      will-change: transform;
    }
    #pitch-cursor svg {
      width: 22px; height: 22px; display: block;
      filter: drop-shadow(0 1px 2px rgba(0,0,0,0.4));
    }
    ${style.ripple}
  \`;
  document.head.appendChild(style);

  const cur = document.createElement('div');
  cur.id = 'pitch-cursor';
  cur.innerHTML =
    '<svg viewBox="0 0 24 24" fill="#fff" stroke="#1f2937" stroke-width="1.5">' +
    '<path d="M5.5 3.2 19 12l-6 1.3 3.2 6.2-2.6 1.3-3.2-6.2L5.5 19z"/></svg>';
  document.body.appendChild(cur);

  window.__pitch = {
    x: 0, y: 0,
    move(x, y, ms) {
      cur.style.transitionDuration = ms + 'ms, 400ms';
      cur.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      this.x = x; this.y = y;
    },
    teleport(x, y) {
      cur.style.transitionDuration = '0ms, 400ms';
      cur.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      void cur.offsetWidth;
      this.x = x; this.y = y;
    },
    show() { cur.style.opacity = '1'; },
    hide() { cur.style.opacity = '0'; },
    ripple(x, y) {
      const r = document.createElement('div');
      r.className = 'pitch-ripple';
      r.style.left = x + 'px'; r.style.top = y + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    },
  };
  };
  if (document.body) run();
  else document.addEventListener('DOMContentLoaded', run);
})();
`;
}

let currentSnippet = makeSnippet(LEGACY_STYLE);

export async function ensureOverlay(page) {
  await page.evaluate(currentSnippet);
}

export async function installOverlay(page, style = LEGACY_STYLE) {
  currentSnippet = makeSnippet(style);
  await page.evaluateOnNewDocument(currentSnippet);
  await ensureOverlay(page);
}
