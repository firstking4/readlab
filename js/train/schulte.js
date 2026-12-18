// 눈 훈련: 슐테 표
// 가운데를 바라본 채 흩어진 숫자 1, 2, 3 … 을 순서대로 빨리 찾아 누릅니다. 주변 시야(한눈에 보는 폭)를 넓혀 줍니다.
// 화면은 두 개입니다: ① 설정·기록 화면 → "새 표" → ② 숫자 표 화면 (스크롤 없이 화면 전체를 씀)
(function () {
  const RL = window.ReadLab;
  RL.trainers = RL.trainers || [];

  const fmt = (ms) => {
    const s = ms / 1000;
    return Math.floor(s / 60) + ":" + (s % 60).toFixed(1).padStart(4, "0");
  };

  function mount(host) {
    const settings = Object.assign({ size: 5, dot: true, shuffleColors: false }, RL.store.get("schulte:settings", {}));
    const save = () => RL.store.set("schulte:settings", settings);
    const bestKey = (n) => "schulte:best:" + n;

    // ---------- ① 설정 화면 ----------
    host.innerHTML = `
      <div class="schulte-setup">
        <p class="muted">숫자 표 가운데 점을 바라보고, 눈을 크게 움직이지 말고 <b>1부터 순서대로</b> 숫자를 찾아 누르세요.
        익숙해지면 표를 키워 보세요.</p>
        <div class="rsvp-settings">
          <label class="field">
            <span>표 크기</span>
            <select class="size">
              <option value="3">3 × 3</option>
              <option value="4">4 × 4</option>
              <option value="5">5 × 5</option>
              <option value="6">6 × 6</option>
              <option value="7">7 × 7</option>
            </select>
          </label>
          <label class="check"><input type="checkbox" class="dot" /> 가운데 점 표시</label>
          <label class="check"><input type="checkbox" class="colors" /> 칸마다 다른 색 (어렵게)</label>
        </div>
        <h4>크기별 최고 기록</h4>
        <div class="best-list"></div>
        <button class="btn primary big start">새 표 ▶</button>
      </div>`;
    const $ = (s) => host.querySelector(s);

    function renderBest() {
      $(".best-list").innerHTML = [3, 4, 5, 6, 7]
        .map((n) => {
          const b = RL.store.get(bestKey(n), 0);
          return `<div class="${n === settings.size ? "cur" : ""}"><span>${n}×${n}</span><b>${b ? fmt(b) : "-"}</b></div>`;
        })
        .join("");
    }
    $(".size").value = settings.size;
    $(".size").addEventListener("change", (e) => {
      settings.size = +e.target.value;
      save();
      renderBest();
    });
    $(".dot").checked = settings.dot;
    $(".dot").addEventListener("change", (e) => {
      settings.dot = e.target.checked;
      save();
    });
    $(".colors").checked = settings.shuffleColors;
    $(".colors").addEventListener("change", (e) => {
      settings.shuffleColors = e.target.checked;
      save();
    });
    $(".start").addEventListener("click", () => play());
    renderBest();

    // ---------- ② 숫자 표 화면 (화면 전체, 스크롤 없음) ----------
    let game = null;
    function play() {
      if (game) game.close();
      const n = settings.size;
      const total = n * n;
      let next = 1,
        startedAt = 0,
        mistakes = 0,
        clock = null,
        done = false;

      const el = document.createElement("div");
      el.className = "schulte-play";
      el.innerHTML = `
        <div class="sp-top">
          <button class="btn ghost sp-back" aria-label="설정으로">←</button>
          <div class="sp-stat"><span>찾을 숫자</span><b class="next">1</b></div>
          <div class="sp-stat"><span>시간</span><b class="time">0:00.0</b></div>
          <div class="sp-stat"><span>실수</span><b class="miss">0</b></div>
          <button class="btn ghost sp-new" aria-label="새 표">↻</button>
        </div>
        <div class="sp-area"><div class="schulte-grid" role="grid" aria-label="숫자 표"></div></div>
        <div class="sp-result" hidden>
          <div class="sp-card">
            <p class="sp-msg"></p>
            <div class="sp-btns">
              <button class="btn sp-back">설정으로</button>
              <button class="btn primary sp-new">새 표 ▶</button>
            </div>
          </div>
        </div>`;
      document.body.appendChild(el);
      document.body.classList.add("no-scroll");
      const q = (s) => el.querySelector(s);
      const grid = q(".schulte-grid");

      // 표를 화면에 들어가는 가장 큰 정사각형으로 맞춥니다.
      const area = q(".sp-area");
      function fit() {
        const side = Math.floor(Math.min(area.clientWidth, area.clientHeight));
        grid.style.width = grid.style.height = side + "px";
        grid.style.fontSize = Math.max(14, Math.floor((side / n) * 0.42)) + "px";
      }
      const ro = new ResizeObserver(fit);
      ro.observe(area);

      const nums = Array.from({ length: total }, (_, i) => i + 1);
      for (let i = total - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [nums[i], nums[j]] = [nums[j], nums[i]];
      }
      grid.style.setProperty("--n", n);
      grid.classList.toggle("with-dot", settings.dot);
      nums.forEach((v) => {
        const b = document.createElement("button");
        b.className = "cell";
        b.textContent = v;
        b.dataset.v = v;
        if (settings.shuffleColors) b.style.color = `hsl(${Math.floor(Math.random() * 360)} 60% 45%)`;
        grid.appendChild(b);
      });

      // 누르는 즉시 반응하도록 pointerdown 을 씁니다 (휴대폰에서 click 은 늦고 스크롤과 헷갈림).
      grid.addEventListener("pointerdown", (e) => {
        const cell = e.target.closest(".cell");
        if (!cell || done || cell.classList.contains("done")) return;
        e.preventDefault();
        if (+cell.dataset.v === next) {
          if (next === 1) {
            startedAt = performance.now();
            clock = setInterval(() => (q(".time").textContent = fmt(performance.now() - startedAt)), 100);
          }
          cell.classList.add("done");
          next++;
          q(".next").textContent = next <= total ? next : "끝";
          if (next > total) finish();
        } else {
          mistakes++;
          q(".miss").textContent = mistakes;
          cell.classList.remove("wrong");
          void cell.offsetWidth; // 흔들림 애니메이션 다시 시작
          cell.classList.add("wrong");
        }
      });

      function finish() {
        done = true;
        clearInterval(clock);
        const ms = performance.now() - startedAt;
        q(".time").textContent = fmt(ms);
        const best = RL.store.get(bestKey(n), 0);
        let msg;
        if (!best || ms < best) {
          RL.store.set(bestKey(n), Math.round(ms));
          msg = `새 최고 기록! <b>${fmt(ms)}</b>`;
        } else msg = `<b>${fmt(ms)}</b> 걸렸어요<br><small>최고 기록 ${fmt(best)}</small>`;
        if (mistakes) msg += `<br><small>실수 ${mistakes}번</small>`;
        q(".sp-msg").innerHTML = msg;
        q(".sp-result").hidden = false;
      }

      function close() {
        clearInterval(clock);
        ro.disconnect();
        el.remove();
        document.body.classList.remove("no-scroll");
        game = null;
        renderBest();
      }
      el.querySelectorAll(".sp-back").forEach((b) => b.addEventListener("click", close));
      el.querySelectorAll(".sp-new").forEach((b) => b.addEventListener("click", () => play()));
      game = { close };
      fit();
    }

    return {
      destroy() {
        if (game) game.close();
        host.innerHTML = "";
      },
    };
  }

  RL.trainers.push({ id: "schulte", label: "슐테 표", mount });
})();
