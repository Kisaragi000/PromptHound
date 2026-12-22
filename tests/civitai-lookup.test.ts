import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lookupCivitaiImage, parseCivitaiImageLink } from '../core/civitai-lookup.ts';
import { extractFromUrl } from '../core/link-fetch.ts';
import { setRuntimeCivitaiApiKey } from '../core/lora-resolution.ts';
import { isExtractionError } from '../core/types.ts';
import { blockNetwork } from './helpers.ts';

const UUID = '3144e0a7-a26b-4eef-93c1-2975285197f4';
const IMAGE = `https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/${UUID}/width=832/9173928.jpeg`;

// Laid out like the example in Civitai's API reference
const item = (over: Record<string, unknown> = {}) => ({
  id: 9173928,
  url: IMAGE,
  width: 832,
  height: 1216,
  type: 'image',
  postId: 1981754,
  meta: {
    Size: '832x1216',
    seed: 1938345220,
    steps: 45,
    sampler: 'DPM++ 2M',
    cfgScale: 5,
    prompt: 'a red fox in the snow',
    negativePrompt: 'blurry',
    resources: [],
    civitaiResources: [
      { type: 'checkpoint', modelVersionId: 999999901 },
      { type: 'lora', weight: 0.65, modelVersionId: 999999902 },
    ],
  },
  ...over,
});

type Reply = { status?: number; items?: unknown[]; html?: string };
/** Answers by host and path; anything else is offline. Returns the requests made. */
function serve(reply: (url: URL, headers: Record<string, string>) => Reply | undefined) {
  const calls: Array<{ url: URL; auth?: string }> = [];
  globalThis.fetch = (async (input: string, init?: { headers?: Record<string, string> }) => {
    const url = new URL(String(input));
    const headers = init?.headers ?? {};
    calls.push({ url, auth: headers.Authorization });
    const r = reply(url, headers);
    if (!r) throw new Error('offline');
    return new Response(r.html ?? JSON.stringify({ items: r.items ?? [], metadata: {} }), {
      status: r.status ?? 200,
      headers: { 'content-type': r.html ? 'text/html' : 'application/json' },
    });
  }) as unknown as typeof fetch;
  return calls;
}
const isApi = (url: URL) => url.pathname === '/api/v1/images';

afterEach(() => {
  setRuntimeCivitaiApiKey(null);
  blockNetwork();
});

