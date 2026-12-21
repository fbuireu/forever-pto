# AGENTS.md

Agent-facing guide for the **forever-pto** repository: the Forever PTO planner and its documentation site.
[GLOSSARY.md](./GLOSSARY.md) is the domain glossary, and [CODING_STANDARDS.md](./CODING_STANDARDS.md) is what a review
holds a diff to; neither is repeated here.

This file holds what spans the repository. Each package guide, [`./apps/web/AGENTS.md`](./apps/web/AGENTS.md) and
[`./apps/docs/AGENTS.md`](./apps/docs/AGENTS.md), holds what is particular to that package, and a nested guide holds
what is particular to its folder. Every guide holds only what the code does not show: the couplings between distant
files, the external facts and the gotchas, each with its reason.

There is no `packages/` tier. It is added to `pnpm-workspace.yaml` the day a real shared package exists, not before
([ADR 0010](./docs/adr/0010-apps-web-and-apps-docs-monorepo-layout.md)).

## Versions

This section names where each version is pinned and never what the pin says: read the manifest. No document outside
`docs/adr/` names a runtime or a framework beside a version, and the contract suite asserts it.

- Node: [`.nvmrc`](.nvmrc), which every CI job installs, mirrored in `engines.node`; the suite holds the two equal
- pnpm: `packageManager` at the root and in no workspace manifest. Use pnpm, not npm or yarn
- TypeScript at the root and in `apps/web` moves as one; `apps/docs` stays on the 6 line, because `astro check` cannot
  run under 7: the native compiler ships no programmatic API for it to load. The split closes the day Astro supports 7
- Next and `@opennextjs/cloudflare` move as a pair ([ADR 0009](./docs/adr/0009-next-16-2-pinned-by-the-cloudflare-adapter.md))
- `lib` in every `tsconfig.json` holds the built-ins to the edition both the Workers runtime and every stable browser,
  Safari included, implement whole, plus an `ESNext` piece named on its own once both ship it. The whole `ESNext` lib
  would type the global `Temporal`, which neither has, so a file that dropped its `temporal-polyfill` import would
  type-check and throw in production ([ADR 0005](./docs/adr/0005-temporal-polyfill.md))

## Commands

Every command runs from the repo root.

```bash
pnpm dev                # apps/web dev server
pnpm preview            # apps/web on the real Workers runtime
pnpm cf:build           # apps/web Workers build through OpenNext, the build CI deploys

pnpm lint:all           # biome lint over both packages (:fix to autofix)
pnpm format:all         # biome check --write over both packages
pnpm format:check       # biome check, no writes
pnpm typecheck          # the root program, then apps/web, then apps/docs (astro check)

pnpm test:ut            # apps/web unit tests, then the contract suite
pnpm test:docs          # the contract suite alone
pnpm test:e2e           # apps/web playwright
pnpm verify             # format:check, typecheck, then the suites with coverage: what CI runs
pnpm verify:changed     # what pre-push runs
```

`pnpm --filter forever-pto-docs dev` runs the docs site; it has no root passthrough.

- Neither package has a `deploy` or `upload` script, on purpose. `opennextjs-cloudflare deploy` without `--env` deploys
  `wrangler.toml`'s top level, which carries production's Worker name and R2 bucket but no route and none of
  `[env.production.vars]`, so a laptop build would replace the live Worker with one missing `TURSO_DATABASE_URL`. The
  app reaches Cloudflare only through [`_deploy-web.yml`](.github/workflows/_deploy-web.yml); the contract suite fails
  an app script that deploys or uploads.
- Run the docs typecheck as `astro check`, never as `tsc -p apps/docs`, which reports artefacts of Astro's JSX
  namespace applied to React components as errors.
- The `pre-push` hook is weaker than CI on purpose: a changed-only run and the coverage floor cannot both hold, so
  coverage stays in CI. It still runs the contract suite whole, because `--changed` selects tests through the import
  graph and no document is in it.
- `pre-push` also fires inside the release job, because `@semantic-release/git` pushes and husky is installed on the
  runner, so a broken `test:ut:changed` or contract suite stops a release too.
- `MIN_THRESHOLD` in `apps/web/vitest.config.ts` and the `jobSummary` reporter each Vitest config declares match the
  sibling repositories; change them there too. The root config and the app's each declare their own reporter because
  they resolve separate Vitest instances whose reporter types do not mix.

## Shared tooling

- One Biome config, at the root, for both packages. Its `files.includes` exclusions and the files its `noDefaultExport`
  override exempts are repo-relative paths, so a moved file is re-prefixed there and a new Next convention file needs an
  entry. `.astro` files lose `noUnusedImports` and `noUnusedVariables`, because Biome parses only their frontmatter;
  `astro check` covers them.
- The root package installs nothing for the packages: a dependency there would be installed for both and belong to
  neither. Its `devDependencies` are the repo-wide tools.

## Conventions

