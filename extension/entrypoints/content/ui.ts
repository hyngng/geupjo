// 설계 문서 5-6 UI 레이어 (최소 구현)
// - 입력창 모서리 배지: "개인정보 N개"
// - 전송 확인 팝업: 항목별 [마스킹 / 일반화 / 그대로]
// Shadow DOM(closed) 안에 그려 사이트 CSS·스크립트와 분리한다.
// TODO(UI 담당): React + Tailwind 로 교체 (WXT createShadowRootUi 사용), 키보드 조작·접근성 보강

import type { Detection } from '../../src/shared/types';
import type { Choice } from '../../src/engine/transform';

import { PII_LABEL } from '../../src/shared/labels';

const LABEL: Record<string, string> = PII_LABEL;

let host: HTMLDivElement | null = null;
let root: ShadowRoot | null = null;

function getRoot(): ShadowRoot {
  if (root) return root;
  host = document.createElement('div');
  host.style.all = 'initial';
  document.documentElement.appendChild(host);
  root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    .badge { position: fixed; z-index: 2147483646; font: 12px sans-serif; background: #d93025; color: #fff;
             border-radius: 10px; padding: 2px 8px; pointer-events: none; white-space: nowrap; }
    .overlay { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.35);
               display: flex; align-items: center; justify-content: center; font: 14px sans-serif; }
    .dialog { background: #fff; color: #111; border-radius: 12px; padding: 20px; width: 460px; max-height: 80vh; overflow: auto; }
    .row { border-top: 1px solid #eee; padding: 10px 0; }
    .meta { color: #666; font-size: 12px; margin: 4px 0 6px; }
    .note { color: #b06000; font-size: 12px; margin-bottom: 8px; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #ccc; background: #fff; cursor: pointer; }
    .notice { position: fixed; z-index: 2147483647; left: 50%; bottom: 24px; transform: translateX(-50%);
              background: #202124; color: #fff; font: 14px sans-serif; padding: 10px 16px; border-radius: 8px; }
    button.primary { background: #1a73e8; color: #fff; border-color: #1a73e8; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .count { color: #5f6368; font-weight: normal; margin-left: 4px; }
    .item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0 0; }
    .item select { font-size: 12px; }
    .times { color: #5f6368; font-size: 12px; }
    .change { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
    .orig, .result { font: 14px ui-monospace, Consolas, monospace; padding: 2px 8px; border-radius: 6px;
                     max-width: 100%; overflow-wrap: anywhere; }
    .orig { background: #fde8e6; color: #a50e0e; }
    .result { background: #e6f4ea; color: #0d652d; }
    .result.keep { background: #f1f3f4; color: #5f6368; }
    .arrow { color: #5f6368; }
  `;
  root.appendChild(style);
  return root;
}

let badge: HTMLDivElement | null = null;
let badgeInput: HTMLElement | null = null;
let badgeWatching = false;

/**
 * 배지를 붙일 기준 상자. 입력란(contenteditable)은 테두리 상자보다 작아서,
 * 그 위에 두면 상자 안쪽 글자·버튼을 가린다. 사이트의 입력 상자(form 등) 바깥 위에 둔다.
 */
function badgeAnchor(input: HTMLElement): HTMLElement {
  return input.closest<HTMLElement>('form, fieldset') ?? input;
}

const BADGE_GAP = 6; // 입력 상자 윗변과 배지 사이 간격(px)

function placeBadge() {
  if (!badge || !badgeInput || badge.style.display === 'none') return;
  const rect = badgeAnchor(badgeInput).getBoundingClientRect();
  const h = badge.offsetHeight;
  const w = badge.offsetWidth;
  // 입력 상자 바로 위, 오른쪽 끝에 맞춤. 위쪽 공간이 없으면 화면 안으로 당긴다
  badge.style.top = `${Math.max(4, rect.top - h - BADGE_GAP)}px`;
  badge.style.left = `${Math.max(4, Math.min(rect.right - w, window.innerWidth - w - 4))}px`;
}

export function updateBadge(input: HTMLElement, count: number) {
  const r = getRoot();
  if (!badge) { badge = document.createElement('div'); badge.className = 'badge'; r.appendChild(badge); }
  if (count === 0) { badge.style.display = 'none'; return; }
  badgeInput = input;
  badge.textContent = `⚠ 개인정보 ${count}개`;
  badge.style.display = 'block';
  placeBadge();

  // 입력창이 여러 줄로 커지거나, 창 크기·스크롤이 바뀌면 따라간다
  if (!badgeWatching) {
    badgeWatching = true;
    window.addEventListener('resize', placeBadge);
    window.addEventListener('scroll', placeBadge, true);
    new ResizeObserver(placeBadge).observe(badgeAnchor(input));
  }
}

/** 사용자가 고른 결과를 돌려준다. 취소하면 null */
export function showConfirm(
  detections: Detection[],
  opts: {
    l2Incomplete: boolean;
    defaultAction: 'mask' | 'generalize';
    /** 지금 고른 선택으로 각 항목이 무엇으로 바뀌는지 (null = 그대로) */
    preview?: (choices: Choice[]) => (string | null)[];
  },
): Promise<{ detection: Detection; choice: Choice }[] | null> {
  const r = getRoot();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', '개인정보 확인');

    const title = document.createElement('h3');
    title.textContent = `개인정보 ${detections.length}개가 포함되어 있어요`;
    dialog.appendChild(title);

    if (opts.l2Incomplete) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = '정밀 검사가 아직 끝나지 않았어요. 이름·주소는 놓쳤을 수 있어요.';
      dialog.appendChild(note);
    }

    // 지문이 길면 항목이 많아지므로 종류별로 묶는다 (이름은 이름끼리, 주소는 주소끼리).
    // 같은 단어가 여러 번 나오면 한 줄로 합치고(×2), 그 줄의 선택을 모든 위치에 적용한다.
    // 원래 단어는 확장 안(닫힌 Shadow DOM)에서만 보여 주고 어디에도 저장하지 않는다.
    const OPTIONS: [Choice, string][] = [['mask', '마스킹'], ['generalize', '일반화'], ['keep', '그대로']];
    const makeSelect = (label: string, extra?: [string, string]) => {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', label);
      if (extra) { const o = document.createElement('option'); o.value = extra[0]; o.textContent = extra[1]; sel.appendChild(o); }
      OPTIONS.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      return sel;
    };

    type Line = { indices: number[]; select: HTMLSelectElement; result: HTMLSpanElement };
    const lines: Line[] = [];
    const groups = new Map<string, Map<string, number[]>>(); // 종류 → 단어 → detections 번호 (처음 나온 순서)
    detections
      .map((d, i) => ({ d, i }))
      .sort((a, b) => a.d.start - b.d.start)
      .forEach(({ d, i }) => {
        const byText = groups.get(d.type) ?? new Map<string, number[]>();
        groups.set(d.type, byText);
        byText.set(d.text, [...(byText.get(d.text) ?? []), i]);
      });

    const choiceOf = new Array<Choice>(detections.length).fill(opts.defaultAction);

    groups.forEach((byText, type) => {
      const label = LABEL[type] ?? type;
      const row = document.createElement('div');
      row.className = 'row';
      const name = document.createElement('strong');
      name.textContent = label;
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `${byText.size}개`;
      name.appendChild(count);
      // 묶음 선택: 바꾸면 아래 모든 단어에 적용. 단어별로 다르게 고르면 "직접 선택"으로 표시
      const groupSel = makeSelect(`${label} 모두 처리 방법`, ['mixed', '직접 선택']);
      groupSel.value = opts.defaultAction;
      const head = document.createElement('div');
      head.className = 'head';
      head.append(name, groupSel);
      row.appendChild(head);

      const groupLines: Line[] = [];
      byText.forEach((indices, text) => {
        const item = document.createElement('div');
        item.className = 'item';
        const change = document.createElement('div');
        change.className = 'change';
        const orig = document.createElement('span');
        orig.className = 'orig';
        orig.textContent = text;
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.textContent = '→';
        const result = document.createElement('span');
        result.className = 'result';
        change.append(orig, arrow, result);
        if (indices.length > 1) {
          const times = document.createElement('span');
          times.className = 'times';
          times.textContent = `×${indices.length}`;
          change.appendChild(times);
        }
        const first = detections[indices[0]!]!;
        change.title = `근거: ${first.reason}`;
        const sel = makeSelect(`${label} ${text} 처리 방법`);
        sel.value = opts.defaultAction;
        // 단어가 하나뿐인 묶음은 위의 묶음 선택 하나로 충분하다
        if (byText.size === 1) sel.style.display = 'none';
        item.append(change, sel);
        row.appendChild(item);
        const line = { indices, select: sel, result };
        lines.push(line);
        groupLines.push(line);
        sel.addEventListener('change', () => {
          const vals = new Set(groupLines.map((l) => l.select.value));
          groupSel.value = vals.size === 1 ? [...vals][0]! : 'mixed';
          refresh();
        });
      });

      // 종류가 하나뿐인 L1 형식(전화번호 등)은 근거를 한 줄로 보여 준다
      const reasons = new Set([...byText.values()].map((ix) => detections[ix[0]!]!.reason));
      if (reasons.size === 1) {
        const meta = document.createElement('div');
        meta.className = 'meta';
        meta.textContent = `근거: ${[...reasons][0]}`;
        row.appendChild(meta);
      }

      groupSel.addEventListener('change', () => {
        if (groupSel.value === 'mixed') return;
        groupLines.forEach((l) => { l.select.value = groupSel.value; });
        refresh();
      });
      dialog.appendChild(row);
    });

    // 선택을 바꿀 때마다 미리보기 갱신 (번호가 앞뒤 항목에 따라 달라지므로 전체를 다시 계산)
    function refresh() {
      lines.forEach((l) => l.indices.forEach((i) => { choiceOf[i] = l.select.value as Choice; }));
      const reps = opts.preview?.(choiceOf) ?? choiceOf.map(() => null);
      lines.forEach((l) => {
        const i = l.indices[0]!;
        const keep = choiceOf[i] === 'keep';
        l.result.classList.toggle('keep', keep);
        l.result.textContent = keep ? '그대로 전송' : reps[i] ?? '';
      });
    }
    refresh();

    const actions = document.createElement('div');
    actions.className = 'actions';
    const cancel = document.createElement('button');
    cancel.textContent = '취소';
    const ok = document.createElement('button');
    ok.className = 'primary';
    ok.textContent = '적용 후 전송';
    actions.append(cancel, ok);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);
    r.appendChild(overlay);
    ok.focus({ preventScroll: true }); // 항목이 많아도 맨 위(첫 항목)부터 보이게

    const close = (result: { detection: Detection; choice: Choice }[] | null) => {
      overlay.remove();
      resolve(result);
    };
    cancel.addEventListener('click', () => close(null));
    ok.addEventListener('click', () =>
      close(detections.map((d, i) => ({ detection: d, choice: choiceOf[i] ?? 'mask' }))),
    );
    overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
  });
}

/** 몇 초 뒤 사라지는 안내 문구 (alert 는 페이지를 멈추게 해서 쓰지 않는다) */
export function showNotice(message: string, ms = 4000) {
  const el = document.createElement('div');
  el.className = 'notice';
  el.setAttribute('role', 'status');
  el.textContent = message;
  getRoot().appendChild(el);
  setTimeout(() => el.remove(), ms);
}
