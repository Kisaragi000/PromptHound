import type { ExtractedMetadata, LoraReference } from '../types.js';
import { extractInlineLoras } from './a1111.js';
import { loraKey } from '../metadata-merge.js';
import { samplerLabel, withScheduler, SCHEDULER_NAMES } from '../sampler-names.js';

/**
 * Generators that store their parameters as one JSON object: Fooocus, NovelAI, InvokeAI,
 * SwarmUI, Draw Things and Easy Diffusion.
 */

export type Dimensions = { width?: number; height?: number };

type Parser = (obj: any, dims?: Dimensions) => ExtractedMetadata | null;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

const number = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const seedText = (value: unknown): string | undefined =>
  value === null || value === undefined || value === '' ? undefined : String(value);

/** "SDXL\\juggernautXL_v9.safetensors" -> "juggernautXL_v9" */
const fileName = (name: string): string =>
  (name.trim().split(/[\\/]/).pop() || name.trim()).replace(/\.(safetensors|ckpt|pt|pth|bin|gguf|sft)$/i, '');

const modelName = (value: unknown): string | undefined => {
  const name = text(value);
  return name && name !== 'None' ? fileName(name) : undefined;
};

/** Width and height from "1024x768", "(1152, 896)" or "1152×896" */
function parseSize(value: unknown): Dimensions {
  const match = typeof value === 'string' ? value.match(/(\d+)\s*[x×,*]\s*(\d+)/i) : null;
  return match ? { width: Number(match[1]), height: Number(match[2]) } : {};
}

function addLora(loras: LoraReference[], name: unknown, strength: unknown, hash?: unknown): void {
  const rawName = modelName(name);
  if (!rawName) return;
  const weight = number(strength);
  const cleanHash = typeof hash === 'string' && /^(0x)?[0-9a-f]{8,64}$/i.test(hash) ? hash.replace(/^0x/i, '') : undefined;
  const existing = loras.find((l) => loraKey(l.rawName) === loraKey(rawName));
  if (existing) {
    if (weight !== undefined) existing.strength = weight;
    existing.hash ??= cleanHash;
  } else {
    loras.push({ rawName, strength: weight ?? 1.0, hash: cleanHash });
  }
}

/** Fooocus: the JSON scheme its "Metadata Scheme: fooocus" setting writes, and Fooocus-MRE's Comment */
const parseFooocus: Parser = (obj, dims) => {
  const isFooocus =
    obj.metadata_scheme === 'fooocus' ||
    (typeof obj.base_model === 'string' && ['performance', 'styles', 'base_model_hash', 'adm_guidance', 'refiner_model'].some((k) => k in obj));
  const isOlder = obj.prompt && (obj.base_model_name || obj.guidance_scale || obj.sampler_name);
  if (!isFooocus && !isOlder) return null;

  const { cleanPrompt, loras } = extractInlineLoras(text(obj.prompt) ?? '');
  for (const entry of Array.isArray(obj.loras) ? obj.loras : []) {
    if (Array.isArray(entry)) addLora(loras, entry[0], entry[1], entry[2]);
  }
  // Older versions: lora_combined_1: "name.safetensors : 0.5"
  for (const [key, value] of Object.entries(obj)) {
    const combined = /^lora_combined_\d+$/.test(key) && typeof value === 'string' ? value.match(/^(.+?)\s*:\s*(-?[\d.]+)$/) : null;
    if (combined) addLora(loras, combined[1], combined[2]);
  }

  const size = parseSize(obj.resolution);
  return {
    prompt: cleanPrompt,
    negativePrompt: text(obj.negative_prompt),
    sampler: samplerLabel(text(obj.sampler) ?? text(obj.sampler_name), text(obj.scheduler)),
    steps: number(obj.steps),
    cfgScale: number(obj.guidance_scale) ?? number(obj.cfg),
    seed: seedText(obj.seed),
    model: modelName(obj.base_model) ?? modelName(obj.base_model_name),
    modelHash: text(obj.base_model_hash),
    width: number(obj.width) ?? size.width ?? dims?.width,
    height: number(obj.height) ?? size.height ?? dims?.height,
    loras,
    detectedFormat: 'fooocus',
    extraFields: obj,
  };
};

