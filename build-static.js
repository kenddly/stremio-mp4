#!/usr/bin/env node
// Builds the GitHub Pages version of the addon from links.json.
//
//   node build-static.js [output-folder]      (default: dist)
//
// GitHub Pages only serves files, so every answer Stremio or AIOStreams can ask for
// is written out ahead of time:
//
//   manifest.json
//   catalog/movie/mp4links-movies.json
//   meta/movie/<id>.json       (only for entries without an IMDb id)
//   stream/movie/<id>.json
//
// The manifest lists every exact id in idPrefixes. Stremio and AIOStreams then only
// ask this addon about titles it has files for, so no request ever hits a missing file.
//
// Needs no npm packages. Fails (exit code 1) on any bad entry, so a broken links.json
// never replaces the version that is already live.

const fs = require('fs');
const path = require('path');
const { ADDON_ID, CATALOG_ID, DEFAULT_FILE, loadLinks, toPreview, toMeta, toStreams } = require('./lib/links');

const OUT = path.resolve(process.argv[2] || 'dist');
const LINKS_FILE = process.env.LINKS_FILE ? path.resolve(process.env.LINKS_FILE) : DEFAULT_FILE;

function fail(message) {
  console.error(`\nBuild failed: ${message}`);
  process.exit(1);
}

function write(rel, data) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
}

let links;
try {
  links = loadLinks(LINKS_FILE);
} catch (err) {
  fail(`could not read ${path.basename(LINKS_FILE)}: ${err.message}`);
}
const { settings, entries, problems } = links;

if (problems.length) {
  problems.forEach((p) => console.error(`  - ${p}`));
  fail(`${problems.length} problem(s) in ${path.basename(LINKS_FILE)}. Nothing was published.`);
}
if (entries.length === 0) fail(`${path.basename(LINKS_FILE)} has no entries`);

const allIds = entries.map((e) => e.id);
const customIds = entries.filter((e) => !e.isImdb).map((e) => e.id);

// The patch number rises with every GitHub Actions run, so apps notice the new version.
const version = `1.0.${Number(process.env.GITHUB_RUN_NUMBER) || 0}`;

const manifest = {
  id: ADDON_ID,
  version,
  name: settings.name,
  description: settings.description,
  types: ['movie'],
  // No "search" here: a static site can't answer free-text queries.
  catalogs: [{ type: 'movie', id: CATALOG_ID, name: settings.name }],
  resources: [
    'catalog',
    ...(customIds.length ? [{ name: 'meta', types: ['movie'], idPrefixes: customIds }] : []),
    { name: 'stream', types: ['movie'], idPrefixes: allIds },
  ],
  idPrefixes: allIds,
  behaviorHints: { configurable: false },
};

fs.rmSync(OUT, { recursive: true, force: true });

write('manifest.json', manifest);
write(`catalog/movie/${CATALOG_ID}.json`, { metas: entries.map(toPreview) });
for (const e of entries) {
  if (!e.isImdb) write(`meta/movie/${e.id}.json`, { meta: toMeta(e) });
  write(`stream/movie/${e.id}.json`, { streams: toStreams(e, settings.name) });
}

// A small landing page so the site root isn't a 404 and shows the install link.
write(
  'index.html',
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${settings.name.replace(/[<&>"]/g, '')}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem}code{background:#eee;padding:.2rem .4rem;border-radius:4px;word-break:break-all}a.btn{display:inline-block;margin-top:1rem;padding:.6rem 1rem;background:#7b5bf5;color:#fff;border-radius:6px;text-decoration:none}</style>
</head><body>
<h1>${settings.name.replace(/[<&>"]/g, '')}</h1>
<p>Stremio addon with ${entries.length} title(s). Version ${version}.</p>
<p>Manifest URL (paste into Stremio's addon search box or into AIOStreams as a custom addon):</p>
<p><code id="u"></code></p>
<a class="btn" id="i" href="#">Install in Stremio</a>
<script>
var u = new URL('manifest.json', location.href).href;
document.getElementById('u').textContent = u;
document.getElementById('i').href = u.replace(/^https?:/, 'stremio:');
</script>
</body></html>
`
);

console.log(`Built ${entries.length} title(s) into ${path.relative(process.cwd(), OUT) || '.'}/ (version ${version})`);
for (const e of entries) console.log(`  ${e.id}  ${e.name}  (${e.streams.length} stream${e.streams.length > 1 ? 's' : ''})`);
