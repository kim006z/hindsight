/**
 * Shared presentational pieces for both surfaces.
 * Plain React + the stylesheet; no UI kit dependency so the design stays ours.
 */

import React from 'react';
import { initials, percent } from './format.mjs';

export function Logo() {
  return (
    <div className="hs-brand">
      <div className="hs-logo" aria-hidden="true">
        H
      </div>
      <div>
        <h1 className="hs-title">Hindsight</h1>
        <p className="hs-subtitle">Context before you decide again</p>
      </div>
    </div>
  );
}

export function Meter({ value = 0, tone = 'accent', label = 'Match' }) {
  const width = Math.max(3, Math.min(100, Math.round(value * 100)));
  return (
    <div className="meter" title={`${label} ${percent(value)}`}>
      <div className="meter__track">
        <div className={`meter__fill ${tone === 'high' ? 'meter__fill--high' : ''}`} style={{ width: `${width}%` }} />
      </div>
      <span className="meter__value">{percent(value)}</span>
    </div>
  );
}

export function StatusLozenge({ status, statusCategory, resolution }) {
  const declined = resolution && /won't|duplicate|cannot|not a bug/i.test(resolution);
  const cls = declined
    ? 'lozenge--declined'
    : statusCategory === 'done'
      ? 'lozenge--done'
      : statusCategory === 'indeterminate'
        ? 'lozenge--progress'
        : 'lozenge--open';
  return (
    <span className={`lozenge ${cls}`}>
      {status}
      {resolution && resolution !== status ? ` · ${resolution}` : ''}
    </span>
  );
}

export function KeyChip({ issueKey, url }) {
  if (!url) return <span className="key-chip">{issueKey}</span>;
  return (
    <a className="key-chip" href={url} target="_blank" rel="noreferrer" title={`Open ${issueKey} in Jira`}>
      {issueKey}
    </a>
  );
}

export function Section({ title, hint, children }) {
  return (
    <section className="section">
      <div className="section__head">
        <h2 className="section__title">{title}</h2>
        {hint ? <span className="section__hint">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function People({ people = [] }) {
  if (people.length === 0) return null;
  return (
    <div className="people">
      {people.map((person) => (
        <span className="person" key={person.name} title={`${person.name} worked on ${person.weight} weighted related issue(s)`}>
          <span className="person__avatar">{initials(person.name)}</span>
          {person.name}
        </span>
      ))}
    </div>
  );
}

export function Loading({ rows = 3 }) {
  return (
    <div className="loading" aria-busy="true">
      <div className="skeleton" style={{ width: '40%' }} />
      {Array.from({ length: rows }).map((_, index) => (
        <div className="skeleton" key={index} style={{ width: `${92 - index * 6}%`, height: 34 }} />
      ))}
    </div>
  );
}

export function ErrorBox({ message, onRetry }) {
  return (
    <div className="error">
      <strong>Hindsight could not load this view.</strong>
      <div style={{ marginTop: 4 }}>{message}</div>
      {onRetry ? (
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button className="btn btn--outline" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <p className="empty__title">{title}</p>
      <div>{children}</div>
    </div>
  );
}

export function Toast({ message }) {
  if (!message) return null;
  return (
    <div
      style={{
        position: 'sticky',
        bottom: 0,
        marginTop: 8,
        background: '#12203a',
        color: '#fff',
        borderRadius: 8,
        padding: '8px 11px',
        fontSize: 12.5,
      }}
      role="status"
    >
      {message}
    </div>
  );
}
