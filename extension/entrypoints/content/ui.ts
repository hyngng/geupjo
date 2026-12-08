// 설계 문서 5-6 UI 레이어 (최소 구현)
// - 입력창 모서리 배지: "개인정보 N개"
// - 전송 확인 팝업: 항목별 [마스킹 / 일반화 / 그대로]
// Shadow DOM(closed) 안에 그려 사이트 CSS·스크립트와 분리한다.
// TODO(UI 담당): React + Tailwind 로 교체 (WXT createShadowRootUi 사용), 키보드 조작·접근성 보강

import type { Detection } from '../../src/shared/types';
import type { Choice } from '../../src/engine/transform';

const LABEL: Record<string, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};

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
    .dialog { background: #fff; color: #111; border-radius: 12px; padding: 20px; width: 420px; max-height: 80vh; overflow: auto; }
    .row { border-top: 1px solid #eee; padding: 10px 0; }
    .meta { color: #666; font-size: 12px; margin: 4px 0 6px; }
    .note { color: #b06000; font-size: 12px; margin-bottom: 8px; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #ccc; background: #fff; cursor: pointer; }
    .notice { position: fixed; z-index: 2147483647; left: 50%; bottom: 24px; transform: translateX(-50%);
              background: #202124; color: #fff; font: 14px sans-serif; padding: 10px 16px; border-radius: 8px; }
    button.primary { background: #1a73e8; color: #fff; border-color: #1a73e8; }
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
  opts: { l2Incomplete: boolean; defaultAction: 'mask' | 'generalize' },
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

    const selects: HTMLSelectElement[] = [];
    detections.forEach((d) => {
      const row = document.createElement('div');
      row.className = 'row';
      const name = document.createElement('strong');
      name.textContent = LABEL[d.type] ?? d.type; // 실제 값은 화면에도 다시 노출하지 않음
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `근거: ${d.reason}`;
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', `${LABEL[d.type]} 처리 방법`);
      const OPTIONS: [string, string][] = [['mask', '마스킹'], ['generalize', '일반화'], ['keep', '그대로']];
      OPTIONS.forEach(([v, t]) => {
        const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o);
      });
      sel.value = opts.defaultAction;
      selects.push(sel);
      row.append(name, meta, sel);
      dialog.appendChild(row);
    });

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
    ok.focus();

    const close = (result: { detection: Detection; choice: Choice }[] | null) => {
      overlay.remove();
      resolve(result);
    };
    cancel.addEventListener('click', () => close(null));
    ok.addEventListener('click', () =>
      close(detections.map((d, i) => ({ detection: d, choice: (selects[i]?.value ?? 'mask') as Choice }))),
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
