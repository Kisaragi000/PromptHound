/**
 * ComfyUI graph types and value lookup, shared by the ComfyUI parsers.
 *
 * An API graph maps node ids to { class_type, inputs }, where an input is either a
 * literal or a link `[sourceNodeId, outputSlot]`.
 */

export type Link = [string, number];

export interface ApiNode {
  class_type: string;
  inputs: Record<string, any>;
  _meta?: { title?: string };
}

export type ApiGraph = Record<string, ApiNode>;

export const MAX_DEPTH = 40;

export const OUTPUT_NODE_PATTERN = /SaveImage|PreviewImage|Image Save|Save Image|ImageSave|SaveAnimated|SaveWEBM|VHS_VideoCombine/i;

// Nodes whose output is text written by a language / vision model. That text is made while the
// workflow runs and is not saved in the image, only the request that was sent to the model is.
const TEXT_GENERATOR_PATTERN =
  /TextGenerate|LLM|ChatNode|^GeminiNode(V\d+)?$|^ClaudeNode|Ollama|Florence|JoyCaption|QwenVL|PromptEnhance/i;

// Inputs that hold the value of primitive / text / seed style nodes, in priority order
const VALUE_KEYS = [
  'populated_text', 'value', 'string', 'text', 'prompt', 'Text', 'seed', 'noise_seed',
  'int', 'float', 'number', 'wildcard_text', 'widget_0', 'json_string', 'source', 'choice',
];

export function isLink(value: unknown): value is Link {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    (typeof value[0] === 'string' || typeof value[0] === 'number') &&
    typeof value[1] === 'number'
  );
}

export function nodeAt(graph: ApiGraph, ref: unknown): ApiNode | undefined {
  return isLink(ref) ? graph[String(ref[0])] : undefined;
}

export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

export function toText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function isTextGenerator(node: ApiNode): boolean {
  return TEXT_GENERATOR_PATTERN.test(node.class_type || '');
}

function isConcatNode(node: ApiNode): boolean {
  return /concat|join|combine|append/i.test(node.class_type) && !/conditioning/i.test(node.class_type);
}

/**
 * Follows a link to the literal value it ultimately carries (primitive nodes,
 * seed nodes, string nodes, wildcard processors, text concatenation).
 */
export function resolveValue(graph: ApiGraph, value: unknown, depth = 0): any {
  if (!isLink(value)) return value;
  const node = nodeAt(graph, value);
  if (!node || depth > MAX_DEPTH) return undefined;
  const inputs = node.inputs || {};

  if (isTextGenerator(node)) return requestText(graph, node, depth);

  if (isConcatNode(node)) {
    const text = joinParts(node, textParts(graph, node, depth));
    if (text) return text;
  }

  // StringReplace: { string, find, replace }
  if ('string' in inputs && 'find' in inputs && 'replace' in inputs) {
    const text = toText(resolveValue(graph, inputs.string, depth + 1));
    return text && replaceAll(text, resolveValue(graph, inputs.find, depth + 1), resolveValue(graph, inputs.replace, depth + 1));
  }

  // StringFormat: f_string "a photo of {a}" with values.a, values.b, ...
  if ('f_string' in inputs) {
    const template = toText(resolveValue(graph, inputs.f_string, depth + 1));
    return template?.replace(/\{(\w+)\}/g, (whole, key) => {
      const part = resolveValue(graph, inputs[`values.${key}`], depth + 1);
      return part === undefined ? whole : String(part);
    });
  }

  // on_false / on_true: a switch whose state is worked out while the workflow runs
  for (const key of [...VALUE_KEYS, 'on_false', 'on_true']) {
    if (key in inputs) {
      const resolved = resolveValue(graph, inputs[key], depth + 1);
      if (resolved !== undefined && resolved !== '') return resolved;
    }
  }
  return undefined;
}

function replaceAll(text: string, find: unknown, replacement: unknown): string {
  if (typeof find !== 'string' || find === '' || typeof replacement !== 'string') return text;
  return text.split(find).join(replacement);
}

function textParts(graph: ApiGraph, node: ApiNode, depth: number, read = resolveValue): string[] {
  const parts: string[] = [];
  for (const [key, val] of Object.entries(node.inputs || {})) {
    if (!/^(text|string|str|prompt)(_?[a-z0-9]{0,3})$/i.test(key)) continue;
    const resolved = toText(read(graph, val, depth + 1));
    if (resolved) parts.push(resolved);
  }
  return parts;
}

function joinParts(node: ApiNode, parts: string[]): string {
  const delimiterRaw = node.inputs?.delimiter ?? node.inputs?.separator;
  return parts.join(typeof delimiterRaw === 'string' ? delimiterRaw.replace(/\\n/g, '\n') : ', ');
}

