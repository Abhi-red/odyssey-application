import { useState } from 'react';

type Success<T> = T extends { status: 200 | 201; data: infer Data }
  ? Data
  : never;

export function auth(token: string): RequestInit {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export async function read<T extends { status: number; data: unknown }>(
  request: Promise<T>,
): Promise<Success<T>> {
  const response = await request;
  if (response.status >= 400) {
    const body = response.data as {
      error?: {
        code?: string;
        message?: string;
        details?: { blockers?: { message: string }[] };
      };
    };
    const error = body.error;
    const blockers = error?.details?.blockers
      ?.map((blocker) => blocker.message)
      .join(' · ');
    throw new Error(
      `${error?.code ?? response.status}: ${error?.message ?? 'Request failed'}${blockers ? ` — ${blockers}` : ''}`,
    );
  }
  return response.data as Success<T>;
}

export function useOperation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, success, setSuccess, run };
}

export const money = (cents: number) =>
  new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
