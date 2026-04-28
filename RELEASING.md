# Releasing `@anakin-io/sdk` to npm

The repo ships with a GitHub Actions workflow at
[`.github/workflows/publish.yml`](.github/workflows/publish.yml) that
builds and publishes on every `v*` tag. You don't run `npm publish`
manually — push a tag and the workflow does it (with provenance).

## One-time setup

1. **Create an npm automation token** at https://www.npmjs.com/settings/<owner>/tokens
   - Type: **Automation** (not "Publish")
   - Scope: read & write
2. **Add it to GitHub**: `Settings → Secrets and variables → Actions →
   New repository secret` → name `NPM_TOKEN`, paste the token.
3. **Create the npm `@anakin` org** (if not already) and add publish
   access for whoever owns the token.

## Cutting a release

1. Bump the version:
   ```bash
   npm version patch    # or minor / major
   # this updates package.json, creates a v0.1.1 tag, but does NOT push yet
   ```

2. Push the tag:
   ```bash
   git push origin main --follow-tags
   ```

3. The `publish.yml` workflow fires on the tag, runs lint + typecheck +
   tests + build, asserts the tag matches `package.json`, then runs
   `npm publish --access public --provenance`.

4. Verify: `npm view @anakin-io/sdk version` should print the new number.
   `npm install @anakin-io/sdk@0.1.1` should pull it.

## Pre-release / dist-tag publishes

Use `workflow_dispatch` to publish under a different dist-tag without
overwriting `latest`:

- GitHub UI → Actions → "Publish to npm" → "Run workflow" → choose `next`
  or `beta`
- Or: `gh workflow run publish.yml -f tag=next`

Users opt in with `npm install @anakin-io/sdk@next`.

## Provenance

The workflow uses `--provenance`, which uploads a signed attestation
linking the published tarball to the exact GitHub Actions run that built
it. Visible on the npm package page under "provenance" once published.
Requires the workflow's `id-token: write` permission (already set).
