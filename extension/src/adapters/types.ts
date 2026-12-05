// 설계 문서 5-1 사이트 어댑터
// 사이트마다 다른 부분(입력창·전송 버튼 찾기, 값 쓰기, 전송 재개)을 여기에 가둔다.

export interface SiteAdapter {
  id: string;
  matches(url: URL): boolean;
  findInput(): HTMLElement | null;
  findSendButton(): HTMLElement | null;
  readText(el: HTMLElement): string;
  /**
   * 사이트 내부 상태까지 바뀌도록 입력창 내용을 통째로 바꾼다.
   * 쓴 뒤 화면 글자가 기대와 같으면 true. false면 전송하지 말고 사용자에게 알린다.
   */
  writeText(el: HTMLElement, text: string): Promise<boolean>;
  resumeSend(): void;
}

/** 셀렉터는 코드가 아니라 데이터로 관리한다 (사이트 UI가 바뀌면 이것만 고침) */
export interface SiteSelectors {
  id: string;
  hosts: string[];
  input: string;
  sendButton: string;
}
