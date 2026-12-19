// 읽기 방식: 한 단어씩 보기 (RSVP, Rapid Serial Visual Presentation)
// 단어를 화면 한가운데 한 자리에 차례로 띄웁니다. 시선을 움직이지 않아도 되므로 빠르게 읽을 수 있습니다.
(function () {
  const RL = window.ReadLab;

  const DEFAULTS = {
    wpm: 300, // 분당 단어(어절) 수
    chunk: 1, // 한 번에 보여줄 단어 수
    fontSize: 56, // px
    pivot: true, // 초점 글자 강조
    smartPause: true, // 문장부호·긴 단어에서 잠깐 더 멈춤
    rampUp: true, // 시작할 때 천천히 빨라지기
  };

  // 글자 수에 따른 초점 글자 위치 (영문 RSVP에서 흔히 쓰는 표)
  function pivotIndex(len) {
    if (len <= 1) return 0;
    if (len <= 5) return 1;
    if (len <= 9) return 2;
    if (len <= 13) return 3;
    return 4;
  }

  // 단어 앞쪽 문장부호를 건너뛰고 초점 글자를 정합니다.
  function splitAtPivot(str) {
    const chars = Array.from(str);
    let lead = 0;
    while (lead < chars.length - 1 && /[“"‘'(\[<「『—\-…]/.test(chars[lead])) lead++;
    let tail = chars.length;
    while (tail > lead + 1 && /[.,!?;:”"’')\]>」』…]/.test(chars[tail - 1])) tail--;
    const p = lead + pivotIndex(tail - lead);
    return {
      left: chars.slice(0, p).join(""),
      pivot: chars[p] || "",
      right: chars.slice(p + 1).join(""),
    };
  }

  function delayFactor(group, smart) {
    if (!smart) return 1;
    const last = group[group.length - 1];
    let f = 1;
    const longest = Math.max(...group.map((w) => Array.from(w.text).length));
    if (longest >= 8) f += 0.3;
    if (longest >= 12) f += 0.3;
    if (last.paraEnd) f += 1.6;
    else if (last.sentenceEnd) f += 1.1;
    else if (/[,;:—]["'”’)]*$/.test(last.text)) f += 0.5;
    return f;
  }

  const mainHtml = `
    <div class="rsvp mode-main">
      <div class="rsvp-stage" tabindex="0" aria-label="읽기 화면. 누르거나 스페이스로 시작/일시정지">
        <div class="rsvp-guide top"></div>
        <div class="rsvp-word" aria-live="off">
          <span class="l"></span><span class="p"></span><span class="r"></span>
        </div>
        <div class="rsvp-guide bottom"></div>
      </div>
      <div class="thin-bar"><i></i></div>
      <div class="dock overlay">
        <div class="rsvp-progress" title="눌러서 원하는 위치로 이동"><div class="bar"></div></div>
        <div class="rsvp-status"><span class="pos"></span><span class="eta"></span></div>
        <div class="rsvp-controls">
          <button class="btn" data-act="restart" title="처음으로">⏮</button>
          <button class="btn" data-act="prev-sentence" title="이전 문장 (Shift+←)">⏪</button>
          <button class="btn" data-act="back" title="10단어 뒤로 (←)">−10</button>
          <button class="btn primary play" data-act="toggle" title="시작/정지 (스페이스)">▶</button>
          <button class="btn" data-act="fwd" title="10단어 앞으로 (→)">+10</button>
          <button class="btn" data-act="next-sentence" title="다음 문장 (Shift+→)">⏩</button>
        </div>
        <details class="rsvp-context">
          <summary>앞뒤 문맥 보기</summary>
          <div class="ctx-body"></div>
        </details>
      </div>
    </div>`;

  const settingsHtml = `
    <div class="rsvp-settings">
      <label class="field wide">
        <span>속도 <b class="wpm-val"></b> 단어/분</span>
        <input type="range" class="wpm" min="60" max="1200" step="10" data-steps="150 200 250 300 350 400 500 600 800 1000" />
      </label>
      <label class="field">
        <span>한 번에 보기</span>
        <select class="chunk">
          <option value="1">1단어</option>
          <option value="2">2단어</option>
          <option value="3">3단어</option>
        </select>
      </label>
      <label class="field">
        <span>글자 크기</span>
        <input type="range" class="font" min="24" max="120" step="2" data-steps="40 56 72 96 120" data-labels="작게,보통,크게,더 크게,최대" />
      </label>
      <label class="check"><input type="checkbox" class="pivot" /> 초점 글자 강조</label>
      <label class="check"><input type="checkbox" class="smart" /> 문장부호에서 잠깐 멈춤</label>
      <label class="check"><input type="checkbox" class="ramp" /> 천천히 가속하며 시작</label>
    </div>
    <p class="kbd-help">단축키: 스페이스 시작/정지 · ←/→ 10단어 이동 · Shift+←/→ 문장 이동 · ↑/↓ 속도 ±20</p>`;

  function mount(host, doc, api) {
    host.innerHTML = mainHtml;
    api.settingsHost.innerHTML = settingsHtml;
    const $ = (s) => host.querySelector(s) || api.settingsHost.querySelector(s);
    const words = doc.words;
    const settings = Object.assign({}, DEFAULTS, api.store.get("settings", {}));

    let index = Math.min(api.position.get(), Math.max(0, words.length - 1));
    let playing = false;
    let timer = null;
    let shownSincePlay = 0;

    const stage = $(".rsvp-stage");
    const wordEl = $(".rsvp-word");
    const [lEl, pEl, rEl] = wordEl.children;
    const playBtn = $(".play");
    const root = host.querySelector(".mode-main");

    function saveSettings() {
      api.store.set("settings", settings);
    }
    function savePos() {
      api.position.set(index);
    }

    function group() {
      return words.slice(index, index + settings.chunk);
    }

    function render() {
      const g = group();
      if (!g.length) {
        lEl.textContent = "";
        pEl.textContent = "끝";
        rEl.textContent = "";
      } else {
        const str = g.map((w) => w.text).join(" ");
        const parts = settings.pivot ? splitAtPivot(str) : null;
        if (parts) {
          lEl.textContent = parts.left;
          pEl.textContent = parts.pivot;
          rEl.textContent = parts.right;
        } else {
          // 강조를 끄면 가운데 정렬로 보여줍니다.
          lEl.textContent = "";
          pEl.textContent = str;
          rEl.textContent = "";
        }
      }
      wordEl.classList.toggle("no-pivot", !settings.pivot);
      stage.classList.toggle("no-pivot", !settings.pivot);
      wordEl.style.fontSize = "min(" + settings.fontSize + "px, 11vw)"; // 휴대폰에서 긴 단어가 넘치지 않게

      const pct = words.length ? (Math.min(index, words.length) / words.length) * 100 : 0;
      $(".rsvp-progress .bar").style.width = pct + "%";
      $(".pos").textContent =
        Math.min(index + 1, words.length).toLocaleString() + " / " + words.length.toLocaleString() + " 단어";
      const remaining = Math.max(0, words.length - index);
      $(".eta").textContent = "남은 시간 약 " + RL.formatDuration((remaining / settings.wpm) * 60000);
      playBtn.textContent = playing ? "❚❚" : "▶";
      root.classList.toggle("playing", playing);
      host.querySelector(".thin-bar i").style.width = pct + "%";
      if (!playing) renderContext();
    }

    function renderContext() {
      const box = $(".ctx-body");
      if (!$(".rsvp-context").open) return;
      const from = Math.max(0, index - 40);
      const to = Math.min(words.length, index + 60);
      box.textContent = "";
      for (let i = from; i < to; i++) {
        const s = document.createElement("span");
        s.textContent = words[i].text + " ";
        if (i >= index && i < index + settings.chunk) s.className = "cur";
        s.addEventListener("click", () => {
          index = i;
          savePos();
          render();
        });
        box.appendChild(s);
      }
    }

    function currentDelay() {
      const base = 60000 / settings.wpm;
      let d = base * settings.chunk * delayFactor(group(), settings.smartPause);
      if (settings.rampUp && shownSincePlay < 10) d *= 1 + (10 - shownSincePlay) * 0.07;
      return d;
    }

    function tick() {
      render();
      if (index >= words.length) {
        pause();
        return;
      }
      timer = setTimeout(() => {
        index += settings.chunk;
        shownSincePlay++;
        if (index % 20 < settings.chunk) savePos();
        if (index >= words.length) {
          index = words.length;
          pause();
          return;
        }
        tick();
      }, currentDelay());
    }

    function play() {
      if (!words.length) return;
      if (index >= words.length) index = 0;
      playing = true;
      shownSincePlay = 0;
      root.classList.add("playing");
      tick();
    }
    function pause() {
      playing = false;
      clearTimeout(timer);
      root.classList.remove("playing");
      savePos();
      render();
    }
    function toggle() {
      playing ? pause() : play();
    }

    function seek(i) {
      const wasPlaying = playing;
      if (wasPlaying) clearTimeout(timer);
      index = Math.max(0, Math.min(words.length - 1, i));
      savePos();
      if (wasPlaying) {
        shownSincePlay = 0;
        tick();
      } else render();
    }

    function sentenceStart(from) {
      let i = from;
      while (i > 0 && !words[i - 1].sentenceEnd && !words[i - 1].paraEnd) i--;
      return i;
    }
    function prevSentence() {
      let s = sentenceStart(index);
      if (index - s < 2 && s > 0) s = sentenceStart(s - 1);
      seek(s);
    }
    function nextSentence() {
      let i = index;
      while (i < words.length - 1 && !words[i].sentenceEnd && !words[i].paraEnd) i++;
      seek(i + 1);
    }

    const actions = {
      toggle,
      restart: () => seek(0),
      back: () => seek(index - 10),
      fwd: () => seek(index + 10),
      "prev-sentence": prevSentence,
      "next-sentence": nextSentence,
    };
    host.querySelectorAll("[data-act]").forEach((b) =>
      b.addEventListener("click", () => {
        actions[b.dataset.act]();
        stage.focus(); // 버튼에 포커스가 남으면 스페이스가 두 번 눌린 것처럼 동작하므로 화면으로 옮깁니다
      })
    );
    stage.addEventListener("click", toggle);

    $(".rsvp-progress").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      seek(Math.floor(((e.clientX - r.left) / r.width) * words.length));
    });

    // 설정 컨트롤 연결
    const wpm = $(".wpm");
    const setWpm = (v) => {
      settings.wpm = Math.max(60, Math.min(1200, v));
      wpm.value = settings.wpm;
      $(".wpm-val").textContent = settings.wpm;
      saveSettings();
      render();
    };
    wpm.addEventListener("input", () => setWpm(+wpm.value));
    setWpm(settings.wpm);

    const chunk = $(".chunk");
    chunk.value = settings.chunk;
    chunk.addEventListener("change", () => {
      settings.chunk = +chunk.value;
      saveSettings();
      render();
    });

    const font = $(".font");
    font.value = settings.fontSize;
    font.addEventListener("input", () => {
      settings.fontSize = +font.value;
      saveSettings();
      render();
    });

    [
      [".pivot", "pivot"],
      [".smart", "smartPause"],
      [".ramp", "rampUp"],
    ].forEach(([sel, key]) => {
      const el = $(sel);
      el.checked = settings[key];
      el.addEventListener("change", () => {
        settings[key] = el.checked;
        saveSettings();
        render();
      });
    });

    $(".rsvp-context").addEventListener("toggle", renderContext);

    function onKey(e) {
      const t = e.target;
      const k = e.key;
      if (t.closest("textarea, input[type=text], input[type=checkbox], [contenteditable]")) return;
      // 슬라이더·선택 상자에서는 화살표가 원래 기능(값 바꾸기)을 하도록 둡니다.
      if (k !== " " && t.closest("input, select")) return;
      if (k === " ") {
        e.preventDefault();
        toggle();
      } else if (k === "ArrowLeft") {
        e.preventDefault();
        e.shiftKey ? prevSentence() : seek(index - 10);
      } else if (k === "ArrowRight") {
        e.preventDefault();
        e.shiftKey ? nextSentence() : seek(index + 10);
      } else if (k === "ArrowUp") {
        e.preventDefault();
        setWpm(settings.wpm + 20);
      } else if (k === "ArrowDown") {
        e.preventDefault();
        setWpm(settings.wpm - 20);
      }
    }
    document.addEventListener("keydown", onKey);

    render();

    return {
      pause() {
        if (playing) pause();
      },
      destroy() {
        pause();
        document.removeEventListener("keydown", onKey);
        host.innerHTML = "";
        api.settingsHost.innerHTML = "";
      },
    };
  }

  RL.registerMode({
    id: "rsvp",
    label: "한 단어씩 보기",
    description: "단어를 한 자리에 하나씩 빠르게 띄웁니다 (RSVP).",
    ready: true,
    mount,
  });
})();