describe('Civitai image links', () => {
  it('recognises image, post and file links', () => {
    assert.deepEqual(parseCivitaiImageLink('https://civitai.com/images/9173928?period=Week'), { kind: 'image', id: 9173928 });
    assert.deepEqual(parseCivitaiImageLink('https://civitai.red/images/5'), { kind: 'image', id: 5 });
    assert.deepEqual(parseCivitaiImageLink('https://www.civitai.com/posts/77/some-title'), { kind: 'post', id: 77 });
    assert.deepEqual(parseCivitaiImageLink(IMAGE), { kind: 'image', id: 9173928, uuid: UUID });
    assert.equal(parseCivitaiImageLink('https://civitai.com/models/5'), undefined);
    assert.equal(parseCivitaiImageLink('https://civitai.com.evil.test/images/5'), undefined);
    assert.equal(parseCivitaiImageLink('https://notcivitai.com/images/5'), undefined);
  });

  it('gives the prompt, settings, model and LoRAs', async () => {
    const calls = serve((url) => (isApi(url) ? { items: [item()] } : undefined));
    const result = await extractFromUrl('https://civitai.com/images/9173928');
    assert.ok(!isExtractionError(result));
    const { metadata } = result;
    assert.equal(metadata.prompt, 'a red fox in the snow');
    assert.equal(metadata.negativePrompt, 'blurry');
    assert.equal(metadata.steps, 45);
    assert.equal(metadata.cfgScale, 5);
    assert.equal(metadata.sampler, 'DPM++ 2M');
    assert.equal(metadata.seed, '1938345220');
    assert.equal(metadata.modelVersionId, 999999901);
    assert.deepEqual([metadata.width, metadata.height], [832, 1216]);
    assert.deepEqual(metadata.loras.map((l) => [l.civitaiVersionId, l.strength]), [[999999902, 0.65]]);
    assert.equal(result.previewUrl, IMAGE.replace('width=832', 'original=true'));
    assert.equal(calls[0].url.searchParams.get('imageId'), '9173928');
    assert.equal(calls[0].url.searchParams.get('withMeta'), 'true');
  });

  it('lists a LoRA once when Civitai names it by file and by version', async () => {
    const version = { id: 999999912, modelId: 999999911, name: 'v1', model: { name: 'Fox Style', type: 'LORA' }, files: [], images: [] };
    const meta = {
      prompt: 'a red fox',
      resources: [{ name: 'fox_style_x1', type: 'lora', weight: 0.7, hash: 'abcdef987654' }],
      civitaiResources: [{ type: 'lora', weight: 0.7, modelVersionId: 999999912 }],
    };
    globalThis.fetch = (async (input: string) =>
      Response.json(isApi(new URL(input)) ? { items: [item({ meta })] } : version)) as unknown as typeof fetch;
    const result = await extractFromUrl('https://civitai.com/images/9173928');
    assert.ok(!isExtractionError(result));
    assert.deepEqual(result.metadata.loras.map((l) => [l.rawName, l.strength, l.resolved?.name]), [['fox_style_x1', 0.7, 'Fox Style']]);
  });

  it('reads generation data that is wrapped once more', async () => {
    serve((url) => (isApi(url) ? { items: [item({ meta: { id: 1, meta: item().meta } })] } : undefined));
    const lookup = await lookupCivitaiImage({ kind: 'image', id: 9173928 });
    assert.ok(lookup.status === 'found' && lookup.metadata.prompt === 'a red fox in the snow');
  });

  it('uses the first image of a post that has a prompt', async () => {
    serve((url) => (isApi(url) ? { items: [item({ id: 1, meta: null }), item({ id: 2 })] } : undefined));
    const result = await extractFromUrl('https://civitai.com/posts/1981754');
    assert.ok(!isExtractionError(result) && result.metadata.prompt === 'a red fox in the snow');
  });

  it('stops at a hidden prompt without reading the page or the file', async () => {
    const calls = serve((url) => (isApi(url) ? { items: [item({ meta: null })] } : { html: '<html></html>' }));
    const result = await extractFromUrl('https://civitai.com/images/9173928');
    assert.ok(isExtractionError(result) && /no prompt on Civitai/.test(result.message));
    assert.ok(calls.every((c) => isApi(c.url)));
  });

  it('respects a hidden prompt when only the page can be read', async () => {
    const page = { props: { image: { id: 9173928, hideMeta: true, meta: { prompt: 'a secret prompt', steps: 5 } } } };
    serve((url) => (isApi(url) ? undefined : { html: `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(page)}</script>` }));
    const result = await extractFromUrl('https://civitai.com/images/9173928');
    assert.ok(isExtractionError(result) && /no prompt on Civitai/.test(result.message));
  });

  it('asks civitai.red for images civitai.com leaves out, then explains', async () => {
    let calls = serve((url) => (isApi(url) ? { items: url.hostname === 'civitai.red' ? [item()] : [] } : undefined));
    assert.ok(!isExtractionError(await extractFromUrl('https://civitai.red/images/9173928')));
    assert.deepEqual(calls.filter((c) => isApi(c.url)).map((c) => c.url.hostname), ['civitai.com', 'civitai.red']);

    calls = serve((url) => (isApi(url) ? { items: [] } : { html: '<html></html>' }));
    const result = await extractFromUrl('https://civitai.red/images/9173928');
    assert.ok(isExtractionError(result) && /API key in Settings/.test(result.message));
  });

  it('never shows the data of another image', async () => {
    serve((url) => (isApi(url) ? { items: [item({ id: 4 })] } : { html: '<html></html>' }));
    assert.ok(isExtractionError(await extractFromUrl('https://civitai.com/images/9173928')));
    const link = parseCivitaiImageLink(IMAGE)!;
    serve(() => ({ items: [item({ url: IMAGE.replace(UUID, UUID.replace('3', '4')) })] }));
    assert.equal((await lookupCivitaiImage(link)).status, 'not-listed');
  });

  it('retries without a key that Civitai refuses', async () => {
    setRuntimeCivitaiApiKey('expired');
    const calls = serve((_url, headers) => (headers.Authorization ? { status: 401 } : { items: [item()] }));
    assert.equal((await lookupCivitaiImage({ kind: 'image', id: 9173928 })).status, 'found');
    assert.deepEqual(calls.map((c) => c.auth), ['Bearer expired', undefined]);
  });

  it('looks up a pasted image file that carries no data', async () => {
    serve((url) => (isApi(url) ? { items: [item()] } : url.hostname === 'image.civitai.com' ? { html: 'x' } : undefined));
    const result = await extractFromUrl(IMAGE);
    assert.ok(!isExtractionError(result) && result.metadata.prompt === 'a red fox in the snow');
  });

  it('falls back to the page when the API cannot be reached', async () => {
    const page = { props: { image: { id: 9173928, meta: { prompt: 'a red fox on the page', steps: 5 } } } };
    serve((url) => (isApi(url) ? { status: 503 } : url.pathname.startsWith('/images') ? { html: `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(page)}</script>` } : undefined));
    const result = await extractFromUrl('https://civitai.com/images/9173928');
    assert.ok(!isExtractionError(result) && result.metadata.prompt === 'a red fox on the page');
  });
});
