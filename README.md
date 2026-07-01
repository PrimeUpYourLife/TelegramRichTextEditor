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
