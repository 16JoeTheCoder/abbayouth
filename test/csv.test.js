import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, cell, localTime, parseCsv, BOM } from '../apps/sektor/src/host/public/js/shared/csv.js';
import { attendeeCsv } from '../apps/sektor/src/host/public/js/shared/export.js';
import { DEFAULT_FORM } from '../apps/sektor/src/host/public/js/shared/form.js';

test('BOM, CRLF, header', () => {
  const s = toCsv(['a', 'b'], [['1', '2']]);
  assert.ok(s.startsWith(BOM));
  assert.equal(s, BOM + 'a,b\r\n1,2\r\n');
});

test('RFC 4180 quoting', () => {
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('two\nlines'), '"two\nlines"');
  assert.equal(cell(null), '');
  assert.equal(cell(0), '0');
});

test('formula injection guard', () => {
  assert.equal(cell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(cell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(cell('+SUM(1)'), "'+SUM(1)");
  assert.equal(cell('-2+3'), "'-2+3");
  assert.equal(cell('+62812 3456'), '+62812 3456', 'plain phone numbers stay intact');
  assert.equal(cell('-1'), '-1');
  assert.equal(cell('plain'), 'plain');
});

test('local time is WIB, 24h', () => {
  assert.equal(localTime(Date.UTC(2026, 11, 19, 11, 42)), '2026-12-19 18:42');
  assert.equal(localTime(Date.UTC(2026, 11, 19, 17, 5)), '2026-12-20 00:05');
  assert.equal(localTime(null), '');
});

test('parser round-trips our own output', () => {
  const s = toCsv(['a', 'b'], [['x,y', 'q"z'], ['line\nbreak', '']]);
  assert.deepEqual(parseCsv(s), [['a', 'b'], ['x,y', 'q"z'], ['line\nbreak', '']]);
});

test('attendee export: core columns, every question (incl. retired), times last', () => {
  const v1 = structuredClone(DEFAULT_FORM);
  v1.questions.push({ id: 'shirt', type: 'single', label: 'shirt size?', options: [{ value: 's', label: 's' }, { value: 'm', label: 'm' }] });
  const v2 = structuredClone(DEFAULT_FORM); // shirt removed entirely in v2
  v2.questions.find((q) => q.id === 'heard').label = 'how did you find us?';
  const regs = [{ name: 'Alyssa Wong', email: 'a@x.com', whatsapp: '+628123', registered_at: Date.UTC(2026, 10, 1, 3, 0), checked_in_at: null,
    answers: { birthday: '2008-04-09', occupation: 'school', place: 'SMA 1', heard: 'other', 'heard.other': 'tiktok', shirt: 'm' } }];
  const out = attendeeCsv(v2, [v1, v2], regs);
  const [head, row] = out.slice(1).split('\r\n');
  assert.equal(head, 'name,email,whatsapp,when_s_your_birthday,what_do_you_do,where,how_did_you_find_us,shirt_size,registered_at,checked_in_at');
  assert.equal(row, "Alyssa Wong,a@x.com,+628123,09/04/2008,school,SMA 1,other: tiktok,m,2026-11-01 10:00,");
});