- Conventional commits (commitlint + husky); semantic-release owns versioning. Commits and pull requests carry the
  author's name alone: no `Co-Authored-By` or `Claude-Session` trailer, and no "Generated with Claude Code" line in a
  pull request body, which the squash merge copies into `main`. commitlint's `no-ai-attribution` rule refuses such a
  commit message in `commit-msg`; nothing checks a pull request body.
- One package per pull request. A release is attributed to a package by the paths the squashed commit touches, so a
  pull request spanning both packages lands in both changelogs.
- No comments in hand-written source, doc comments included: the reason for a line goes in the commit message, the
  pull request, an ADR or `CODING_STANDARDS.md`, which lists the tool directives allowed. The contract suite fails a
  comment wherever it sits.

## Releases

Each package versions itself through `semantic-release-monorepo`: `web-vX.Y.Z` from `ci.yml` after the production
deploy and its smoke run, `docs-vX.Y.Z` from `docs.yml` after the docs deploy and its smoke run
([ADR 0011](./docs/adr/0011-per-package-versioning-with-a-bridge-tag.md)).

- Both release jobs share the `release` concurrency group and fast-forward onto `origin/main` before releasing. Take
  the group off either job and the loser fails its push after `@semantic-release/git` has created its tag, leaving a
  version that exists as a tag with no commit behind it.
- Annotate every bridge tag with its own reason. semantic-release reads the highest tag matching `tagFormat`, so an
  unannotated one reads as debris and invites a tidy-up that deletes the wrong tag.
- On a history rewrite, push the tag before the branch, and do not force-push `main` while a release is in flight. A
  tag on a commit `main` cannot reach stops every later release on `fatal: tag '<version>' already exists`, and the
  GitHub Release that carries it is immutable, so the tag cannot move: `git merge -s ours` of the orphaned release
  commit into `main` makes it reachable again without changing a file.
- A change confined to the repo root releases nothing. `WEB_PATHS` in `ci.yml` also matches the root manifest, the
  lockfile, `pnpm-workspace.yaml`, `patches/`, `biome.json`, `.nvmrc`, `.github/actions/` and the two web workflows,
  which redeploy the app; the release job then cuts nothing, because it attributes by the package path.
- `docs-refresh` exists because the release commit carries `[skip ci]`: the docs site renders the app version from
  `apps/web/package.json`, and without the dispatch it keeps advertising the previous one.

## CI

The published [workflows page](./apps/docs/src/content/docs/infra/workflows.mdx) is the CI/CD guide, and the contract
suite fails when a workflow, the `prepare-env` action, or a secret or variable one of them reads goes unnamed on the
infra pages, so a new secret arrives with its row in the [secrets matrix](./apps/docs/src/content/docs/infra/secrets.mdx).

- `Check` and `Check (docs)` are the aggregates the repository ruleset requires, beside `Lint the pull request title`,
  `Dependency Review` and `zizmor`. Each runs under `always()`, so a job that must gate a merge goes in its `needs`.
- `verify` runs on every push, because the contract suite reads `GLOSSARY.md`, `docs/adr/` and every guide; `changes`
  gates only the deploys and the releases.
- Renovate opens every dependency update and reads Dependabot's alerts for the security ones. Dependabot opens no pull
  requests: its security updates are off in the repository settings.
- `smoke` reads `BASE_URL` from the `WEB_SITE_URL` repository variable (`DOCS_SITE_URL` for the docs site), not an
  environment one, because the job declares no `environment:`. It passes no `--pass-with-no-tests`, so a grep that
  stops matching fails the job. Both smoke specs carry the four cases every sibling repository that deploys runs, word
  for word; the fourth wants `/.well-known/security.txt` byte for byte the package's own, so a `security.txt` the
  Cloudflare zone serves itself, which answers before the Worker, fails the run.
- Each site's `security.txt` lapses unless renewed. The contract suite fails 30 days before its `Expires`, reading the
  real clock on purpose; the fix is to move `Expires` forward, at most two years.
- The docs build reaches its deploy as the `docs-dist` artifact, uploaded with `include-hidden-files: true`:
  `upload-artifact` drops every dotfolder by default, `public/.well-known` among them.
- The preview cleanup queues behind the run that deployed the Worker it deletes, through the group
  `CI-refs/pull/<number>/merge`. The coupling is by `ci.yml`'s `name:`, `CI`, so renaming it unqueues the cleanup.
- Wrangler finds its config by walking up from the working directory and resolves every path in it relative to that
  file, which is why every deploy step `cd`s into its package first.

## Maintenance contract

These documents are not generated. When you change code, update the docs in the same commit: a follow-up commit is a
promise, not a fix.

