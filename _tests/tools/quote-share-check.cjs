// Usage: node _tests/tools/quote-share-check.cjs <base url>
// Selects text in a post and checks the quote button: where it shows, what it
// copies in each language, that footnote numbers stay out, that it hides again
// and that pages which are not posts have none.
// Prints ok/FAIL per check and exits non-zero on any FAIL.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = (process.argv[2] ?? 'http://localhost:4141').replace(/\/$/, '');
const post = '2026-10-03/the-bottleneck-moved';
let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); };

// Select from the start of the post's nth body paragraph without a footnote
// reference to `chars` characters into its text, and let the button settle.
const select = async (page, nth, chars) => {
  await page.evaluate(({ nth, chars }) => {
    const p = [...document.querySelectorAll('.post > p')].filter((el) => !el.classList.contains('ai-notice') && !el.querySelector('sup'))[nth];
    p.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    range.setStart(p, 0);
    let left = chars, node;
    while ((node = walker.nextNode())) {
      if (node.data.length >= left) { range.setEnd(node, left); break; }
      left -= node.data.length;
    }
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }, { nth, chars });
  await page.waitForTimeout(350);
};
const state = (page) => page.evaluate(() => {
  const b = document.getElementById('quote-share');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  const s = getSelection();
  const rects = s.rangeCount ? s.getRangeAt(0).getClientRects() : [];
  return {
    hidden: b.hidden, text: b.innerText.trim(),
    box: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
    first: rects.length ? { top: rects[0].top, bottom: rects[0].bottom } : null,
    last: rects.length ? { top: rects[rects.length - 1].top, bottom: rects[rects.length - 1].bottom } : null,
    width: document.documentElement.clientWidth,
  };
});
const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
  const page = await context.newPage();

  await page.goto(`${base}/en/${post}?from=test#fn:1`, { waitUntil: 'networkidle' });
  let s = await state(page);
  ok('button exists on a post and starts hidden', s && s.hidden);

  await select(page, 2, 60);
  s = await state(page);
  ok('selecting text shows the button', !s.hidden, s.text);
  ok('button reads Copy quote', s.text === 'Copy quote', s.text);
  ok('button sits above the selection', s.box.bottom <= s.first.top && s.first.top - s.box.bottom < 20, JSON.stringify(s.box));
  ok('button is inside the viewport', s.box.left >= 0 && s.box.right <= s.width && s.box.top >= 0);

  await page.click('#quote-share');
  await page.waitForTimeout(100);
  const copied = await clipboard(page);
  const expected = await page.evaluate(() => getSelection().toString().replace(/\s+/g, ' ').trim());
  ok('selection survives the click', expected.length > 20, expected);
  ok('clipboard holds the quote, a blank line and the link without query or fragment',
    copied === `"${expected}"\n\nRead the rest at ${base}/en/${post}`, JSON.stringify(copied));
  ok('button says Copied', (await state(page)).text === 'Copied');
  await page.waitForTimeout(1500);
  ok('button hides after copying', (await state(page)).hidden);

  // The first paragraph under "Silos and data access" cites footnote 1 after its first word.
  await page.evaluate(() => {
    const p = document.querySelector('sup[role="doc-noteref"]').closest('p');
    p.scrollIntoView({ block: 'center' });
    const range = document.createRange();
    range.selectNodeContents(p);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.waitForTimeout(350);
  await page.click('#quote-share');
  await page.waitForTimeout(100);
  const withNote = await clipboard(page);
  const raw = await page.evaluate(() => document.querySelector('sup[role="doc-noteref"]').closest('p').textContent);
  ok('the paragraph text holds a footnote number', /^\s*\S+?\d/.test(raw), raw.slice(0, 20));
  ok('footnote numbers stay out of the quote', /^"[^\d"]+ /.test(withNote) && !/^"\S*\d/.test(withNote), withNote.slice(0, 40));

  await select(page, 2, 60);
  ok('button shows again for a new selection', !(await state(page)).hidden);
  await page.keyboard.press('Escape');
  ok('Escape hides the button', (await state(page)).hidden);
  await select(page, 2, 60);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.waitForTimeout(350);
  ok('clearing the selection hides the button', (await state(page)).hidden);

  // A selection outside the post body (the nav) shows nothing.
  await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.nav'));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await page.waitForTimeout(350);
  ok('a selection outside the post shows no button', (await state(page)).hidden);

  for (const [lang, line, label] of [['yu', 'Ceo tekst na', 'Kopiraj citat'], ['sr', 'Цео текст на', 'Копирај цитат']]) {
    await page.evaluate((l) => localStorage.setItem('lang', l), lang);
    await page.goto(`${base}/${lang}/${post}`, { waitUntil: 'networkidle' });
    await select(page, 2, 60);
    s = await state(page);
    ok(`${lang}: button reads ${label}`, s.text === label, s.text);
    await page.click('#quote-share');
    await page.waitForTimeout(100);
    const text = await clipboard(page);
    ok(`${lang}: link line is in the post's language`, text.endsWith(`\n\n${line} ${base}/${lang}/${post}`), JSON.stringify(text.slice(-80)));
  }

  await page.goto(`${base}/about`, { waitUntil: 'networkidle' });
  ok('About has no quote button', (await state(page)) === null);
  await context.close();

  // Touch screen at 375 px: the button goes under the selection, inside the screen.
  const phone = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const small = await phone.newPage();
  await small.goto(`${base}/en/${post}`, { waitUntil: 'networkidle' });
  await select(small, 2, 60);
  s = await state(small);
  ok('phone: button shows', !s.hidden);
  ok('phone: button sits under the selection', s.box.top >= s.last.bottom, JSON.stringify(s.box));
  ok('phone: button is inside the screen', s.box.left >= 0 && s.box.right <= s.width, JSON.stringify(s.box));

  await browser.close();
  process.exit(failed ? 1 : 0);
})();
