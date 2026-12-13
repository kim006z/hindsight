/**
 * Project page: the team-wide view. Ledger of decisions, duplicate clusters,
 * knowledge concentration and context debt.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke, view } from '@forge/bridge';
import { EmptyState, ErrorBox, KeyChip, Loading, Logo, Meter, Section, StatusLozenge } from './ui.jsx';
import { kindMeta, percent, relativeTime, shortDate } from './format.mjs';

const TABS = [
  { id: 'ledger', label: 'Decision ledger' },
  { id: 'duplicates', label: 'Duplicate clusters' },
  { id: 'knowledge', label: 'Knowledge map' },
  { id: 'gaps', label: 'Context gaps' },
];

function Stats({ summary }) {
  const items = [
    { value: summary.issues, label: 'issues scanned', detail: `${summary.decided} already closed` },
    { value: summary.decisions, label: 'decisions captured', detail: `${summary.reversals} reversals found` },
    {
      value: summary.duplicateIssues,
      label: 'issues in duplicate clusters',
      detail: `${summary.duplicateClusters} clusters`,
    },
    {
      value: `${summary.contextCoverage}%`,
      label: 'context coverage',
      detail: `${summary.atRiskComponents} single-owner components`,
    },
  ];
  return (
    <div className="stats">
      {items.map((item) => (
        <div className="stat" key={item.label}>
          <div className="stat__value">{item.value}</div>
          <div className="stat__label">{item.label}</div>
          <div className="stat__detail">{item.detail}</div>
        </div>
      ))}
    </div>
  );
}

function Ledger({ decisions, query, setQuery, kind, setKind }) {
  const kinds = ['all', 'decision', 'reversal', 'declined', 'constraint'];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return decisions.filter((decision) => {
      if (kind !== 'all' && decision.kind !== kind) return false;
      if (!needle) return true;
      return `${decision.quote} ${decision.summary} ${decision.issueKey} ${decision.author}`
        .toLowerCase()
        .includes(needle);
    });
  }, [decisions, query, kind]);

  return (
    <Section title="Decision ledger" hint={`${filtered.length} of ${decisions.length} decisions`}>
      <div className="toolbar">
        <input
          className="input"
          placeholder="Search decisions, people or issue keys…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {kinds.map((option) => (
          <button
            key={option}
            className={`filter ${kind === option ? 'filter--active' : ''}`}
            onClick={() => setKind(option)}
          >
            {option === 'all' ? 'All' : kindMeta(option).label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No decisions match">Try a different word, or clear the filters.</EmptyState>
      ) : (
        <div className="ledger">
          {filtered.slice(0, 120).map((decision, index) => {
            const meta = kindMeta(decision.kind);
            return (
              <div className="ledger__row" key={`${decision.issueKey}-${index}`}>
                <span className={`ledger__kind tone-${meta.tone}`}>{meta.label}</span>
                <div>
                  <p className="ledger__quote">{decision.quote}</p>
                  <div className="ledger__meta">
                    <KeyChip issueKey={decision.issueKey} url={decision.url} />
                    <span className="truncate" style={{ maxWidth: 320 }}>
                      {decision.summary}
                    </span>
                    <span>· {decision.author}</span>
                  </div>
                </div>
                <span className="ledger__time">{shortDate(decision.created)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function Clusters({ clusters }) {
  if (clusters.length === 0) {
    return <EmptyState title="No duplicate clusters">Nothing in this project looks like the same work twice.</EmptyState>;
  }
  return (
    <Section title="Duplicate clusters" hint="issues that say nearly the same thing">
      <div className="grid-2">
        {clusters.map((cluster) => (
          <div className="cluster" key={cluster.id}>
            <div className="cluster__head">
              <h3 className="cluster__title">
                {cluster.size} issues · {percent(cluster.topScore)} closest pair
              </h3>
              <span className="lozenge lozenge--progress">{cluster.keys.join(' / ')}</span>
            </div>
            {cluster.members.map((member) => (
              <div className="cluster__member" key={member.key}>
                <KeyChip issueKey={member.key} url={member.url} />
                <span className="truncate" style={{ flex: 1 }}>
                  {member.summary}
                </span>
                <StatusLozenge status={member.status} resolution={member.resolution} />
              </div>
            ))}
            {cluster.pairs[0]?.reasons?.length ? (
              <div className="card__reasons">
                {cluster.pairs[0].reasons.slice(0, 3).map((reason) => (
                  <span className="reason" key={reason}>
                    {reason}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </Section>
  );
}

function Knowledge({ knowledge }) {
  if (knowledge.length === 0) {
    return <EmptyState title="No components yet">Add components to issues to see where knowledge lives.</EmptyState>;
  }
  return (
    <Section title="Knowledge map" hint="who would have to be asked">
      <div className="card" style={{ padding: '4px 14px' }}>
        {knowledge.map((row) => (
          <div className="knowledge-row" key={row.component}>
            <div>
              <div className="knowledge__name">{row.component}</div>
              <div className="knowledge__issues">{row.issues} issues</div>
            </div>
            <div className="people">
              {row.contributors.map((person) => (
                <span className="person" key={person.name}>
                  <span className="person__avatar">{person.name.slice(0, 1)}</span>
                  {person.name}
                </span>
              ))}
            </div>
            <div>
              <Meter value={row.concentration} tone={row.busFactorRisk ? 'high' : 'accent'} label="Concentration" />
              <div className="muted" style={{ fontSize: 11 }}>
                {row.busFactorRisk ? 'single owner' : 'shared'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Gaps({ gaps }) {
  if (gaps.length === 0) {
    return <EmptyState title="No context debt">Every recent issue carries a description, owner and discussion.</EmptyState>;
  }
  return (
    <Section title="Context gaps" hint="cheapest to fix first">
      <div className="card" style={{ padding: '4px 14px' }}>
        {gaps.map((gap) => (
          <div className="gap" key={gap.key}>
            <div style={{ minWidth: 74 }}>
              <KeyChip issueKey={gap.key} url={gap.url} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 560 }}>{gap.summary}</div>
              <div className="card__reasons" style={{ marginTop: 5 }}>
                {gap.reasons.map((reason) => (
                  <span className="reason" key={reason}>
                    {reason}
                  </span>
                ))}
              </div>
            </div>
            <span className="ledger__time">{percent(gap.score)}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

export default function Page() {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ledger');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [sample, setSample] = useState(false);
  const [context, setContext] = useState(null);

  const load = useCallback(async (options = {}) => {
    setLoading(true);
    setError(null);
    try {
      const current = options.context ?? (await view.getContext());
      setContext(current);
      const useSample = options.sample ?? sample;
      const response = useSample
        ? await invoke('getSampleDashboard', { siteUrl: current?.siteUrl })
        : await invoke('getProjectDashboard', {
            projectKey: current?.extension?.project?.key,
            siteUrl: current?.siteUrl,
            refresh: Boolean(options.refresh),
          });
      if (!response?.ok) throw new Error(response?.error ?? 'Unknown error');
      setDashboard(response.data);
      setSample(Boolean(response.data.sample));
    } catch (err) {
      setError(err?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  }, [sample]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchSample = (next) => {
    setSample(next);
    load({ sample: next });
  };

  const counts = dashboard
    ? {
        ledger: dashboard.decisions.length,
        duplicates: dashboard.clusters.length,
        knowledge: dashboard.knowledge.length,
        gaps: dashboard.gaps.length,
      }
    : {};

  const isEmptyProject = dashboard && !dashboard.sample && dashboard.summary.issues === 0;

  return (
    <div className="hs">
      <header className="hs-header hs-header--page">
        <div className="stack" style={{ gap: 2 }}>
          <div className="split" style={{ gap: 10 }}>
            <Logo />
            {dashboard?.sample ? <span className="badge-sample">sample data</span> : null}
          </div>
          <p className="hs-subtitle" style={{ marginTop: 6 }}>
            {dashboard
              ? dashboard.sample
                ? 'A realistic payments project, analysed by the same engine that reads your Jira.'
                : `${dashboard.projectKey} · ${dashboard.summary.issues} recently updated issues · indexed ${relativeTime(dashboard.generatedAt)}`
              : 'Loading project context…'}
          </p>
        </div>
        <div className="btn-row">
          {dashboard && !dashboard.sample ? (
            <button className="btn btn--outline" onClick={() => switchSample(true)}>
              View sample data
            </button>
          ) : null}
          {dashboard?.sample ? (
            <button className="btn btn--outline" onClick={() => switchSample(false)}>
              Back to my project
            </button>
          ) : null}
          <button className="btn btn--primary" onClick={() => load({ refresh: true, sample })} disabled={loading}>
            Re-index
          </button>
        </div>
      </header>

      {!dashboard?.sample ? (
        <nav className="tabs">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={`tab ${tab === item.id ? 'tab--active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {counts[item.id] !== undefined ? <span className="tab__count">{counts[item.id]}</span> : null}
            </button>
          ))}
        </nav>
      ) : null}

      <main className="hs-body hs-body--page">
        {loading ? <Loading rows={5} /> : null}
        {error && !loading ? <ErrorBox message={error} onRetry={() => load({ context })} /> : null}

        {dashboard && !loading ? (
          <>
            <Stats summary={dashboard.summary} />

            {isEmptyProject ? (
              <div className="empty">
                <p className="empty__title">This project has no recent issues yet</p>
                <div>Hindsight reads the last 240 days of issues. Load the sample project to see what it does with real history.</div>
                <button className="btn btn--primary" onClick={() => switchSample(true)}>
                  Load sample project
                </button>
              </div>
            ) : null}

            {!isEmptyProject && !dashboard.sample && tab === 'ledger' ? (
              <Ledger decisions={dashboard.decisions} query={query} setQuery={setQuery} kind={kind} setKind={setKind} />
            ) : null}
            {!isEmptyProject && !dashboard.sample && tab === 'duplicates' ? <Clusters clusters={dashboard.clusters} /> : null}
            {!isEmptyProject && !dashboard.sample && tab === 'knowledge' ? <Knowledge knowledge={dashboard.knowledge} /> : null}
            {!isEmptyProject && !dashboard.sample && tab === 'gaps' ? <Gaps gaps={dashboard.gaps} /> : null}
            {dashboard.sample ? (
              <>
                <Ledger decisions={dashboard.decisions} query={query} setQuery={setQuery} kind={kind} setKind={setKind} />
                <Clusters clusters={dashboard.clusters} />
                <Knowledge knowledge={dashboard.knowledge} />
                <Gaps gaps={dashboard.gaps} />
              </>
            ) : null}

            <div className="footer-note">
              <span>Analysis runs inside Forge. Nothing is sent outside your Atlassian site.</span>
              <span>{dashboard.sample ? `Sample project · ${dashboard.summary.issues} issues` : `${dashboard.summary.issues} issues`}</span>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
