#!/usr/bin/env node
// Checks whether a direct MP4 link is friendly to streaming.
//
//   node check-link.js <url> [<url> ...]
//
// It asks for the first 64 KB with a Range header and looks at three things:
//   1. Does the server honour Range requests (HTTP 206)? Without that, seeking can't work.
//   2. What Content-Type does it send?
//   3. Where is the "moov" box (the file's index)? At the start = "faststart",
//      playback begins right away. At the end = the player must fetch the tail first.

const HEAD_BYTES = 64 * 1024;

function readBoxes(buf) {
  // Walks the top-level MP4 boxes found in the buffer: [type, offset, size].
  const boxes = [];
  let off = 0;
  while (off + 8 <= buf.length) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    if (size === 1) {
      if (off + 16 > buf.length) break;
      size = Number(buf.readBigUInt64BE(off + 8));
    }
    boxes.push({ type, offset: off, size });
    if (size === 0) break; // box runs to end of file
    if (size < 8) break; // corrupt or not an MP4
    off += size;
  }
  return boxes;
}

async function rangeGet(url, start, end) {
  const res = await fetch(url, {
    headers: { Range: `bytes=${start}-${end}`, 'User-Agent': 'stremio-mp4-links/check-link' },
    redirect: 'follow',
  });
  // Read at most what we asked for, even if the server ignores Range and sends everything.
  const want = end - start + 1;
  const chunks = [];
  let got = 0;
  const reader = res.body ? res.body.getReader() : null;
  if (reader) {
    while (got < want) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
    }
    await reader.cancel().catch(() => {});
  }
  return { res, body: Buffer.concat(chunks).subarray(0, want) };
}

function fmtBytes(n) {
  if (!Number.isFinite(n)) return 'unknown';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

async function check(url) {
  console.log(`\n${url}`);
  const { res, body } = await rangeGet(url, 0, HEAD_BYTES - 1);

  const status = res.status;
  const type = res.headers.get('content-type') || '(none)';
  const contentRange = res.headers.get('content-range');
  const total = contentRange ? Number(contentRange.split('/')[1]) : Number(res.headers.get('content-length'));
  const ranges = status === 206;
  const finalUrl = res.url !== url ? res.url : null;

  console.log(`  HTTP status     ${status}${finalUrl ? `  (after redirect to ${new URL(finalUrl).host})` : ''}`);
  console.log(`  Content-Type    ${type}`);
  console.log(`  Size            ${status >= 400 ? 'unknown' : fmtBytes(total)}`);
  console.log(`  Range requests  ${ranges ? 'yes' : 'NO'}`);

  if (status >= 400) {
    console.log('  Verdict         not playable: the server refused the request');
    return;
  }

  const boxes = readBoxes(body);
  const first = boxes[0];
  if (!first || first.type !== 'ftyp') {
    console.log(`  Container       not an MP4 (first bytes: ${body.subarray(0, 8).toString('hex')})`);
    console.log('  Verdict         check the link: this does not look like an MP4 file');
    return;
  }

  let moovWhere = 'unknown';
  const moovIdx = boxes.findIndex((b) => b.type === 'moov');
  const mdatIdx = boxes.findIndex((b) => b.type === 'mdat');
  if (moovIdx !== -1 && (mdatIdx === -1 || moovIdx < mdatIdx)) {
    moovWhere = 'start';
  } else if (mdatIdx !== -1 && ranges) {
    // The index comes after the media data. Peek at the box right after mdat to confirm.
    const mdat = boxes[mdatIdx];
    const nextOff = mdat.offset + mdat.size;
    if (mdat.size > 0 && nextOff + 8 <= total) {
      const { body: tail } = await rangeGet(url, nextOff, nextOff + 15);
      const tailType = tail.length >= 8 ? tail.toString('latin1', 4, 8) : '';
      moovWhere = tailType === 'moov' ? 'end' : `after media data (next box: ${tailType || '?'})`;
    } else {
      moovWhere = 'end';
    }
  } else if (mdatIdx !== -1) {
    moovWhere = 'end';
  }

  console.log(`  Boxes at start  ${boxes.map((b) => b.type).join(', ')}`);
  console.log(`  Index (moov)    ${moovWhere === 'start' ? 'at the start (faststart)' : moovWhere}`);

  let verdict;
  if (ranges && moovWhere === 'start') verdict = 'streams well: starts fast and seeking works';
  else if (ranges) verdict = 'streams, but start is slower: the player fetches the index from the end first';
  else if (moovWhere === 'start') verdict = 'plays from the start, but seeking will not work (no Range support)';
  else verdict = 'will not stream: no Range support and the index is at the end, so the whole file must download first';
  if (!/^video\/|^application\/(octet-stream|mp4)/i.test(type)) {
    verdict += `; unusual Content-Type "${type}" may confuse some players`;
  }
  console.log(`  Verdict         ${verdict}`);
}

async function main() {
  const urls = process.argv.slice(2);
  if (urls.length === 0) {
    console.log('Usage: node check-link.js <mp4-url> [<mp4-url> ...]');
    process.exit(1);
  }
  for (const url of urls) {
    try {
      await check(url);
    } catch (err) {
      console.log(`  Error           ${err.cause ? err.cause.message || err.cause.code : err.message}`);
    }
  }
}

main();
