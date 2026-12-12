// 설계 문서 5-1 사이트 어댑터
// 입력창·전송 버튼은 사이트별 셀렉터가 아니라 editor.ts 의 공용 규칙으로 찾는다.
// 여기에는 "지원하는 호스트인가"만 둔다.

export interface SiteAdapter {
  matches(url: URL): boolean;
}
