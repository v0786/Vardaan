import React, { useState } from 'react';
import { products } from '../catalog.mjs';
import { usePersistedState } from './appStorage.mjs';

const STORAGE_KEY = 'vardaan_ai_studio_v1';

function createInitialAiState() {
  return {
    history: [
      { id: 'ai-1', prompt: 'Summarize POS & Inventory readiness', targetId: 'pos', response: 'POS billing is ready with integer cart math; Inventory tracks SKU stock levels.' },
    ],
  };
}

export function AiStudioApp({ onSelectProduct }) {
  const [state, setState] = usePersistedState(STORAGE_KEY, createInitialAiState);
  const [prompt, setPrompt] = useState('');

  function runPrompt(text) {
    const q = text.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const matched = products.find(
      (p) => lower.includes(p.id) || lower.includes(p.name.toLowerCase()),
    );
    const response = matched
      ? `Matched ${matched.name} (${matched.description}): ${matched.features.join(', ')}.`
      : `Analyzed "${q}". Try mentioning POS, CRM, Inventory, Finance, HR, or Projects to jump directly.`;

    setState((prev) => ({
      ...prev,
      history: [
        { id: `ai-${Date.now()}`, prompt: q, targetId: matched?.id ?? null, response },
        ...prev.history,
      ],
    }));
    setPrompt('');
  }

  return (
    <div className="crm-workspace">
      <section className="crm-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">AI COMMAND CENTER</span>
            <h3>Ask Vardaan AI Across Apps</h3>
          </div>
          <button
            type="button"
            className="crm-btn crm-btn-secondary"
            onClick={() => setState(createInitialAiState())}
          >
            Reset demo
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runPrompt(prompt);
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}
        >
          <input
            type="text"
            placeholder="Ask about POS, CRM, Finance, Inventory..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <button type="submit" className="crm-btn crm-btn-primary">
            Run Prompt
          </button>
        </form>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
          {['Check POS', 'Review Inventory', 'Inspect Finance', 'Open CRM'].map((quick) => (
            <button
              key={quick}
              type="button"
              className="crm-btn crm-btn-secondary"
              onClick={() => runPrompt(quick)}
            >
              {quick}
            </button>
          ))}
        </div>

        <ul className="record-list">
          {state.history.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{entry.prompt}</strong>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>{entry.response}</div>
              </div>
              {entry.targetId && (
                <button
                  type="button"
                  className="crm-btn crm-btn-primary"
                  onClick={() => onSelectProduct(entry.targetId)}
                >
                  Open {entry.targetId.toUpperCase()} →
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
