# Scold website

The static site lives in `docs/site/`. It uses Scold’s animated cloud, pictures of the real app, and plain HTML, CSS and JavaScript without outside files. No build step is needed to preview or publish it.

## Preview

Open `docs/site/index.html` in a browser, or serve the folder locally to test clipboard support.

```powershell
python -m http.server 8080 --directory docs/site
```

Visit http://localhost:8080.

## Publish

The GitHub Pages workflow publishes the contents of `docs/site`. In the repository settings, select **Pages → GitHub Actions**, then run **Publish website** from the Actions tab. The workflow also runs when site files change on main.

The demo is a scripted illustration. It does not access the visitor’s computer or run an AI model. For each release, update the version in `index.html`, the app pictures (`app-*.webp`) and any changed claims.

Run `node scripts/smoke-site.js` to check the demo, task search, links, images and mobile menu in Electron.

To export a single HTML file for offline sharing, run `node scripts/export-site-preview.js C:\\path\\to\\scold-preview.html`.

The comparison links to OpenAI’s published availability and promotion terms. Scold is MIT-licensed and provider usage can incur charges. Creator achievements are supplied by the creator.
