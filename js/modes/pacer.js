// 읽기 방식: 시선 유도 읽기 (페이서)
// 글을 보여주고, 하이라이트가 정해진 속도로 글을 따라 움직입니다. 눈은 하이라이트만 따라가면 됩니다.
// 긴 글도 가볍게 돌도록 지금 위치 앞뒤만 화면에 그립니다 (RL.wordView).
(function () {
  const RL = window.ReadLab;

  const DEFAULTS = {
    wpm: 300,
    unit: "line", // "line" 한 줄씩 | "chunk" 몇 단어씩
    chunk: 3,
    style: "highlight", // highlight 형광펜 | underline 밑줄 | focus 나머지 흐리게
    bionic: 0, // 0 끔, 0.35 ~ 0.65 앞부분 굵게
    fontSize: 20,
    scroll: "line", // "line" 한 줄씩 따라 내려가기 | "page" 한 페이지씩 넘기기
  };

  const mainHtml = `
    <div class="pacer mode-main">
      <div class="pacer-text" tabindex="0" aria-label="읽기 화면. 누르면 일시정지, 멈췄을 때 단어를 누르면 그 위치로 이동"></div>
      <div class="thin-bar"><i></i></div>
      <div class="dock overlay">
        <div class="rsvp-progress" title="클릭해서 원하는 위치로 이동"><div class="bar"></div></div>
        <div class="rsvp-status"><span class="pos"></span><span class="eta"></span></div>
        <div class="rsvp-controls">
          <button class="btn" data-act="restart" title="처음으로">⏮</button>
          <button class="btn" data-act="prev" title="이전 (←)">◀</button>
          <button class="btn primary play" data-act="toggle" title="시작/정지 (스페이스)">▶</button>
          <button class="btn" data-act="next" title="다음 (→)">▶▏</button>
        </div>
      </div>
    </div>`;

  const settingsHtml = `
    <div class="rsvp-settings">
      <label class="field wide">
        <span>속도 <b class="wpm-val"></b> 단어/분</span>
        <input type="range" class="wpm" min="60" max="1200" step="10" data-steps="150 200 250 300 350 400 500 600 800 1000" />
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
        <input type="range" class="chunk" min="1" max="6" step="1" data-steps="1 2 3 4 5 6" />
      </label>
      <label class="field">
        <span>화면 넘김</span>
        <select class="scroll">
          <option value="line">한 줄씩 따라 내려가기</option>
          <option value="page">한 페이지씩 넘기기</option>
        </select>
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
        <input type="range" class="font" min="14" max="40" step="1" data-steps="16 20 24 30 36" data-labels="작게,보통,크게,더 크게,최대" />
      </label>
    </div>
    <p class="kbd-help">단축키: 스페이스 시작/정지 · ←/→ 한 칸 이동 · ↑/↓ 속도 ±20 · 읽는 중 글을 누르면 일시정지 · 멈췄을 때 단어를 누르면 그 위치로 이동</p>`;

  function mount(host, doc, api) {
    host.innerHTML = mainHtml;
    api.settingsHost.innerHTML = settingsHtml;
    const $ = (s) => host.querySelector(s) || api.settingsHost.querySelector(s);
    const words = doc.words;
    const settings = Object.assign({}, DEFAULTS, api.store.get("settings", {}));
    const box = $(".pacer-text");
    const playBtn = $(".play");
    const root = host.querySelector(".mode-main");

    let cur = Math.min(api.position.get(), Math.max(0, words.length - 1)); // 지금 단어 위치 (기준)
    let steps = []; // 지금 그려진 범위 안의 [시작, 끝) 목록
    let step = 0;
    let playing = false;
    let timer = null;
    let lit = [];

    box.style.fontSize = settings.fontSize + "px";
    box.dataset.style = settings.style;
    const view = RL.wordView(box, words, { bionic: +settings.bionic || 0, before: 400, size: 2000 });

    function saveSettings() {
      api.store.set("settings", settings);
    }

    // 그려진 범위 안에서 단계를 나눕니다. 한 줄씩은 실제 화면의 줄을 기준으로 합니다.
    function buildSteps() {
      const [a, b] = view.range();
      const spans = view.spans();
      steps = [];
      if (settings.unit === "line") {
        let start = a;
        for (let i = a + 1; i <= b; i++) {
          if (i === b || spans[i - a].offsetTop !== spans[start - a].offsetTop) {
            steps.push([start, i]);
            start = i;
          }
        }
      } else {
        let start = a;
        for (let i = a + 1; i <= b; i++) {
          if (i === b || i - start >= settings.chunk || words[i].para !== words[start].para) {
            steps.push([start, i]);
            start = i;
          }
        }
      }
      step = Math.max(0, steps.findIndex(([s, e]) => cur >= s && cur < e));
    }

    // cur 가 그려진 범위 가장자리에 가까우면 창을 옮겨 다시 그립니다.
    function ensureRendered(force) {
      const [a, b] = view.range();
      const nearEnd = b < words.length && cur > b - 300;
      const nearStart = a > 0 && cur < a + 50;
      if (force || b === 0 || cur < a || cur >= b || nearEnd || nearStart) {
        view.renderAround(cur);
        lit = [];
        buildSteps();
      }
    }

    function highlight(smooth) {
      lit.forEach((s) => s.classList.remove("on"));
      lit = [];
      const range = steps[step];
      if (!range) return;
      for (let i = range[0]; i < range[1]; i++) {
        const s = view.span(i);
        if (s) {
          s.classList.add("on");
          lit.push(s);
        }
      }
      const first = view.span(range[0]);
      if (first && settings.scroll === "page") {
        // 책처럼: 하이라이트가 화면 아래로 벗어나거나 위에 있으면 그 줄이 맨 위에 오도록 한 번에 넘깁니다.
        const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
        const last = lit[lit.length - 1] || first;
        const top = first.offsetTop - box.scrollTop;
        const bottom = last.offsetTop + last.offsetHeight - box.scrollTop;
        if (top < 0 || bottom > box.clientHeight - 4) box.scrollTo({ top: Math.max(0, first.offsetTop - pad), behavior: "auto" });
      } else if (first) {
        // 지금 줄이 상자 위쪽 3분의 1 지점에 오도록 따라갑니다.
        const target = first.offsetTop - box.clientHeight / 3;
        box.scrollTo({ top: Math.max(0, target), behavior: smooth ? "smooth" : "auto" });
      }
    }

    function status() {
      const pct = (words.length ? (cur / words.length) * 100 : 0) + "%";
      $(".rsvp-progress .bar").style.width = pct;
      host.querySelector(".thin-bar i").style.width = pct;
      root.classList.toggle("playing", playing);
      $(".pos").textContent = (cur + 1).toLocaleString() + " / " + words.length.toLocaleString() + " 단어";
      $(".eta").textContent = "남은 시간 약 " + RL.formatDuration(((words.length - cur) / settings.wpm) * 60000);
      playBtn.textContent = playing ? "❚❚" : "▶";
    }

    function show(smooth) {
      ensureRendered();
      highlight(smooth);
      status();
    }

    function delay() {
      const [a, b] = steps[step];
      const last = words[b - 1];
      let f = b - a;
      if (last.paraEnd) f += 1.2;
      else if (last.sentenceEnd && settings.unit === "chunk") f += 0.6;
      return (60000 / settings.wpm) * f;
    }

    let sinceSave = 0;
    function advance() {
      const next = steps[step][1];
      if (next >= words.length) return false;
      cur = next;
      if (step < steps.length - 1 && steps[step + 1][0] === next) step++;
      else ensureRendered(true);
      if (++sinceSave >= 5) {
        sinceSave = 0;
        api.position.set(cur);
      }
      return true;
    }

    function tick() {
      show(true);
      timer = setTimeout(() => {
        if (!advance()) {
          pause();
          return;
        }
        tick();
      }, delay());
    }
    function play() {
      if (cur >= words.length - 1) {
        cur = 0;
        ensureRendered(true);
      }
      playing = true;
      root.classList.add("playing");
      tick();
    }
    function pause() {
      playing = false;
      clearTimeout(timer);
      root.classList.remove("playing");
      api.position.set(cur);
      status();
    }
    function toggle() {
      playing ? pause() : play();
    }
    function goWord(i) {
      clearTimeout(timer);
      cur = Math.max(0, Math.min(words.length - 1, i));
      ensureRendered();
      step = Math.max(0, steps.findIndex(([s, e]) => cur >= s && cur < e));
      cur = steps[step] ? steps[step][0] : cur;
      api.position.set(cur);
      if (playing) tick();
      else show(false);
    }
    function prev() {
      if (step > 0) goWord(steps[step - 1][0]);
      else goWord(cur - 1);
    }
    function next() {
      goWord(steps[step] ? steps[step][1] : cur + 1);
    }

    // ---- 이벤트 ----
    const actions = { toggle, restart: () => goWord(0), prev, next };
    host.querySelectorAll("[data-act]").forEach((b) =>
      b.addEventListener("click", () => {
        actions[b.dataset.act]();
        box.focus({ preventScroll: true });
      })
    );
    // 읽는 중에 글을 누르면 일시정지, 멈춘 상태에서 단어를 누르면 그 위치로 이동합니다.
    box.addEventListener("click", (e) => {
      if (playing) return pause();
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

    const syncChunk = () => {
      $(".chunk-val").textContent = settings.chunk;
      $(".chunk-field").hidden = settings.unit !== "chunk";
    };
    function relayout() {
      buildSteps();
      highlight(false);
      status();
    }

    const bind = (sel, key, after, num) => {
      const el = $(sel);
      el.value = settings[key];
      el.addEventListener(el.type === "range" ? "input" : "change", () => {
        settings[key] = num ? +el.value : el.value;
        saveSettings();
        syncChunk();
        after();
      });
    };
    bind(".chunk", "chunk", relayout, true);
    bind(".unit", "unit", relayout);
    bind(".style", "style", () => (box.dataset.style = settings.style));
    bind(".scroll", "scroll", () => highlight(false));
    bind(
      ".bionic",
      "bionic",
      () => {
        view.setBionic(+settings.bionic || 0);
        lit = []; // 다시 그려서 예전 <span> 은 없어졌습니다
        relayout();
      },
      true
    );
    bind(
      ".font",
      "fontSize",
      () => {
        box.style.fontSize = settings.fontSize + "px";
        relayout();
      },
      true
    );

    function onKey(e) {
      const t = e.target;
      const k = e.key;
      if (t.closest("textarea, input[type=text], input[type=checkbox], [contenteditable]")) return;
      if (k !== " " && t.closest("input, select")) return;
      const map = {
        " ": toggle,
        ArrowLeft: prev,
        ArrowRight: next,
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
        relayout();
      }
    });

    setWpm(settings.wpm);
    syncChunk();
    ensureRendered(true);
    highlight(false);
    status();
    lastWidth = box.clientWidth;
    ro.observe(box);

    return {
      pause() {
        if (playing) pause();
      },
      destroy() {
        pause();
        ro.disconnect();
        view.destroy();
        document.removeEventListener("keydown", onKey);
        host.innerHTML = "";
        api.settingsHost.innerHTML = "";
      },
    };
  }

  RL.registerMode({
    id: "pacer",
    label: "시선 유도 읽기",
    description: "글을 보면서 하이라이트가 움직이는 대로 눈이 따라갑니다.",
    ready: true,
    mount,
  });
})();
