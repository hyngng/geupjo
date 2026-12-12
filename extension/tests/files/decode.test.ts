import { describe, expect, it } from 'vitest';
import { decodeText, isProbablyBinary } from '../../src/files/decode';

const bytes = (...values: number[]) => new Uint8Array(values);
const utf8 = (text: string) => new TextEncoder().encode(text);

describe('파일 텍스트 디코딩', () => {
  it('UTF-8 한국어를 읽는다', () => {
    const decoded = decodeText(utf8('연락처 010-1234-5678'));
    expect(decoded).toEqual({ text: '연락처 010-1234-5678', encoding: 'utf-8' });
  });

  it('UTF-8 BOM을 제거한다', () => {
    const decoded = decodeText(bytes(0xef, 0xbb, 0xbf, ...utf8('가')));
    expect(decoded?.encoding).toBe('utf-8');
    expect(decoded?.text).toBe('가');
  });

  it('UTF-16LE/BE BOM을 읽는다', () => {
    expect(decodeText(bytes(0xff, 0xfe, 0x00, 0xac))).toEqual({ text: '가', encoding: 'utf-16le' });
    expect(decodeText(bytes(0xfe, 0xff, 0xac, 0x00))).toEqual({ text: '가', encoding: 'utf-16be' });
  });

  it('읽기 상한에서 UTF-8 글자가 잘려도 CP949로 오인하지 않는다', () => {
    const full = utf8('가나');
    const cut = full.subarray(0, full.length - 1);
    expect(decodeText(cut, { partialTail: true })).toEqual({ text: '가', encoding: 'utf-8' });
  });

  it('상한에서 자르지 않은 파일은 잘린 UTF-8 꼬리를 허용하지 않는다', () => {
    const full = utf8('가나');
    const cut = full.subarray(0, full.length - 1);
    expect(decodeText(cut)?.encoding).not.toBe('utf-8');
  });

  it('UTF-8이 아니면 CP949로 폴백한다', () => {
    expect(decodeText(bytes(0xb0, 0xa1))).toEqual({ text: '가', encoding: 'euc-kr' });
  });

  it('NUL·제어문자가 많은 바이너리는 null', () => {
    expect(decodeText(bytes(0x00, 0x01, 0x02, 0x03))).toBeNull();
    expect(decodeText(bytes(0x01, 0x02, 0x03, 0x04, 0x05))).toBeNull();
    expect(isProbablyBinary(bytes(0x01, 0x02))).toBe(true);
  });

  it('BOM이 있는 UTF-16은 NUL이 있어도 텍스트로 본다', () => {
    expect(isProbablyBinary(bytes(0xff, 0xfe, 0x00, 0xac))).toBe(false);
  });

  it('빈 파일은 빈 텍스트로 돌려준다', () => {
    expect(decodeText(new Uint8Array())).toEqual({ text: '', encoding: 'utf-8' });
  });

  it('줄바꿈과 탭은 바이너리로 보지 않는다', () => {
    expect(decodeText(utf8('a\tb\r\nc'))).toEqual({ text: 'a\tb\r\nc', encoding: 'utf-8' });
  });
});
