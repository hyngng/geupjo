export type PillControlOption<T extends string> = { value: T; label: string };

/** Shared DOM control used by both the settings page and the in-page badge menu. */
export function createPillControl<T extends string>(
  options: readonly PillControlOption<T>[],
  selectedValue: T | 'mixed',
  ariaLabel: string,
  onSelect: (value: T) => void,
  className = 'segmented-control',
): HTMLDivElement {
  const group = document.createElement('div');
  group.className = className;
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', ariaLabel);

  const pill = document.createElement('span');
  pill.className = 'segmented-control-pill';
  pill.setAttribute('aria-hidden', 'true');
  group.appendChild(pill);

  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'segmented-control-option';
    button.dataset.choice = option.value;
    button.setAttribute('aria-pressed', String(option.value === selectedValue));
    if (option.value === selectedValue) button.classList.add('is-selected');
    button.textContent = option.label;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      setPillControlValue(group, option.value);
      onSelect(option.value);
    });
    group.appendChild(button);
  }

  // Avoid an initial slide from the origin; later changes use the shared motion.
  pill.style.transition = 'none';
  syncPillControl(group, selectedValue);
  requestAnimationFrame(() => pill.style.removeProperty('transition'));
  return group;
}

export function setPillControlValue(group: HTMLElement, value: string | 'mixed') {
  group.querySelectorAll<HTMLButtonElement>('.segmented-control-option').forEach((button) => {
    const selected = button.dataset.choice === value;
    button.setAttribute('aria-pressed', String(selected));
    button.classList.toggle('is-selected', selected);
  });
  syncPillControl(group, value);
}

export function syncPillControl(group: HTMLElement, value?: string | 'mixed') {
  const pill = group.querySelector<HTMLElement>('.segmented-control-pill');
  const selected = value === undefined
    ? group.querySelector<HTMLElement>('.segmented-control-option[aria-pressed="true"]')
    : [...group.querySelectorAll<HTMLElement>('.segmented-control-option')]
      .find((button) => button.dataset.choice === value) ?? null;
  if (pill) pill.style.opacity = positionSelectionPill(group, pill, selected) ? '1' : '0';
}

/** Shared selection-pill geometry for settings controls and the in-page choice menu. */
export function positionSelectionPill(
  group: HTMLElement,
  pill: HTMLElement,
  selected: HTMLElement | null,
): boolean {
  if (!selected || !group.contains(selected)) return false;
  pill.style.width = `${selected.offsetWidth}px`;
  pill.style.height = `${selected.offsetHeight}px`;
  pill.style.transform = `translate(${selected.offsetLeft - pill.offsetLeft}px, ${selected.offsetTop - pill.offsetTop}px)`;
  return true;
}
