import { describe, expect, it } from 'vitest';
import { parseCssColor, resolveCoverColor } from '../../entrypoints/content/inkColor';

describe('잉크 덮개 배경색 계산', () => {
  it('편집기의 불투명한 배경색을 그대로 쓴다', () => {
    expect(resolveCoverColor([
      { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'none' },
      { backgroundColor: 'rgb(0, 0, 0)', backgroundImage: 'none' },
    ])).toBe('rgb(255, 255, 255)');
  });

  it('투명한 배경은 건너뛰고 조상의 불투명한 배경을 쓴다', () => {
    expect(resolveCoverColor([
      { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none' },
      { backgroundColor: 'rgb(245, 246, 248)', backgroundImage: 'none' },
    ])).toBe('rgb(245, 246, 248)');
  });

  it('반투명 배경은 아래 불투명 배경과 합성한다', () => {
    expect(resolveCoverColor([
      { backgroundColor: 'rgba(0, 0, 0, 0.5)', backgroundImage: 'none' },
      { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'none' },
    ])).toBe('rgb(128, 128, 128)');
  });

  it('그라데이션이나 배경 이미지가 있으면 null을 반환한다', () => {
    expect(resolveCoverColor([
      { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'linear-gradient(white, black)' },
    ])).toBeNull();
    expect(resolveCoverColor([
      { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none' },
      { backgroundColor: 'rgb(255, 255, 255)', backgroundImage: 'url(bg.png)' },
    ])).toBeNull();
  });

  it('불투명한 바탕색이 없거나 해석할 수 없는 색이면 null을 반환한다', () => {
    expect(resolveCoverColor([
      { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none' },
    ])).toBeNull();
    expect(resolveCoverColor([
      { backgroundColor: 'oklch(0.5 0.1 120)', backgroundImage: 'none' },
    ])).toBeNull();
  });

  it('다양한 CSS 색 표기를 해석한다', () => {
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseCssColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseCssColor('color(srgb 1 0.5 0 / 0.25)')).toEqual({ r: 255, g: 127.5, b: 0, a: 0.25 });
  });
});
