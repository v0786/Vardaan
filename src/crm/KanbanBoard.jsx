import React, { useState } from 'react';
import { DEAL_STAGES, formatCurrency } from './crmData.mjs';

export function KanbanBoard({
  deals,
  onMoveDeal,
  onEditDeal,
  onDeleteDeal,
  onAddDealInStage,
}) {
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);

  function handleDragStart(event, dealId) {
    setDraggingId(dealId);
    event.dataTransfer.setData('text/plain', dealId);
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverStage(null);
  }

  function handleDragOver(event, stage) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) {
      setDragOverStage(stage);
    }
  }

  function handleDrop(event, stage) {
    event.preventDefault();
    const dealId = event.dataTransfer.getData('text/plain') || draggingId;
    if (dealId) {
      onMoveDeal(dealId, stage);
    }
    setDraggingId(null);
    setDragOverStage(null);
  }

  return (
    <div className="crm-kanban" role="region" aria-label="Deals Kanban board">
      {DEAL_STAGES.map((stage) => {
        const stageDeals = deals.filter((d) => d.stage === stage);
        const stageTotal = stageDeals.reduce(
          (sum, d) => sum + (Number(d.value) || 0),
          0
        );
        const isOver = dragOverStage === stage;

        return (
          <section
            key={stage}
            className={`crm-kanban-col stage-${stage.toLowerCase()} ${
              isOver ? 'is-drag-over' : ''
            }`}
            aria-label={`${stage} stage`}
            onDragOver={(e) => handleDragOver(e, stage)}
            onDragLeave={() => {
              if (dragOverStage === stage) setDragOverStage(null);
            }}
            onDrop={(e) => handleDrop(e, stage)}
          >
            <header className="crm-kanban-col-header">
              <div>
                <span className="crm-stage-dot" aria-hidden="true" />
                <h4>{stage}</h4>
                <span className="crm-count-badge">{stageDeals.length}</span>
              </div>
              <span className="crm-stage-total">
                {formatCurrency(stageTotal)}
              </span>
            </header>

            <div className="crm-kanban-cards">
              {stageDeals.length === 0 ? (
                <div className="crm-kanban-empty">Drop deals here</div>
              ) : (
                stageDeals.map((deal) => (
                  <article
                    key={deal.id}
                    className={`crm-deal-card ${
                      draggingId === deal.id ? 'is-dragging' : ''
                    }`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, deal.id)}
                    onDragEnd={handleDragEnd}
                  >
                    <div className="crm-deal-card-top">
                      <strong>{deal.title}</strong>
                      <div className="crm-card-actions">
                        <button
                          type="button"
                          className="crm-text-btn"
                          aria-label={`Edit ${deal.title}`}
                          onClick={() => onEditDeal(deal)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="crm-link-danger"
                          aria-label={`Delete ${deal.title}`}
                          onClick={() => onDeleteDeal(deal.id)}
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {deal.company && (
                      <p className="crm-deal-company">{deal.company}</p>
                    )}

                    <div className="crm-deal-metrics">
                      <span className="crm-deal-value">
                        {formatCurrency(deal.value)}
                      </span>
                      <span className="crm-pill crm-pill-neutral">
                        {deal.probability}%
                      </span>
                    </div>

                    <div className="crm-deal-meta">
                      <span>{deal.owner || 'Unassigned'}</span>
                      <span>
                        {deal.expectedCloseDate
                          ? `Close ${deal.expectedCloseDate}`
                          : 'No close date'}
                      </span>
                    </div>

                    <label className="crm-stage-move">
                      <span className="visually-hidden">
                        Move {deal.title} to stage
                      </span>
                      <select
                        value={deal.stage}
                        onChange={(e) => onMoveDeal(deal.id, e.target.value)}
                      >
                        {DEAL_STAGES.map((st) => (
                          <option key={st} value={st}>
                            Stage: {st}
                          </option>
                        ))}
                      </select>
                    </label>
                  </article>
                ))
              )}
            </div>

            <button
              type="button"
              className="crm-kanban-add"
              onClick={() => onAddDealInStage(stage)}
            >
              + Add {stage} deal
            </button>
          </section>
        );
      })}
    </div>
  );
}
