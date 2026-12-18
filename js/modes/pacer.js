// 읽기 방식: 시선 유도 읽기 (페이서)
// 글 전체를 보여주고, 하이라이트가 정해진 속도로 글을 따라 움직입니다. 눈은 하이라이트만 따라가면 됩니다.
(function () {
  const RL = window.ReadLab;

  const DEFAULTS = {
    wpm: 300,
    unit: "line", // "line" 한 줄씩 | "chunk" 몇 단어씩
    chunk: 3,
    style: "highlight", // highlight 형광펜 | underline 밑줄 | focus 나머지 흐리게
    bionic: 0, // 0 끔, 0.4 ~ 0.6 앞부분 굵게
    fontSize: 20,
  };

  const html = `
    <div class="pacer">
      <div class="pacer-text" tabindex="0" aria-label="읽기 화면. 단어를 누르면 그 위치로 이동"></div>
      <div class="rsvp-progress" title="클릭해서 원하는 위치로 이동"><div class="bar"></div></div>
      <div class="rsvp-status"><span class="pos"></span><span class="eta"></span></div>
      <div class="rsvp-controls">
        <button class="btn" data-act="restart" title="처음으로">⏮</button>
        <button class="btn" data-act="prev" title="이전 (←)">◀</button>
        <button class="btn primary play" data-act="toggle" title="시작/정지 (스페이스)">▶</button>
        <button class="btn" data-act="next" title="다음 (→)">▶▏</button>
      </div>
      <div class="rsvp-settings">
        <label class="field wide">
          <span>속도 <b class="wpm-val"></b> 단어/분</span>
          <input type="range" class="wpm" min="60" max="1200" step="10" />
        </label>
        <label class="field">
          <span>움직이는 단위</span>
          <select class="unit">
            <option value="line">한 줄씩</option>
            <option value="chunk">몇 단어씩</option>
          </select>
        </label>
        <label class="field chunk-field">
          <span>한 번에 <b class="chunk-val"></b>단어</span>
          <input type="range" class="chunk" min="1" max="6" step="1" />
        </label>
        <label class="field">
          <span>표시 방법</span>
          <select class="style">
            <option value="highlight">형광펜</option>
            <option value="underline">밑줄</option>
            <option value="focus">나머지 흐리게</option>
          </select>
        </label>
        <label class="field">
          <span>앞부분 굵게 (바이오닉)</span>
          <select class="bionic">
            <option value="0">끔</option>
            <option value="0.35">조금</option>
            <option value="0.5">보통</option>
            <option value="0.65">많이</option>
          </select>
        </label>
        <label class="field">
          <span>글자 크기</span>
          <input type="range" class="font" min="14" max="34" step="1" />
        </label>
      </div>
      <p class="kbd-help">단축키: 스페이스 시작/정지 · ←/→ 한 칸 이동 · ↑/↓ 속도 ±20 · 단어를 누르면 그 위치로 이동</p>
    </div>`;

  function mount(host, doc, api) {
    host.innerHTML = html;
    const $ = (s) => host.querySelector(s);
    const words = doc.words;
    const settings = Object.assign({}, DEFAULTS, api.store.get("settings", {}));
    const box = $(".pacer-text");
    const playBtn = $(".play");

    let spans = [];
    let steps = []; // [[시작, 끝), ...]
    let step = 0;
    let playing = false;
    let timer = null;

    const savedPos = api.position.get();

    function saveSettings() {
      api.store.set("settings", settings);
    }
    function wordIndex() {
      return steps[step] ? steps[step][0] : 0;
    }
    function savePos() {
      api.position.set(wordIndex());
    }

    function draw() {
      box.style.fontSize = settings.fontSize + "px";
      box.dataset.style = settings.style;
      spans = RL.renderWords(box, words, +settings.bionic || 0);
    }

    // 화면에 실제로 그려진 줄을 찾아 단계를 나눕니다. (글자 크기나 창 크기가 바뀌면 다시 계산)
    function buildSteps(keepWord) {
      steps = [];
      if (settings.unit === "line") {
        let start = 0;
        for (let i = 1; i <= spans.length; i++) {
          if (i === spans.length || spans[i].offsetTop !== spans[start].offsetTop) {
            steps.push([start, i]);
            start = i;
          }
        }
      } else {
        let start = 0;
        for (let i = 1; i <= words.length; i++) {
          if (i === words.length || i - start >= settings.chunk || words[i].para !== words[start].para) {
            steps.push([start, i]);
            start = i;
          }
        }
      }
      step = Math.max(0, steps.findIndex(([a, b]) => keepWord >= a && keepWord < b));
    }

    function highlight(scroll) {
      box.querySelectorAll(".w.on").forEach((s) => s.classList.remove("on"));
      const range = steps[step];
      if (!range) return;
      for (let i = range[0]; i < range[1]; i++) spans[i].classList.add("on");
      if (scroll) {
        // 지금 줄이 상자 위쪽 3분의 1 지점에 오도록 부드럽게 따라갑니다.
        const target = spans[range[0]].offsetTop - box.clientHeight / 3;
        box.scrollTo({ top: Math.max(0, target), behavior: playing ? "smooth" : "auto" });
      }
    }

    function status() {
      const i = wordIndex();
      $(".rsvp-progress .bar").style.width = (words.length ? (i / words.length) * 100 : 0) + "%";
      $(".pos").textContent = (i + 1).toLocaleString() + " / " + words.length.toLocaleString() + " 단어";
      $(".eta").textContent = "남은 시간 약 " + RL.formatDuration(((words.length - i) / settings.wpm) * 60000);
      playBtn.textContent = playing ? "❚❚" : "▶";
    }

    function delay() {
      const [a, b] = steps[step];
      const last = words[b - 1];
      let f = b - a;
      if (last.paraEnd) f += 1.2;
      else if (last.sentenceEnd && settings.unit === "chunk") f += 0.6;
      return (60000 / settings.wpm) * f;
    }

    function tick() {
      highlight(true);
      status();
      timer = setTimeout(() => {
        if (step >= steps.length - 1) {
          pause();
          return;
        }
        step++;
        if (step % 5 === 0) savePos();
        tick();
      }, delay());
    }
    function play() {
      if (step >= steps.length - 1) step = 0;
      playing = true;
      box.classList.add("playing");
      tick();
    }
    function pause() {
      playing = false;
      clearTimeout(timer);
      box.classList.remove("playing");
      savePos();
      status();
    }
    function toggle() {
      playing ? pause() : play();
    }
    function goStep(n) {
      clearTimeout(timer);
      step = Math.max(0, Math.min(steps.length - 1, n));
      savePos();
      if (playing) tick();
      else {
        highlight(true);
        status();
      }
    }
    function goWord(i) {
      const n = steps.findIndex(([a, b]) => i >= a && i < b);
      if (n >= 0) goStep(n);
    }

    function rebuild(redraw) {
      const keep = wordIndex();
      if (redraw) draw();
      buildSteps(keep);
      highlight(true);
      status();
    }

    // ---- 이벤트 ----
    const actions = {
      toggle,
      restart: () => goStep(0),
      prev: () => goStep(step - 1),
      next: () => goStep(step + 1),
    };
    host.querySelectorAll("[data-act]").forEach((b) =>
      b.addEventListener("click", () => {
        actions[b.dataset.act]();
        box.focus({ preventScroll: true });
      })
    );
    box.addEventListener("click", (e) => {
      const w = e.target.closest(".w");
      if (w) goWord(+w.dataset.i);
    });
    $(".rsvp-progress").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      goWord(Math.floor(((e.clientX - r.left) / r.width) * words.length));
    });

    const wpm = $(".wpm");
    const setWpm = (v) => {
      settings.wpm = Math.max(60, Math.min(1200, v));
      wpm.value = settings.wpm;
      $(".wpm-val").textContent = settings.wpm;
      saveSettings();
      status();
    };
    wpm.addEventListener("input", () => setWpm(+wpm.value));

    const chunk = $(".chunk");
    const syncChunk = () => {
      $(".chunk-val").textContent = settings.chunk;
      $(".chunk-field").hidden = settings.unit !== "chunk";
    };
    chunk.value = settings.chunk;
    chunk.addEventListener("input", () => {
      settings.chunk = +chunk.value;
      saveSettings();
      syncChunk();
      rebuild(false);
    });

    const bind = (sel, key, redraw, num) => {
      const el = $(sel);
      el.value = settings[key];
      el.addEventListener(el.type === "range" ? "input" : "change", () => {
        settings[key] = num ? +el.value : el.value;
        saveSettings();
        syncChunk();
        if (key === "style") box.dataset.style = settings.style;
        else rebuild(redraw);
      });
    };
    bind(".unit", "unit", false);
    bind(".style", "style", false);
    bind(".bionic", "bionic", true, true);
    bind(".font", "fontSize", true, true);

    function onKey(e) {
      const t = e.target;
      const k = e.key;
      if (t.closest("textarea, input[type=text], input[type=checkbox], [contenteditable]")) return;
      if (k !== " " && t.closest("input, select")) return;
      const map = {
        " ": toggle,
        ArrowLeft: actions.prev,
        ArrowRight: actions.next,
        ArrowUp: () => setWpm(settings.wpm + 20),
        ArrowDown: () => setWpm(settings.wpm - 20),
      };
      if (map[k]) {
        e.preventDefault();
        map[k]();
      }
    }
    document.addEventListener("keydown", onKey);

    // 창 크기가 바뀌면 줄 나눔이 달라지므로 다시 계산합니다.
    let lastWidth = 0;
    const ro = new ResizeObserver(() => {
      if (box.clientWidth !== lastWidth) {
        lastWidth = box.clientWidth;
        if (settings.unit === "line") rebuild(false);
      }
    });

    draw();
    setWpm(settings.wpm);
    syncChunk();
    buildSteps(savedPos);
    highlight(true);
    status();
    lastWidth = box.clientWidth;
    ro.observe(box);

    return {
      destroy() {
        pause();
        ro.disconnect();
        document.removeEventListener("keydown", onKey);
        host.innerHTML = "";
      },
    };
  }

  RL.registerMode({
    id: "pacer",
    label: "시선 유도 읽기",
    description: "글 전체를 보면서 하이라이트가 움직이는 대로 눈이 따라갑니다. 줄 단위나 몇 단어 단위로 움직일 수 있어요.",
    ready: true,
    mount,
  });
})();
