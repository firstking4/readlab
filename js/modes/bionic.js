// 읽기 방식: 바이오닉 읽기
// 단어의 앞부분만 굵게 표시합니다. 눈이 굵은 부분만 짚고 지나가도 뇌가 나머지를 채워 읽게 돕습니다.
(function () {
  const RL = window.ReadLab;
  const DEFAULTS = { ratio: 0.5, fontSize: 20, lineHeight: 1.9 };

  function mount(host, doc, api) {
    host.innerHTML = `
      <div class="bionic">
        <div class="rsvp-settings">
          <label class="field">
            <span>굵게 할 양</span>
            <select class="ratio">
              <option value="0.35">조금</option>
              <option value="0.5">보통</option>
              <option value="0.65">많이</option>
            </select>
          </label>
          <label class="field"><span>글자 크기</span><input type="range" class="font" min="14" max="34" step="1" /></label>
          <label class="field"><span>줄 간격</span><input type="range" class="lh" min="1.4" max="2.6" step="0.1" /></label>
        </div>
        <div class="pacer-text bionic-text" tabindex="0"></div>
        <p class="kbd-help">스스로 편한 속도로 읽으세요. 속도를 재고 싶으면 "속도 측정"에서도 이 방식을 켤 수 있어요.</p>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const settings = Object.assign({}, DEFAULTS, api.store.get("settings", {}));
    const box = $(".bionic-text");

    function draw() {
      box.style.fontSize = settings.fontSize + "px";
      box.style.lineHeight = settings.lineHeight;
      const top = box.scrollTop;
      RL.renderWords(box, doc.words, settings.ratio);
      box.scrollTop = top;
    }
    [
      [".ratio", "ratio", "change"],
      [".font", "fontSize", "input"],
      [".lh", "lineHeight", "input"],
    ].forEach(([sel, key, ev]) => {
      const el = $(sel);
      el.value = settings[key];
      el.addEventListener(ev, () => {
        settings[key] = +el.value;
        api.store.set("settings", settings);
        draw();
      });
    });
    draw();
    return { destroy() { host.innerHTML = ""; } };
  }

  RL.registerMode({
    id: "bionic",
    label: "바이오닉 읽기",
    description: "단어 앞부분만 굵게 보여 줘서 눈이 굵은 글자만 짚고 빠르게 지나가게 합니다.",
    ready: true,
    mount,
  });
})();
