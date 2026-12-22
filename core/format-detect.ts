import type { PngParseResult } from './png.js';
import type { ExtractedMetadata } from './types.js';
import { parseA1111 } from './parsers/a1111.js';
import { parseComfyUI } from './parsers/comfyui.js';
import {
  novelAIModelName,
  parseEasyDiffusion,
  parseGeneratorJson,
  parseInvokeDream,
  parseMidjourney,
} from './parsers/json-generators.js';
import { parseJsonLenient } from './text-decode.js';
import { isXmp, readXmpTextFields } from './xmp.js';

const KNOWN_A1111_PATTERNS = [
  /^parameters$/i,
  /^description$/i,
  /^comment$/i,
  /^sd-metadata$/i,
  /^usercomment$/i,
  /^imagedescription$/i,
  /^software$/i,
  /^exif$/i,
];

const KNOWN_COMFY_PATTERNS = [
  /^prompt$/i,
  /^workflow$/i,
  /^comfy$/i,
  /^invokeai_graph$/i,
  /^invokeai_metadata$/i,
];

/**
 * Finds a chunk value by case-insensitive key regex.
 */
function findChunkValue(chunks: Record<string, string>, pattern: RegExp): string | undefined {
  const matchKey = Object.keys(chunks).find((k) => pattern.test(k));
  return matchKey ? chunks[matchKey] : undefined;
}

/** ComfyUI graph JSON (often with notes that mention "Steps:" or "Sampler:"), never a prompt */
export function isGraphDump(text: string): boolean {
  return /"(class_type|last_node_id|widgets_values)"\s*:/.test(text);
}