/** The base prompt followed by one paragraph per character (NovelAI V4 and newer) */
function withCharacterPrompts(base: string, structured: any): string {
  const caption = structured?.caption;
  const parts = [base || text(caption?.base_caption) || ''];
  for (const character of Array.isArray(caption?.char_captions) ? caption.char_captions : []) {
    const description = text(character?.char_caption);
    if (description && !parts.some((p) => p.includes(description))) parts.push(description);
  }
  return parts.filter(Boolean).join('\n\n');
}

/** NovelAI: `uc` is the undesired content (negative prompt), `scale` the CFG */
const parseNovelAI: Parser = (obj, dims) => {
  const isNovelAI = obj.v4_prompt !== undefined || (obj.prompt !== undefined && (obj.uc !== undefined || obj.sampler !== undefined || obj.scale !== undefined));
  if (!isNovelAI) return null;

  const prompt = withCharacterPrompts(text(obj.prompt) ?? '', obj.v4_prompt);
  const negativePrompt = withCharacterPrompts(text(obj.uc) ?? text(obj.negative_prompt) ?? '', obj.v4_negative_prompt);
  if (!prompt && !negativePrompt) return null;

  const { cleanPrompt, loras } = extractInlineLoras(prompt);
  const schedule = typeof obj.noise_schedule === 'string' && obj.noise_schedule in SCHEDULER_NAMES ? obj.noise_schedule : undefined;
  return {
    // Removing LoRA tags also flattens line breaks; NovelAI has no such tags
    prompt: loras.length > 0 ? cleanPrompt : prompt,
    negativePrompt: negativePrompt || undefined,
    // NovelAI writes k-diffusion ids ("k_euler_ancestral")
    sampler: withScheduler(samplerLabel(String(obj.sampler || obj.sampler_name || '').replace(/^k_/, '') || undefined), schedule),
    steps: number(obj.steps),
    cfgScale: number(obj.scale) ?? number(obj.cfg),
    seed: seedText(obj.seed),
    model: text(obj.model) ?? 'NovelAI Diffusion',
    width: number(obj.width) ?? dims?.width,
    height: number(obj.height) ?? dims?.height,
    loras,
    detectedFormat: 'novelai',
    extraFields: obj,
  };
};

/** Model name NovelAI writes beside the parameters: "NovelAI Diffusion V4.5 4BDE2A90" */
export function novelAIModelName(source: unknown): string | undefined {
  const name = text(source);
  return name && /^NovelAI/i.test(name) ? name.replace(/\s+[0-9A-F]{8}$/i, '') : undefined;
}

/**
 * SwarmUI lists LoRAs in sui_image_params.loras / loraweights and their hashes
 * ("0x"-prefixed SHA256) in sui_models.
 */
const parseSwarmUI: Parser = (obj, dims) => {
  const p = obj.sui_image_params;
  if (!p || typeof p !== 'object') return null;

  const { cleanPrompt, loras } = extractInlineLoras(text(p.prompt) ?? '');
  const names: unknown[] = Array.isArray(p.loras) ? p.loras : [];
  const weights: unknown[] = Array.isArray(p.loraweights) ? p.loraweights : [];
  names.forEach((name, i) => addLora(loras, name, weights[i]));
  for (const model of Array.isArray(obj.sui_models) ? obj.sui_models : []) {
    if (model?.param !== 'loras' || typeof model.name !== 'string' || typeof model.hash !== 'string') continue;
    const existing = loras.find((l) => loraKey(l.rawName) === loraKey(model.name));
    if (existing && !existing.hash) existing.hash = model.hash.replace(/^0x/i, '');
  }

  return {
    prompt: cleanPrompt,
    negativePrompt: text(p.negativeprompt) ?? text(p.negative_prompt),
    sampler: text(p.sampler),
    steps: number(p.steps),
    cfgScale: number(p.cfgscale) ?? number(p.cfg_scale),
    seed: seedText(p.seed),
    model: text(p.model),
    width: number(p.width) ?? dims?.width,
    height: number(p.height) ?? dims?.height,
    loras,
    detectedFormat: 'swarmui',
    extraFields: p,
  };
};

/** InvokeAI scheduler ids: "dpmpp_2m_k" is DPM++ 2M with the Karras schedule, "euler_a" is Euler a */
function invokeSampler(id: unknown): string | undefined {
  const name = text(id);
  if (!name) return undefined;
  const karras = /_k$/.test(name);
  const plain = name
    .replace(/^k_/, '')
    .replace(/_k$/, '')
    .replace(/^kdpm_2/, 'dpm_2')
    .replace(/^dpmpp_2s$/, 'dpmpp_2s_ancestral')
    .replace(/_a$/, '_ancestral')
    .replace(/^unipc$/, 'uni_pc');
  return samplerLabel(plain, karras ? 'karras' : undefined);
}

