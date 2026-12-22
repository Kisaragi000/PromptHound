import { metadataFromCivitaiData } from './civitai-extractor.js';
import { civitaiOriginal } from './civitai-images.js';
import { extractFromRawText } from './format-detect.js';
import { civitaiRequestHeaders } from './lora-resolution.js';
import type { ExtractedMetadata } from './types.js';

export type CivitaiImageLink =
  /** `uuid` is set for a link to the image file, whose id is only a guess from the file name */
  | { kind: 'image'; id: number; uuid?: string }
  | { kind: 'post'; id: number };

export type CivitaiLookup =
  | { status: 'found'; metadata: ExtractedMetadata; previewUrl?: string }
  /** Civitai lists the image but gives no prompt: the creator hid it or did not add one */
  | { status: 'no-prompt' }
  /** Civitai answered but left the image out: private, removed or above the allowed content level */
  | { status: 'not-listed' }
  /** Civitai could not be reached or refused the request */
  | { status: 'failed' };

const TIMEOUT_MS = 15000;

/** The image or post a Civitai link points to (site pages and image.civitai.com files) */
export function parseCivitaiImageLink(link: string): CivitaiImageLink | undefined {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return undefined;
  }

  if (/^image\.civitai\.(com|red|green)$/i.test(url.hostname)) {
    const uuid = url.pathname.match(/\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\//i)?.[1];
    const id = Number(url.pathname.match(/\/(\d+)\.\w+$/)?.[1]);
    return uuid && Number.isSafeInteger(id) && id > 0 ? { kind: 'image', id, uuid: uuid.toLowerCase() } : undefined;
  }

  if (!/^(www\.)?civitai\.(com|red|green)$/i.test(url.hostname)) return undefined;
  const match = url.pathname.match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(images|posts)\/(\d+)(?:\/|$)/i);
  const id = Number(match?.[2]);
  if (!match || !Number.isSafeInteger(id) || id <= 0) return undefined;
  return { kind: match[1].toLowerCase() === 'posts' ? 'post' : 'image', id };
}

/** Items of one API answer, or null when Civitai could not be asked */
async function fetchItems(host: string, link: CivitaiImageLink): Promise<any[] | null> {
  const query = new URLSearchParams({ withMeta: 'true', nsfw: 'X' });
  if (link.kind === 'post') {
    query.set('postId', String(link.id));
    query.set('sort', 'Oldest');
    query.set('limit', '100');
  } else {
    query.set('imageId', String(link.id));
  }
  const url = `https://${host}/api/v1/images?${query}`;
  const headers = civitaiRequestHeaders();
  try {
    let response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 401 && headers.Authorization) {
      // An expired or mistyped key must not block images anyone may see
      const { Authorization: _key, ...anonymous } = headers;
      response = await fetch(url, { headers: anonymous, signal: AbortSignal.timeout(TIMEOUT_MS) });
    }
    if (!response.ok) return null;
    const data: any = await response.json();
    return Array.isArray(data?.items) ? data.items : null;
  } catch {
    return null;
  }
}

function toMetadata(item: any): ExtractedMetadata | null {
  // Some answers wrap the generation data once more: meta: { id, meta: {...} }
  const outer = item?.meta;
  const raw = outer?.meta && typeof outer.meta === 'object' ? outer.meta : outer;
  if (!raw || typeof raw !== 'object') return null;

  let metadata: ExtractedMetadata | null = null;
  try {
    metadata = metadataFromCivitaiData({ raw });
  } catch {
    // A field in an unexpected shape
  }
  if (!metadata?.prompt && raw.comfy) {
    const graph = typeof raw.comfy === 'string' ? raw.comfy : JSON.stringify(raw.comfy);
    metadata = extractFromRawText(graph) ?? metadata;
  }
  if (!metadata || !(metadata.prompt || metadata.loras.length > 0)) return null;

  return {
    ...metadata,
    width: metadata.width ?? (Number(item.width) || undefined),
    height: metadata.height ?? (Number(item.height) || undefined),
    detectedFormat: 'page-json',
  };
}

function previewOf(item: any): string | undefined {
  // The address of a video is the video itself; its still frame is in `thumbnail`
  const url = item?.type === 'video' ? item.thumbnail?.url : item?.url;
  return typeof url === 'string' && /^https:\/\//i.test(url) ? civitaiOriginal(url) : undefined;
}

/**
 * Asks Civitai's public API for the generation data of an image or post link. For a post,
 * the first image with a prompt is used. The civitai.com site only lists general-audience
 * images, so civitai.red is asked for the ones it leaves out.
 */
export async function lookupCivitaiImage(link: CivitaiImageLink): Promise<CivitaiLookup> {
  let answered = false;
  for (const host of ['civitai.com', 'civitai.red']) {
    const answer = await fetchItems(host, link);
    if (!answer) continue;
    answered = true;

    const items = answer.filter((item) => {
      if (link.kind === 'post') return Number(item?.postId) === link.id;
      if (Number(item?.id) !== link.id) return false;
      return !link.uuid || String(item.url).toLowerCase().includes(link.uuid);
    });
    if (items.length === 0) continue;

    for (const item of items) {
      const metadata = toMetadata(item);
      if (metadata) return { status: 'found', metadata, previewUrl: previewOf(item) };
    }
    return { status: 'no-prompt' };
  }
  return { status: answered ? 'not-listed' : 'failed' };
}