/** Text that tells a language model what to do, as opposed to a description of an image */
function isInstruction(text: string): boolean {
  return /^\s*(<\|[^>]*>\s*(system)?\s*)?(#+\s|you are\b|you're an?\b|you turn\b|your (task|job|role|goal)\b|act as\b|as an? (expert|professional)\b|reason in the\b|你是|请你|あなたは|ты\s)/i.test(text);
}

/** What the user asked a text-generating node for, without the instructions wrapped around it */
function requestText(graph: ApiGraph, node: ApiNode, depth: number): string | undefined {
  const inputs = node.inputs || {};
  for (const key of ['prompt', 'model.prompt', 'user_prompt', 'text']) {
    if (!(key in inputs)) continue;
    const text = toText(userText(graph, inputs[key], depth + 1));
    if (text && !isInstruction(text)) return text;
  }
  return undefined;
}

function userText(graph: ApiGraph, value: unknown, depth = 0): any {
  const node = nodeAt(graph, value);
  if (!node || depth > MAX_DEPTH) return isLink(value) ? undefined : value;
  const inputs = node.inputs || {};

  if (isConcatNode(node)) {
    const parts = textParts(graph, node, depth, userText);
    return joinParts(node, parts.filter((p) => !isInstruction(p)));
  }
  // An instruction template with a placeholder for the user's text
  if ('string' in inputs && 'replace' in inputs) {
    const template = toText(userText(graph, inputs.string, depth + 1));
    if (!template || isInstruction(template)) return userText(graph, inputs.replace, depth + 1);
  }
  return resolveValue(graph, value, depth);
}

/** Whether a text link leads to a language model's output (stops at encoders and model nodes) */
function isGeneratedText(graph: ApiGraph, ref: unknown): boolean {
  const queue = [ref];
  const seen = new Set<string>();
  while (queue.length > 0 && seen.size < 200) {
    const link = queue.shift();
    const node = nodeAt(graph, link);
    if (!node || seen.has(String((link as Link)[0]))) continue;
    seen.add(String((link as Link)[0]));
    if (isTextGenerator(node)) return true;
    const inputs = node.inputs || {};
    if ('clip' in inputs || 'model' in inputs || 'conditioning' in inputs) continue;
    queue.push(...Object.values(inputs).filter(isLink));
  }
  return false;
}

/**
 * For nodes that hand one of their inputs through unchanged (switches, PreviewAny), the
 * input that is handed through. Undefined for every other node.
 */
function passedThroughInput(graph: ApiGraph, node: ApiNode): { value: unknown } | undefined {
  const inputs = node.inputs || {};
  const cls = node.class_type || '';

  if (cls === 'PreviewAny' && 'source' in inputs) return { value: inputs.source };

  if ('switch' in inputs && ('on_true' in inputs || 'on_false' in inputs)) {
    const state = resolveValue(graph, inputs.switch);
    if (typeof state !== 'boolean') return undefined;
    let [chosen, other] = state ? ['on_true', 'on_false'] : ['on_false', 'on_true'];
    if (!(chosen in inputs)) [chosen, other] = [other, chosen];
    // "Enhance my prompt" switches: the enhanced text is not in the file, the original is
    if (other in inputs && isGeneratedText(graph, inputs[chosen]) && !isGeneratedText(graph, inputs[other])) {
      return { value: inputs[other] };
    }
    return { value: inputs[chosen] };
  }

  // Any Switch (rgthree): the first connected input
  if (/^Any Switch/i.test(cls)) {
    const first = Object.keys(inputs).filter((k) => /^any_\d+$/i.test(k) && isLink(inputs[k])).sort()[0];
    return first ? { value: inputs[first] } : undefined;
  }

  // ImpactSwitch: select = 1-based number of the input
  if (/^(ImpactSwitch|LatentSwitch|SEGSSwitch)$/.test(cls)) {
    const key = `input${toNumber(resolveValue(graph, inputs.select)) ?? 1}`;
    return key in inputs ? { value: inputs[key] } : undefined;
  }
  return undefined;
}

function reachableFromOutputs(graph: ApiGraph): Set<string> {
  const queue = Object.keys(graph).filter((id) => OUTPUT_NODE_PATTERN.test(graph[id]?.class_type || ''));
  const seen = new Set<string>();
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (seen.has(id) || !graph[id]) continue;
    seen.add(id);
    for (const val of Object.values(graph[id].inputs || {})) if (isLink(val)) queue.push(String(val[0]));
  }
  return seen;
}

/**
 * Rewires every link that goes through a switch straight to the branch the switch selects,
 * and takes out the nodes only an unselected branch used (e.g. a LoRA that is turned off).
 */
export function collapseSwitches(graph: ApiGraph): { graph: ApiGraph; unused: ApiNode[] } {
  const collapsed: ApiGraph = {};
  let changed = false;
  for (const [id, node] of Object.entries(graph)) {
    if (!node || typeof node !== 'object') continue;
    const inputs: Record<string, any> = {};
    for (const [key, original] of Object.entries(node.inputs || {})) {
      let value: unknown = original;
      for (let hops = 0; hops < MAX_DEPTH; hops++) {
        const source = nodeAt(graph, value);
        const passed = source && passedThroughInput(graph, source);
        if (!passed) break;
        value = passed.value;
        changed = true;
      }
      inputs[key] = value;
    }
    collapsed[id] = { ...node, inputs };
  }
  if (!changed) return { graph, unused: [] };

  const before = reachableFromOutputs(graph);
  const after = reachableFromOutputs(collapsed);
  const unused: ApiNode[] = [];
  for (const id of before) {
    if (after.has(id)) continue;
    if (collapsed[id]) unused.push(collapsed[id]);
    delete collapsed[id];
  }
  return { graph: collapsed, unused };
}
