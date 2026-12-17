import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import { normalizeSearch } from '../i18n.js';

// Highlights matched terms. Safe React nodes only (no innerHTML). Skipped when normalisation changes string length.
function Highlight({ text, terms }) {
  const raw = String(text ?? '');
  const norm = normalizeSearch(raw);
  if (!terms.length || norm.length !== raw.length) return raw;
  const marks = new Array(raw.length).fill(false);
  for (const term of terms) { let at = norm.indexOf(term); while (at !== -1) { for (let i = at; i < at + term.length; i++) marks[i] = true; at = norm.indexOf(term, at + term.length); } }
  const parts = []; let i = 0;
  while (i < raw.length) { let j = i; while (j < raw.length && marks[j] === marks[i]) j++; const chunk = raw.slice(i, j); parts.push(marks[i] ? <mark key={i}>{chunk}</mark> : chunk); i = j; }
  return <>{parts}</>;
}

export default function CommandPalette({ open, onClose, commands, t }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { if (open) { setQuery(''); setIndex(0); window.setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  const terms = useMemo(() => normalizeSearch(query).split(/\s+/).filter(Boolean), [query]);
  const results = useMemo(() => {
    const scored = [];
    for (const command of commands) {
      const hay = normalizeSearch(`${command.label} ${command.sub || ''} ${command.keywords || ''}`);
      if (!terms.every(term => hay.includes(term))) continue;
      const label = normalizeSearch(command.label);
      const score = (label.startsWith(terms[0] || '') ? 2 : 0) + (command.group === 'nav' ? 1 : 0);
      scored.push({ command, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 40).map(x => x.command);
  }, [commands, terms]);

  useEffect(() => { setIndex(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [index]);

  if (!open) return null;
  const run = command => { if (!command) return; onClose(); window.setTimeout(command.run, 0); };
  const onKey = event => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setIndex(i => Math.min(results.length - 1, i + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
    else if (event.key === 'Enter') { event.preventDefault(); run(results[index]); }
  };
  const groups = { nav: t('palette_nav'), new: t('palette_new'), record: t('palette_records') };
  return <div className="modal-backdrop palette-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <div className="palette" role="dialog" aria-modal="true" aria-label={t('palette_hint')}>
      <div className="palette-input"><Search size={17} /><input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onKey} placeholder={t('palette_ph')} role="combobox" aria-expanded="true" aria-controls="palette-list" /><kbd>Esc</kbd></div>
      <ul id="palette-list" role="listbox" ref={listRef} className="palette-list">
        {results.length === 0 && <li className="palette-empty">{t('palette_empty')}</li>}
        {results.map((command, i) => {
          const Icon = command.icon;
          const header = i === 0 || results[i - 1].group !== command.group ? <li className="palette-group" role="presentation">{groups[command.group]}</li> : null;
          return <React.Fragment key={command.id}>{header}
            <li role="option" aria-selected={i === index} className={`palette-item ${i === index ? 'active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => run(command)}>
              {Icon && <Icon size={16} />}<span className="pi-label"><b><Highlight text={command.label} terms={terms} /></b>{command.sub && <small><Highlight text={command.sub} terms={terms} /></small>}</span>{i === index && <CornerDownLeft size={14} />}
            </li></React.Fragment>;
        })}
      </ul>
      <div className="palette-foot">{t('palette_foot')}</div>
    </div>
  </div>;
}
