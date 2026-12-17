export interface TextRange {
  start: number;
  end: number;
}

export interface MeasuredTextRange {
  index: number;
  rects: DOMRect[];
}

/**
 * 텍스트 컨트롤과 같은 글꼴·여백·줄바꿈으로 오프스크린 미러를 만들어
 * 요청한 구간의 클라이언트 사각형을 돌려준다. 결과의 index는 ranges의 원래 위치다.
 * 범위는 텍스트 길이로 자르고, 겹치거나 뒤로 가는 범위는 건너뛴다.
 */
export function measureTextControlRects(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string,
  ranges: readonly TextRange[],
): MeasuredTextRange[] {
  if (!ranges.length) return [];
  const rect = input.getBoundingClientRect();
  const style = getComputedStyle(input);
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden',
    left: `${rect.left - input.scrollLeft}px`, top: `${rect.top - input.scrollTop}px`,
    width: `${input.offsetWidth}px`, height: 'auto', boxSizing: 'border-box',
    padding: style.padding, border: style.border,
    font: style.font, letterSpacing: style.letterSpacing, lineHeight: style.lineHeight,
    color: style.color, textAlign: style.textAlign, textIndent: style.textIndent,
    whiteSpace: input instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
    overflowWrap: 'break-word', wordBreak: style.wordBreak,
    direction: style.direction, tabSize: style.tabSize, overflow: 'hidden',
  });

  const ordered = ranges
    .map((range, index) => ({
      index,
      start: Math.max(0, Math.min(range.start, text.length)),
      end: Math.max(0, Math.min(range.end, text.length)),
    }))
    .filter((range) => range.end >= range.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const markers: { index: number; marker: HTMLElement }[] = [];
  let cursor = 0;
  for (const range of ordered) {
    if (range.start < cursor) continue;
    mirror.append(document.createTextNode(text.slice(cursor, range.start)));
    const marker = document.createElement('span');
    marker.textContent = text.slice(range.start, range.end) || '\u200b';
    mirror.append(marker);
    markers.push({ index: range.index, marker });
    cursor = range.end;
  }
  if (!markers.length) return [];
  mirror.append(document.createTextNode(text.slice(cursor)));
  document.documentElement.appendChild(mirror);
  const measured = markers.map(({ index, marker }) => ({ index, rects: [...marker.getClientRects()] }));
  mirror.remove();
  return measured;
}
