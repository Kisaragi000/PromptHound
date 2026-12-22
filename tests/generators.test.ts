import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8 } from 'fflate';
import { blockNetwork, makePng, makePngWithChunks } from './helpers.ts';

blockNetwork();
const { extractFromImageBuffer } = await import('../core/link-fetch.ts');
const { productName } = await import('../core/content-credentials.ts');
const { isExtractionError } = await import('../core/types.ts');

const PROMPT = 'a red fox in a snowy forest, golden hour';
const NEGATIVE = 'blurry, lowres';

async function extract(bytes: Uint8Array) {
  const result = await extractFromImageBuffer(bytes, { kind: 'file', label: 'test' });
  if (isExtractionError(result)) assert.fail(`${result.code} ${result.message}`);
  return result.metadata;
}

const loras = (meta: { loras: Array<{ rawName: string; strength?: number }> }) => meta.loras.map((l) => [l.rawName, l.strength]);

/** A little-endian TIFF block with ASCII tags, and UserComment as UTF-16 */
function makeExif(tags: Record<number, string>): Uint8Array {
  const USER_COMMENT = 0x9286;
  const ascii = Object.entries(tags).filter(([t]) => Number(t) !== USER_COMMENT).map(([t, v]) => [Number(t), Buffer.from(`${v}\0`)] as const);
  const comment = tags[USER_COMMENT] && Buffer.concat([Buffer.from('UNICODE\0'), Buffer.from(tags[USER_COMMENT], 'utf16le')]);
  const count = ascii.length + (comment ? 1 : 0);
  const subIfd = 8 + 2 + count * 12 + 4;
  let dataOffset = subIfd + (comment ? 18 : 0);
  const head = Buffer.alloc(dataOffset);
  head.write('II*\0', 0, 'latin1');
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(count, 8);
  const data: Buffer[] = [];
  const entry = (at: number, tag: number, type: number, value: Buffer) => {
    head.writeUInt16LE(tag, at);
    head.writeUInt16LE(type, at + 2);
    head.writeUInt32LE(value.length, at + 4);
    head.writeUInt32LE(dataOffset, at + 8);
    data.push(value);
    dataOffset += value.length;
  };
  ascii.forEach(([tag, value], i) => entry(10 + i * 12, tag, 2, value));
  if (comment) {
    const at = 10 + ascii.length * 12;
    head.writeUInt16LE(0x8769, at);
    head.writeUInt16LE(4, at + 2);
    head.writeUInt32LE(1, at + 4);
    head.writeUInt32LE(subIfd, at + 8);
    head.writeUInt16LE(1, subIfd);
    entry(subIfd + 2, USER_COMMENT, 7, comment);
  }
  return new Uint8Array(Buffer.concat([head, ...data]));
}

function makeWebp(exif: Uint8Array): Uint8Array {
  const chunk = (id: string, body: Uint8Array) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    return Buffer.concat([Buffer.from(id), size, body, Buffer.alloc(body.length % 2)]);
  };
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', new Uint8Array([8, 0, 0, 0, 0, 0, 0, 0, 0, 0])), chunk('EXIF', exif)]);
  return new Uint8Array(Buffer.concat([chunk('RIFF', body)]));
}

function makeJpeg(exif: Uint8Array): Uint8Array {
  const length = exif.length + 8;
  return new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255]), Buffer.from('Exif\0\0'), exif, Buffer.from([0xff, 0xd9])]));
}

describe('Fooocus', () => {
  it('reads its JSON scheme with model, CFG and LoRAs', async () => {
    const meta = await extract(
      makePng({
        parameters: JSON.stringify({
          adm_guidance: '(1.5, 0.8, 0.3)', base_model: 'juggernautXL_v8Rundiffusion', base_model_hash: 'aeb7e9e689',
          full_prompt: [PROMPT, 'cinematic'], guidance_scale: 4, loras: [['sd_xl_offset_example-lora_1.0', 0.1, '4852686128']],
          metadata_scheme: 'fooocus', negative_prompt: NEGATIVE, performance: 'Speed', prompt: PROMPT,
          resolution: '(1152, 896)', sampler: 'dpmpp_2m_sde_gpu', scheduler: 'karras', seed: '77', steps: 30, styles: '[]',
        }),
        fooocus_scheme: 'fooocus',
      })
    );
    assert.equal(meta.detectedFormat, 'fooocus');
    assert.equal(meta.prompt, PROMPT);
    assert.equal(meta.negativePrompt, NEGATIVE);
    assert.equal(meta.model, 'juggernautXL_v8Rundiffusion');
    assert.equal(meta.cfgScale, 4);
    assert.equal(meta.sampler, 'DPM++ 2M SDE Karras');
    assert.equal(meta.width, 1152);
    assert.equal(meta.height, 896);
    assert.deepEqual(loras(meta), [['sd_xl_offset_example-lora_1.0', 0.1]]);
  });
});

