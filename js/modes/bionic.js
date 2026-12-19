// 읽기 방식: 바이오닉 읽기
// 단어의 앞부분만 굵게 표시합니다. 눈이 굵은 부분만 짚고 지나가도 뇌가 나머지를 채워 읽게 돕습니다.
// 스스로 스크롤하며 읽고, 화면 맨 위에 보이는 단어를 읽던 위치로 기억합니다.
(function () {
  const RL = window.ReadLab;
  const DEFAULTS = { ratio: 0.5, fontSize: 20, lineHeight: 1.9 };

  function mount(host, doc, api) {
    host.innerHTML = `
      <div class="bionic mode-main">
        <div class="pacer-text bionic-text" tabindex="0"></div>
        <div class="dock">
          <div class="rsvp-progress" title="클릭해서 원하는 위치로 이동"><div class="bar"></div></div>
          <div class="rsvp-status"><span class="pos"></span><span class="muted">스크롤하며 읽으세요</span></div>
        </div>
      </div>`;
    api.settingsHost.innerHTML = `
      <div class="rsvp-settings">
        <label class="field">
          <span>굵게 할 양</span>
          <select class="ratio">
            <option value="0.35">조금</option>
            <option value="0.5">보통</option>
            <option value="0.65">많이</option>
          </select>
        </label>
        <label class="field"><span>글자 크기</span><input type="range" class="font" min="14" max="40" step="1" data-steps="16 20 24 30 36" data-labels="작게,보통,크게,더 크게,최대" /></label>
        <label class="field"><span>줄 간격</span><input type="range" class="lh" min="1.4" max="2.6" step="0.1" data-steps="1.6 1.9 2.2 2.5" data-labels="좁게,보통,넓게,아주 넓게" /></label>
      </div>
      <p class="kbd-help">속도를 재고 싶으면 "속도 측정"에서도 이 방식을 켤 수 있어요.</p>`;
    const $ = (s) => host.querySelector(s) || api.settingsHost.querySelector(s);
    const words = doc.words;
    const settings = Object.assign({}, DEFAULTS, api.store.get("settings", {}));
    const box = $(".bionic-text");
    let saveTimer = null;

    function status() {
      const v = view.firstVisible();
      $(".rsvp-progress .bar").style.width = (v / words.length) * 100 + "%";
      $(".pos").textContent = (v + 1).toLocaleString() + " / " + words.length.toLocaleString() + " 단어";
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => api.position.set(v), 400);
    }

    const view = RL.wordView(box, words, {
      bionic: settings.ratio,
      before: 600,
      size: 3000,
      scrollShift: true,
      onScroll: status,
    });

    function style() {
      box.style.fontSize = settings.fontSize + "px";
      box.style.lineHeight = settings.lineHeight;
    }
    function jump(i) {
      view.renderAround(i);
      const s = view.span(i);
      if (s) box.scrollTop = s.offsetTop - 8;
      status();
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
        style();
        if (key === "ratio") view.setBionic(settings.ratio);
        else view.redraw();
      });
    });
    $(".rsvp-progress").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      jump(Math.floor(((e.clientX - r.left) / r.width) * words.length));
    });

    style();
    jump(Math.min(api.position.get(), words.length - 1));
    return {
      destroy() {
        clearTimeout(saveTimer);
        api.position.set(view.firstVisible());
        view.destroy();
        host.innerHTML = "";
        api.settingsHost.innerHTML = "";
      },
    };
  }

  RL.registerMode({
    id: "bionic",
    label: "바이오닉 읽기",
    description: "단어 앞부분만 굵게 보여 줘서 눈이 굵은 글자만 짚고 빠르게 지나가게 합니다.",
    ready: true,
    mount,
  });
})();
