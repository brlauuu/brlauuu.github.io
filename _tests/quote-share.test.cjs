const test = require('node:test');
// Loose assert: objects built inside the vm sandbox have their own Object.prototype.
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../assets/js/quote-share.js'), 'utf8');

function load() {
  const module = { exports: {} };
  vm.runInNewContext(script, { module, Object });
  return module.exports;
}

test('cleanText trims the selection and folds line breaks and runs of spaces into one space', () => {
  const { cleanText } = load();
  assert.equal(cleanText('  Normally, silos are not created on purpose. '), 'Normally, silos are not created on purpose.');
  assert.equal(cleanText('one\n\ntwo\t three\u00a0four'), 'one two three four');
  assert.equal(cleanText(' \n '), '');
  assert.equal(cleanText(undefined), '');
});

test('quoteFor puts the quote in quotation marks and the link on its own line after a blank one', () => {
  const { quoteFor } = load();
  assert.equal(
    quoteFor('Normally, silos are not created on purpose. ', 'Read the rest at', 'https://brlauuu.dev/en/2026-10-03/the-bottleneck-moved'),
    '"Normally, silos are not created on purpose."\n\nRead the rest at https://brlauuu.dev/en/2026-10-03/the-bottleneck-moved',
  );
  assert.equal(
    quoteFor('Silosi ne nastaju namerno.', 'Ceo tekst na', 'https://brlauuu.dev/yu/x'),
    '"Silosi ne nastaju namerno."\n\nCeo tekst na https://brlauuu.dev/yu/x',
  );
});

test('quoteFor gives nothing for a selection that holds no text', () => {
  const { quoteFor } = load();
  assert.equal(quoteFor('  \n', 'Read the rest at', 'https://example.test/p'), '');
});

test('shareUrl is the address of the page without query or fragment', () => {
  const { shareUrl } = load();
  assert.equal(
    shareUrl({ origin: 'https://brlauuu.dev', pathname: '/en/2026-10-03/the-bottleneck-moved', search: '?x=1', hash: '#fn:2' }),
    'https://brlauuu.dev/en/2026-10-03/the-bottleneck-moved',
  );
});

const size = { width: 100, height: 30 };
const viewport = { width: 1000, height: 800 };

test('place centres the button above the first line of the selection', () => {
  const { place, GAP } = load();
  const first = { left: 400, right: 600, top: 300, bottom: 320 };
  const last = { left: 200, right: 500, top: 360, bottom: 380 };
  assert.deepEqual(place(first, last, size, viewport, false), { left: 450, top: 300 - 30 - GAP });
});

test('place goes under the last line when asked to, as on touch screens', () => {
  const { place, GAP } = load();
  const first = { left: 400, right: 600, top: 300, bottom: 320 };
  const last = { left: 200, right: 500, top: 360, bottom: 380 };
  assert.deepEqual(place(first, last, size, viewport, true), { left: 300, top: 380 + GAP });
});

test('place flips to the other side when the preferred one has no room', () => {
  const { place, GAP } = load();
  const nearTop = { left: 400, right: 600, top: 10, bottom: 30 };
  assert.deepEqual(place(nearTop, nearTop, size, viewport, false), { left: 450, top: 30 + GAP });
  const nearBottom = { left: 400, right: 600, top: 770, bottom: 790 };
  assert.deepEqual(place(nearBottom, nearBottom, size, viewport, true), { left: 450, top: 770 - 30 - GAP });
});

test('place keeps the button inside the viewport', () => {
  const { place, EDGE } = load();
  const left = { left: 0, right: 40, top: 300, bottom: 320 };
  assert.equal(place(left, left, size, viewport, false).left, EDGE);
  const right = { left: 960, right: 1000, top: 300, bottom: 320 };
  assert.equal(place(right, right, size, viewport, false).left, 1000 - 100 - EDGE);
  // A selection taller than the screen: neither side has room, stay on screen.
  const first = { left: 400, right: 600, top: -500, bottom: -480 };
  const last = { left: 400, right: 600, top: 1200, bottom: 1220 };
  assert.equal(place(first, last, size, viewport, false).top, EDGE);
  assert.equal(place(first, last, size, viewport, true).top, 800 - 30 - EDGE);
});
