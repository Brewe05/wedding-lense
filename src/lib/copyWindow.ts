import type { DriveSettings } from '../types';

/** When copying to Google Drive is allowed: from syncFrom (or the wedding start) until syncUntil. */
export function copyWindow(d: DriveSettings, now = Date.now()) {
  const from = d.syncFrom || d.weddingStart;
  const until = d.syncUntil;
  const open = (!from || now >= Date.parse(from)) && (!until || now <= Date.parse(until));
  return { from, until, open };
}
