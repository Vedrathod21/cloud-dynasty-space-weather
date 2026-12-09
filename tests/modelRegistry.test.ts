import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_REGISTRY, listModels, recommendModel, estimateMemoryGb } from '../server/modelRegistry.js';

test('registry: ids unique, unverified names excluded by default', () => {
  const ids = MODEL_REGISTRY.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(listModels().every((m) => m.verification !== 'UNVERIFIED_NAME'));
  assert.ok(listModels({ includeUnverified: true }).length > listModels().length);
});

test('registry: no fabricated benchmark fields', () => {
  for (const m of MODEL_REGISTRY) {
    assert.ok(!('tokensPerSecond' in m) && !('accuracy' in m));
  }
});

test('recommend: CPU-only 8 GB host never gets a large/medium model', () => {
  const m = recommendModel('explain', { hasGpu: false, memoryGb: 8 });
  assert.ok(m);
  assert.ok(m!.tier === 'small' || m!.tier === 'edge');
  assert.ok((estimateMemoryGb(m!.paramsB) ?? 0) <= 8);
});

test('recommend: GPU with 64 GB gets a larger tier than CPU-only', () => {
  const big = recommendModel('explain', { hasGpu: true, memoryGb: 64 })!;
  const small = recommendModel('explain', { hasGpu: false, memoryGb: 64 })!;
  assert.ok((big.paramsB ?? 0) > (small.paramsB ?? 0));
});

test('recommend: tiny host returns null instead of an unfit model', () => {
  assert.equal(recommendModel('explain', { hasGpu: false, memoryGb: 2 }), null);
});

test('registry: every entry declares tag evidence; Gemma 4 is no longer flagged unverified, Qwen3.8 still is', () => {
  assert.ok(MODEL_REGISTRY.every((m) => m.tagEvidence === 'OLLAMA_LIBRARY_SEEN' || m.tagEvidence === 'NOT_CONFIRMED'));
  assert.equal(MODEL_REGISTRY.find((m) => m.id === 'gemma-4')!.verification, 'LISTED_BY_OPERATOR');
  assert.equal(MODEL_REGISTRY.find((m) => m.id === 'qwen3.8-27b')!.verification, 'UNVERIFIED_NAME');
});

test('registry: rationales make no unmeasured quality claims', () => {
  for (const m of MODEL_REGISTRY.filter((x) => x.task === 'explain' && x.verification === 'LISTED_BY_OPERATOR' && x.id !== 'gemma-4')) {
    assert.match(m.rationale, /NOT measured/);
  }
});
