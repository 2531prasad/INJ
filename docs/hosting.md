# Hosting INJ

Players start on the Cloudflare Worker `inj`. The former GitHub Pages URL serves a small redirect from the `gh-pages` branch. GitHub `main` contains the game source and both hosting inputs. [Play on Cloudflare](https://inj.lightspeed300m.workers.dev/) · [Legacy play URL](https://2531prasad.github.io/INJ/)

## Publish the game

Run these commands from the repository root after verification.

```sh
node tools/prepare-hosting.cjs
npm exec --yes --package=wrangler@4.169.0 -- wrangler deploy
```

`tools/prepare-hosting.cjs` stages runtime files in `.hosting/cloudflare`. Wrangler serves the packaged assets at the edge and keeps relative asset paths intact. Local play still uses the source `index.html` directly. Docs, tests, source history and review captures stay in the repository. [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)

## Update the legacy redirect

When the redirect or handoff changes, copy the contents of the generated `.hosting/github-pages/` directory into the root of `gh-pages` in a separate checkout and push that branch. GitHub Pages is configured to publish that branch at `/(root)`. Ordinary game changes deploy through Wrangler and leave the published redirect in place. The redirect covers the old root, `index.html`, and missing bookmarked paths through `404.html`. [GitHub Pages publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

The handoff reads only `inj-progress`, `inj-controls`, and `inj-audio` from the old origin. It passes those records in the URL fragment and removes the handoff after import. The new origin keeps its independent settings and any played progress. A pristine default game can still receive the old save. Storage stays browser-local, so open the old play URL on each browser or device that has a save to bring over.

Use `node tests/hosting.cjs` for the handoff checks and `node tests/browser.cjs` for direct-file and HTTP startup. After deployment, open both public play URLs and enter the arena to verify the live files.
