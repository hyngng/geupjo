// 파일 이름·MIME으로 처리 방식을 고른다. 실제 내용 확인은 읽은 뒤 decode 단계에서 한다.

import type { FileKind } from './types';

/** 첫 PR에서 지원하는 텍스트 파일 확장자. 여기에 없으면 조용히 건너뛴다. */
export const TEXT_FILE_EXTENSIONS = [
  'md', 'markdown', 'txt', 'text', 'csv', 'tsv', 'json', 'jsonl',
] as const;

const TEXT_EXTENSIONS = new Set<string>(TEXT_FILE_EXTENSIONS);

/** 경로가 섞인 이름에서도 확장자만 뽑는다. `.env`처럼 점으로 시작하는 이름은 확장자 없음으로 본다. */
export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function kindFromFile(name: string, mime: string): FileKind {
  const ext = extensionOf(name);
  // File.type에는 보통 파라미터가 없지만, 직접 만든 Blob/File은 `text/plain;charset=utf-8`일 수 있다.
  const type = mime.split(';')[0]?.trim().toLowerCase() ?? '';

  if (ext === 'pdf' || type === 'application/pdf') return 'pdf';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  if (type.startsWith('text/')) return 'text';
  if (type === 'application/json' || type === 'application/x-ndjson' || type === 'application/csv') {
    return 'text';
  }
  return 'unsupported';
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/** 확장자를 믿을 수 없을 때를 대비해 PDF 시그니처를 확인한다. */
export function isPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_MAGIC.length) return false;
  return PDF_MAGIC.every((value, index) => bytes[index] === value);
}