describe('InvokeAI', () => {
  it('reads the model name and LoRAs of current versions', async () => {
    const meta = await extract(
      makePng({
        invokeai_metadata: JSON.stringify({
          generation_mode: 'sdxl_txt2img', positive_prompt: PROMPT, negative_prompt: NEGATIVE, seed: 0, cfg_scale: 6, steps: 30,
          scheduler: 'dpmpp_2m_k', model: { key: 'k', hash: 'blake3:1', name: 'Juggernaut XL v9', type: 'main' },
          loras: [{ model: { key: 'a', name: 'detail-tweaker' }, weight: 0.75 }],
        }),
      })
    );
    assert.equal(meta.detectedFormat, 'invokeai');
    assert.equal(meta.model, 'Juggernaut XL v9');
    assert.equal(meta.sampler, 'DPM++ 2M Karras');
    assert.equal(meta.seed, '0');
    assert.deepEqual(loras(meta), [['detail-tweaker', 0.75]]);
  });

  it('reads the Dream command and sd-metadata of old versions', async () => {
    const dream = await extract(makePng({ Dream: `"${PROMPT} [${NEGATIVE}]" -s 50 -S 42 -W 512 -H 640 -C 7.5 -A k_lms` }));
    assert.equal(dream.prompt, PROMPT);
    assert.equal(dream.negativePrompt, NEGATIVE);
    assert.equal(dream.sampler, 'LMS');
    assert.equal(dream.steps, 50);
    assert.equal(dream.height, 640);

    const image = { prompt: [{ prompt: `${PROMPT} [${NEGATIVE}]`, weight: 1 }], sampler: 'k_euler_a', seed: 5, cfg_scale: 7, steps: 20 };
    const sd = await extract(makePng({ 'sd-metadata': JSON.stringify({ model_weights: 'stable-diffusion-1.5', image }) }));
    assert.equal(sd.prompt, PROMPT);
    assert.equal(sd.sampler, 'Euler a');
    assert.equal(sd.model, 'stable-diffusion-1.5');
  });
});

describe('NovelAI V4 and newer', () => {
  const comment = JSON.stringify({
    prompt: PROMPT, uc: NEGATIVE, steps: 28, scale: 5, seed: 8, sampler: 'k_euler_ancestral', noise_schedule: 'karras',
    v4_prompt: { caption: { base_caption: PROMPT, char_captions: [{ char_caption: 'girl, silver hair', centers: [{ x: 0.5, y: 0.5 }] }, { char_caption: 'boy, red coat' }] } },
    v4_negative_prompt: { caption: { base_caption: NEGATIVE, char_captions: [{ char_caption: 'hat' }, { char_caption: '' }] } },
  });
  const outer = { Software: 'NovelAI', Source: 'NovelAI Diffusion V4.5 4BDE2A90', Description: PROMPT, Comment: comment };

  for (const [name, bytes] of [
    ['PNG', makePng(outer)],
    ['WebP', makeWebp(makeExif({ 0x9286: JSON.stringify(outer) }))],
  ] as const) {
    it(`reads the character prompts and model version (${name})`, async () => {
      const meta = await extract(bytes);
      assert.equal(meta.detectedFormat, 'novelai');
      assert.equal(meta.prompt, `${PROMPT}\n\ngirl, silver hair\n\nboy, red coat`);
      assert.equal(meta.negativePrompt, `${NEGATIVE}\n\nhat`);
      assert.equal(meta.model, 'NovelAI Diffusion V4.5');
      assert.equal(meta.sampler, 'Euler a Karras');
    });
  }
});

