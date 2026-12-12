// 지원 사이트의 파일 선택·드롭·붙여넣기를 감시한다.
// - 파일은 로컬에서만 읽고, 사이트 업로드 흐름은 건드리지 않는다(preventDefault 금지).
// - 결과는 내부 이벤트와 개발 콘솔에만 남긴다. 아직 경고 UI는 없다.
// - NER은 이번 단계에서 쓰지 않는다.

import { decodeText } from '../../src/files/decode';
import { emitFileScanResult } from '../../src/files/events';
import { isPdfBytes, kindFromFile } from '../../src/files/kinds';
import { MAX_READ_BYTES } from '../../src/files/limits';
import { emptyCounts, scanText } from '../../src/files/scan';
import type { FileKind, FileScanResult, FileSkipReason } from '../../src/files/types';
import { isDomainAllowlisted } from '../../src/shared/domain';
import type { Settings } from '../../src/shared/types';

export interface FileWatcherOptions {
  getSettings: () => Settings;
  getExceptions: () => Promise<string[]>;
}

const DEV = import.meta.env.COMMAND === 'serve';

export function installFileWatcher(options: FileWatcherOptions): void {
  // change와 input이 같은 File 객체로 연달아 올 수 있어 약한 참조로 한 번만 검사한다.
  const seen = new WeakSet<File>();
  let queue: Promise<void> = Promise.resolve();

  const enqueue = (files: readonly File[]) => {
    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);
      queue = queue.then(() => scanFile(file, options)).catch(() => {});
    }
  };

  const onInput = (event: Event) => {
    const input = fileInputFrom(event);
    if (input) enqueue(Array.from(input.files ?? []));
  };
  const onDrop = (event: DragEvent) => {
    enqueue(filesFromTransfer(event.dataTransfer));
  };
  const onPaste = (event: ClipboardEvent) => {
    enqueue(filesFromTransfer(event.clipboardData));
  };

  window.addEventListener('change', onInput, true);
  window.addEventListener('input', onInput, true);
  window.addEventListener('drop', onDrop, true);
  window.addEventListener('paste', onPaste, true);
}

function fileInputFrom(event: Event): HTMLInputElement | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  for (const node of [event.target, ...path]) {
    if (node instanceof HTMLInputElement && node.type === 'file') return node;
  }
  return null;
}

function filesFromTransfer(transfer: DataTransfer | null): File[] {
  if (!transfer) return [];
  const files: File[] = [];
  const keys = new Set<string>();
  const add = (file: File) => {
    // 같은 이벤트 안에서 files와 items가 같은 파일을 두 번 줄 수 있다.
    const key = `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
    if (keys.has(key)) return;
    keys.add(key);
    files.push(file);
  };

  for (const file of Array.from(transfer.files)) add(file);
  for (const item of Array.from(transfer.items)) {
    if (item.kind !== 'file') continue;
    const file = item.getAsFile();
    if (file) add(file);
  }
  return files;
}

async function scanFile(file: File, options: FileWatcherOptions): Promise<void> {
  const started = performance.now();
  const settings = options.getSettings();
  if (!settings.enabled) return;
  if (isDomainAllowlisted(location.hostname, settings.domainAllowlist)) return;

  const kind = kindFromFile(file.name, file.type);
  if (kind === 'pdf') {
    publish(skipped(file, 'pdf', 'pdf-pending', started));
    return;
  }
  if (kind === 'unsupported') {
    publish(skipped(file, kind, 'unsupported-type', started));
    return;
  }
  if (file.size === 0) {
    publish(skipped(file, kind, 'empty', started));
    return;
  }

  let bytes: Uint8Array;
  const sliced = file.size > MAX_READ_BYTES;
  try {
    // 2MB를 넘으면 앞부분만 검사한다. 남은 부분은 truncated로 표시한다.
    const source = sliced ? file.slice(0, MAX_READ_BYTES) : file;
    bytes = new Uint8Array(await source.arrayBuffer());
  } catch {
    publish(skipped(file, kind, 'read-failed', started, 'error'));
    return;
  }

  // 확장자와 실제 내용이 다를 수 있다.
  if (isPdfBytes(bytes)) {
    publish(skipped(file, 'pdf', 'pdf-pending', started));
    return;
  }

  const decoded = decodeText(bytes, { partialTail: sliced });
  if (!decoded) {
    publish(skipped(file, kind, 'binary', started));
    return;
  }
  if (!decoded.text.trim()) {
    publish(skipped(file, kind, 'empty', started));
    return;
  }

  let exceptions: string[] = [];
  try {
    exceptions = await options.getExceptions();
  } catch {
    // 설정을 못 읽으면 예외 없이 검사한다. 파일 검사 자체를 막지 않는다.
  }

  try {
    const result = scanText(decoded.text, {
      enabledTypes: settings.enabledTypes,
      exceptions,
      alertLevel: settings.alertLevel,
      blocklisted: settings.domainBlocklist.includes(location.hostname),
    });
    publish({
      id: crypto.randomUUID(),
      fileName: file.name,
      kind,
      status: 'scanned',
      bytes: file.size,
      textLength: result.textLength,
      truncated: file.size > MAX_READ_BYTES || result.truncated,
      nerApplied: false,
      elapsedMs: performance.now() - started,
      detections: result.detections,
      counts: result.counts,
    });
  } catch {
    publish(skipped(file, kind, 'scan-failed', started, 'error'));
  }
}

function skipped(
  file: File,
  kind: FileKind,
  reason: FileSkipReason,
  started: number,
  status: FileScanResult['status'] = 'skipped',
): FileScanResult {
  return {
    id: crypto.randomUUID(),
    fileName: file.name,
    kind,
    status,
    reason,
    bytes: file.size,
    textLength: 0,
    truncated: false,
    nerApplied: false,
    elapsedMs: performance.now() - started,
    detections: [],
    counts: emptyCounts(),
  };
}

function publish(result: FileScanResult): void {
  emitFileScanResult(result);

  if (!DEV) return;
  if (result.status === 'scanned') {
    const detail = Object.entries(result.counts.visibleByType)
      .map(([type, count]) => `${type} ${count}`)
      .join(', ');
    console.info(
      `[p-silmu] 파일 검사: ${result.counts.visible}건${detail ? ` (${detail})` : ''} · ${Math.round(result.elapsedMs)}ms`,
    );
    return;
  }
  // 파일명·매칭된 텍스트는 로그에 남기지 않는다.
  if (result.status === 'error' || result.reason === 'pdf-pending') {
    console.info(`[p-silmu] 파일 검사 건너뜀: ${result.reason ?? 'unknown'}`);
  } else {
    console.debug(`[p-silmu] 파일 검사 건너뜀: ${result.reason ?? 'unknown'}`);
  }
}
