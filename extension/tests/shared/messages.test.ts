import { describe, expect, it } from 'vitest';
import { COMMAND_CHOICES } from '../../src/shared/messages';

describe('keyboard command order', () => {
  it('restore, mask, generalize 순으로 노출한다', () => {
    expect(Object.keys(COMMAND_CHOICES)).toEqual(['01-restore-all', '02-mask-all', '03-generalize-all']);
    expect(Object.values(COMMAND_CHOICES)).toEqual(['keep', 'mask', 'generalize']);
  });
});
