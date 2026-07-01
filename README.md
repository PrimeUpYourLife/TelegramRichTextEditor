# TelegramRichTextEditor

## Coolify deployment

The `Deploy to Coolify` workflow builds and verifies the Nuxt app on GitHub Actions,
publishes the Docker image to GHCR, and then triggers the Coolify deploy webhook.

Required repository secrets:

- `COOLIFY_WEBHOOK`: the Coolify deploy webhook URL for the application.
- `COOLIFY_TOKEN`: a Coolify API token with deploy permission.

Configure the Coolify application to deploy the published image:

```text
ghcr.io/<owner>/<repository>:latest
```

For this repository the default compose image is:

```text
ghcr.io/primeupyourlife/telegramrichtexteditor:latest
```

If the workflow reaches `Trigger Coolify deployment` and fails with HTTP 404 and
`{"message":"No resources found."}`, refresh both Coolify values:

1. In Coolify, open the application's Webhook page and copy the current deploy
   webhook into the `COOLIFY_WEBHOOK` repository secret.
2. In Coolify, create or verify an API token with the `Deploy` permission and
   save it into the `COOLIFY_TOKEN` repository secret.
3. Make sure the application is configured as a Docker image or Docker Compose
   deployment that pulls `ghcr.io/primeupyourlife/telegramrichtexteditor:latest`.
