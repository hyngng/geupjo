import { parentAcrossShadow } from './editor';

export interface Bounds { left: number; top: number; right: number; bottom: number }

export interface ClipRegion {
  bounds: Bounds;
  clipX: boolean;
  clipY: boolean;
}

/** Intersect an editor's border box with the viewport and each ancestor's clipping axes. */
export function intersectVisibleBounds(editor: Bounds, viewport: Bounds, clips: ClipRegion[]): Bounds {
  const visible = {
    left: Math.max(editor.left, viewport.left),
    top: Math.max(editor.top, viewport.top),
    right: Math.min(editor.right, viewport.right),
    bottom: Math.min(editor.bottom, viewport.bottom),
  };
  for (const clip of clips) {
    if (clip.clipX) {
      visible.left = Math.max(visible.left, clip.bounds.left);
      visible.right = Math.min(visible.right, clip.bounds.right);
    }
    if (clip.clipY) {
      visible.top = Math.max(visible.top, clip.bounds.top);
      visible.bottom = Math.min(visible.bottom, clip.bounds.bottom);
    }
  }
  return visible;
}

/** Measure the visible viewport of an editor, including scroll and overflow-clipping ancestors. */
export function getVisibleEditorBounds(input: HTMLElement, editor: DOMRect): Bounds {
  const clips: ClipRegion[] = [];
  for (let ancestor = parentAcrossShadow(input); ancestor; ancestor = parentAcrossShadow(ancestor)) {
    const style = getComputedStyle(ancestor);
    const clipX = !['visible', 'unset', 'initial'].includes(style.overflowX);
    const clipY = !['visible', 'unset', 'initial'].includes(style.overflowY);
    if (!clipX && !clipY) continue;
    const rect = ancestor.getBoundingClientRect();
    const scaleX = ancestor.offsetWidth ? rect.width / ancestor.offsetWidth : 1;
    const scaleY = ancestor.offsetHeight ? rect.height / ancestor.offsetHeight : 1;
    const left = rect.left + ancestor.clientLeft * scaleX;
    const top = rect.top + ancestor.clientTop * scaleY;
    clips.push({
      bounds: {
        left, top,
        right: left + ancestor.clientWidth * scaleX,
        bottom: top + ancestor.clientHeight * scaleY,
      },
      clipX,
      clipY,
    });
  }
  return intersectVisibleBounds(
    { left: editor.left, top: editor.top, right: editor.right, bottom: editor.bottom },
    { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
    clips,
  );
}
