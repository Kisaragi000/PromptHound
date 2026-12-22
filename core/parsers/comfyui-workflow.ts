import type { ApiGraph } from './comfyui-graph.js';

/**
 * Converts ComfyUI's editor graph (`workflow`: nodes with positional `widgets_values` plus a
 * link table, and reusable subgraphs) into the API graph shape the parser traces.
 */

interface WorkflowInput {
  name: string;
  type?: string;
  link?: number | null;
  widget?: { name?: string };
}

interface WorkflowNode {
  id: number | string;
  type: string;
  mode?: number;
  title?: string;
  widgets_values?: any[] | Record<string, any>;
  inputs?: WorkflowInput[];
  outputs?: Array<{ name?: string; type?: string }>;
}

type RawLink = any[] | { id: number; origin_id: number | string; origin_slot: number; target_id?: number | string; target_slot?: number };

interface SubgraphDefinition {
  id: string;
  nodes?: WorkflowNode[];
  links?: RawLink[];
  inputs?: SubgraphInput[];
}

interface SubgraphInput {
  name?: string;
  type?: string;
}

export interface WorkflowGraph {
  nodes?: WorkflowNode[];
  links?: RawLink[];
  definitions?: { subgraphs?: SubgraphDefinition[] };
}

// Positional widget names for common node types
const WIDGET_SCHEMAS: Record<string, string[]> = {
  KSampler: ['seed', 'control_after_generate', 'steps', 'cfg', 'sampler_name', 'scheduler', 'denoise'],
  KSamplerAdvanced: ['add_noise', 'noise_seed', 'control_after_generate', 'steps', 'cfg', 'sampler_name', 'scheduler', 'start_at_step', 'end_at_step', 'return_with_leftover_noise'],
  SamplerCustom: ['add_noise', 'noise_seed', 'control_after_generate', 'cfg'],
  CLIPTextEncode: ['text'],
  CLIPTextEncodeSDXL: ['width', 'height', 'crop_w', 'crop_h', 'target_width', 'target_height', 'text_g', 'text_l'],
  CLIPTextEncodeSDXLRefiner: ['ascore', 'width', 'height', 'text'],
  CLIPTextEncodeFlux: ['clip_l', 't5xxl', 'guidance'],
  TextEncodeQwenImageEdit: ['prompt'],
  TextEncodeQwenImageEditPlus: ['prompt'],
  CheckpointLoaderSimple: ['ckpt_name'],
  UNETLoader: ['unet_name', 'weight_dtype'],
  UnetLoaderGGUF: ['unet_name'],
  LoraLoader: ['lora_name', 'strength_model', 'strength_clip'],
  LoraLoaderModelOnly: ['lora_name', 'strength_model'],
  EmptyLatentImage: ['width', 'height', 'batch_size'],
  EmptySD3LatentImage: ['width', 'height', 'batch_size'],
  EmptyFlux2LatentImage: ['width', 'height', 'batch_size'],
  RandomNoise: ['noise_seed', 'control_after_generate'],
  KSamplerSelect: ['sampler_name'],
  BasicScheduler: ['scheduler', 'steps', 'denoise'],
  Flux2Scheduler: ['steps', 'width', 'height'],
  CFGGuider: ['cfg'],
  FluxGuidance: ['guidance'],
  PrimitiveNode: ['value', 'control_after_generate'],
  PrimitiveString: ['value'],
  PrimitiveStringMultiline: ['value'],
  PrimitiveInt: ['value', 'control_after_generate'],
  PrimitiveFloat: ['value'],
  PrimitiveBoolean: ['value'],
  ComfySwitchNode: ['switch'],
  StringConcatenate: ['string_a', 'string_b', 'delimiter'],
  StringReplace: ['string', 'find', 'replace'],
};

const SEED_CONTROLS = new Set(['fixed', 'randomize', 'increment', 'decrement']);
const MAX_HOPS = 60;
const MAX_NESTING = 10;

// Ids ComfyUI gives a subgraph's own input and output sides in its link table
const SUBGRAPH_INPUT = '-10';
const SUBGRAPH_OUTPUT = '-20';

interface WorkflowLink {
  origin: string;
  originSlot: number;
  target: string;
  targetSlot: number;
}

/** One level of the workflow: the canvas itself, or a subgraph placed on it */
interface Scope {
  nodes: Map<string, WorkflowNode>;
  links: Map<number, WorkflowLink>;
  prefix: string;
  nesting: number;
  /** For a subgraph: where it is placed, and by which node */
  parent?: Scope;
  host?: WorkflowNode;
  edgeInputs?: SubgraphInput[];
}

function createScope(
  graph: { nodes?: WorkflowNode[]; links?: RawLink[]; inputs?: SubgraphInput[] },
  placed?: { parent: Scope; host: WorkflowNode }
): Scope {
  const links = new Map<number, WorkflowLink>();
  for (const link of graph.links || []) {
    if (Array.isArray(link)) {
      links.set(Number(link[0]), { origin: String(link[1]), originSlot: Number(link[2]), target: String(link[3]), targetSlot: Number(link[4]) });
    } else if (link && typeof link === 'object') {
      links.set(Number(link.id), { origin: String(link.origin_id), originSlot: Number(link.origin_slot), target: String(link.target_id), targetSlot: Number(link.target_slot) });
    }
  }
  return {
    nodes: new Map((graph.nodes || []).filter(Boolean).map((n) => [String(n.id), n])),
    links,
    prefix: placed ? `${placed.parent.prefix}${placed.host.id}:` : '',
    nesting: placed ? placed.parent.nesting + 1 : 0,
    parent: placed?.parent,
    host: placed?.host,
    edgeInputs: graph.inputs,
  };
}