/** InvokeAI names a model { name } since 4.0 and { model_name } before */
const invokeModel = (model: any): string | undefined => modelName(model?.name) ?? modelName(model?.model_name) ?? modelName(model);

/** InvokeAI 2.x wrote the negative prompt in square brackets: "a fox [blurry]" */
function splitBracketNegative(prompt: string): { prompt: string; negativePrompt?: string } {
  const match = prompt.trim().match(/^([\s\S]*?)\s*\[([^\]]*)\]\s*$/);
  return match && match[1] ? { prompt: match[1].trim(), negativePrompt: text(match[2]) } : { prompt: prompt.trim() };
}

const parseInvokeAI: Parser = (obj, dims) => {
  // 2.x `sd-metadata`: { model_weights, image: { prompt, sampler, ... } }
  if (obj.image && typeof obj.image === 'object' && ('model_weights' in obj || 'app_id' in obj)) {
    const image = obj.image;
    const written = Array.isArray(image.prompt) ? image.prompt.map((p: any) => p?.prompt).filter(Boolean).join(', ') : image.prompt;
    const both = splitBracketNegative(text(written) ?? '');
    if (!both.prompt) return null;
    return {
      ...both,
      sampler: invokeSampler(image.sampler),
      steps: number(image.steps),
      cfgScale: number(image.cfg_scale),
      seed: seedText(image.seed),
      model: modelName(obj.model_weights),
      width: number(image.width) ?? dims?.width,
      height: number(image.height) ?? dims?.height,
      loras: [],
      detectedFormat: 'invokeai',
      extraFields: obj,
    };
  }

  if (!obj.positive_prompt && !obj.positive_style_prompt && !obj.generation_mode) return null;
  const { cleanPrompt, loras } = extractInlineLoras(text(obj.positive_prompt) ?? text(obj.prompt) ?? '');
  for (const entry of Array.isArray(obj.loras) ? obj.loras : []) {
    const lora = entry?.model ?? entry?.lora;
    addLora(loras, lora?.name ?? lora?.model_name, entry?.weight);
  }
  return {
    prompt: cleanPrompt,
    negativePrompt: text(obj.negative_prompt) ?? text(obj.negative_style_prompt),
    sampler: invokeSampler(obj.scheduler ?? obj.sampler),
    steps: number(obj.steps),
    // FLUX images have a guidance value instead of CFG
    cfgScale: number(obj.cfg_scale) ?? number(obj.guidance),
    seed: seedText(obj.seed),
    model: invokeModel(obj.model),
    width: number(obj.width) ?? dims?.width,
    height: number(obj.height) ?? dims?.height,
    loras,
    detectedFormat: 'invokeai',
    extraFields: obj,
  };
};

/** InvokeAI 1.x / 2.x `Dream` chunk: "a fox [blurry]" -s 50 -S 42 -W 512 -H 512 -C 7.5 -A k_lms */
export function parseInvokeDream(dream: string): ExtractedMetadata | null {
  const match = dream.trim().match(/^"([\s\S]*?)"\s*((?:-\w+\s+\S+\s*)*)/);
  if (!match || !match[1].trim()) return null;
  const options: Record<string, string> = {};
  for (const [, key, value] of match[2].matchAll(/-(\w+)\s+(\S+)/g)) options[key] = value;
  return {
    ...splitBracketNegative(match[1]),
    sampler: invokeSampler(options.A),
    steps: number(options.s),
    cfgScale: number(options.C),
    seed: seedText(options.S),
    width: number(options.W),
    height: number(options.H),
    loras: [],
    detectedFormat: 'invokeai',
    extraFields: options,
  };
}

