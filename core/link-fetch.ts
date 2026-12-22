import { readCivitaiLibraryMetadata, NO_METADATA_ERROR } from './civitai-extractor.js';
import { readContentCredentials } from './content-credentials.js';
import { readPngChunks, isPng } from './png.js';
import { extractFromPngChunks, extractFromRawText } from './format-detect.js';
import { readStealthPngInfo } from './png-stealth.js';
import { isWebp, extractFromWebpBuffer } from './webp.js';
import { isJpeg, extractFromJpegBuffer } from './jpeg.js';
import { pageHidesPrompt, scrapePageMetadata } from './page-json.js';
import { lookupCivitaiImage, parseCivitaiImageLink } from './civitai-lookup.js';
import { civitaiOriginal } from './civitai-images.js';
import { resolveLoras, resolveBaseModel } from './lora-resolution.js';
import { loraKey, mergeExtractedMetadata } from './metadata-merge.js';
import { isExtractionError } from './types.js';
import type { ExtractedMetadata, ExtractionResult, ExtractionError, SourceInfo } from './types.js';

export function isDirectImageUrl(url: string): boolean {
  return /\.(png|jpe?g|webp|jfif|avif)($|\?)/i.test(url.trim());
}

/**
 * PromptHound's own chunk readers (PNG text chunks, WebP RIFF, JPEG segments).
 */
function readNativeMetadata(uint8: Uint8Array): ExtractedMetadata | null {
  try {
    if (isPng(uint8)) {
      const chunks = readPngChunks(uint8);
      return extractFromPngChunks(chunks) ?? extractFromStealthPng(uint8, { width: chunks.width, height: chunks.height });
    }
    if (isWebp(uint8)) return extractFromWebpBuffer(uint8);
    if (isJpeg(uint8)) return extractFromJpegBuffer(uint8);
  } catch {
    // A malformed file must not hide what the Civitai engine found
  }
  return null;
}

/**
 * Parameters hidden in the pixels (NovelAI, A1111 stealth-pnginfo), for PNGs whose
 * text chunks were stripped or never written.
 */
function extractFromStealthPng(uint8: Uint8Array, dims: { width?: number; height?: number }): ExtractedMetadata | null {
  const hidden = readStealthPngInfo(uint8);
  if (!hidden) return null;
  // A1111 parameters text, or NovelAI's text chunks as JSON
  return extractFromRawText(hidden, dims);
}

const NATIVE_FORMATS = new Set<ExtractedMetadata['detectedFormat']>([
  'comfyui', 'novelai', 'invokeai', 'fooocus', 'drawthings', 'easydiffusion', 'midjourney',
]);

function hasGenerationData(meta: ExtractedMetadata): boolean {
  return Boolean(meta.prompt || meta.loras.length > 0 || meta.sampler || meta.steps);
}

const UNNAMED_CIVITAI_VERSION = /^Civitai model version \d+$/;

/** Identifies the LoRAs and the checkpoint on Civitai / in the catalog, in parallel. */
async function resolveAll(meta: ExtractedMetadata): Promise<void> {
  const [loras, model] = await Promise.all([resolveLoras(meta.loras), resolveBaseModel(meta).catch(() => undefined)]);
  // Civitai can list one LoRA twice: by file name, and by version id alone
  meta.loras = loras.filter(
    (lora) =>
      !UNNAMED_CIVITAI_VERSION.test(lora.rawName) ||
      !loras.some(
        (other) =>
          !UNNAMED_CIVITAI_VERSION.test(other.rawName) &&
          Boolean(lora.resolved) &&
          other.resolved?.modelUrl === lora.resolved?.modelUrl
      )
  );
  if (model) meta.modelResolved = model;
}

/**
 * Extracts metadata from an image byte buffer. Both the Civitai generation-metadata
 * engine and PromptHound's native chunk readers run, and their results are merged
 * field by field, so a field one of them misses (e.g. a ComfyUI prompt fed from a
 * separate text node) can still come from the other. LoRAs are resolved once, after merging.
 */
export async function extractFromImageBuffer(
  buffer: Buffer | Uint8Array,
  source: SourceInfo,
  previewUrl?: string
): Promise<ExtractionResult | ExtractionError> {
  // Ensure buffer is Uint8Array
  const uint8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  let libraryMeta: ExtractedMetadata | null = null;
  let libraryError: ExtractionError | null = null;
  try {
    libraryMeta = await readCivitaiLibraryMetadata(uint8);
  } catch (err) {
    libraryError = {
      code: 'parse-error',
      message: err instanceof Error ? err.message : 'Failed to parse image metadata.',
    };
  }

  const nativeMeta = readNativeMetadata(uint8);

  // The Civitai engine lists every LoRA of a ComfyUI workflow, also those a switch turns off
  if (libraryMeta && nativeMeta?.unusedLoras) {
    const used = new Set(nativeMeta.loras.map((l) => loraKey(l.rawName)));
    const unused = new Set(nativeMeta.unusedLoras.map(loraKey).filter((key) => !used.has(key)));
    libraryMeta.loras = libraryMeta.loras.filter((l) => !unused.has(loraKey(l.rawName)));
  }

  // PromptHound's own parsers know these formats better: for ComfyUI they trace the graph from
  // the sampler that feeds the saved image, the others the Civitai engine does not read at all.
  const merged = mergeExtractedMetadata([libraryMeta, nativeMeta], (candidates) =>
    candidates.findIndex((c) => c === nativeMeta && NATIVE_FORMATS.has(c.detectedFormat) && Boolean(c.prompt))
  );

  if (!merged || !hasGenerationData(merged)) {
    // No prompt, but the image may still say where it came from (ChatGPT, Gemini, ...)
    const contentCredentials = readContentCredentials(uint8);
    if (contentCredentials) {
      return {
        code: 'no-metadata-found',
        message: contentCredentials.aiGenerated
          ? 'This image is labeled as AI-generated, but it contains no prompt or generation settings.'
          : 'This image has Content Credentials, but no AI generation metadata.',
        contentCredentials,
      };
    }
    return libraryError ?? NO_METADATA_ERROR;
  }

  delete merged.unusedLoras;
  await resolveAll(merged);
  return { source, metadata: merged, previewUrl };
}

