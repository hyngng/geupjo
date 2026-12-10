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
             border-radius: 10px; padding: 2px 8px; pointer-events: none; }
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

// 입력 요소마다 배지를 따로 둔다. 화면에 입력창이 여러 개여도 각자의 감지 건수를 보여 준다.
const badges = new Map<HTMLElement, HTMLDivElement>();
const counts = new Map<HTMLElement, number>();

function place(input: HTMLElement, badge: HTMLDivElement, count: number) {
  const rect = input.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'block';
  badge.style.top = `${rect.top - 10}px`;
  badge.style.left = `${rect.right - 90}px`;
  badge.textContent = `⚠ 개인정보 ${count}개`;
}

export function updateBadge(input: HTMLElement, count: number) {
  let badge = badges.get(input);
  if (!badge) {
    badge = document.createElement('div');
    badge.className = 'badge';
    badges.set(input, badge);
    getRoot().appendChild(badge);
  }
  counts.set(input, count);
  if (count === 0 || !input.isConnected) {
    badge.style.display = 'none';
    return;
  }
  place(input, badge, count);
}

export function removeBadge(input: HTMLElement) {
  badges.get(input)?.remove();
  badges.delete(input);
  counts.delete(input);
}

// 스크롤·화면 크기 변경으로 입력창이 움직이면 배지도 따라간다.
let placeFrame = 0;
function placeAll() {
  placeFrame = 0;
  for (const [input, badge] of badges) {
    const count = counts.get(input) ?? 0;
    if (count === 0 || !input.isConnected) {
      badge.style.display = 'none';
      continue;
    }
    place(input, badge, count);
  }
}
const schedulePlace = () => {
  if (placeFrame === 0) placeFrame = requestAnimationFrame(placeAll);
};
window.addEventListener('scroll', schedulePlace, true);
window.addEventListener('resize', schedulePlace);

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
