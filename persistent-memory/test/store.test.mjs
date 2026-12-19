import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MemoryStoreError, createMemoryStore } from '../store.js';

test('persistent-memory saves, deduplicates, pins, recalls with scoring, and persists to disk', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-mem-'));
  const filePath = path.join(tmpDir, 'memory.json');
  try {
    const store = createMemoryStore({ filePath, now: () => '2026-12-19T12:00:00.000Z' });
    await store.updateSoul({
      identity: 'Pragmatic AI copilot for DSH.',
      voice: 'Direct and zero fluff.',
      values: ['honesty', 'speed'],
      boundaries: ['Never leak secrets'],
    });
    await store.updatePersona({ name: 'GrokDSH', tone: 'direct', language: 'pt-BR', instructions: 'Always be concise.' });

    const first = await store.remember({
      content: 'Prefers TypeScript and zero-dep Node plugins',
      category: 'preference',
      tags: ['dev', 'node'],
      importance: 4,
      pinned: true,
    });
    assert.equal(first.updated, false);

    // Deduplicate same category + content
    const dup = await store.remember({
      content: 'Prefers TypeScript and zero-dep Node plugins',
      category: 'preference',
      tags: ['dev', 'node', 'plugins'],
      importance: 5,
      pinned: true,
    });
    assert.equal(dup.updated, true);
    assert.equal(dup.memory.id, first.memory.id);

    await store.remember({
      content: 'Expired note',
      category: 'context',
      expiresAt: '2026-12-18T00:00:00.000Z',
    });

    await store.addSummary({
      title: 'MCP 2026 setup',
      summary: 'Implemented stateless MCP client and A2UI renderer.',
      tags: ['mcp', 'a2ui'],
    });

    // Reload from disk in a brand-new instance to verify persistence.
    const reloaded = createMemoryStore({ filePath, now: () => '2026-12-19T12:00:00.000Z' });
    const persona = await reloaded.getPersona();
    assert.equal(persona.name, 'GrokDSH');

    const soulMd = await reloaded.renderSoulMarkdown();
    assert.ok(soulMd.includes('# SOUL'));
    assert.ok(soulMd.includes('Pragmatic AI copilot for DSH.'));
    assert.ok(soulMd.includes('Never leak secrets'));

    const recalled = await reloaded.recall({ query: 'node plugins', touch: true });
    assert.equal(recalled.length, 1);
    assert.equal(recalled[0].recallCount, 1);

    const promptCtx = await reloaded.buildPromptContext({ query: 'node' });
    assert.ok(promptCtx.includes('# SOUL'));
    assert.ok(promptCtx.includes('GrokDSH'));
    assert.ok(promptCtx.includes('[PIN] [preference]'));
    assert.ok(promptCtx.includes('MCP 2026 setup'));

    const a2ui = await reloaded.toA2UISurface();
    assert.equal(a2ui[0].createSurface.surfaceId, 'bot-memory-card');

    const forgot = await reloaded.forget({ id: first.memory.id });
    assert.equal(forgot.removed, 1);
    assert.equal((await reloaded.recall({})).length, 0);

    await assert.rejects(() => reloaded.remember({ content: '', category: 'fact' }), MemoryStoreError);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
