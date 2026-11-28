import assert from 'node:assert/strict';
import test from 'node:test';
import { isPasswordResetEmailConfigured, sendPasswordResetEmail } from './email';

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.RESEND_API_KEY;
const originalFrom = process.env.RESEND_FROM;

function restoreEnvironment(): void {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = originalApiKey;
  if (originalFrom === undefined) delete process.env.RESEND_FROM;
  else process.env.RESEND_FROM = originalFrom;
}

test('sends password reset email through Resend with the configured sender', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.RESEND_FROM = 'DocuFlow <reset@example.test>';
  let requestUrl = '';
  let requestHeaders: Headers | undefined;
  let requestBody: { from: string; to: string; html: string } | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestHeaders = new Headers(init?.headers);
    requestBody = JSON.parse(String(init?.body)) as typeof requestBody;
    return new Response('', { status: 200 });
  };

  try {
    assert.equal(isPasswordResetEmailConfigured(), true);
    await sendPasswordResetEmail('user@example.test', 'https://app.example.test/reset?token=abc&next=home');
    assert.equal(requestUrl, 'https://api.resend.com/emails');
    assert.equal(requestHeaders?.get('authorization'), 'Bearer re_test_key');
    assert.equal(requestBody?.from, 'DocuFlow <reset@example.test>');
    assert.equal(requestBody?.to, 'user@example.test');
    assert.match(requestBody?.html ?? '', /token=abc&amp;next=home/);
  } finally {
    restoreEnvironment();
  }
});

test('reports Resend HTTP failures without returning a successful send result', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.RESEND_FROM = 'DocuFlow <reset@example.test>';
  globalThis.fetch = async () => new Response('', { status: 401 });

  try {
    await assert.rejects(
      sendPasswordResetEmail('user@example.test', 'https://app.example.test/reset?token=abc'),
      /Resend email request failed with HTTP 401/,
    );
  } finally {
    restoreEnvironment();
  }
});

test('requires both the Resend API key and verified sender', () => {
  process.env.RESEND_API_KEY = 're_test_key';
  delete process.env.RESEND_FROM;

  try {
    assert.equal(isPasswordResetEmailConfigured(), false);
  } finally {
    restoreEnvironment();
  }
});
