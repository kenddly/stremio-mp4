# MP4 Links: a Stremio addon from one JSON file

This addon shows a catalog in Stremio. Each item plays a direct MP4 link. Everything comes from **`links.json`**. That's the only file you edit.

You can run it two ways:

- **On GitHub Pages.** You push the repo, and a GitHub Action builds and publishes the addon. You get a public HTTPS URL that works in Stremio on every device and in AIOStreams.
- **On your own computer.** Use this for quick experiments. It also supports search.

It ships with two free films from the Internet Archive. **Night of the Living Dead (1968)** is public domain. **Big Buck Bunny (2008)** is CC BY 3.0.

## links.json

```json
[
  {
    "name": "Night of the Living Dead",
    "imdb": "tt0063350",
    "year": 1968,
    "genres": ["Horror"],
    "description": "Short text shown in Stremio.",
    "streams": [
      { "label": "1080p", "url": "https://example.com/film-1080p.mp4", "note": "Shown under the label" },
      { "label": "480p", "url": "https://example.com/film-480p.mp4" }
    ]
  }
]
```

| Field | Required | What it does |
|---|---|---|
| `name` | yes | The title in Stremio. |
| `streams` | yes | One or more `{ label, url, note }`. `url` must be http or https. |
| `imdb` | no | The IMDb id. Stremio then fills in the poster, cast and plot itself. The streams also show on the film's normal Stremio page. |
| `slug` | no | Builds the id `mp4links-<slug>` when there's no `imdb`. Defaults to the name. |
| `year`, `genres`, `description`, `poster`, `background` | no | Shown in Stremio. Without `poster`, an IMDb entry uses the standard poster. |

To rename the addon, wrap the list in an object:

```json
{ "name": "Kenan's Films", "description": "My test list", "items": [ ... ] }
```

## Publish on GitHub Pages

Do this once:

1. Create a new **public** GitHub repository. On a free account, Pages only works for public repos. Anyone can read the repo, including every link in `links.json`.
2. Upload everything in this folder, including the hidden `.github` folder. Push to the `main` branch.
3. In the repo, open **Settings → Pages**. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Open the **Actions** tab. Run **Publish addon to GitHub Pages**, or push any change.

When the run turns green, your addon is live at:

```
https://<your-username>.github.io/<repo-name>/manifest.json
```

The root address, `https://<your-username>.github.io/<repo-name>/`, shows that URL with an **Install in Stremio** button.

After that, editing is one step. Change `links.json` on GitHub, or locally and push. The Action rebuilds the addon. GitHub Pages can take a few minutes to show the change.

If `links.json` has a mistake, the Action fails and lists the problem. The version that's already live stays in place.

### What the build makes

```
manifest.json
catalog/movie/mp4links-movies.json
meta/movie/<id>.json      only for entries without an IMDb id
stream/movie/<id>.json
index.html
```

The manifest lists each exact id under `idPrefixes`. Stremio and AIOStreams only ask this addon about those titles, so they never request a file that doesn't exist.

The GitHub version has no search, because a static site can't answer free-text queries. The catalog still lists every title.

## Add it to AIOStreams

1. Open your AIOStreams configure page.
2. Add a **Custom** addon. Paste your GitHub Pages manifest URL.
3. Enable it. Save, then reinstall AIOStreams in Stremio.
4. Uninstall the standalone MP4 Links addon from Stremio, so streams don't show twice.

AIOStreams passes through catalogs, details pages and streams. The catalog appears through AIOStreams too.

If streams don't appear, check your AIOStreams filters. These are plain web links with no debrid or torrent details. A filter that only keeps cached or debrid results will hide them.

## Run it on your computer

You need Node.js 18 or newer.

```
npm install
npm start
```

In Stremio, go to **Addons** and paste `http://127.0.0.1:7000/manifest.json` into the search box. It installs as **MP4 Links (local)**, so it can sit next to the GitHub version. Stremio allows plain http only for `127.0.0.1`.

The terminal logs every request Stremio makes:

```
[catalog] type=movie id=mp4links-movies extra={"search":"bunny"}
[meta] type=movie id=mp4links-big-buck-bunny
[stream] type=movie id=tt0063350
```

To test the GitHub Pages files before pushing, run:

```
npm run build
npm run preview
```

Then install `http://127.0.0.1:8080/manifest.json` in Stremio.

## Check whether an MP4 link can stream

```
npm run check -- <url> [<url> ...]
```

It reports three things:

- **Range requests.** The player asks for pieces of the file. Status 206 means the server agrees. Without it, seeking can't work.
- **Index position.** An MP4's `moov` box maps the whole file. At the start ("faststart"), playback begins at once. At the end, the player first jumps to the end to read it. With no range support, the whole file has to download first.
- **Content-Type.** `video/mp4` is ideal.

The two Night of the Living Dead files show the difference. Both support range requests. The 1080p file keeps its index at the end and starts more slowly. The 480p file has it at the start.

To move the index to the start of a file you made yourself:

```
ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4
```

## Files

| File | Purpose |
|---|---|
| `links.json` | Your catalog. The only file you edit. |
| `build-static.js` | Builds the GitHub Pages files into `dist/`. Needs no npm packages. |
| `.github/workflows/publish.yml` | Runs the build and publishes to Pages on every push to `main`. |
| `addon.js` | The local server version. |
| `lib/links.js` | Shared code that reads `links.json`. |
| `check-link.js` | The stream checker. |
