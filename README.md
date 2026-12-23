# Spork Website Screenshot Action

Capture fast, banner-blocked website screenshots in GitHub Actions without installing Puppeteer or Chromium in your runner.

- **Node 24 · Zero dependencies** — single tiny ESM file using native `fetch` (~1.5s vs 45s+ local Chrome installs)
- **Zero-retention by default** — streams raw binary PNG/WebP/JPEG bytes (`store: false`) straight to disk
- **Safe secret handling** — immediately masks your API key with `::add-mask::` and supports `${{ secrets.SPORK_API_KEY }}`
- **Keyless sandbox option** — test immediately with `sandbox: true` (10 free credits/week, no account required)

## Quickstart

```yaml
name: Visual Preview Screenshot
on:
  pull_request:

jobs:
  screenshot:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Capture preview screenshot
        id: shot
        uses: spork-run/screenshot-action@v1
        with:
          url: https://example.com
          api-key: ${{ secrets.SPORK_API_KEY }}
          viewport-preset: desktop
          output-path: artifacts/homepage.png

      - uses: actions/upload-artifact@v4
        with:
          name: preview-screenshot
          path: ${{ steps.shot.outputs.path }}
```

### Try Without an Account (`sandbox: true`)

```yaml
- uses: spork-run/screenshot-action@v1
  with:
    url: https://example.com
    sandbox: true
    output-path: preview.png
```

## Inputs

| Input | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `url` | Yes | — | Public `http(s)` URL to capture |
| `api-key` | No* | `SPORK_API_KEY` env | Spork API key (`${{ secrets.SPORK_API_KEY }}`). *Required unless `sandbox: true`. |
| `sandbox` | No | `false` | Use the keyless `/v1/try/screenshot` sandbox (10 free credits/week) |
| `output-path` | No | `screenshot.png` | Output file path |
| `viewport-preset` | No | `desktop` | `desktop`, `mobile`, or `tablet` |
| `full-page` | No | `false` | Capture full scrollable page (`true`/`false`) |
| `format` | No | `png` | `png`, `webp`, or `jpeg` |
| `block-banners` | No | `true` | Hide cookie banners and consent overlays |
| `block-ads` | No | `true` | Block common ad networks |
| `selector` | No | — | Optional CSS selector to capture a single element |
| `store` | No | `false` | `false` = zero-retention binary; `true` = also return a 24h signed URL |
| `idempotency-key` | No | — | Optional 8–128 char key for safe retries |

## Outputs

| Output | Description |
| :--- | :--- |
| `path` | Local file path written |
| `url` | Signed download URL (when `store: true` or `sandbox: true`) |
| `bytes` | Output size in bytes |
| `credits-used` | Credits charged (`1` credit = `$0.005`, 0 on failure/refund) |
| `latency-ms` | Render time in milliseconds |
| `job-id` | Spork job ID |

## Pricing & Links

New accounts include **1,000 free trial credits** (no card required). Prepaid credit packs start at **$10 for 2,000 credits** (valid 12 months). Failures and anti-bot challenges are automatically refunded to 0 credits.

- Website & Docs: https://spork.run/tools/website-screenshot-api
- Get an API Key: https://spork.run/signup
- All SDKs & CLI: https://spork.run/sdk

## License

MIT
