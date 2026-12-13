/**
 * Issue panel: the brief a person reads before posting "can we just…?" on a
 * ticket that was already answered six weeks ago.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { events, invoke, view } from '@forge/bridge';
import { ErrorBox, KeyChip, Loading, Logo, Meter, People, Section, StatusLozenge, Toast } from './ui.jsx';
import { kindMeta, relativeTime, signalMeta } from './format.mjs';

function SignalCard({ signal, priorArt }) {
  const meta = signalMeta(signal.kind);
  const source = priorArt.find((entry) => entry.key === signal.issueKey);

  return (
    <div className={`signal signal--${meta.tone}`}>
      <div className="signal__top">
        <span className="signal__glyph" aria-hidden="true">
          {meta.glyph}
        </span>
        <span className="signal__label">{meta.label}</span>
        {signal.score ? <span className="muted" style={{ fontSize: 11.5 }}>{Math.round(signal.score * 100)}% match</span> : null}
      </div>
      <p className="signal__title">{signal.title}</p>
      {signal.detail && signal.issueKey ? (
        <blockquote className="signal__quote">
          {signal.detail}
          {source?.decision?.author ? <span className="muted"> — {source.decision.author}</span> : null}
        </blockquote>
      ) : null}
      {signal.issueKey ? (
        <div className="split">
          <KeyChip issueKey={signal.issueKey} url={source?.url} />
          {source ? <StatusLozenge status={source.status} statusCategory={source.statusCategory} resolution={source.resolution} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function PriorArtCard({ entry }) {
  return (
    <article className="card">
      <div className="card__top">
        <KeyChip issueKey={entry.key} url={entry.url} />
        <StatusLozenge status={entry.status} statusCategory={entry.statusCategory} resolution={entry.resolution} />
        <span style={{ flex: 1 }} />
        <Meter value={entry.score} tone={entry.score >= 0.55 ? 'high' : 'accent'} />
      </div>
      <p className="card__summary">{entry.summary}</p>
      {entry.reasons.length > 0 ? (
        <div className="card__reasons">
          {entry.reasons.slice(0, 3).map((reason) => (
            <span className="reason" key={reason}>
              {reason}
            </span>
          ))}
        </div>
      ) : null}
      {entry.decision ? (
        <blockquote className="card__quote">
          {entry.decision.quote} <span className="muted">— {entry.decision.author}</span>
        </blockquote>
      ) : null}
    </article>
  );
}

export default function Panel() {
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [context, setContext] = useState(null);

  const load = useCallback(async (ctx) => {
    setLoading(true);
    setError(null);
    try {
      const current = ctx ?? (await view.getContext());
      setContext(current);
      const response = await invoke('getIssueBrief', {
        issueKey: current?.extension?.issue?.key,
        siteUrl: current?.siteUrl,
      });
      if (!response?.ok) throw new Error(response?.error ?? 'Unknown error');
      setBrief(response.data);
    } catch (err) {
      setError(err?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    let subscription;
    events
      .on('JIRA_ISSUE_CHANGED', () => load(context))
      .then((sub) => {
        subscription = sub;
      })
      .catch(() => {});
    return () => {
      subscription?.unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const linkDuplicate = async () => {
    if (!brief?.issue?.key || !brief?.signal?.issueKey) return;
    setBusy(true);
    try {
      const response = await invoke('linkDuplicates', {
        fromKey: brief.issue.key,
        toKey: brief.signal.issueKey,
      });
      if (!response?.ok) throw new Error(response?.error ?? 'Could not link');
      setToast(`Linked ${brief.issue.key} as a duplicate of ${brief.signal.issueKey}`);
      await load(context);
    } catch (err) {
      setToast(`Could not link: ${err.message}`);
    } finally {
      setBusy(false);
      setTimeout(() => setToast(''), 6000);
    }
  };

  const postNote = async () => {
    if (!brief?.issue?.key) return;
    setBusy(true);
    try {
      const response = await invoke('postContextNote', {
        issueKey: brief.issue.key,
        siteUrl: context?.siteUrl,
      });
      if (!response?.ok) throw new Error(response?.error ?? 'Could not comment');
      setToast('Context note posted to this issue');
    } catch (err) {
      setToast(`Could not post: ${err.message}`);
    } finally {
      setBusy(false);
      setTimeout(() => setToast(''), 6000);
    }
  };

  return (
    <div className="hs hs--panel">
      <header className="hs-header">
        <Logo />
        <span style={{ flex: 1 }} />
        <button className="btn btn--ghost" onClick={() => load(context)} disabled={loading} title="Re-scan this project">
          Refresh
        </button>
      </header>

      <div className="hs-body">
        {loading ? <Loading rows={4} /> : null}
        {error && !loading ? <ErrorBox message={error} onRetry={() => load(context)} /> : null}

        {brief && !loading ? (
          <>
            <SignalCard signal={brief.signal} priorArt={brief.priorArt} />

            {['redecision', 'decided-before', 'duplicate'].includes(brief.signal.kind) ? (
              <div className="btn-row">
                <button className="btn btn--primary" onClick={linkDuplicate} disabled={busy}>
                  Link as duplicate
                </button>
                <button className="btn btn--outline" onClick={postNote} disabled={busy}>
                  Post context note
                </button>
              </div>
            ) : null}

            {brief.priorArt.length > 0 ? (
              <Section title="Prior art" hint={`${brief.priorArt.length} closest issues`}>
                <div className="stack">
                  {brief.priorArt.map((entry) => (
                    <PriorArtCard key={entry.key} entry={entry} />
                  ))}
                </div>
              </Section>
            ) : (
              <Section title="Prior art">
                <div className="empty">
                  <p className="empty__title">Nothing like this in the project yet</p>
                  <div>This one is new ground — the note you write here becomes context for the next person.</div>
                </div>
              </Section>
            )}

            {brief.decisions.length > 0 ? (
              <Section title="Decided on this issue">
                <div className="stack">
                  {brief.decisions.map((decision, index) => {
                    const meta = kindMeta(decision.kind);
                    return (
                      <div className="card" key={`${decision.quote.slice(0, 24)}-${index}`}>
                        <div className="card__top">
                          <span className={`ledger__kind tone-${meta.tone}`}>{meta.label}</span>
                          <span className="muted" style={{ fontSize: 11.5 }}>
                            {decision.author} · {relativeTime(decision.created)}
                          </span>
                        </div>
                        <blockquote className="card__quote">{decision.quote}</blockquote>
                      </div>
                    );
                  })}
                </div>
              </Section>
            ) : null}

            {brief.people.length > 0 ? (
              <Section title="Ask these people" hint="worked on the closest issues">
                <People people={brief.people} />
              </Section>
            ) : null}

            <div className="footer-note">
              <span>
                Scanned {brief.stats.scanned} issues · context {brief.confidence.label} ({brief.confidence.score})
              </span>
              <span>{relativeTime(brief.generatedAt)}</span>
            </div>
            <Toast message={toast} />
          </>
        ) : null}
      </div>
    </div>
  );
}
