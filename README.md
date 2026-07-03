# TelegramRichTextEditor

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
- `<video>`
- `<tg-map>`
- `<footer>`
- `<hr>`

## Railway deployment

The `Deploy to Railway` workflow builds and verifies the Nuxt app on GitHub
Actions, prepares the Nuxt server output, and deploys the built `.output`
directory to Railway. Railway hosts the already-built Nitro server instead of
running the application build itself.

Required repository secrets:

- `RAILWAY_TOKEN`: a Railway token that can deploy to the target project.
- `RAILWAY_PROJECT_ID`: the target Railway project ID.
- `RAILWAY_ENVIRONMENT_ID`: the target Railway environment ID.
- `RAILWAY_SERVICE_ID`: the target Railway service ID.

The workflow runs:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

After `pnpm build`, GitHub Actions adds a minimal runtime `package.json` to
`.output` and runs:

```bash
railway up .output --path-as-root --no-gitignore --ci
```

Railway should start the service with:

```bash
npm start
```

## Railway upload storage

Image uploads are written to `NUXT_UPLOAD_DIR`, which defaults to
`.data/uploads`. With the Railway workflow above, the deployed app runs from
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
