import fs from 'node:fs';
import path from 'node:path';

export function getInput(name, env = process.env) {
  const key = `INPUT_${name.replace(/ /g, '_').toUpperCase()}`;
  return (env[key] ?? '').trim();
}

export function getBool(name, fallback, env = process.env) {
  const raw = getInput(name, env).toLowerCase();
  if (!raw) return fallback;
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  throw new Error(`Invalid boolean input "${name}": "${raw}" (expected "true" or "false").`);
}

export function maskSecret(value, write = (s) => process.stdout.write(s)) {
  if (!value) return;
  write(`::add-mask::${value}\n`);
}

export function setOutput(name, value, env = process.env) {
  const outFile = env.GITHUB_OUTPUT;
  const str = String(value ?? '');
  if (!outFile) return;
  const delim = `spork_eof_${Math.random().toString(36).slice(2, 10)}`;
  fs.appendFileSync(outFile, `${name}<<${delim}\n${str}\n${delim}\n`, 'utf8');
}

export function appendSummary(markdown, env = process.env) {
  const summaryFile = env.GITHUB_STEP_SUMMARY;
  if (!summaryFile) return;
  fs.appendFileSync(summaryFile, `${markdown}\n`, 'utf8');
}

export async function run(env = process.env, fetchImpl = globalThis.fetch) {
  const url = getInput('url', env);
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error('Input "url" is required and must start with http:// or https://.');
  }

  const sandbox = getBool('sandbox', false, env);
  const apiKey = getInput('api-key', env) || (env.SPORK_API_KEY ?? '').trim();
  if (apiKey) maskSecret(apiKey);
  if (!apiKey && !sandbox) {
    throw new Error(
      'Missing Spork API key. Pass `api-key: ${{ secrets.SPORK_API_KEY }}` (or set SPORK_API_KEY), or explicitly set `sandbox: true` for the keyless /v1/try/screenshot sandbox.'
    );
  }

  const baseUrl = (getInput('base-url', env) || 'https://api.spork.run').replace(/\/+$/, '');
  const outputPath = getInput('output-path', env) || 'screenshot.png';
  const viewportPreset = getInput('viewport-preset', env) || 'desktop';
  const fullPage = getBool('full-page', false, env);
  const format = getInput('format', env) || 'png';
  const blockBanners = getBool('block-banners', true, env);
  const blockAds = getBool('block-ads', true, env);
  const selector = getInput('selector', env);
  const store = sandbox ? true : getBool('store', false, env);
  const idempotencyKey = getInput('idempotency-key', env);

  const payload = {
    url,
    viewport_preset: viewportPreset,
    format,
    block_banners: blockBanners,
    block_ads: blockAds,
  };
  if (fullPage) payload.full_page = true;
  if (selector) payload.selector = selector;

  const useBinary = !sandbox && !store;
  if (!sandbox) {
    payload.store = store;
    if (useBinary) payload.response = 'binary';
  }

  const endpoint = sandbox ? `${baseUrl}/v1/try/screenshot` : `${baseUrl}/v1/screenshot`;
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'spork-screenshot-action/1.0.0',
  };
  if (!sandbox) headers.Authorization = `Bearer ${apiKey}`;
  if (idempotencyKey && !sandbox) headers['Idempotency-Key'] = idempotencyKey;

  const started = Date.now();
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Spork screenshot failed (${res.status}): ${errText.slice(0, 500)}`);
  }

  let bytes;
  let signedUrl = '';
  let creditsUsed = res.headers.get('x-spork-credits-charged') ?? '1';
  let jobId = res.headers.get('x-spork-job-id') ?? '';
  let latencyMs = String(Date.now() - started);

  if (useBinary) {
    bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    const data = await res.json();
    signedUrl = data.url ?? '';
    creditsUsed = String(data.credits_used ?? creditsUsed);
    jobId = String(data.job_id ?? jobId);
    latencyMs = String(data.latency_ms ?? latencyMs);
    if (!signedUrl) {
      throw new Error('Spork response did not include a signed download URL.');
    }
    const dl = await fetchImpl(signedUrl);
    if (!dl.ok) {
      throw new Error(`Failed to download screenshot from signed URL (${dl.status}).`);
    }
    bytes = new Uint8Array(await dl.arrayBuffer());
  }

  const resolvedPath = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  fs.writeFileSync(resolvedPath, bytes);

  setOutput('path', outputPath, env);
  setOutput('url', signedUrl, env);
  setOutput('bytes', bytes.byteLength, env);
  setOutput('credits-used', creditsUsed, env);
  setOutput('latency-ms', latencyMs, env);
  setOutput('job-id', jobId, env);

  const kb = (bytes.byteLength / 1024).toFixed(1);
  const modeLabel = sandbox ? 'Sandbox (`/v1/try`)' : store ? 'Stored (24h signed URL)' : 'Zero-retention (`store: false`)';
  const summary = [
    '### Spork Website Screenshot',
    '',
    '| Field | Value |',
    '| :--- | :--- |',
    `| Target URL | ${url} |`,
    `| Saved to | \`${outputPath}\` (${kb} KB · ${format.toUpperCase()}) |`,
    `| Preset | \`${viewportPreset}\`${fullPage ? ' · full page' : ''} |`,
    `| Mode | ${modeLabel} |`,
    `| Credits / Latency | ${creditsUsed} cr · ${latencyMs} ms |`,
    ...(signedUrl ? [`| Signed URL | [Download screenshot](${signedUrl}) |`] : []),
  ].join('\n');
  appendSummary(summary, env);

  return { path: outputPath, url: signedUrl, bytes: bytes.byteLength, creditsUsed, latencyMs, jobId };
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isDirect) {
  run().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stdout.write(`::error::${msg.replace(/\r?\n/g, '%0A')}\n`);
    process.exitCode = 1;
  });
}
