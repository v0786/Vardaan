import { createInitialCrmState } from './crmData.mjs';

const STORAGE_KEY = 'vardaan_crm_state_v1';

export function loadCrmState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialCrmState();
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      !Array.isArray(parsed.contacts) ||
      !Array.isArray(parsed.companies) ||
      !Array.isArray(parsed.deals)
    ) {
      return createInitialCrmState();
    }
    return {
      contacts: parsed.contacts,
      companies: parsed.companies,
      deals: parsed.deals,
      activities: parsed.activities && typeof parsed.activities === 'object' ? parsed.activities : {},
      tasks: parsed.tasks && typeof parsed.tasks === 'object' ? parsed.tasks : {},
    };
  } catch {
    return createInitialCrmState();
  }
}

export function saveCrmState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function resetCrmState() {
  const initial = createInitialCrmState();
  saveCrmState(initial);
  return initial;
}
