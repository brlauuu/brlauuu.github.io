// Share a quote (#78). Selecting text in a post shows a small button by the
// selection; it copies the selected text in quotation marks, a blank line and
// "Read the rest at <address of the post>" in the post's language. The button
// is written by _includes/quote-share.html (posts only) with its strings in
// every language; this script only places it and copies.
(() => {
  const GAP = 8;        // px between the selection and the button
  const EDGE = 8;       // px kept free at the viewport edges
  const SETTLE = 150;   // ms the selection must rest before the button shows
  const DONE = 1200;    // ms the "Copied" state stays

  // The selection as one line of text.
  function cleanText(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  // What goes to the clipboard; '' when the selection holds no text.
  function quoteFor(text, readLine, url) {
    const quote = cleanText(text);
    return quote ? `"${quote}"\n\n${readLine} ${url}` : '';
  }

  // The post's address as the reader sees it, without query or fragment.
  function shareUrl(loc) {
    return loc.origin + loc.pathname;
  }

  // Viewport position of the button: centred above the selection's first line,
  // or under its last line when `below` (touch screens, where the system menu
  // sits above). Flips when that side has no room and stays inside the viewport.
  function place(first, last, size, viewport, below) {
    const above = first.top - size.height - GAP;
    const under = last.bottom + GAP;
    const fitsAbove = above >= EDGE;
    const fitsUnder = under + size.height <= viewport.height - EDGE;
    const goUnder = below ? (fitsUnder || !fitsAbove) : (!fitsAbove && fitsUnder);
    const line = goUnder ? last : first;
    const clamp = (v, max) => Math.max(EDGE, Math.min(v, max - EDGE));
    return {
      left: clamp((line.left + line.right) / 2 - size.width / 2, viewport.width - size.width),
      top: clamp(goUnder ? under : above, viewport.height - size.height),
    };
  }

  function init(doc, win) {
    const button = doc.getElementById('quote-share');
    const post = doc.querySelector('.post');
    if (!button || !post) return;

    const BLOCKS = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, br, div, tr';
    let text = '';          // the quote the button stands for
    let pressed = false;    // pointer is down on the page: the selection is still moving
    let settle = 0;
    let done = 0;

    // The selected text without footnote numbers and open side notes; a space
    // stands for each block boundary so paragraphs do not run together.
    function selectedText(range) {
      const part = range.cloneContents();
      part.querySelectorAll('sup[role="doc-noteref"], .sidenote').forEach((el) => el.remove());
      part.querySelectorAll(BLOCKS).forEach((el) => el.after(' '));
      return cleanText(part.textContent);
    }

    function hide() {
      win.clearTimeout(done);
      button.hidden = true;
      button.classList.remove('is-done');
      text = '';
    }

    function update() {
      const selection = win.getSelection();
      const range = selection && selection.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
      if (!range || !post.contains(range.commonAncestorContainer)) { hide(); return; }
      const selected = selectedText(range);
      const rects = range.getClientRects();
      if (!selected || !rects.length) { hide(); return; }
      win.clearTimeout(done);
      button.classList.remove('is-done');
      text = selected;
      button.hidden = false;
      const size = button.getBoundingClientRect();
      const at = place(rects[0], rects[rects.length - 1], size,
        { width: doc.documentElement.clientWidth, height: win.innerHeight },
        win.matchMedia('(pointer: coarse)').matches);
      // Document coordinates, so the button scrolls with the text.
      button.style.left = `${Math.round(at.left + win.scrollX)}px`;
      button.style.top = `${Math.round(at.top + win.scrollY)}px`;
    }

    function schedule() {
      win.clearTimeout(settle);
      settle = win.setTimeout(() => { if (!pressed) update(); }, SETTLE);
    }

    function copied() {
      button.classList.add('is-done');
      done = win.setTimeout(hide, DONE);
    }

    function copy() {
      const payload = quoteFor(text, button.dataset.read, shareUrl(win.location));
      if (!payload) return;
      if (win.navigator.clipboard && win.navigator.clipboard.writeText) {
        win.navigator.clipboard.writeText(payload).then(copied, hide);
        return;
      }
      // Older browsers: copy out of a hidden field.
      const field = doc.createElement('textarea');
      field.value = payload;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      doc.body.appendChild(field);
      field.select();
      let ok = false;
      try { ok = doc.execCommand('copy'); } catch (err) { ok = false; }
      field.remove();
      if (ok) copied(); else hide();
    }

    // Pressing the button must not drop the selection it stands for, and a
    // selection that collapses under the press must not hide it before the click.
    button.addEventListener('pointerdown', (event) => { event.preventDefault(); win.clearTimeout(settle); });
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', copy);

    doc.addEventListener('pointerdown', (event) => {
      if (button.contains(event.target)) return;
      pressed = true;
      hide();
    });
    doc.addEventListener('pointerup', (event) => {
      if (button.contains(event.target)) return;
      pressed = false;
      schedule();
    });
    doc.addEventListener('pointercancel', () => { pressed = false; });
    doc.addEventListener('selectionchange', () => {
      if (button.classList.contains('is-done')) return;
      schedule();
    });
    doc.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
    win.addEventListener('resize', () => { if (!button.hidden) update(); }, { passive: true });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { cleanText, quoteFor, shareUrl, place, GAP, EDGE };
  } else if (typeof document !== 'undefined') {
    init(document, window);
  }
})();
