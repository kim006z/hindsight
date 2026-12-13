# Hindsight for Jira

**Your team already answered this question. Hindsight finds the answer before you reopen it.**

Hindsight is a Forge app for Jira that reads the history a project already carries — closed issues, resolutions, the comments where people actually decided things — and surfaces it at the moment someone is about to decide again.

It ships two surfaces:

| Surface | What it does |
| --- | --- |
| **Issue panel** | A context brief for the issue you are reading: the closest prior art, the decision that settled it, who to ask, and a one-click "link as duplicate" or "post context note". |
| **Project page** | A team-wide view: a searchable **decision ledger**, **duplicate clusters**, a **knowledge map** (who owns which component), and **context gaps** (the tickets that will cost someone an afternoon). |

Everything runs inside Forge, on your own Jira data, as the signed-in user. No LLM, no external service, no data leaving Atlassian.

---

## Why this exists

Teams do not lose decisions because nobody wrote them down. They lose them because the decision lives in comment 14 of an issue closed four months ago, under a summary that uses different words than the question being asked today.

The result is the most expensive form of rework there is: **re-deciding something that is already settled**, or shipping a variant of a fix that was deliberately declined.

Hindsight treats project history as an index rather than an archive:

- it ranks every issue against the one you are reading, and shows *why* (shared terms, labels, component, epic);
- it pulls the actual sentence where a decision was made, with author and date;
- it treats a `Won't Do` or `Duplicate` resolution as a decision, not as a dead end;
- it groups the issues that say nearly the same thing, so a team can collapse them;
- it measures where knowledge is concentrated in one head, and which issues have no context at all.

## See it in 60 seconds

1. Open any issue, choose **Apps → Hindsight**.
2. Read the signal at the top: *"This question has already been settled"* with the decision quote and a link to the issue that settled it.
3. Scroll the prior art: each card gives a match percentage plus the reasons behind it.
4. Open the project page (**Hindsight** in the project nav) for the decision ledger, duplicate clusters, knowledge map and context gaps.
5. No history in the project yet? Press **View sample data** — the same engine runs over a bundled 23-issue payments project, and nothing is written into your Jira.

## The engine

No black box: every number in the UI can be traced to a rule in `src/core/`.

**Similarity** (`src/core/similarity.mjs`) blends four explicit signals:

| Signal | Weight | Why |
| --- | --- | --- |
| TF-IDF cosine over summary + description + comments | 0.58 | catches paraphrase |
| Shared labels | 0.12 | team vocabulary |
| Shared components | 0.12 | ownership boundary |
| Shared epic/parent | 0.10 | same body of work |
| Recency | 0.08 | fresher context, without punishing old decisions |

Tokenisation handles English and Korean: stop-word removal, and Korean syllable bigrams so `결제` and `결제는` meet each other.

**Decision extraction** (`src/core/decisions.mjs`) classifies sentences into `decision`, `reversal`, `declined` and `constraint`, with English and Korean patterns, and refuses to treat questions as decisions. A resolution (`Fixed`, `Won't Do`, `Duplicate`) becomes a decision when nobody wrote one in the comments. Quotes are extended to the following sentences when the trigger sentence alone is too thin to stand on its own.

**Insight builders** (`src/core/insights.mjs`):

- *Duplicate clusters* — union-find over pairs above a similarity threshold, so A≈B≈C forms one cluster rather than three pairs.
- *Knowledge map* — per component (or per label when a team-managed project has no components): contributors, concentration, single-owner risk.
- *Context gaps* — context debt per issue: thin description, no labels, no component, no links, no discussion, stale in progress.

## Architecture

```
manifest.yml                 jira:issuePanel + jira:projectPage + one resolver function
src/index.js                 resolver entry, one safe() wrapper for every handler
src/service.js               orchestration, Forge KVS snapshot cache (10 min)
src/jira.js                  REST layer, api.asUser(), concurrency-capped fan-out
src/core/*.mjs               pure analysis engine (no Forge import, unit tested)
static/ui/                   React 18 + esbuild, two bundles (panel, page)
tests/                       node:test suite — 160 tests
```

Design decisions worth naming:

- **Pure core.** `src/core` imports nothing from Forge, so the entire product logic is testable in plain Node with no mocks.
- **One resolver.** Both modules share a single resolver function; module identity comes from `context.extension`, never from the client.
- **Bounded fan-out.** A 100-issue project costs one search call plus comment fetches at concurrency 6, cached in KVS for ten minutes.
- **Cache shape.** Only digests and decisions are cached, never comment bodies, and descriptions are clipped — the snapshot stays well inside the KVS value limit.
- **Fail visible.** Every handler returns `{ ok, data }` or `{ ok: false, error }`; the UI shows a real error state with a retry instead of a blank panel.

## Permissions

| Scope | Used for |
| --- | --- |
| `read:jira-work` | reading issues, descriptions, comments, links |
| `write:jira-work` | the two explicit actions: link as duplicate, post a context note |
| `storage:app` | the ten-minute project snapshot cache |

Hindsight never writes on its own. The only writes are the two buttons a person presses, and both are ordinary edits that user could make by hand.


## Demo

- Video (1:11, public): https://youtu.be/iQtV4ssI5hA
- Devpost: https://devpost.com/software/hindsight-qx4bo6
- Install instructions for judges: [docs/install.md](docs/install.md)

| | |
| --- | --- |
| ![Issue panel](docs/shots/panel.png) | ![Decision ledger](docs/shots/ledger.png) |
| Issue panel — the decision that already settled the question | Decision ledger across the project |
| ![Duplicate clusters](docs/shots/clusters.png) | ![Knowledge map](docs/shots/knowledge.png) |
| Duplicate clusters | Knowledge map |

## Privacy

See [docs/privacy.md](docs/privacy.md). Short version: issue data is read as the signed-in user, cached inside Forge for ten minutes, and never sent to any third party. No LLM calls, no analytics, no external egress.

## Develop

```bash
npm ci                     # resolver dependencies
npm test                   # 160 tests, node:test
npm --prefix static/ui ci  # UI dependencies
npm run build:ui           # esbuild bundles into static/ui/dist
forge deploy -e production
forge install --site <your-site>.atlassian.net -e production -p Jira
```

Requires Node 22+ and `@forge/cli` 14+.

## Install (judges)

Use the installation link on the Devpost submission page. It opens the Atlassian install consent screen for your site; Hindsight needs Jira. After installing, open any issue and pick **Apps → Hindsight**, or the **Hindsight** item in a project's navigation.

If the project is fresh and empty, press **View sample data** on the project page to see the engine over a bundled dataset without writing anything.

## Attribution

Built for **Codegeist 2026 — Build with context. Ship with confidence.** Category: *Apps for Software Teams*.