/** Draw Things: `c` is the prompt, `uc` the negative prompt, `scale` the CFG */
const parseDrawThings: Parser = (obj, dims) => {
  if (typeof obj.c !== 'string' || !['uc', 'sampler', 'scale', 'model', 'steps'].some((k) => k in obj)) return null;
  const loras: LoraReference[] = [];
  for (const entry of Array.isArray(obj.lora) ? obj.lora : []) addLora(loras, entry?.model, entry?.weight);
  const size = parseSize(obj.size);
  return {
    prompt: obj.c.trim(),
    negativePrompt: text(obj.uc),
    sampler: text(obj.sampler),
    steps: number(obj.steps),
    cfgScale: number(obj.scale),
    seed: seedText(obj.seed),
    model: modelName(obj.model),
    width: size.width ?? dims?.width,
    height: size.height ?? dims?.height,
    loras,
    detectedFormat: 'drawthings',
    extraFields: obj,
  };
};

// Easy Diffusion writes either its internal field names or the labels of its settings page
const EASY_DIFFUSION_LABELS: Record<string, string> = {
  Prompt: 'prompt',
  'Negative Prompt': 'negative_prompt',
  Seed: 'seed',
  Steps: 'num_inference_steps',
  'Guidance Scale': 'guidance_scale',
  'Stable Diffusion model': 'use_stable_diffusion_model',
  Sampler: 'sampler_name',
  Width: 'width',
  Height: 'height',
  'LoRA model': 'use_lora_model',
  'LoRA Strength': 'lora_alpha',
};

/** A list stored as an array, as Python text ("['a', 'b']") or as one plain value */
function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (value === null || value === undefined || value === '' || value === 'None') return [];
  return String(value).replace(/^\[|\]$/g, '').split(',').map((v) => v.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

/** Easy Diffusion, from its JSON or from PNG text chunks (one chunk per setting) */
export const parseEasyDiffusion: Parser = (source, dims) => {
  const obj: Record<string, any> = {};
  for (const [key, value] of Object.entries(source)) obj[EASY_DIFFUSION_LABELS[key] ?? key] = value;
  if (!('num_inference_steps' in obj) && !('use_stable_diffusion_model' in obj)) return null;
  const { cleanPrompt, loras } = extractInlineLoras(text(obj.prompt) ?? '');
  if (!cleanPrompt) return null;

  const weights = toList(obj.lora_alpha);
  toList(obj.use_lora_model).forEach((name, i) => addLora(loras, name, weights[i]));
  const sampler = text(obj.sampler_name)?.replace(/_a$/, '_ancestral');
  return {
    prompt: cleanPrompt,
    negativePrompt: text(obj.negative_prompt),
    sampler: samplerLabel(sampler),
    steps: number(obj.num_inference_steps),
    cfgScale: number(obj.guidance_scale),
    seed: seedText(obj.seed),
    model: modelName(obj.use_stable_diffusion_model),
    width: number(obj.width) ?? dims?.width,
    height: number(obj.height) ?? dims?.height,
    loras,
    detectedFormat: 'easydiffusion',
    extraFields: obj,
  };
};

// Most distinctive layouts first: NovelAI's and Fooocus's keys overlap with the others
const PARSERS: Parser[] = [parseSwarmUI, parseEasyDiffusion, parseDrawThings, parseInvokeAI, parseFooocus, parseNovelAI];

/** Recognizes the generator from the keys of its JSON parameters */
export function parseGeneratorJson(obj: unknown, dims?: Dimensions): ExtractedMetadata | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  for (const parse of PARSERS) {
    const parsed = parse(obj, dims);
    if (parsed) return parsed;
  }
  return null;
}

const MIDJOURNEY_JOB_ID = /\s*Job ID:\s*[0-9a-f]{8}-[0-9a-f-]{27,}\s*$/i;

/**
 * Midjourney's image description: the prompt with its --parameters, then "Job ID: <uuid>".
 * The parameters are part of what the user typed, so they stay in the prompt.
 */
export function parseMidjourney(description: string, dims?: Dimensions): ExtractedMetadata | null {
  if (!MIDJOURNEY_JOB_ID.test(description)) return null;
  const prompt = description.replace(MIDJOURNEY_JOB_ID, '').trim();
  if (!prompt) return null;
  const option = (names: string) => prompt.match(new RegExp(`\\s--(?:${names})\\s+([\\w.]+)`, 'i'))?.[1];
  const niji = option('niji');
  const version = option('v|version');
  return {
    prompt,
    seed: option('seed'),
    model: niji ? `Niji ${niji}` : version ? `Midjourney v${version}` : 'Midjourney',
    width: dims?.width,
    height: dims?.height,
    loras: [],
    detectedFormat: 'midjourney',
  };
}
