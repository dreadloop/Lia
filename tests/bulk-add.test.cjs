const test = require('node:test');
const assert = require('node:assert/strict');
const { displayAddress, planEntries, splitEntries, statusMessage, submitLabel } = require('../bulk-add-policy.js');
const { canonicalShortcutUrl, isAddableShortcutUrl, shortcutUrlProblem } = require('../url-policy.js');
const { linksFromText } = require('../shortcut-copy-policy.js');
const { isSiteName, siteNameProblem, splitAddresses } = require('../tour-policy.js');

const MAX = 2048;
const isLink = (text) => Boolean(linksFromText(text, {
  canonicalUrl: canonicalShortcutUrl, isSupportedUrl: (url) => isAddableShortcutUrl(url, MAX), maxLineLength: MAX
}));
const split = (text, limit) => splitEntries(text, { splitAddresses, isLink, limit });
const plan = (entries, { knownUrls = [], room = 10 } = {}) => planEntries(entries, {
  knownUrls, room, canonicalUrl: canonicalShortcutUrl, maxLength: MAX, isSiteName, siteNameProblem, shortcutUrlProblem
});
const statuses = (rows) => rows.map(({ status }) => status);

test('each line is an entry, and blank lines are not', () => {
  assert.deepEqual(split(' one.test \r\n\n two.test\r'), ['one.test', 'two.test']);
  assert.deepEqual(split(''), []);
});

test('a line splits only when every piece is a link', () => {
  assert.deepEqual(split('one.test, two.test;three.test https://four.test/a,b'), ['one.test', 'two.test', 'three.test', 'https://four.test/a,b']);
  assert.deepEqual(split('hacker news'), ['hacker news']);
  assert.deepEqual(split('example.com/a b'), ['example.com/a b']);
  assert.deepEqual(split('one.test,'), ['one.test']);
});

test('splitting stops at the limit', () => {
  assert.deepEqual(split('a.test\nb.test c.test\nd.test', 2), ['a.test', 'b.test']);
});

test('addresses show without https and a bare trailing slash', () => {
  assert.equal(displayAddress('https://one.test/'), 'one.test');
  assert.equal(displayAddress('https://one.test/a/'), 'one.test/a/');
  assert.equal(displayAddress('http://one.test/'), 'http://one.test');
});

test('invalid entries keep their text and say why', () => {
  const rows = plan(['hacker news', 'youtube', 'ftp://files.test', `one.test/${'a'.repeat(MAX)}`, 'localhost', 'http://intranet']);
  assert.deepEqual(rows.map(({ note }) => note), [
    'Not a web address', 'Not a full address', 'Only http and https links', 'Too long', '', ''
  ]);
  assert.equal(rows[0].label, 'hacker news');
  assert.equal(rows[1].problem, 'Enter the full address, such as youtube.com.');
  assert.match(rows[0].problem, /isn't a web address/);
});

test('duplicates of the page or an earlier row take no cell', () => {
  const rows = plan(['ONE.test', 'two.test', 'https://two.test/', 'three.test', 'four.test'], {
    knownUrls: ['https://one.test/'], room: 2
  });
  assert.deepEqual(statuses(rows), ['duplicate', 'ready', 'duplicate', 'ready', 'no-room']);
  assert.deepEqual(rows.map(({ url }) => url).slice(1, 2), ['https://two.test/']);
});

test('the status counts what will not be added', () => {
  const rows = plan(['one.test', 'one.test', 'two.test', 'three.test', 'ftp://x.test'], { room: 1 });
  assert.equal(statusMessage(rows), '1 invalid, no room for 2, 1 already added.');
  assert.equal(statusMessage(rows, { added: 5 }), 'Added 5. 1 invalid, no room for 2, 1 already added.');
  assert.equal(statusMessage(plan(['one.test'], { room: 0 })), 'No room for 1.');
  assert.equal(statusMessage(plan(['one.test'])), '');
});

test('the button counts what it adds', () => {
  assert.equal(submitLabel(0), 'Add shortcuts');
  assert.equal(submitLabel(1), 'Add 1 shortcut');
  assert.equal(submitLabel(6), 'Add 6 shortcuts');
});
