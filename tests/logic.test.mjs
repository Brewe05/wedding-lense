// Checks of the app's pure logic (no Firebase needed). Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateEventBytes, formatBytes, FREE_STORAGE_BYTES, AUTO_CLEAN_AT } from '../src/lib/storageUsage.ts';
import { copyWindow } from '../src/lib/copyWindow.ts';

const settings = { theme: {}, content: {}, layout: {}, drive: { enabled: false, account: '' } };
const photo = (id, extra = {}) => ({ id, guestId: 'g1', guestName: 'Ann', thumb: 'x'.repeat(30_000), createdAt: '2026-12-05T15:00:00Z', ...extra });

test('storage estimate: a photo counts its preview and its full version', () => {
  const one = estimateEventBytes({ photos: [photo('p1', { fullSize: 400_000 })], entries: [], guests: [], stories: [], settings });
  assert.ok(one > 430_000 && one < 520_000, `got ${one}`);
});

test('storage estimate: photos moved to Drive only count their preview', () => {
  const kept = estimateEventBytes({ photos: [photo('p1', { fullSize: 400_000 })], entries: [], guests: [], stories: [], settings });
  const moved = estimateEventBytes({ photos: [photo('p1', { fullSize: 400_000, fullInDrive: true })], entries: [], guests: [], stories: [], settings });
  assert.ok(kept - moved > 400_000, `kept ${kept}, moved ${moved}`);
});

test('storage estimate: older photos without a size use a typical size', () => {
  const b = estimateEventBytes({ photos: [photo('p1')], entries: [], guests: [], stories: [], settings });
  assert.ok(b > 450_000, `got ${b}`);
});

test('storage estimate: voice notes count unless moved to Drive', () => {
  const e = { id: 'e1', guestId: 'g1', guestName: 'Ann', hasAudio: true, audioSize: 200_000, createdAt: '' };
  const kept = estimateEventBytes({ photos: [], entries: [e], guests: [], stories: [], settings });
  const moved = estimateEventBytes({ photos: [], entries: [{ ...e, audioInDrive: true }], guests: [], stories: [], settings });
  assert.ok(kept - moved >= 200_000);
});

test('storage estimate: 100 guests x 15 photos is about 0.7 GB (over the 80% line only with more)', () => {
  const photos = Array.from({ length: 1500 }, (_, i) => photo(`p${i}`, { fullSize: 420_000 }));
  const b = estimateEventBytes({ photos, entries: [], guests: [], stories: [], settings });
  const share = b / FREE_STORAGE_BYTES;
  assert.ok(share > 0.6 && share < 0.8, `share ${share}`);
  assert.equal(AUTO_CLEAN_AT, 0.8);
});

test('formatBytes', () => {
  assert.equal(formatBytes(512), '1 KB');
  assert.equal(formatBytes(5 * 1024 ** 2), '5 MB');
  assert.equal(formatBytes(1.5 * 1024 ** 3), '1.50 GB');
});

test('copy window: no times set means always copying', () => {
  assert.equal(copyWindow({ enabled: true, account: 'a@b.c' }).open, true);
});

test('copy window: starts at the wedding start when no separate start is set', () => {
  const d = { enabled: true, account: 'a', weddingStart: '2026-12-05T14:00:00Z' };
  assert.equal(copyWindow(d, Date.parse('2026-12-05T13:59:00Z')).open, false);
  assert.equal(copyWindow(d, Date.parse('2026-12-05T14:00:00Z')).open, true);
});

test('copy window: "start copying at" wins over the wedding start, and it stops at the end', () => {
  const d = { enabled: true, account: 'a', weddingStart: '2026-12-05T14:00:00Z', syncFrom: '2026-12-05T16:00:00Z', syncUntil: '2026-12-06T02:00:00Z' };
  assert.equal(copyWindow(d, Date.parse('2026-12-05T15:00:00Z')).open, false);
  assert.equal(copyWindow(d, Date.parse('2026-12-05T20:00:00Z')).open, true);
  assert.equal(copyWindow(d, Date.parse('2026-12-06T03:00:00Z')).open, false);
});
