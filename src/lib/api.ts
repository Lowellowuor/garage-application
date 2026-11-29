let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatCurrency(
  amount: string | number,
  currency = 'USD'
): string {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(value)) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(value);
}

export const RO_STATUS_LIST = [
  'DRAFT_ESTIMATE',
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_PROGRESS',
  'WAITING_FOR_PARTS',
  'QUALITY_CHECK',
  'COMPLETED',
  'INVOICED',
] as const;

export const RO_STATUS_LABEL: Record<string, string> = {
  DRAFT_ESTIMATE: 'Draft Estimate',
  PENDING_APPROVAL: 'Pending Approval',
  APPROVED: 'Approved',
  IN_PROGRESS: 'In Progress',
  WAITING_FOR_PARTS: 'Waiting for Parts',
  QUALITY_CHECK: 'Quality Check',
  COMPLETED: 'Completed',
  INVOICED: 'Invoiced',
};
