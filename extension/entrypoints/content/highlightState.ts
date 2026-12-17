// 강조 사각형은 측정 당시 편집기 텍스트에만 유효하다. DOM 없이 판단 규칙을 검증한다.

export function highlightIsCurrent(connected: boolean, measuredText: string, currentText: string): boolean {
  return connected && measuredText === currentText;
}
