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

import { addPhrase, clearStats, getExceptions, getSettings, getStats, removePhrase, saveSettings, saveStats } from '../../src/shared/storage';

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

  it('statistics stay off until the user chooses a period', async () => {
    const settings = await getSettings();
    expect(settings.statsPeriod).toBe('off');
  });

  it('legacy statistics switch stays enabled only when it was on', async () => {
    memory.set('settings', { statsEnabled: true });
    expect((await getSettings()).statsPeriod).toBe('7');
    memory.set('settings', { statsEnabled: false });
    expect((await getSettings()).statsPeriod).toBe('off');
  });

  it('clearing protection stats removes stored counts without touching settings', async () => {
    await saveSettings({ statsPeriod: '30' });
    await saveStats({ schemaVersion: 1, days: { '2026-01-01': { 'chat.example': { phone: { mask: 1 } } } } });

    await clearStats();

    expect(memory.has('stats')).toBe(false);
    expect(await getStats()).toEqual({ schemaVersion: 1, days: {} });
    expect((await getSettings()).statsPeriod).toBe('30');
  });

  it('phrase allowlist APIs read and return one flat list', async () => {
    expect(await getExceptions()).toEqual([]);
    expect(await addPhrase('  Example   phrase ')).toEqual(['example phrase']);
    expect(await addPhrase('example phrase')).toEqual(['example phrase']);
    expect(await removePhrase('example phrase')).toEqual([]);
  });
});
