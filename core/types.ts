import type { ContentCredentials } from './content-credentials.js';
/**
 * PromptHound Normalized Extraction Contracts
 */

export interface ModelCatalogRecord {
  civitaiModelId?: number;
  civitaiVersionId?: number;
  name: string;
  versionName?: string;
  normalizedAlias: string;
  hashSha256?: string;
  /** Weights-only hash (12 hex) that A1111 writes in "Lora hashes" */
  hashAutoV3?: string;
  coverImageId?: string;
  coverImageUrl?: string;
  triggerWords: string[];
  baseModel?: string;
  /** Civitai model type: LORA, LoCon, DoRA, Checkpoint, ... */
  modelType?: string;
  nsfw?: boolean;
  source: 'civitai' | 'local';
  modelUrl: string;
  cachedAt: number;
}

/**
 * How a LoRA reference was tied to a catalog entry, most reliable first:
 * - hash: the file hash in the image metadata matched
 * - civitai-version: the image named the exact Civitai model version
 * - name-match: fuzzy name match (cached or live search); may be wrong
 * - manual: the user linked it by hand
 * - local: read from a local .safetensors file
 */
export type LoraMatchMethod = 'hash' | 'civitai-version' | 'name-match' | 'manual' | 'local';

export interface LoraReference {
  rawName: string;
  strength?: number;
  hash?: string;
  /** Civitai model-version id when the metadata names one (on-site / "Civitai resources") */
  civitaiVersionId?: number;
  resolved?: {
    name: string;
    /** 'link': a page the user linked by hand that PromptHound could not look up */
    source: 'civitai' | 'local' | 'link';
    modelUrl: string;
    coverImageId?: string;
    coverImageUrl?: string;
    triggerWords?: string[];
    versionName?: string;
    baseModel?: string;
    nsfw?: boolean;
    matchedBy?: LoraMatchMethod;
    /** Similarity score (0-1) when matchedBy is 'name-match' via live search */
    matchScore?: number;
  };
}

export interface ExtractedMetadata {
  prompt: string;
  negativePrompt?: string;
  sampler?: string;
  steps?: number;
  cfgScale?: number;
  seed?: number | string;
  model?: string;
  modelHash?: string;
  /** Civitai model-version id of the checkpoint, when the metadata names one */
  modelVersionId?: number;
  /** The checkpoint identified on Civitai / in the catalog, like a resolved LoRA */
  modelResolved?: NonNullable<LoraReference['resolved']>;
  width?: number;
  height?: number;
  loras: LoraReference[];
  detectedFormat: 'a1111' | 'comfyui' | 'novelai' | 'invokeai' | 'swarmui' | 'fooocus' | 'drawthings' | 'easydiffusion' | 'midjourney' | 'page-json' | 'unknown';
  extraFields?: Record<string, any>;
  /** While parsing: LoRAs in a ComfyUI graph that a switch turned off. Not kept in results. */
  unusedLoras?: string[];
}

export interface SourceInfo {
  kind: 'file' | 'clipboard' | 'page-url' | 'direct-image-url';
  label: string;
}

export interface ExtractionResult {
  source: SourceInfo;
  metadata: ExtractedMetadata;
  previewUrl?: string;
}

export interface ExtractionError {
  code: 'no-metadata-found' | 'fetch-failed' | 'unsupported-format' | 'parse-error';
  message: string;
  /**
   * With no-metadata-found: the image's Content Credentials (C2PA / IPTC) label, e.g.
   * "AI-generated, made with ChatGPT". Such services label images but store no prompt.
   */
  contentCredentials?: ContentCredentials;
}

export type { ContentCredentials };

export function isExtractionError(
  result: ExtractionResult | ExtractionError
): result is ExtractionError {
  return typeof result === 'object' && result !== null && 'code' in result;
}

// Backwards compatibility for Library & Archive views
export interface SavedPromptItem {
  id: string;
  title: string;
  folder: string;
  source: 'Civitai' | 'SeaArt' | 'Local File' | 'Clipboard' | 'Web';
  date: string;
  model: string;
  dimensions: string;
  isFavorite: boolean;
  /** Cover image shown in lists (the first image's thumbnail when `images` is set) */
  thumbnailUrl: string;
  /** Images of this prompt, cover first (at most MAX_LIBRARY_IMAGES) */
  images?: LibraryImage[];
  metadata: any;
}

/** One image of a library item: the original file and a small copy for grids */
export interface LibraryImage {
  url: string;
  thumbUrl: string;
  name?: string;
}

/** Most images one library item can hold */
export const MAX_LIBRARY_IMAGES = 5;

export type SupportedPlatform = 'Civitai' | 'SeaArt' | 'A1111' | 'ComfyUI' | 'Unknown';
