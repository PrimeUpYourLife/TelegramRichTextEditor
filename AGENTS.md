# AGENTS.md

## Overview

TelegramRichTextEditor is a Nuxt application for drafting, previewing, validating, uploading media for, and sending Telegram rich text posts. The main user workflow is:

1. Edit rich content in the browser.
2. Convert that editor HTML into Telegram-compatible rich HTML.
3. Validate message size, block count, supported tags, supported attributes, and public media URLs.
4. Send the sanitized payload to Telegram's `sendRichMessage` Bot API endpoint.

Keep changes focused on preserving Telegram compatibility and the existing Nuxt UI/Tiptap editing experience.

## Tech Stack

- Package manager: `pnpm@10.30.1`.
- Framework: Nuxt 4 with Nitro server routes.
- Language: TypeScript in strict mode.
- UI: Vue 3, Nuxt UI 4, Tailwind CSS 4, Iconify Lucide icons.
- Editor: Nuxt UI editor integration with Tiptap extensions for highlight, subscript, superscript, task lists, details, and image paste handling.
- HTML processing: `sanitize-html` and `node-html-parser`.
- Testing: Vitest for unit tests and Playwright for end-to-end tests.
- Linting and type checks: Nuxt ESLint and `nuxt typecheck`.

## Structure

- `app.vue`: Nuxt shell.
- `pages/index.vue`: Main editor page, toolbar actions, preview/source panels, upload insertion, send form, and Telegram send action.
- `assets/css/main.css`: Tailwind/Nuxt UI imports and Telegram preview styling.
- `app.config.ts`: Nuxt UI theme colors.
- `nuxt.config.ts`: Nuxt modules, runtime config, TypeScript strictness, and Vite optimization entries for editor dependencies.
- `utils/telegramHtml.ts`: Telegram HTML normalization, sanitization, warning generation, and validation.
- `utils/telegramApi.ts`: Bot token validation, Telegram request payload construction, and API error normalization.
- `utils/incidentPreview.ts`: validates Context Platform delivery previews and escapes incident text through the shared Telegram HTML pipeline; never sends.
- `utils/uploads.ts`: Upload MIME validation, extension mapping, public URL construction, and public HTTPS checks.
- `server/api/telegram/send-rich-message.post.ts`: Server endpoint that validates and forwards rich messages to Telegram.
- `server/api/uploads/image.post.ts`: Multipart image upload endpoint.
- `server/routes/uploads/[name].get.ts`: Static upload serving route with safe basename handling and cache headers.
- `tests/*.test.ts`: Unit tests for Telegram HTML, Telegram API payloads, and upload helpers.
- `e2e/editor.spec.ts`: Playwright editor coverage.

## Architecture

The app is intentionally small and layered:

- Browser state lives in `pages/index.vue` using Vue refs and computed values.
- Editor commands insert HTML fragments, then the shared export utility sanitizes the resulting content.
- Shared validation logic belongs in `utils/` so both UI previews and server-side send validation use the same rules.
- Nitro API routes are thin wrappers around shared utilities. Keep business logic out of route handlers where possible.
- Runtime config controls deployment-specific values:
  - `NUXT_UPLOAD_DIR` or `runtimeConfig.uploadDir` stores uploaded files, defaulting to `.data/uploads`.
  - `NUXT_PUBLIC_SITE_URL` or `runtimeConfig.public.siteUrl` should be a public HTTPS origin when uploaded media must be sent to Telegram.

## Frontend

- The main screen should remain the usable editor, not a marketing landing page.
- Use Nuxt UI components consistently for forms, buttons, panels, tabs, toggles, toasts, and editor controls.
- Use Lucide icons through Iconify classes, such as `i-lucide-send`.
- Keep layout dense, responsive, and task-focused.
- Do not place cards inside cards or add decorative-only gradients/orbs.
- Validate UI text at mobile and desktop widths; controls must not overlap or resize unexpectedly.
- When modifying Nuxt UI components, use the `nuxt_ui` MCP server and verify current component APIs.
- Keep editor helper functions small and explicit. If a feature affects the final Telegram payload, add or update tests in `tests/telegramHtml.test.ts` or `tests/telegramApi.test.ts`.