/** Widget names in order, with the "randomize / fixed" control that follows a seed */
function widgetSlots(names: string[], widgets: any[]): string[] {
  const slots: string[] = [];
  for (const name of names) {
    slots.push(name);
    if (/seed/i.test(name) && SEED_CONTROLS.has(widgets[slots.length])) slots.push('control_after_generate');
  }
  return slots;
}

/** Widget values by name; names that cannot be known become widget_0, widget_1, ... */
function readWidgets(node: WorkflowNode, edgeInputs?: SubgraphInput[]): Record<string, any> {
  const named: Record<string, any> = {};
  const widgets = node.widgets_values;
  if (!widgets) return named;
  if (!Array.isArray(widgets)) return { ...widgets };

  let schema: Array<string | undefined> | undefined = WIDGET_SCHEMAS[node.type];
  if (!schema) {
    // Newer workflows list every widget among the inputs, in order
    const listed = (node.inputs || []).filter((i) => i.widget).map((i) => i.widget?.name || i.name);
    // A placed subgraph has a widget for each of its own inputs that is a plain value
    const onEdge = (edgeInputs || []).filter((i) => i.name && /^(STRING|INT|FLOAT|BOOLEAN|COMBO)$/i.test(i.type || '')).map((i) => i.name!);
    schema = [onEdge, listed].map((names) => widgetSlots(names, widgets)).find((slots) => slots.length === widgets.length);
  }

  let loraSlot = 0;
  widgets.forEach((value, index) => {
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.lora === 'string') {
      named[`lora_${++loraSlot}`] = value;
    } else {
      named[schema?.[index] ?? `widget_${index}`] = value;
    }
  });
  return named;
}

/**
 * Muted nodes are dropped; bypassed nodes and reroutes pass their matching input straight
 * through; subgraphs are replaced by the nodes inside them ("57:8" is node 8 of node 57).
 */
export function workflowToApiGraph(wf: WorkflowGraph): ApiGraph {
  const graph: ApiGraph = {};
  if (!wf || !Array.isArray(wf.nodes)) return graph;

  const subgraphs = new Map((wf.definitions?.subgraphs || []).map((s) => [s.id, s]));
  const openSubgraph = (scope: Scope, node: WorkflowNode): Scope | undefined => {
    const definition = subgraphs.get(node.type);
    return definition && scope.nesting < MAX_NESTING ? createScope(definition, { parent: scope, host: node }) : undefined;
  };

  /** The value an input link carries: a link to a real node, or a literal set on a subgraph */
  const resolveOrigin = (startScope: Scope, startLink: number | null | undefined): { value: unknown } | undefined => {
    let scope = startScope;
    let linkId = startLink;
    for (let hops = 0; hops < MAX_HOPS; hops++) {
      const link = linkId !== null && linkId !== undefined ? scope.links.get(linkId) : undefined;
      if (!link) return undefined;

      // Comes in through the edge of a subgraph: continue where the subgraph is placed
      if (link.origin === SUBGRAPH_INPUT && scope.host && scope.parent) {
        const name = scope.edgeInputs?.[link.originSlot]?.name;
        const outer = scope.host.inputs?.find((i) => i.name === name);
        if (outer?.link === null || outer?.link === undefined) {
          const literal = name !== undefined ? readWidgets(scope.host, scope.edgeInputs)[outer?.widget?.name || name] : undefined;
          return literal === undefined ? undefined : { value: literal };
        }
        linkId = outer.link;
        scope = scope.parent;
        continue;
      }

      const source = scope.nodes.get(link.origin);
      if (!source || source.mode === 2) return undefined;

      if (source.mode === 4 || source.type === 'Reroute') {
        const outType = source.outputs?.[link.originSlot]?.type;
        linkId = source.inputs?.find(
          (i) => i.link !== null && i.link !== undefined && (source.type === 'Reroute' || i.type === outType)
        )?.link;
        continue;
      }

      const inner = openSubgraph(scope, source);
      if (inner) {
        const exit = [...inner.links].find(([, l]) => l.target === SUBGRAPH_OUTPUT && l.targetSlot === link.originSlot);
        linkId = exit?.[0];
        scope = inner;
        continue;
      }
      return { value: [scope.prefix + link.origin, link.originSlot] };
    }
    return undefined;
  };

  const addNodes = (scope: Scope) => {
    for (const node of scope.nodes.values()) {
      if (node.mode === 2 || node.mode === 4 || node.type === 'Reroute') continue;
      const inner = openSubgraph(scope, node);
      if (inner) {
        addNodes(inner);
        continue;
      }
      const inputs = readWidgets(node);
      // Linked inputs (including widgets converted to inputs) override widget values
      for (const input of node.inputs || []) {
        const origin = resolveOrigin(scope, input.link);
        if (origin) inputs[input.name] = origin.value;
      }
      graph[scope.prefix + node.id] = { class_type: node.type, inputs, _meta: { title: node.title } };
    }
  };
  addNodes(createScope(wf));
  return graph;
}
