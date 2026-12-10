// AI 답변(과 내가 보낸 말풍선) 속 [이름1] 같은 치환어를 원래 단어로 보여 준다.
// - 텍스트 노드의 글자(nodeValue)만 바꾸고 요소를 추가·삭제하지 않는다
//   (사이트(React 등)가 관리하는 DOM 구조를 바꾸면 화면이 깨질 수 있다)
// - 되돌린 단어에는 초록 점선 밑줄(CSS Highlight)로 "내 화면에서만 바뀐 것"임을 표시
// - 입력창(편집 중인 글)은 절대 건드리지 않는다. 되돌리면 가린 원문이 그대로 전송된다

import { makeRestorer } from '../../src/engine/restore';
import type { DocumentState } from './state';

const HL = 'pg-restored';
const ranges = new Set<Range>();
let styled = false;

function style() {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = `::highlight(${HL}) { background-color: rgba(52, 168, 83, .15); text-decoration: underline dotted #188038; }`;
  document.head.appendChild(el);
}

/** 편집 중인 곳(입력창)이나 코드 실행 요소 안이면 건드리지 않는다 */
function skip(node: Node): boolean {
  const el = node.parentElement;
  if (!el) return true;
  return Boolean(el.closest('[contenteditable=""], [contenteditable="true"], textarea, input, script, style, noscript'));
}

export function startRestore(doc: DocumentState) {
  let restore = makeRestorer(new Map());
  let size = 0;
  let queued = false;
  const pending = new Set<Node>();

  const fix = (node: Text) => {
    if (skip(node)) return;
    const r = restore(node.nodeValue ?? '');
    if (!r) return;
    node.nodeValue = r.text;
    if ('highlights' in CSS) {
      for (const [s, e] of r.ranges) {
        const range = document.createRange();
        range.setStart(node, s);
        range.setEnd(node, e);
        ranges.add(range);
      }
    }
  };

  const scan = (root: Node) => {
    if (root.nodeType === Node.TEXT_NODE) { fix(root as Text); return; }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) fix(n as Text);
  };

  const flush = () => {
    queued = false;
    // 새로 보낸 치환이 생겼으면 표를 다시 만들고 화면 전체를 한 번 훑는다
    const table = doc.replacements.restorable();
    if (table.size !== size) {
      size = table.size;
      restore = makeRestorer(table);
      pending.clear();
      pending.add(document.body);
    }
    if (size === 0) { pending.clear(); return; }
    pending.forEach((n) => { if (n.isConnected) scan(n); });
    pending.clear();
    // 사라진 글자의 밑줄 정리
    for (const r of ranges) if (r.collapsed || !r.startContainer.isConnected) ranges.delete(r);
    if ('highlights' in CSS) { style(); CSS.highlights.set(HL, new Highlight(...ranges)); }
  };

  const queue = (n: Node) => {
    pending.add(n);
    if (!queued) { queued = true; requestAnimationFrame(flush); }
  };

  // 답변은 조금씩 스트리밍되며 글자가 바뀐다 → 바뀐 노드만 모아 한 프레임에 한 번 처리
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') queue(m.target);
      else m.addedNodes.forEach(queue);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  // 전송 직후 표가 바뀌는 것을 잡기 위해 (DOM 변화가 없어도) 가끔 확인
  setInterval(() => { if (doc.replacements.restorable().size !== size) queue(document.body); }, 1000);
}
