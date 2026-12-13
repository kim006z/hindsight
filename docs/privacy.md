# Privacy policy — Hindsight for Jira

_Last updated: 14 December 2026_

Hindsight is a Forge app for Atlassian Jira. This policy describes exactly what
the app reads, stores and sends.

## What the app reads

When a user opens the Hindsight issue panel or the Hindsight project page, the
app reads, **as that signed-in user**:

- issue summaries, descriptions, status, resolution, labels, components, dates,
  issue links and parent/epic of issues in the current project (up to 80 issues
  updated in the last 240 days);
- comments on the issues it analyses, including the author display name and
  timestamp;
- assignee and reporter display names.

The app can only read what the signed-in user is already permitted to read in
Jira. It has no separate data store and no service account.

## What the app stores

For performance, the app caches an analysis snapshot per project in Atlassian's
Forge key-value store:

- the issue digest: key, summary, description (clipped to 700 characters),
  labels, components, status, resolution, dates, people display names;
- the decisions extracted from comments: quote, kind, author display name, date.

The cache lives **inside Atlassian's Forge platform**, is scoped to the app and
the site, and expires after **6 hours**; a refresh button rebuilds it on demand.
The app does not cache comment bodies.

## What the app sends

Nothing. Hindsight makes no network requests outside `*.atlassian.net`, calls no
LLM, and includes no analytics or telemetry. There is no egress configuration in
the app manifest.

## Writes

Hindsight writes to Jira only when a person presses a button:

- **Link as duplicate** creates a Jira issue link between two issues;
- **Post context note** adds a comment to the current issue.

Both actions are performed as the signed-in user, via `asUser()` authorization,
and are subject to that user's own Jira permissions.

## Data retention and deletion

- The Forge cache expires automatically; `forge uninstall` removes the app's
  storage along with the installation.
- The app stores no copy of Jira data anywhere else.

## Contact

Questions about this policy: the support contact listed on the app's
distribution page (kim0614843@gmail.com).
