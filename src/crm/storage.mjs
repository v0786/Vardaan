import { createInitialCrmState, sanitizeHttpUrl } from './crmData.mjs';

const STORAGE_KEY = 'vardaan_crm_state_v1';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeRecordMap(rawMap) {
  const clean = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return clean;
  }
  for (const key of Object.keys(rawMap)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const list = rawMap[key];
    if (Array.isArray(list)) {
      clean[key] = list.filter((item) => item && typeof item === 'object');
    }
  }
  return clean;
}

export function loadCrmState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialCrmState();
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.contacts) ||
      !Array.isArray(parsed.companies) ||
      !Array.isArray(parsed.deals)
    ) {
      return createInitialCrmState();
    }
    return {
      contacts: parsed.contacts.filter((c) => c && typeof c === 'object'),
      companies: parsed.companies
        .filter((c) => c && typeof c === 'object')
        .map((c) => ({ ...c, website: sanitizeHttpUrl(c.website) })),
      deals: parsed.deals.filter((d) => d && typeof d === 'object'),
      activities: sanitizeRecordMap(parsed.activities),
      tasks: sanitizeRecordMap(parsed.tasks),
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