const CIVITAI_NO_PROMPT: ExtractionError = {
  code: 'no-metadata-found',
  message: 'This image has no prompt on Civitai. Its creator hid it or did not add one.',
};

const CIVITAI_NOT_LISTED: ExtractionError = {
  code: 'no-metadata-found',
  message:
    'Civitai did not return this image. It may be private, removed or marked as mature. For mature images, add your Civitai API key in Settings.',
};

/**
 * Fetches a URL (direct image or hosting webpage) and extracts generation metadata.
 */
export async function extractFromUrl(url: string): Promise<ExtractionResult | ExtractionError> {
  const cleanUrl = url.trim();
  const civitaiLink = parseCivitaiImageLink(cleanUrl);

  // A Civitai image or post: ask Civitai's API first. The page itself is only read when the
  // API has no answer, and never when the creator chose not to show the prompt.
  if (civitaiLink && !isDirectImageUrl(cleanUrl)) {
    const lookup = await lookupCivitaiImage(civitaiLink);
    if (lookup.status === 'found') {
      await resolveAll(lookup.metadata);
      return {
        source: { kind: 'page-url', label: cleanUrl },
        metadata: lookup.metadata,
        previewUrl: lookup.previewUrl,
      };
    }
    if (lookup.status === 'no-prompt') return CIVITAI_NO_PROMPT;
    const fromPage = await extractFromLink(cleanUrl);
    return isExtractionError(fromPage) && lookup.status === 'not-listed' && !fromPage.contentCredentials
      ? CIVITAI_NOT_LISTED
      : fromPage;
  }

  const result = await extractFromLink(cleanUrl);

  // A Civitai image file without generation data: the post may still have it
  if (civitaiLink && isExtractionError(result) && !result.contentCredentials) {
    const lookup = await lookupCivitaiImage(civitaiLink);
    if (lookup.status === 'found') {
      await resolveAll(lookup.metadata);
      return { source: { kind: 'direct-image-url', label: cleanUrl }, metadata: lookup.metadata, previewUrl: cleanUrl };
    }
    if (lookup.status === 'no-prompt') return CIVITAI_NO_PROMPT;
  }
  return result;
}

/** Reads a link by downloading it: an image file, or a page with the data or the image in it */
async function extractFromLink(cleanUrl: string): Promise<ExtractionResult | ExtractionError> {
  try {
    if (isDirectImageUrl(cleanUrl)) {
      const response = await fetch(civitaiOriginal(cleanUrl));
      if (!response.ok) {
        return {
          code: 'fetch-failed',
          message: `Failed to fetch image: HTTP ${response.status} ${response.statusText}`,
        };
      }
      const arrayBuffer = await response.arrayBuffer();
      const uint8 = new Uint8Array(arrayBuffer);
      return extractFromImageBuffer(uint8, {
        kind: 'direct-image-url',
        label: cleanUrl,
      }, cleanUrl);
    }

    // Page URL (e.g. Civitai post, SeaArt post)
    const pageResponse = await fetch(cleanUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });

    if (!pageResponse.ok) {
      return {
        code: 'fetch-failed',
        message: `Failed to fetch page: HTTP ${pageResponse.status} ${pageResponse.statusText}`,
      };
    }

    // Image addresses without a file extension (a browser's "Copy image" on some sites)
    if (/^image\//i.test(pageResponse.headers.get('content-type') ?? '')) {
      const uint8 = new Uint8Array(await pageResponse.arrayBuffer());
      return extractFromImageBuffer(uint8, { kind: 'direct-image-url', label: cleanUrl }, cleanUrl);
    }

    const html = await pageResponse.text();
    const civitaiLink = parseCivitaiImageLink(cleanUrl);
    if (civitaiLink?.kind === 'image' && pageHidesPrompt(html, civitaiLink.id)) return CIVITAI_NO_PROMPT;
    const { metadata, primaryImageUrl } = scrapePageMetadata(html);

    if (metadata && metadata.prompt) {
      await resolveAll(metadata);
      return {
        source: { kind: 'page-url', label: cleanUrl },
        metadata,
        previewUrl: primaryImageUrl,
      };
    }

    // If page didn't have embedded script JSON, fetch its primary image
    if (primaryImageUrl) {
      const imgResponse = await fetch(primaryImageUrl);
      if (imgResponse.ok) {
        const arrayBuf = await imgResponse.arrayBuffer();
        const uint8 = new Uint8Array(arrayBuf);
        const result = await extractFromImageBuffer(uint8, {
          kind: 'page-url',
          label: cleanUrl,
        }, primaryImageUrl);
        if (!isExtractionError(result)) {
          return result;
        }
      }
    }

    return {
      code: 'no-metadata-found',
      message: 'Could not extract generation metadata from this page. Try pasting the direct image URL instead.',
    };
  } catch (error) {
    return {
      code: 'fetch-failed',
      message: error instanceof Error ? error.message : 'Network error occurred while fetching link.',
    };
  }
}