## Editor UX Requirements

The editor is the primary product. Every UI change, new feature, or interaction must behave like a modern native rich text editor rather than a traditional web form.

Requirements:

- Every editing interaction should feel equivalent to desktop editors such as Notion, Google Docs, Apple Notes, Microsoft Word, or VS Code where appropriate.
- Editing workflows should minimize clicks and avoid modal dialogs unless absolutely necessary.
- Context-aware UI is preferred over permanent toolbars.
- When the user selects an existing element, show contextual editing controls instead of requiring the user to recreate the element.

Examples:

- Selecting an existing link should immediately show a floating context menu with actions such as Edit Link, Open Link, Copy Link, Remove Link, and additional link settings.
- Selecting a code block should display a contextual toolbar with language selection, copy button, formatting options, and block-specific actions.
- Selecting an image should reveal resize handles, alignment controls, alt text editing, replace image, caption editing, and delete actions.
- Selecting tables, lists, quotes, task lists, spoilers, expandable sections, or other supported blocks should display controls specific to that block.
- Slash commands, floating toolbars, bubble menus, drag handles, inline insertion controls, keyboard shortcuts, and contextual popovers should be preferred over adding permanent buttons whenever appropriate.
- Editing existing content must always be easier than deleting and recreating it.

Interaction principles:

- Never require unnecessary navigation away from the editor.
- Keep the user's focus inside the editing surface.
- Every interaction should provide immediate visual feedback.
- Frequently used actions should be available directly where the user is working.
- Avoid interrupting the editing flow with unnecessary confirmation dialogs.
- The editor should feel fast, discoverable, and predictable.

When implementing new editor functionality:

- First determine how the feature behaves in leading rich text editors.
- Prefer native Tiptap capabilities before creating custom implementations.
- Reuse BubbleMenu, FloatingMenu, NodeView, DragHandle, and other editor-native interaction patterns whenever possible.
- Any new content type should include an intuitive contextual editing experience, not just insertion support.
- Every new editor feature should support both mouse and keyboard workflows.
- Desktop and mobile interactions should both feel native to their respective platforms.

This native-editor experience is a core project requirement and takes precedence over adding additional buttons, dialogs, or settings panels.

## Backend

- Server code runs through Nuxt Nitro event handlers.
- `send-rich-message.post.ts` must never trust client-side validation; always rebuild and validate the Telegram payload server-side.
- Do not log bot tokens, chat IDs, or raw Telegram request URLs containing tokens.
- Uploads must continue to enforce MIME type allowlisting and the 8 MB limit.
- Serving uploads must avoid path traversal; keep using `basename` or an equivalent safe lookup.
- Any server route that accepts user input should produce clear HTTP errors with appropriate status codes.

## Export Pipeline

The export pipeline centers on `prepareTelegramHtml(input, publicMediaRequired)`:

1. Normalize Tiptap task-list markup into Telegram checkbox HTML with `normalizeTaskLists`.
2. Sanitize to the supported Telegram rich HTML tag and attribute allowlist.
3. Transform equivalent tags, such as `b` to `strong` and `i` to `em`.
4. Validate empty content, max rich-message size, media URL requirements, and rich block count.
5. Return `{ html, warnings, errors }`.

Important requirements:

- Keep the frontend preview and backend send path using the same utility behavior.
- Media sent to Telegram must be public HTTP(S), and public deployment media should use HTTPS.
- Unsupported tags or attributes may be stripped, but the user should receive warnings where compatibility changes are likely.
- Telegram size and block-count limits are enforced before sending.
- When changing supported tags, attributes, transforms, or media validation, add unit tests that cover both allowed and rejected cases.

## Code Change Requirements

