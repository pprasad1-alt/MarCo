/**
 * Safety net (CLAUDE.md hard rule): tests never use the Gemini API.
 * Any real key is removed, and any request to Google's AI service that a test hasn't
 * replaced with a fake fails the test instead of spending quota.
 * Tests that need live code paths set a fake key and stub fetch themselves.
 */
import { afterEach, beforeEach } from "vitest";

const GEMINI_HOST = /(^|\.)generativelanguage\.googleapis\.com$/i;
delete process.env.GEMINI_API_KEY;

const realFetch = globalThis.fetch;
const guarded: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    host = "";
  }
  if (GEMINI_HOST.test(host)) {
    return Promise.reject(new Error(`Blocked: a test tried to call the real Gemini API (${host}). Stub fetch instead.`));
  }
  return realFetch(input, init);
};

beforeEach(() => {
  // Re-applied before every test, after any stub from the previous test is restored.
  if (globalThis.fetch === realFetch) globalThis.fetch = guarded;
});
afterEach(() => {
  if (globalThis.fetch === realFetch) globalThis.fetch = guarded;
});
globalThis.fetch = guarded;
