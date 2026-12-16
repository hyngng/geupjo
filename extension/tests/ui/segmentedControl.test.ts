import { describe, expect, it } from 'vitest';
import { positionSelectionPill } from '../../src/ui/segmentedControl';

describe('positionSelectionPill', () => {
  it('수평·수직 오프셋을 함께 적용해 탭 배경을 선택 항목으로 이동한다', () => {
    const selected = { offsetWidth: 180, offsetHeight: 44, offsetLeft: 0, offsetTop: 48 };
    const pill = {
      offsetLeft: 0,
      offsetTop: 0,
      style: { width: '', height: '', transform: '' },
    };
    const group = { contains: (element: unknown) => element === selected };

    expect(positionSelectionPill(group as unknown as HTMLElement, pill as unknown as HTMLElement, selected as unknown as HTMLElement)).toBe(true);
    expect(pill.style).toEqual({ width: '180px', height: '44px', transform: 'translate(0px, 48px)' });
  });
});
