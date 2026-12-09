import { t, type Lang } from '../core/i18n';
import { formatMoney } from '../core/calc';

declare global {
  interface Window { api: { call: (method: string, ...args: unknown[]) => Promise<{ ok: boolean; result?: any; code?: string; params?: any }>; onUpdate?: (cb: (s: any) => void) => void } }
}

export class ApiError extends Error {
  constructor(public code: string, public params: Record<string, unknown> = {}) { super(code); }
}

export async function call<T = any>(method: string, ...args: unknown[]): Promise<T> {
  const r = await window.api.call(method, ...args);
  if (!r.ok) throw new ApiError(r.code || 'unknown', r.params || {});
  return r.result as T;
}

const FIELD_KEYS: Record<string, string> = {
  model: 'model', purchase_ttc: 'purchasePrice', name: 'name', customer: 'customerName', reason: 'reason', date: 'date',
};

export function errorText(lang: Lang, e: unknown): string {
  if (e instanceof ApiError) {
    const params = { ...e.params };
    if (typeof params.field === 'string') params.field = t(lang, FIELD_KEYS[params.field] || params.field);
    for (const k of ['plan', 'total']) if (typeof params[k] === 'number') params[k] = formatMoney(params[k] as number);
    const key = `err_${e.code}`;
    const s = t(lang, key, params);
    return s === key ? t(lang, 'err_unknown', { message: e.code }) : s;
  }
  return t(lang, 'err_unknown', { message: (e as Error)?.message || String(e) });
}
