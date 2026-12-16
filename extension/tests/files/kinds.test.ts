import { describe, expect, it } from 'vitest';
import { extensionOf, isPdfBytes, kindFromFile } from '../../src/files/kinds';

describe('파일 종류 판별', () => {
  it('지원하는 텍스트 확장자를 찾는다', () => {
    for (const name of ['a.md', 'a.markdown', 'a.txt', 'a.csv', 'a.tsv', 'a.json', 'a.jsonl']) {
      expect(kindFromFile(name, '')).toBe('text');
    }
  });

  it('대문자 확장자와 경로가 섞인 이름도 처리한다', () => {
    expect(extensionOf('C:\\docs\\REPORT.MD')).toBe('md');
    expect(kindFromFile('C:\\docs\\REPORT.MD', '')).toBe('text');
  });

  it('PDF는 따로 표시한다', () => {
    expect(kindFromFile('a.pdf', '')).toBe('pdf');
    expect(kindFromFile('a.bin', 'application/pdf')).toBe('pdf');
    expect(kindFromFile('a.pdf', 'text/plain')).toBe('pdf');
  });

  it('MIME이 텍스트면 확장자가 없어도 검사한다', () => {
    expect(kindFromFile('memo', 'text/plain')).toBe('text');
    expect(kindFromFile('data', 'application/json')).toBe('text');
    expect(kindFromFile('notes', 'text/markdown')).toBe('text');
    expect(kindFromFile('memo', 'text/plain; charset=utf-8')).toBe('text');
  });

  it('이미지·문서 파일은 지원하지 않는다', () => {
    expect(kindFromFile('photo.png', 'image/png')).toBe('unsupported');
    expect(kindFromFile('report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('unsupported');
    expect(kindFromFile('notes', '')).toBe('unsupported');
  });

  it('PDF 시그니처를 확인한다', () => {
    expect(isPdfBytes(new TextEncoder().encode('%PDF-1.7'))).toBe(true);
    expect(isPdfBytes(new TextEncoder().encode('hello'))).toBe(false);
    expect(isPdfBytes(new Uint8Array([0x25, 0x50]))).toBe(false);
  });
});
