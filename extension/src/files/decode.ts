// 파일 바이트를 텍스트로 바꾼다. UTF-8을 먼저 시도하고, 한국어 Windows에서 흔한 CP949를 폴백으로 쓴다.
// 브라우저 API(chrome.*)는 쓰지 않는다. TextDecoder는 Node에서도 동작하므로 Vitest로 검증한다.

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'euc-kr';

export interface DecodedText {
  text: string;
  encoding: TextEncoding;
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];
const UTF16LE_BOM = [0xff, 0xfe];
const UTF16BE_BOM = [0xfe, 0xff];

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((value, index) => bytes[index] === value);
}

function bomEncoding(bytes: Uint8Array): TextEncoding | null {
  if (startsWith(bytes, UTF8_BOM)) return 'utf-8';
  if (startsWith(bytes, UTF16LE_BOM)) return 'utf-16le';
  if (startsWith(bytes, UTF16BE_BOM)) return 'utf-16be';
  return null;
}

/**
 * 텍스트로 보기 어려운 바이트인지 확인한다.
 * BOM이 있는 UTF-16은 NUL 바이트가 정상이므로 이 검사에서 제외한다.
 */
export function isProbablyBinary(bytes: Uint8Array): boolean {
  if (bytes.length === 0 || bomEncoding(bytes)) return false;

  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    // 탭(09), 줄바꿈(0A), 세로탭(0B), 폼피드(0C), 캐리지리턴(0D)은 텍스트로 허용한다.
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20) || byte === 0x7f) suspicious += 1;
  }
  return suspicious / sample.length > 0.05;
}

function decodeWith(bytes: Uint8Array, encoding: TextEncoding, fatal: boolean): string | null {
  try {
    return new TextDecoder(encoding, { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * 앞부분만 읽어 마지막 멀티바이트 글자가 잘렸을 수 있다.
 * 그때 CP949로 잘못 폴백하지 않도록 끝의 1~3바이트를 덜어 보고 UTF-8을 다시 시도한다.
 */
function decodeUtf8(bytes: Uint8Array, allowPartialTail: boolean): string | null {
  const direct = decodeWith(bytes, 'utf-8', true);
  if (direct !== null) return direct;
  if (!allowPartialTail) return null;

  for (let cut = 1; cut <= 3 && bytes.length > cut; cut += 1) {
    const trimmed = decodeWith(bytes.subarray(0, bytes.length - cut), 'utf-8', true);
    if (trimmed !== null) return trimmed;
  }
  return null;
}

/**
 * 텍스트가 아니면 null. 빈 파일은 빈 문자열로 돌려준다.
 * UTF-16 BOM이 없는 파일은 지원하지 않는다(바이너리로 판정).
 * partialTail은 파일을 상한에서 잘라 읽었을 때만 켠다. 마지막 글자가 잘린 UTF-8을
 * CP949로 잘못 읽지 않게 하기 위해서다.
 */
export function decodeText(
  bytes: Uint8Array,
  options: { partialTail?: boolean } = {},
): DecodedText | null {
  if (bytes.length === 0) return { text: '', encoding: 'utf-8' };

  const bom = bomEncoding(bytes);
  if (bom) {
    const text = decodeWith(bytes, bom, false);
    return text === null ? null : { text, encoding: bom };
  }

  if (isProbablyBinary(bytes)) return null;

  const utf8 = decodeUtf8(bytes, options.partialTail === true);
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8' };

  const eucKr = decodeWith(bytes, 'euc-kr', false);
  if (eucKr === null) return null;

  // 잘못된 바이트가 많으면 텍스트가 아니라 바이너리로 본다.
  const replacements = eucKr.match(/\uFFFD/g)?.length ?? 0;
  if (replacements > Math.max(4, eucKr.length * 0.01)) return null;

  return { text: eucKr, encoding: 'euc-kr' };
}
