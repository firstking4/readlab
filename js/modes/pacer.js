// 읽기 방식: 시선 유도 읽기 (준비 중)
// 글 전체를 보여주고 하이라이트가 줄을 따라 움직이면 눈이 그것을 따라갑니다.
// mount() 를 구현하고 ready: true 로 바꾸면 화면에 나타납니다.
(function () {
  window.ReadLab.registerMode({
    id: "pacer",
    label: "시선 유도 읽기",
    description: "하이라이트가 글을 따라 움직이고 눈이 그것을 따라갑니다.",
    ready: false,
  });
})();