| If you change | Update |
| --- | --- |
| What a domain word means, or introduce a new one | [`GLOSSARY.md`](./GLOSSARY.md): vocabulary only |
| A rule about how code is written | [`CODING_STANDARDS.md`](./CODING_STANDARDS.md) |
| A behaviour a guide states as a coupling or a gotcha | that bullet, or delete it if it stopped being true |
| A package's capabilities, scripts or required setup | that package's `README.md`, and the root [`README.md`](./README.md) if it lists them |
| A cross-layer import in `apps/web/src` | the counted layer table on the published architecture overview, which the contract suite holds to the imports in both directions |
| A layer's allowed imports | the rule in `tests/docs-consistency.test.ts`, its line in `CODING_STANDARDS.md`, the ADR that decided the boundary, and that same layer table |
| A path alias | the alias table on the published architecture overview |
| A translation key | every bundle under [`apps/web/src/ui/i18n/messages/`](./apps/web/src/ui/i18n/messages); parity is asserted |
| A decision that is hard to reverse, surprising without context and the result of a real trade-off | a new ADR, copied from [ADR 0000](./docs/adr/0000-adr-template.md) |
| A decision an ADR records | that ADR: amend it, or supersede it with a new one and say so in both `## Status` blocks |
| A claim `tests/docs-consistency.test.ts` asserts, on purpose | the doc first; the test only when the claim itself is what changed |

[`tests/docs-consistency.test.ts`](./tests/docs-consistency.test.ts) holds the documents to every claim it can check
against the repository, plus the code rules `CODING_STANDARDS.md` lists as enforced, and runs inside `pnpm test:ut`.
It reads staged and unstaged files, so a rule fires before the offending file is committed. A failure means a document
and the code disagree: fix whichever one is wrong. It cannot check rationale. A nested guide's first line is
`# <its folder, repo-relative>`, which the suite asserts. A rule's title in the suite says what it holds and why,
because the suite carries no comments.

## Gotchas

- Biome's `noConsole` is an error with one exemption, the log sink
  [`logger.ts`](./apps/web/src/infrastructure/logging/logger.ts), which writes every entry to `console` for the
  platform to export ([ADR 0018](./docs/adr/0018-the-platform-is-the-log-transport.md)).
- Biome's `--changed` diffs against `vcs.defaultBranch`, which is `main`, so on `main` `pnpm format:changed` checks 0
  files. Use `format:all` there.
- Vitest declares its own empty `css.postcss`, and deleting it breaks `--changed` alone: `postcss.config.mjs` names its
  plugin as a string, which Next resolves and Vite does not, and `--changed` builds the module graph, which transforms
  the CSS imports.
- Both release configs teach their parsers the `!` grammar through `parserOpts`, which the contract suite holds equal,
  with the rest of each file, to the configuration the sibling repositories share. Without it `feat(web)!: …` is
  analysed with no type and the job ends green having released nothing, while commitlint accepts the `!`. The `preset`
  route does not work: the notes step dies on *Missing helper*.
- The `v1` floating tag is stale and nothing maintains it. When it diverges between local and remote,
  semantic-release's own `git fetch --tags` fails with *would clobber existing tag*.
- A patched dependency is off-limits to Renovate's automerge: the patch is keyed with its version, so a bump fails the
  install until someone reads the upstream diff and regenerates the patch. `.github/renovate.json` turns `automerge`
  off for it, and the suite asserts every patch has that rule.
- `minimumReleaseAge` is declared twice: `pnpm-workspace.yaml` in minutes, `.github/renovate.json` in days, and
  Renovate's has to stay the stricter, because the installer re-checks the age on every install. A security update,
  which Renovate opens outside its schedule and its own floor, gets an exact `name@version` in
  `minimumReleaseAgeExclude`, deleted once the release ages past the floor; a second fix before then joins it as
  `name@version || version`.
- The `# Renovate security update:` lines in `pnpm-workspace.yaml` are renovate[bot]'s output, like the lockfile. The
  suite's no-comment rule for YAML allows that prefix in that file alone, matching the sibling repositories; removing
  one by hand only makes the next security pull request write it again.
- The contract suite reads the tree git would ship: tracked, staged and unstaged files, the dotfolders left out
  (`.github` and `.husky` are read by name), and every path confirmed on disk, because a stash cycle leaves deleted
  paths in the index. It splits on CRLF as well as LF for a Windows checkout, and reads a workflow's `command:` inputs
  as well as its `run:`, because `nick-fields/retry` takes its script there.
- The suite's no-comment check parses source rather than matching delimiters, because only the parser knows whether a
  slash opens a regex or divides. A file holding neither `//` nor `/*` is skipped unparsed: parsing every file made the
  rule time out under parallel load.
- The suite reads YAML with the js-yaml that semantic-release brings in through cosmiconfig; no package here declares a
  YAML parser. If semantic-release stops bringing it, the YAML rules fail on that lookup.
- An unrecognized key in `pnpm-workspace.yaml` is a hard install failure (`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`)
  whenever the installer is pinned, which `packageManager` does here.
- Do not run `lint-staged` by hand: it stashes the whole tree, and interrupting it can revert the working copy.
- On Windows an install that replaces an installed package can fail with `Access is denied. (os error 5)`, one package
  at a time. It is not a file lock: delete `node_modules` at the root and in both packages, then install.
