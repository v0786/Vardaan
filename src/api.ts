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
