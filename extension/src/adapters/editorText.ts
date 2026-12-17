/** 읽기 전용 편집기 텍스트 스냅샷. 쓰기·UI 모듈이 같은 기준을 쓴다. */
export function readEditorText(element: HTMLElement): string {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value;
  return element.innerText ?? element.textContent ?? '';
}
