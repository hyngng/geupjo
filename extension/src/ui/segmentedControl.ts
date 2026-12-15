/** Shared selection-pill geometry for settings controls and the in-page choice menu. */
export function positionSelectionPill(
  group: HTMLElement,
  pill: HTMLElement,
  selected: HTMLElement | null,
): boolean {
  if (!selected || !group.contains(selected)) return false;
  pill.style.width = `${selected.offsetWidth}px`;
  pill.style.transform = `translateX(${selected.offsetLeft - pill.offsetLeft}px)`;
  return true;
}
