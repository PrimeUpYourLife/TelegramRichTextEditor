# TelegramRichTextEditor

Pull requests use the read-only `source-checks.yml` workflow on the approved
Linux runner for locked installation, lint, type checks, all unit tests and the
production build. Browser acceptance runs separately through the authenticated
Railway browser service; the source gate does not install or launch Chromium.
The known low dependency advisory remains tracked in issue #30; source checks
do not imply a zero-advisory audit.

## Planned rich content components

The editor roadmap includes support for these Telegram rich content components:

- `<tg-collage>`
- `<tg-slideshow>`
- `<tg-math>`
- `<tg-time>`
- `<tg-emoji>`
- `<tg-reference>`
- `<aside>`
- `<audio>`
- `<footer>`
- `<hr>`

## Railway deployment

Build and validate locally with the repository-pinned pnpm version:

`pnpm-lock.yaml` is the single authoritative dependency lock. The obsolete npm
lock was removed because it described an older Nuxt/UI dependency graph.

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
```

No GitHub Actions deploy workflow is tracked in this repository. Deployment
uses the local Railway CLI and the existing project/service after the operator
confirms the deployment. The checked-in Dockerfile builds the app and starts
`node .output/server/index.mjs` as an unprivileged user. Use `railway up` from
the intended source checkout; preserve the current provider configuration.

For AI integrations, `AGENTS.md` is the canonical instruction source. The editor
produces Telegram-compatible HTML through `prepareTelegramHtml`; the backend
keeps bot tokens server-side. Context Fabric and LogPulse may supply notification
content through their delivery preview contract. Review and send it through
the existing editor/Telegram API flow. Importing incident text does not grant
deployment or message-send authority.

`prepareIncidentPreview` in `utils/incidentPreview.ts` validates an unsent Telegram
plain-text preview and escapes it before passing it through the shared rich HTML
pipeline. The adapter is available for integrations; it does not send a message.

End-to-end tests use the dedicated Railway `neatos-browser-tests` service in
`neatos-ci`. After building, configure `NEATOS_PLAYWRIGHT_WS` and the scoped
`NEATOS_PLAYWRIGHT_TOKEN`, then run `corepack pnpm test:e2e`. Chromium runs on
Railway; only the production app on `127.0.0.1:3000` is exposed to that browser.
The tests use mocked Telegram calls and fixture credentials.

The dependency refresh removes the audit's critical, high and moderate findings.
One unpatched low-severity `deepmerge` finding remains in Nuxt's build-tool chain;
its owner and next review are tracked in [issue #30](https://github.com/PrimeUpYourLife/TelegramRichTextEditor/issues/30).

## Railway upload storage

Image uploads are written to `NUXT_UPLOAD_DIR`, which defaults to
`.data/uploads`. With the checked-in Dockerfile, the deployed app runs from
Railway's `/app` directory, so the default upload directory resolves to:

```text
/app/.data/uploads
```

Attach a Railway volume to the app service at that exact mount path to keep
uploaded files across deployments:

```bash
railway volume --service <service-id-or-name> add --mount-path /app/.data/uploads
```

If the volume already exists, attach it to the service:

```bash
railway volume --service <service-id-or-name> attach --volume <volume-id-or-name>
railway volume --service <service-id-or-name> update --volume <volume-id-or-name> --mount-path /app/.data/uploads
```

Set these Railway service variables:

```text
NUXT_UPLOAD_DIR=.data/uploads
NUXT_PUBLIC_SITE_URL=https://<your-public-railway-domain>
```

`NUXT_PUBLIC_SITE_URL` must be the public HTTPS origin that Telegram can reach
when messages include uploaded media. Volumes are mounted at runtime, so do not
write upload data during the build step.