const COMFY_FIELD = /^\s*(prompt|workflow)\s*:\s*(?=\{)/i;

/**
 * Reads the first of several text fields of one image that holds generation data. ComfyUI
 * splits its two graphs over two EXIF tags ("Prompt: {...}" and "Workflow: {...}"), so those
 * are put together first.
 */
export function extractFromTexts(
  texts: string[],
  imageDimensions?: { width?: number; height?: number }
): ExtractedMetadata | null {
  const graphs: Record<string, unknown> = {};
  for (const text of texts) {
    const field = text.match(COMFY_FIELD);
    if (!field) continue;
    try {
      graphs[field[1].toLowerCase()] ??= parseJsonLenient(text.slice(field[0].length));
    } catch {
      // Cut off or not JSON
    }
  }
  if (graphs.prompt || graphs.workflow) {
    const comfy = parseComfyUI(graphs, imageDimensions);
    if (comfy.prompt || comfy.loras.length > 0 || comfy.sampler) return comfy;
  }

  for (const text of texts) {
    const parsed = extractFromRawText(text, imageDimensions);
    if (parsed && (parsed.prompt || parsed.loras.length > 0 || parsed.sampler || parsed.steps || parsed.seed)) return parsed;
  }
  return null;
}

/**
 * Extracts metadata from arbitrary text (EXIF user comment, JSON string, or A1111 text block).
 */
export function extractFromRawText(
  rawText: string,
  imageDimensions?: { width?: number; height?: number }
): ExtractedMetadata | null {
  if (!rawText || typeof rawText !== 'string') return null;

  // An XMP packet holds the parameters in one of its fields; parsing the whole packet
  // as A1111 text would return the XML itself as the prompt
  if (isXmp(rawText)) {
    for (const field of readXmpTextFields(rawText)) {
      const parsed = extractFromRawText(field, imageDimensions);
      if (parsed) return parsed;
    }
    return null;
  }

  const cleaned = rawText.replace(/^ASCII\0{0,3}/i, '').replace(/^UNICODE\0{0,3}/i, '').trim();
  if (!cleaned) return null;

  // 1. Check if it's JSON (ComfyUI / NovelAI / SwarmUI / InvokeAI)
  if ((cleaned.startsWith('{') && cleaned.endsWith('}')) || (cleaned.startsWith('[') && cleaned.endsWith(']'))) {
    try {
      const parsed = parseJsonLenient(cleaned);

      // NovelAI wraps its parameters: { Source, Description, Comment: "{...}" }
      if (typeof parsed.Comment === 'string') {
        const inner = extractFromRawText(parsed.Comment, imageDimensions);
        if (inner?.detectedFormat === 'novelai') inner.model = novelAIModelName(parsed.Source) ?? inner.model;
        if (inner) return inner;
      }

      // SwarmUI, Easy Diffusion, Draw Things, InvokeAI, Fooocus, NovelAI
      const generatorResult = parseGeneratorJson(parsed, imageDimensions);
      if (generatorResult) return generatorResult;

      // Check ComfyUI
      if (
        parsed.prompt ||
        parsed.workflow ||
        parsed.nodes ||
        parsed.extra_pnginfo ||
        parsed.class_type ||
        Object.values(parsed).some((v: any) => v?.class_type)
      ) {
        const result = parseComfyUI(parsed, imageDimensions);
        if (result.prompt || result.loras.length > 0 || result.sampler) return result;
      }
    } catch {
      // Not valid JSON, fall through
    }
  }

  if (isGraphDump(cleaned)) return null;

  const midjourney = parseMidjourney(cleaned, imageDimensions);
  if (midjourney) return midjourney;

  // 2. Check if it contains A1111 / WebUI / Forge parameters
  if (
    cleaned.includes('Steps:') ||
    cleaned.includes('Sampler:') ||
    cleaned.includes('Negative prompt:') ||
    cleaned.includes('CFG scale:') ||
    cleaned.includes('Size:') ||
    cleaned.includes('Model:')
  ) {
    const result = parseA1111(cleaned, imageDimensions);
    if (result.prompt || result.loras.length > 0 || result.sampler || result.steps) {
      return result;
    }
  }

  return null;
}

/**
 * Routes parsed PNG text chunks to the appropriate generator parser with case-insensitive matching.
 */
export function extractFromPngChunks(pngData: PngParseResult): ExtractedMetadata | null {
  const { textChunks, width, height } = pngData;

  // 1. A1111 `parameters` (case-insensitive)
  const a1111Params = findChunkValue(textChunks, /^parameters$/i);
  if (a1111Params) {
    // Fooocus and SwarmUI write JSON here
    const parsed = extractFromRawText(a1111Params, { width, height });
    if (parsed) return parsed;
    if (!isGraphDump(a1111Params)) return parseA1111(a1111Params, { width, height });
  }

  // 2. ComfyUI `prompt` / `workflow` (case-insensitive)
  const comfyPrompt = findChunkValue(textChunks, /^prompt$/i);
  const comfyWorkflow = findChunkValue(textChunks, /^workflow$/i);

  if (comfyPrompt || comfyWorkflow) {
    let combinedInput: any = {};
    if (comfyPrompt) {
      try {
        combinedInput.prompt = parseJsonLenient(comfyPrompt);
      } catch {
        combinedInput.prompt = comfyPrompt;
      }
    }
    if (comfyWorkflow) {
      try {
        combinedInput.workflow = parseJsonLenient(comfyWorkflow);
        if (!combinedInput.nodes && combinedInput.workflow.nodes) {
          combinedInput.nodes = combinedInput.workflow.nodes;
        }
      } catch {
        combinedInput.workflow = comfyWorkflow;
      }
    }

    const comfy = parseComfyUI(combinedInput, { width, height });
    if (comfy.prompt || comfy.loras.length > 0 || comfy.sampler) return comfy;
  }

  // 3. Easy Diffusion writes one chunk per setting
  const easyDiffusion = parseEasyDiffusion(textChunks, { width, height });
  if (easyDiffusion) return easyDiffusion;

  // 4. Known A1111 / Fork chunk keys
  for (const pattern of KNOWN_A1111_PATTERNS) {
    const val = findChunkValue(textChunks, pattern);
    if (val) {
      const parsed = extractFromRawText(val, { width, height });
      if (parsed) {
        if (parsed.detectedFormat === 'novelai') parsed.model = novelAIModelName(textChunks.Source) ?? parsed.model;
        return parsed;
      }
    }
  }

  // 5. Known Comfy / Graph chunk keys
  for (const pattern of KNOWN_COMFY_PATTERNS) {
    const val = findChunkValue(textChunks, pattern);
    if (val) {
      const parsed = extractFromRawText(val, { width, height });
      if (parsed) return parsed;
    }
  }

  // 6. EXIF text tags from an eXIf chunk (UserComment, often UTF-16)
  const fromExif = extractFromTexts(pngData.exifTexts ?? [], { width, height });
  if (fromExif) return fromExif;

  // 7. InvokeAI's old command line (its `sd-metadata` chunk, read above, says more)
  const dream = findChunkValue(textChunks, /^dream$/i);
  const fromDream = dream ? parseInvokeDream(dream) : null;
  if (fromDream) return fromDream;

  // 8. Any chunk with A1111-like or ComfyUI-like content (XMP packets included)
  for (const [, value] of Object.entries(textChunks)) {
    const parsed = extractFromRawText(value, { width, height });
    if (parsed) return parsed;
  }

  return null;
}