describe('Draw Things', () => {
  it('reads the JSON in its XMP packet', async () => {
    const json = JSON.stringify({
      c: PROMPT, uc: NEGATIVE, steps: 28, scale: 4.5, seed: 123, sampler: 'DPM++ 2M Karras', model: 'flux_1_dev_q8p.ckpt',
      size: '1024x768', lora: [{ model: 'film_lora_f16.ckpt', weight: 0.6 }], v2: {},
    }).replace(/"/g, '&quot;');
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description><exif:UserComment><rdf:Alt><rdf:li xml:lang="x-default">${json}</rdf:li></rdf:Alt></exif:UserComment></rdf:Description></rdf:RDF></x:xmpmeta>`;
    const meta = await extract(makePngWithChunks([['iTXt', new Uint8Array([...strToU8('XML:com.adobe.xmp'), 0, 0, 0, 0, 0, ...strToU8(xmp)])]]));
    assert.equal(meta.detectedFormat, 'drawthings');
    assert.equal(meta.prompt, PROMPT);
    assert.equal(meta.negativePrompt, NEGATIVE);
    assert.equal(meta.model, 'flux_1_dev_q8p');
    assert.equal(meta.height, 768);
    assert.deepEqual(loras(meta), [['film_lora_f16', 0.6]]);
  });
});

describe('Easy Diffusion', () => {
  it('reads one text chunk per setting, by field name or by label', async () => {
    const fields = await extract(
      makePng({
        prompt: PROMPT, negative_prompt: NEGATIVE, seed: '5', num_inference_steps: '25', guidance_scale: '7.5', sampler_name: 'euler_a',
        use_stable_diffusion_model: 'C:\\models\\sdxl.safetensors', use_lora_model: "['foo', 'bar']", lora_alpha: '[0.7, 0.4]',
      })
    );
    assert.equal(fields.detectedFormat, 'easydiffusion');
    assert.equal(fields.prompt, PROMPT);
    assert.equal(fields.sampler, 'Euler a');
    assert.equal(fields.model, 'sdxl');
    assert.deepEqual(loras(fields), [['foo', 0.7], ['bar', 0.4]]);

    const labels = await extract(makePng({ Prompt: PROMPT, 'Negative Prompt': NEGATIVE, Seed: '5', Steps: '25', 'Guidance Scale': '7.5' }));
    assert.equal(labels.prompt, PROMPT);
    assert.equal(labels.negativePrompt, NEGATIVE);
    assert.equal(labels.steps, 25);
  });
});

describe('Midjourney', () => {
  it('reads the prompt from the description, without the job id', async () => {
    const meta = await extract(makePng({ Description: `${PROMPT} --ar 2:3 --v 7 --seed 99 Job ID: 1b2c3d4e-0000-4000-8000-123456789abc`, Author: 'user' }));
    assert.equal(meta.detectedFormat, 'midjourney');
    assert.equal(meta.prompt, `${PROMPT} --ar 2:3 --v 7 --seed 99`);
    assert.equal(meta.model, 'Midjourney v7');
    assert.equal(meta.seed, '99');
  });

  it('does not take any other description for a prompt', async () => {
    const result = await extractFromImageBuffer(makePng({ Description: 'Holiday photo --v 7' }), { kind: 'file', label: 'x' });
    assert.ok(isExtractionError(result));
  });
});

type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

const baseGraph = (): Graph => ({
  '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'base.safetensors' } },
  '2': { class_type: 'CLIPTextEncode', inputs: { text: PROMPT, clip: ['1', 1] } },
  '3': { class_type: 'CLIPTextEncode', inputs: { text: NEGATIVE, clip: ['1', 1] } },
  '4': { class_type: 'EmptyLatentImage', inputs: { width: 832, height: 1216, batch_size: 1 } },
  '5': {
    class_type: 'KSampler',
    inputs: { seed: 1, steps: 20, cfg: 7, sampler_name: 'euler', scheduler: 'normal', model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0] },
  },
  '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
  '7': { class_type: 'SaveImage', inputs: { filename_prefix: 'ComfyUI', images: ['6', 0] } },
});
const comfyPng = (graph: Graph) => makePng({ prompt: JSON.stringify(graph) });

describe('ComfyUI switches', () => {
  /** Lightning LoRA on a switch, together with its step count */
  const withSwitch = (on: boolean): Graph => {
    const graph = baseGraph();
    graph['10'] = { class_type: 'PrimitiveBoolean', inputs: { value: on } };
    graph['11'] = { class_type: 'LoraLoaderModelOnly', inputs: { lora_name: 'lightning_4steps.safetensors', strength_model: 1, model: ['1', 0] } };
    graph['12'] = { class_type: 'ComfySwitchNode', inputs: { switch: ['10', 0], on_false: ['1', 0], on_true: ['11', 0] } };
    graph['13'] = { class_type: 'ComfySwitchNode', inputs: { switch: ['10', 0], on_false: 20, on_true: 4 } };
    Object.assign(graph['5'].inputs, { model: ['12', 0], steps: ['13', 0] });
    return graph;
  };

  it('shows what the switch selects, not what it turns off', async () => {
    const off = await extract(comfyPng(withSwitch(false)));
    assert.equal(off.steps, 20);
    assert.deepEqual(loras(off), []);
    assert.equal(off.model, 'base');
    assert.ok(!('unusedLoras' in off));

    const on = await extract(comfyPng(withSwitch(true)));
    assert.equal(on.steps, 4);
    assert.deepEqual(loras(on), [['lightning_4steps', 1]]);
    assert.equal(on.model, 'base');
  });

  it('gives the text the user wrote when a language model rewrites it', async () => {
    for (const enhance of [true, false]) {
      const graph = baseGraph();
      graph['20'] = { class_type: 'PrimitiveStringMultiline', inputs: { value: PROMPT } };
      graph['21'] = { class_type: 'PrimitiveStringMultiline', inputs: { value: 'You are an expert prompt engineer. Rewrite this:' } };
      graph['22'] = { class_type: 'StringConcatenate', inputs: { string_a: ['21', 0], string_b: ['20', 0], delimiter: '' } };
      graph['23'] = { class_type: 'TextGenerateV2', inputs: { prompt: ['22', 0], clip: ['1', 1] } };
      graph['24'] = { class_type: 'ComfySwitchNode', inputs: { switch: enhance, on_false: ['20', 0], on_true: ['23', 0] } };
      graph['25'] = { class_type: 'PreviewAny', inputs: { source: ['24', 0] } };
      graph['2'].inputs.text = ['25', 0];
      assert.equal((await extract(comfyPng(graph))).prompt, PROMPT);

      // The same without a switch: always rewritten
      graph['2'].inputs.text = ['23', 0];
      assert.equal((await extract(comfyPng(graph))).prompt, PROMPT);
    }
  });
});

describe('ComfyUI online models', () => {
  it('reads the prompt from the node that made the image', async () => {
    const meta = await extract(
      comfyPng({
        '1': { class_type: 'GeminiNodeV3', inputs: { model: 'Gemini Flash', 'model.prompt': 'Describe the picture' } },
        '2': { class_type: 'GeminiImage2Node', inputs: { prompt: PROMPT, model: 'gemini-3-pro-image', seed: 12, system_prompt: ['1', 0] } },
        '3': { class_type: 'SaveImage', inputs: { filename_prefix: 'x', images: ['2', 0] } },
      })
    );
    assert.equal(meta.detectedFormat, 'comfyui');
    assert.equal(meta.prompt, PROMPT);
    assert.equal(meta.model, 'gemini-3-pro-image');
    assert.equal(meta.seed, '12');
  });
});

describe('ComfyUI workflow without the executed graph', () => {
  const workflow = {
    last_node_id: 60,
    nodes: [
      { id: 57, type: 'sub-1', inputs: [{ name: 'text', type: 'STRING', widget: { name: 'text' }, link: null }], outputs: [{ type: 'IMAGE' }], widgets_values: [PROMPT] },
      { id: 9, type: 'SaveImage', inputs: [{ name: 'images', type: 'IMAGE', link: 1 }], widgets_values: ['ComfyUI'] },
      { id: 60, type: 'MarkdownNote', widgets_values: ['Steps: 20, Sampler: euler, Model: base'] },
    ],
    links: [[1, 57, 0, 9, 0, 'IMAGE']],
    definitions: {
      subgraphs: [
        {
          id: 'sub-1',
          inputs: [{ name: 'text' }],
          nodes: [
            { id: 1, type: 'CheckpointLoaderSimple', widgets_values: ['base.safetensors'] },
            { id: 2, type: 'CLIPTextEncode', inputs: [{ name: 'clip', link: 11 }, { name: 'text', widget: { name: 'text' }, link: 10 }], widgets_values: ['old text'] },
            { id: 3, type: 'CLIPTextEncode', inputs: [{ name: 'clip', link: 12 }], widgets_values: [NEGATIVE] },
            { id: 5, type: 'KSampler', inputs: [{ name: 'model', link: 13 }, { name: 'positive', link: 14 }, { name: 'negative', link: 15 }], widgets_values: [7, 'fixed', 9, 1, 'res_multistep', 'simple', 1] },
            { id: 6, type: 'VAEDecode', inputs: [{ name: 'samples', link: 16 }] },
          ],
          links: [
            { id: 10, origin_id: -10, origin_slot: 0, target_id: 2, target_slot: 1 },
            { id: 11, origin_id: 1, origin_slot: 1, target_id: 2, target_slot: 0 },
            { id: 12, origin_id: 1, origin_slot: 1, target_id: 3, target_slot: 0 },
            { id: 13, origin_id: 1, origin_slot: 0, target_id: 5, target_slot: 0 },
            { id: 14, origin_id: 2, origin_slot: 0, target_id: 5, target_slot: 1 },
            { id: 15, origin_id: 3, origin_slot: 0, target_id: 5, target_slot: 2 },
            { id: 16, origin_id: 5, origin_slot: 0, target_id: 6, target_slot: 0 },
            { id: 17, origin_id: 6, origin_slot: 0, target_id: -20, target_slot: 0 },
          ],
        },
      ],
    },
  };

  it('looks inside subgraphs', async () => {
    const meta = await extract(makePng({ workflow: JSON.stringify(workflow) }));
    assert.equal(meta.prompt, PROMPT);
    assert.equal(meta.negativePrompt, NEGATIVE);
    assert.equal(meta.steps, 9);
    assert.equal(meta.model, 'base');
  });

  it('takes the text set on the subgraph when it also shows other settings', async () => {
    const [host, ...rest] = workflow.nodes;
    const [subgraph] = workflow.definitions.subgraphs;
    const placed = {
      ...workflow,
      nodes: [{ ...host, widgets_values: ['other.safetensors', PROMPT, 5, 'randomize'] }, ...rest],
      definitions: {
        subgraphs: [
          {
            ...subgraph,
            inputs: [
              { name: 'ckpt_name', type: 'COMBO' },
              { name: 'text', type: 'STRING' },
              { name: 'image', type: 'IMAGE' },
              { name: 'noise_seed', type: 'INT' },
            ],
            links: subgraph.links.map((l) => (l.id === 10 ? { ...l, origin_slot: 1 } : l)),
          },
        ],
      },
    };
    assert.equal((await extract(makePng({ workflow: JSON.stringify(placed) }))).prompt, PROMPT);
  });

  it('never returns the workflow itself as the prompt', async () => {
    const empty = { ...workflow, nodes: workflow.nodes.slice(2), definitions: {} };
    const result = await extractFromImageBuffer(makePng({ workflow: JSON.stringify(empty) }), { kind: 'file', label: 'x' });
    assert.ok(isExtractionError(result));
  });
});

describe('ComfyUI Save Image Extended', () => {
  const exif = makeExif({ 0x010e: `Workflow: ${JSON.stringify({ nodes: [], links: [] })}`, 0x010f: `Prompt: ${JSON.stringify(baseGraph())}` });
  for (const [name, bytes] of [['JPEG', makeJpeg(exif)], ['WebP', makeWebp(exif)]] as const) {
    it(`reads both graphs from ${name} EXIF`, async () => {
      const meta = await extract(bytes);
      assert.equal(meta.detectedFormat, 'comfyui');
      assert.equal(meta.prompt, PROMPT);
      assert.equal(meta.steps, 20);
    });
  }
});

describe('AI labels', () => {
  it('names Krea and FLUX', () => {
    assert.equal(productName('Krea 3', 'Krea'), 'Krea');
    assert.equal(productName('FLUX.2 [pro]', undefined, 'Black Forest Labs'), 'FLUX (Black Forest Labs)');
  });
});
