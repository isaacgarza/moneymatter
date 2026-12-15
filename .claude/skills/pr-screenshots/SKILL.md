---
name: pr-screenshots
description: Capture before/after screenshots of the real running app (demo data) for a PR that changes visible UI, on the offload Mac node, and post them to the PR. Use when a PR changes anything a user can see in packages/frontend/src, before it is marked ready, or when asked for PR screenshots, before/after images or visual verification of a PR.
---

# PR screenshots

`scripts/pr-screenshots.sh --pr <N>` builds the PR's merge-base with `main` ("before") and the PR head ("after") on the offload node, signs in as a generated demo user, screenshots the dashboard and any extra routes, and pulls the PNGs back. It never posts and never fails a PR.

## When

- Every open PR whose diff a user can see in `packages/frontend/src`, after the change is pushed and before it is marked ready.
- Refactors, tests and i18n-only changes are N/A: write the reason on the checklist line.
- Merged PRs need none; the script refuses them (exit 2).

## Run it

- Run `scripts/pr-screenshots.sh --pr <N>` as a harness background job (`run_in_background: true`) with a bound above 125 minutes (lock wait 1800 s + remote timeout 5400 s + grace). Read the output once, at completion.
- `--routes /a,/b` adds pages (or a `<!-- capture: /a, /b -->` line in the PR body). `--after-only` is for a brand-new page with no "before". `--dry-run` plans without contacting the node.
- For states only a mock can reach, reuse the `page.route` pattern from `packages/docs/scripts/capture/mocks.mjs`.
- Exit 0: all captured. 3: partial, images pulled. 2: usage or a PR that is not open. 1: node layer failed, nothing captured. 124: remote timeout.
- After two failed runs, stop and report. Do not retry in a loop.

## Check

Open every PNG with the Read tool. Each pair should show what the PR claims, with no stray toasts, skeletons or half-rendered widgets.

## Post

The main session runs the `gh pr comment <N> --body-file ... --attach ...` command the script prints. A subagent never posts; it returns that command to its parent.

## When it fails

Never block the PR. Post what was captured. List the failed scenarios and their reasons from `report.json` in the Testing section. If the node is down or busy, write "screenshots not captured: <reason>" on the checklist line.

## Rules

- Demo data only. Never sign in as the owner, use `mcp__moneymatter__*` tools, or point a capture at the live instance.
- Never start a stack or run a capture on the agent host: it runs the owner's live finances.
- Never expose the app on the tailnet. Never commit screenshots.

## What to claim

State the scenarios captured and that they were served by `vite preview` on the offload node, not the shipped nginx image (CSP and `__APP_CONFIG__` injection are not exercised). Also say what was not checked: interactions, other routes, real-data volume, phones, and browsers other than Chromium.

For documentation screenshots (light/dark, published on docs.moneymatter.app) use the `user-docs` skill instead.
