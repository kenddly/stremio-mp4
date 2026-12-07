#!/usr/bin/env node
// Local version of the addon: a small server on your computer.
// It reads links.json on every request, so you can edit that file while it runs.
// For GitHub Pages, use build-static.js instead (see README).

const path = require('path');
const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
const { ADDON_ID, CATALOG_ID, ID_PREFIX, DEFAULT_FILE, loadLinks, toPreview, toMeta, toStreams } = require('./lib/links');

const LINKS_FILE = process.env.LINKS_FILE ? path.resolve(process.env.LINKS_FILE) : DEFAULT_FILE;
const PORT = Number(process.env.PORT) || 7000;
const PAGE_SIZE = 50;

let lastProblems = '';
function read() {
  try {
    const result = loadLinks(LINKS_FILE);
    const problems = result.problems.join('\n');
    if (problems && problems !== lastProblems) {
      result.problems.forEach((p) => console.warn(`[links] Skipping ${p}`));
    }
    lastProblems = problems;
    return result;
  } catch (err) {
    console.error(`[links] Could not read ${LINKS_FILE}: ${err.message}`);
    return { settings: { name: 'MP4 Links' }, entries: [], problems: [] };
  }
}

const initial = read();

const manifest = {
  id: `${ADDON_ID}.local`, // differs from the GitHub version, so both can be installed side by side
  version: '1.0.0',
  name: `${initial.settings.name} (local)`,
  description: initial.settings.description,
  types: ['movie'],
  catalogs: [
    {
      type: 'movie',
      id: CATALOG_ID,
      name: initial.settings.name,
      extra: [
        { name: 'search', isRequired: false },
        { name: 'skip', isRequired: false },
      ],
    },
  ],
  resources: [
    'catalog',
    // We only describe our own items. Items with an IMDb ID get their details from Cinemeta.
    { name: 'meta', types: ['movie'], idPrefixes: [ID_PREFIX] },
    // We give streams for our own items and for IMDb IDs listed in links.json.
    { name: 'stream', types: ['movie'], idPrefixes: [ID_PREFIX, 'tt'] },
  ],
  idPrefixes: [ID_PREFIX, 'tt'],
  behaviorHints: { configurable: false },
};

const builder = new addonBuilder(manifest);

// No caching, so edits to links.json show up right away while you experiment.
const CACHE = { cacheMaxAge: 0, staleRevalidate: 0, staleError: 0 };

builder.defineCatalogHandler(async ({ type, id, extra }) => {
  console.log(`[catalog] type=${type} id=${id} extra=${JSON.stringify(extra || {})}`);
  if (type !== 'movie' || id !== CATALOG_ID) return { metas: [] };

  let { entries } = read();
  const query = extra && extra.search ? extra.search.toLowerCase() : '';
  if (query) entries = entries.filter((e) => e.name.toLowerCase().includes(query));

  const skip = extra && extra.skip ? Number(extra.skip) || 0 : 0;
  return { metas: entries.slice(skip, skip + PAGE_SIZE).map(toPreview), ...CACHE };
});

builder.defineMetaHandler(async ({ type, id }) => {
  console.log(`[meta] type=${type} id=${id}`);
  const entry = read().entries.find((e) => e.id === id);
  return entry ? { meta: toMeta(entry), ...CACHE } : { meta: null };
});

builder.defineStreamHandler(async ({ type, id }) => {
  console.log(`[stream] type=${type} id=${id}`);
  const { settings, entries } = read();
  const entry = entries.find((e) => e.id === id);
  return entry ? { streams: toStreams(entry, settings.name), ...CACHE } : { streams: [] };
});

serveHTTP(builder.getInterface(), { port: PORT });
console.log(`[links] Reading ${LINKS_FILE} (${initial.entries.length} valid entries right now)`);
console.log(`[stremio] Install by pasting http://127.0.0.1:${PORT}/manifest.json into Stremio's addon search box`);
