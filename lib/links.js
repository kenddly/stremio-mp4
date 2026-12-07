// Shared code: reads links.json and turns entries into Stremio objects.
// Used by addon.js (local server) and build-static.js (GitHub Pages files).

const fs = require('fs');
const path = require('path');

const DEFAULT_FILE = path.join(__dirname, '..', 'links.json');
const ID_PREFIX = 'mp4links-'; // no colon, so ids are safe as file names on every OS
const CATALOG_ID = 'mp4links-movies';
const ADDON_ID = 'community.mp4links.learning';
const DEFAULT_NAME = 'MP4 Links';
const DEFAULT_DESCRIPTION = 'A catalog of direct MP4 links read from links.json.';

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function filenameFromUrl(url) {
  try {
    const last = new URL(url).pathname.split('/').pop();
    return last ? decodeURIComponent(last) : undefined;
  } catch {
    return undefined;
  }
}

// Reads links.json. It may be a plain array of entries, or
// { "name": "...", "description": "...", "items": [ ... ] } to also rename the addon.
// Returns { settings, entries, problems }. Bad entries are left out and listed in problems.
function loadLinks(file = DEFAULT_FILE) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw && raw.items;
  if (!Array.isArray(list)) {
    throw new Error('links.json must be an array of entries, or an object with an "items" array');
  }

  const settings = {
    name: (!Array.isArray(raw) && raw.name) || DEFAULT_NAME,
    description: (!Array.isArray(raw) && raw.description) || DEFAULT_DESCRIPTION,
  };

  const entries = [];
  const problems = [];
  const seen = new Set();

  list.forEach((item, i) => {
    const where = `entry #${i + 1}${item && item.name ? ` (${item.name})` : ''}`;
    if (!item || !item.name) return problems.push(`${where}: "name" is required`);
    if (item.imdb && !/^tt\d{7,}$/.test(item.imdb)) {
      return problems.push(`${where}: "imdb" must look like tt1234567`);
    }
    const streams = Array.isArray(item.streams) ? item.streams : [];
    const badStream = streams.findIndex((s) => !s || typeof s.url !== 'string' || !/^https?:\/\//.test(s.url));
    if (streams.length === 0) return problems.push(`${where}: needs at least one stream`);
    if (badStream !== -1) return problems.push(`${where}: stream #${badStream + 1} needs an http(s) "url"`);

    const id = item.imdb || ID_PREFIX + slugify(item.slug || item.name);
    if (id === ID_PREFIX) return problems.push(`${where}: could not build an id; add a "slug" with letters or digits`);
    if (seen.has(id)) return problems.push(`${where}: id "${id}" is already used by another entry`);
    seen.add(id);

    const poster =
      item.poster || (item.imdb ? `https://images.metahub.space/poster/medium/${item.imdb}/img` : undefined);

    entries.push({
      id,
      isImdb: Boolean(item.imdb),
      type: 'movie',
      name: item.name,
      year: item.year,
      genres: item.genres || [],
      description: item.description,
      poster,
      background:
        item.background || (item.imdb ? `https://images.metahub.space/background/medium/${item.imdb}/img` : poster),
      streams,
    });
  });

  return { settings, entries, problems };
}

function toPreview(e) {
  return {
    id: e.id,
    type: e.type,
    name: e.name,
    poster: e.poster,
    posterShape: 'poster',
    description: e.description,
    releaseInfo: e.year ? String(e.year) : undefined,
    genres: e.genres,
  };
}

function toMeta(e) {
  return {
    ...toPreview(e),
    background: e.background,
    // For a movie, the stream request uses this id.
    behaviorHints: { defaultVideoId: e.id },
  };
}

function toStreams(e, addonName = DEFAULT_NAME) {
  return e.streams.map((s) => ({
    url: s.url,
    // "name" is the short label on the left of the stream list, "description" the text beside it.
    name: `${addonName}\n${s.label || 'MP4'}`,
    description: [e.name + (e.year ? ` (${e.year})` : ''), s.note].filter(Boolean).join('\n'),
    behaviorHints: {
      // Lets subtitle addons and AIOStreams' parser read the file name.
      filename: s.filename || filenameFromUrl(s.url),
      // Streams with the same group can be auto-picked for the next item (mostly useful for series).
      bingeGroup: `mp4links-${slugify(s.label || 'mp4')}`,
    },
  }));
}

module.exports = {
  DEFAULT_FILE,
  ID_PREFIX,
  CATALOG_ID,
  ADDON_ID,
  loadLinks,
  toPreview,
  toMeta,
  toStreams,
};
