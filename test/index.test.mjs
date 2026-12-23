import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run } from '../dist/index.mjs';

test('screenshot-action sends binary zero-retention request and writes file + outputs + summary', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spork-shot-'));
  const outPath = path.join(dir, 'nested', 'shot.png');
  const ghOut = path.join(dir, 'gh_out.txt');
  const ghSum = path.join(dir, 'gh_sum.md');
  fs.writeFileSync(ghOut, '');
  fs.writeFileSync(ghSum, '');

  let capturedReq;
  const mockFetch = async (url, init) => {
    capturedReq = { url, init, body: JSON.parse(init.body) };
    return new Response(new Uint8Array([137, 80, 78, 71]), {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'x-spork-credits-charged': '1',
        'x-spork-job-id': 'job_test123',
      },
    });
  };

  const result = await run(
    {
      INPUT_URL: 'https://example.com',
      'INPUT_API-KEY': 'spork_live_secret_test',
      'INPUT_OUTPUT-PATH': outPath,
      'INPUT_VIEWPORT-PRESET': 'tablet',
      'INPUT_FULL-PAGE': 'false',
      GITHUB_OUTPUT: ghOut,
      GITHUB_STEP_SUMMARY: ghSum,
    },
    mockFetch
  );

  assert.equal(capturedReq.url, 'https://api.spork.run/v1/screenshot');
  assert.equal(capturedReq.init.headers.Authorization, 'Bearer spork_live_secret_test');
  assert.equal(capturedReq.body.store, false);
  assert.equal(capturedReq.body.response, 'binary');
  assert.equal(capturedReq.body.viewport_preset, 'tablet');
  assert.equal(result.bytes, 4);
  assert.deepEqual(Array.from(fs.readFileSync(outPath)), [137, 80, 78, 71]);
  assert.match(fs.readFileSync(ghOut, 'utf8'), /job_test123/);
  assert.match(fs.readFileSync(ghSum, 'utf8'), /Spork Website Screenshot/);
});

test('screenshot-action rejects missing api-key unless sandbox=true', async () => {
  await assert.rejects(
    () => run({ INPUT_URL: 'https://example.com' }, async () => new Response('')),
    /Missing Spork API key/
  );
});

test('screenshot-action supports sandbox mode without api-key', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spork-shot-sbx-'));
  const outPath = path.join(dir, 'shot.png');
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(url);
    if (url.endsWith('/v1/try/screenshot')) {
      return new Response(
        JSON.stringify({ url: 'https://cdn.sporkrun.com/d-try/try_123.png', credits_used: 1, job_id: 'try_123', latency_ms: 420 }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  };
  const result = await run({ INPUT_URL: 'https://example.com', INPUT_SANDBOX: 'true', 'INPUT_OUTPUT-PATH': outPath }, mockFetch);
  assert.equal(calls[0], 'https://api.spork.run/v1/try/screenshot');
  assert.equal(result.url, 'https://cdn.sporkrun.com/d-try/try_123.png');
  assert.equal(result.bytes, 3);
});
