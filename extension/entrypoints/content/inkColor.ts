// 잉크 스윕 덮개가 페이지 배경과 같아지도록 편집기 뒤의 실제 배경색을 계산한다.
// DOM 없이 동작해 계산 규칙을 Vitest로 검증한다.

export interface BackgroundLayer {
  backgroundColor: string;
  backgroundImage: string;
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseChannel(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number.parseFloat(trimmed);
  if (!Number.isFinite(number)) return null;
  if (trimmed.endsWith('%')) return clamp((number / 100) * 255, 0, 255);
  return clamp(number, 0, 255);
}

function parseAlpha(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number.parseFloat(trimmed);
  if (!Number.isFinite(number)) return null;
  if (trimmed.endsWith('%')) return clamp(number / 100, 0, 1);
  return clamp(number, 0, 1);
}

function parseHex(hex: string): Rgba | null {
  if (!/^[0-9a-f]+$/i.test(hex)) return null;
  const expand = (part: string) => part.length === 1 ? part + part : part;
  if (hex.length === 3 || hex.length === 4) {
    const [r, g, b, a = 'ff'] = [...hex].map(expand);
    return { r: Number.parseInt(r!, 16), g: Number.parseInt(g!, 16), b: Number.parseInt(b!, 16), a: Number.parseInt(a, 16) / 255 };
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  return null;
}

export function parseCssColor(value: string): Rgba | null {
  const color = value.trim().toLowerCase();
  if (!color) return null;
  if (color === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (color.startsWith('#')) return parseHex(color.slice(1));

  const rgb = /^rgba?\(\s*([^)]+)\)$/.exec(color);
  if (rgb) {
    const inner = rgb[1]!;
    if (inner.includes(',')) {
      const parts = inner.split(',').map((part) => part.trim());
      if (parts.length !== 3 && parts.length !== 4) return null;
      const [r, g, b] = parts.slice(0, 3).map(parseChannel);
      const a = parts.length === 4 ? parseAlpha(parts[3]!) : 1;
      if (r == null || g == null || b == null || a == null) return null;
      return { r, g, b, a };
    }
    const [channels, alpha] = inner.split('/').map((part) => part.trim());
    const parts = channels!.split(/\s+/);
    if (parts.length !== 3) return null;
    const [r, g, b] = parts.map(parseChannel);
    const a = alpha === undefined ? 1 : parseAlpha(alpha);
    if (r == null || g == null || b == null || a == null) return null;
    return { r, g, b, a };
  }

  const srgb = /^color\(\s*srgb\s+([^)]+)\)$/.exec(color);
  if (srgb) {
    const [channels, alpha] = srgb[1]!.split('/').map((part) => part.trim());
    const parts = channels!.split(/\s+/);
    if (parts.length !== 3) return null;
    const values = parts.map((part) => {
      const number = Number.parseFloat(part);
      if (!Number.isFinite(number)) return null;
      return part.endsWith('%') ? clamp(number / 100, 0, 1) : clamp(number, 0, 1);
    });
    if (values.some((part) => part == null)) return null;
    const a = alpha === undefined ? 1 : parseAlpha(alpha);
    if (a == null) return null;
    const [r, g, b] = values as number[];
    return { r: r! * 255, g: g! * 255, b: b! * 255, a };
  }

  return null;
}

/**
 * 편집기에서 위로 올라가며 수집한 배경 레이어(가까운 순)를 합성해 불투명한 최종 색을 구한다.
 * 그라데이션·이미지가 뒤에 있거나, 불투명한 바탕색을 찾지 못하면 null을 반환해 테마 기본색을 쓰게 한다.
 */
export function resolveCoverColor(layers: BackgroundLayer[]): string | null {
  const parsed: Rgba[] = [];
  for (const layer of layers) {
    if (layer.backgroundImage && layer.backgroundImage !== 'none') return null;
    const color = parseCssColor(layer.backgroundColor);
    if (!color) return null;
    if (color.a <= 0) continue;
    parsed.push(color);
    if (color.a >= 1) break;
  }
  if (!parsed.length) return null;
  const base = parsed[parsed.length - 1]!;
  if (base.a < 1) return null;

  let result = { ...base };
  for (let index = parsed.length - 2; index >= 0; index--) {
    const top = parsed[index]!;
    const inverse = 1 - top.a;
    result = {
      r: top.r * top.a + result.r * inverse,
      g: top.g * top.a + result.g * inverse,
      b: top.b * top.a + result.b * inverse,
      a: 1,
    };
  }
  const channel = (value: number) => Math.round(clamp(value, 0, 255));
  return `rgb(${channel(result.r)}, ${channel(result.g)}, ${channel(result.b)})`;
}
