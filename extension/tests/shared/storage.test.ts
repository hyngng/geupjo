import { beforeEach, describe, expect, it, vi } from 'vitest';

const memory = vi.hoisted(() => new Map<string, unknown>());

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: memory.get(key) })),
        set: vi.fn(async (values: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(values)) memory.set(key, value);
        }),
        remove: vi.fn(async (key: string) => { memory.delete(key); }),
      },
    },
  },
}));

import { addPhrase, getExceptions, getSettings, removePhrase, saveSettings } from '../../src/shared/storage';

describe('storage settings and phrase allowlist', () => {
  beforeEach(() => {
    memory.clear();
    vi.clearAllMocks();
  });

  it('legacy derived settings are normalized without returning duplicate or retired fields', async () => {
    memory.set('settings', {
      statsEnabled: false,
      strictMode: true,
      typeActions: { phone: 'generalize' },
      domainBlocklist: ['legacy.example'],
    });

    const settings = await getSettings();

    expect(settings.statsPeriod).toBe('off');
    expect(settings).not.toHaveProperty('statsEnabled');
    expect(settings).not.toHaveProperty('strictMode');
    expect(settings).not.toHaveProperty('typeActions');
    expect(settings).not.toHaveProperty('domainBlocklist');
  });

  it('period is the single persisted source for enabling statistics', async () => {
    const settings = await saveSettings({ statsPeriod: 'off' });
    expect(settings.statsPeriod).toBe('off');
    expect(memory.get('settings')).not.toHaveProperty('statsEnabled');
  });

  it('phrase allowlist APIs read and return one flat list', async () => {
    expect(await getExceptions()).toEqual([]);
    expect(await addPhrase('  Example   phrase ')).toEqual(['example phrase']);
    expect(await addPhrase('example phrase')).toEqual(['example phrase']);
    expect(await removePhrase('example phrase')).toEqual([]);
  });
});
