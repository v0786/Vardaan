export type OrganizationSummary = { id: string; name: string };
export type Session = { email: string; organizations: OrganizationSummary[] };
export type Branch = { id: string; name: string; code: string };
export type Organization = OrganizationSummary & {
  role: string;
  branches: Branch[];
  entitlements: string[];
};

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { body?: object; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method: options.body ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: options.body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : {
      Accept: 'application/json',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new RequestError(data?.error?.message ?? 'The request could not be completed. Try again.', response.status);
  }
  return data;
}

const pendingRequestKeys = new Map<string, string>();

export async function runMutation<T>(path: string, body: object, idempotent = false): Promise<T> {
  if (!idempotent) return api<T>(path, { body });
  const input = new TextEncoder().encode(`${path}:${JSON.stringify(body)}`);
  const hash = await crypto.subtle.digest('SHA-256', input);
  const fingerprint = 'vardaan-pending:' + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  let storage: Storage | undefined;
  let key = pendingRequestKeys.get(fingerprint);
  try {
    storage = window.sessionStorage;
    key ??= storage.getItem(fingerprint) ?? undefined;
  } catch {
    // The in-memory map still supports retries when browser storage is limited.
  }
  key ??= crypto.randomUUID();
  pendingRequestKeys.set(fingerprint, key);
  try { storage?.setItem(fingerprint, key); } catch { /* use the in-memory key */ }
  const result = await api<T>(path, { body: { ...body, requestKey: key } });
  pendingRequestKeys.delete(fingerprint);
  try { storage?.removeItem(fingerprint); } catch { /* request already succeeded */ }
  return result;
}

export async function downloadCsv(path: string, filename: string) {
  const response = await fetch(`/api/v1${path}`, { credentials: 'same-origin' });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new RequestError(data?.error?.message ?? 'The export could not be downloaded.', response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
