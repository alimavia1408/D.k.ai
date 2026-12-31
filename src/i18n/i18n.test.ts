import assert from 'node:assert/strict';
import test from 'node:test';
import { translatePhraseToUrdu } from './urduDomBridge';
import { ENGLISH_USER_MANUAL } from '../data/manualEnglish';
import { URDU_USER_MANUAL } from '../data/manualUrdu';
import { APP_MESSAGES } from './translations';

test('translatePhraseToUrdu translates exact navigation and UI labels', () => {
  assert.equal(translatePhraseToUrdu('Dashboard'), 'ڈیش بورڈ');
  assert.equal(translatePhraseToUrdu('Counter Billing / POS'), 'کاؤنٹر بلنگ / پی او ایس');
  assert.equal(translatePhraseToUrdu('Products'), 'مصنوعات');
  assert.equal(translatePhraseToUrdu('Refunds'), 'واپسی / ریفنڈ');
  assert.equal(translatePhraseToUrdu('Settings'), 'سیٹنگز');
  assert.equal(translatePhraseToUrdu('Help & Manual'), 'مدد اور صارف دستی');
  assert.equal(translatePhraseToUrdu('Complete Sale'), 'فروخت مکمل کریں');
});

test('translatePhraseToUrdu handles dynamic counters and banners', () => {
  const receipts = translatePhraseToUrdu('2 total POS receipts') ?? '';
  assert.match(receipts, /2/);
  assert.match(receipts, /[\u0600-\u06FF]/);
  const completeSale = translatePhraseToUrdu('COMPLETE SALE · RS. 1,750') ?? '';
  assert.match(completeSale, /1,750/);
  assert.match(completeSale, /فروخت مکمل کریں/);
  const offline = translatePhraseToUrdu('Offline · 3') ?? '';
  assert.match(offline, /آف لائن/);
  assert.match(offline, /3/);
  const queue = translatePhraseToUrdu('Open Sync Queue (2)') ?? '';
  assert.match(queue, /2/);
  assert.match(queue, /[\u0600-\u06FF]/);
  const shift = translatePhraseToUrdu('Shift On · 01:12') ?? '';
  assert.match(shift, /شفٹ جاری/);
  assert.match(shift, /01:12/);
});

test('translatePhraseToUrdu preserves codes, numbers, emails, brand, and Urdu text', () => {
  assert.equal(translatePhraseToUrdu('8961001001014'), null);
  assert.equal(translatePhraseToUrdu('DKN-20261231-0001'), null);
  assert.equal(translatePhraseToUrdu('OFF-20261231-0001'), null);
  assert.equal(translatePhraseToUrdu('owner@dukaanai.pk'), null);
  assert.equal(translatePhraseToUrdu('DukaanAI'), null);
  assert.equal(translatePhraseToUrdu('Rs. 1,250'), null);
  assert.equal(translatePhraseToUrdu('12345'), null);
  assert.equal(translatePhraseToUrdu('اردو صارف دستی'), null);
});

test('APP_MESSAGES keeps identical key coverage between English and Urdu', () => {
  const enKeys = Object.keys(APP_MESSAGES.en).sort();
  const urKeys = Object.keys(APP_MESSAGES.ur).sort();
  assert.deepEqual(urKeys, enKeys, 'English and Urdu APP_MESSAGES must have identical keys');
  for (const key of enKeys) {
    assert.ok(APP_MESSAGES.en[key].trim().length > 0, `Empty en message for ${key}`);
    assert.ok(APP_MESSAGES.ur[key].trim().length > 0, `Empty ur message for ${key}`);
  }
});

test('English and Urdu user manuals are two separate 20-chapter documents', () => {
  assert.equal(ENGLISH_USER_MANUAL.language, 'en');
  assert.equal(ENGLISH_USER_MANUAL.dir, 'ltr');
  assert.equal(ENGLISH_USER_MANUAL.pdfFilename, 'DukaanAI-User-Manual-English.pdf');
  assert.equal(ENGLISH_USER_MANUAL.chapters.length, 20);

  assert.equal(URDU_USER_MANUAL.language, 'ur');
  assert.equal(URDU_USER_MANUAL.dir, 'rtl');
  assert.equal(URDU_USER_MANUAL.pdfFilename, 'DukaanAI-User-Manual-Urdu.pdf');
  assert.equal(URDU_USER_MANUAL.chapters.length, 20);

  assert.notEqual(ENGLISH_USER_MANUAL.pdfFilename, URDU_USER_MANUAL.pdfFilename);

  for (let i = 0; i < 20; i++) {
    assert.equal(ENGLISH_USER_MANUAL.chapters[i].number, i + 1);
    assert.equal(URDU_USER_MANUAL.chapters[i].number, i + 1);
    assert.ok(ENGLISH_USER_MANUAL.chapters[i].title.length > 0);
    assert.ok(URDU_USER_MANUAL.chapters[i].title.length > 0);
    assert.ok(ENGLISH_USER_MANUAL.chapters[i].steps.length > 0);
    assert.ok(URDU_USER_MANUAL.chapters[i].steps.length > 0);
    assert.match(URDU_USER_MANUAL.chapters[i].title, /[\u0600-\u06FF]/, 'Urdu chapter title must contain Urdu script');
  }
});

test('Both manuals document actual POS keyboard shortcuts', () => {
  const enShortcuts = ENGLISH_USER_MANUAL.chapters.find((c) => c.number === 9);
  const urShortcuts = URDU_USER_MANUAL.chapters.find((c) => c.number === 9);
  assert.ok(enShortcuts?.table, 'English shortcut chapter must include a table');
  assert.ok(urShortcuts?.table, 'Urdu shortcut chapter must include a table');

  const enBlob = JSON.stringify(enShortcuts.table);
  const urBlob = JSON.stringify(urShortcuts.table);
  for (const key of ['F2', 'F4', 'F8', 'F9', 'Escape']) {
    assert.ok(enBlob.includes(key), `English manual missing shortcut ${key}`);
    assert.ok(urBlob.includes(key), `Urdu manual missing shortcut ${key}`);
  }
});