Use `corepack pnpm` for the pinned package-manager version. Route extension-specific
template commands through the existing typed editor helpers, such as
`removeSelectedLink`, to keep Nuxt UI slot command types compatible.
The operator requires Railway-hosted browsers for E2E. Set `NEATOS_PLAYWRIGHT_WS`
and `NEATOS_PLAYWRIGHT_TOKEN`; `playwright.config.ts` connects remotely and exposes
only the local production test server on port 3000. Do not launch a local browser.
Nuxt UI's Tiptap peers and direct extensions are pinned as one 3.32.0 release
cohort, with y-tiptap 3.0.10. Preserve that cohort when updating editor dependencies.
The pnpm configuration explicitly denies dependency build scripts already proven
unnecessary by local checks; do not silently grant new install-script permissions.

- Use TypeScript and preserve strict type checking.
- Prefer existing utilities and patterns over introducing new abstractions.
- Keep API route handlers thin and move reusable logic into `utils/`.
- Keep secrets out of source files, tests, logs, screenshots, and commit messages.
- Avoid unrelated refactors and formatting churn.
- Do not alter generated lockfile content unless dependency changes require it.
- Use `rg` for code search.
- Use `apply_patch` for manual file edits.
- Do not push, merge, or sync unless explicitly instructed.
- Do not deploy unless the user explicitly confirms deployment after local checks have completed.

## Quality Assurance

Run the relevant checks before finishing code changes:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

For small documentation-only changes, at minimum run:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use Playwright for browser verification when UI behavior, responsive layout, uploads, or editor interactions change. Verify both desktop and mobile viewports for frontend changes.

## Local Build and Railway Deployment

Build and deployment work should happen locally on this device instead of through GitHub Actions.

Required workflow:

1. Install dependencies locally with `pnpm install --frozen-lockfile` when dependencies may be missing or stale.
2. Run the relevant local checks from the Quality Assurance section.
3. Build locally with `pnpm build`.
4. If the build succeeds and deployment is requested, ask the user for explicit confirmation before deploying.
5. After confirmation, deploy from the local CLI with `railway up`.

Deployment rules:

- Do not rely on GitHub Actions for build or deploy validation.
- Do not trigger, modify, or wait on GitHub Actions as the deployment path unless the user explicitly asks for GitHub Actions work.
- Use the local Railway CLI for deployment, and prefer the repository's existing Railway project/service context.
- Before running `railway up`, confirm that the local working tree contains only intended deployable changes or clearly report any unrelated changes.
- After `railway up`, verify Railway deployment health with the Railway MCP/server tools when available.
- If `railway up` fails, report the error clearly and do not retry in a way that changes project configuration unless the user confirms the change.

## Commit Requirement

If all required checks pass, the agent must create a Git commit before finishing the task.

Rules:

- Always commit successful code changes.
- Use a clear, descriptive commit message.
- Do not commit if tests or build fail.
- Do not bypass failing checks.
- Do not sync, push, or merge into the production branch unless explicitly instructed.
- Deployment with `railway up` is allowed only after the user confirms deployment.
- If checks fail, report the failure clearly and leave the changes uncommitted.

## MCP Servers

`.github/workflows/source-checks.yml` runs the full non-browser validation on
the approved Linux runner with no secrets. It uses pinned pnpm and does not
download or launch browser binaries. Remote browser acceptance needs its own
authenticated Railway receipt. Dependency audit findings retain their issue
and severity; a successful build does not clear issue #30.

### Required MCP Connections

- `railway`: app hosting, deployments, deployment health, and infrastructure troubleshooting.
- `playwright`: browser automation, end-to-end testing, screenshots, and mobile viewport verification.
- `telegram_bot_mcp`: Telegram bot and Mini App integration tasks, including bot API checks and publishing workflows.
- `nuxt_ui`: Nuxt UI component documentation and API verification.

### Nuxt UI MCP

Use whenever implementing or modifying Nuxt UI components.

```text
https://ui.nuxt.com/mcp
```

Always verify component APIs against current documentation.

### Nuxt MCP

Use when implementing framework-specific functionality or validating current Nuxt conventions.

### Railway MCP

Use when:

- Deploying changes.
- Verifying deployments.
- Troubleshooting infrastructure.
- Checking production availability.

Use local CLI deployment with `railway up` after user confirmation, then verify deployment health.
