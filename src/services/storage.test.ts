import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry } from './storage';

test('fetchWithRetry retries transient Failed to fetch once and resolves on recovery', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    if (calls === 1) {
      throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await fetchWithRetry('/api/rab', { method: 'POST' }, 1, 2000);
    assert.equal(calls, 2);
    assert.equal(res.ok, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchWithRetry rethrows after exhausting retries without infinite loop', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;

  globalThis.fetch = (async () => {
    calls += 1;
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchWithRetry('/api/rab', { method: 'POST' }, 1, 2000),
      /Failed to fetch/
    );
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
