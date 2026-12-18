// 눈 훈련: 슐테 표
// 가운데를 바라본 채 흩어진 숫자 1, 2, 3 … 을 순서대로 빨리 찾아 누릅니다. 주변 시야(한눈에 보는 폭)를 넓혀 줍니다.
(function () {
  const RL = window.ReadLab;
  RL.trainers = RL.trainers || [];

  function mount(host) {
    const settings = Object.assign({ size: 5, dot: true, shuffleColors: false }, RL.store.get("schulte:settings", {}));
    let next = 1;
    let startedAt = 0;
    let clock = null;
    let mistakes = 0;

    host.innerHTML = `
      <div class="schulte">
        <div class="schulte-side">
          <p class="muted">표 가운데 점을 바라보고, 눈을 크게 움직이지 말고 <b>1부터 순서대로</b> 숫자를 찾아 누르세요.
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
          <div class="schulte-stats">
            <div><span>찾을 숫자</span><b class="next">1</b></div>
            <div><span>시간</span><b class="time">0:00.0</b></div>
            <div><span>실수</span><b class="miss">0</b></div>
            <div><span>최고 기록</span><b class="best">-</b></div>
          </div>
          <button class="btn primary big restart">새 표</button>
          <p class="schulte-msg" aria-live="polite"></p>
        </div>
        <div class="schulte-grid" role="grid" aria-label="숫자 표"></div>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const grid = $(".schulte-grid");

    const bestKey = () => "schulte:best:" + settings.size;
    const fmt = (ms) => {
      const s = ms / 1000;
      return Math.floor(s / 60) + ":" + (s % 60).toFixed(1).padStart(4, "0");
    };
    function showBest() {
      const b = RL.store.get(bestKey(), 0);
      $(".best").textContent = b ? fmt(b) : "-";
    }

    function newGrid() {
      clearInterval(clock);
      next = 1;
      mistakes = 0;
      startedAt = 0;
      const n = settings.size * settings.size;
      const nums = Array.from({ length: n }, (_, i) => i + 1);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [nums[i], nums[j]] = [nums[j], nums[i]];
      }
      grid.style.setProperty("--n", settings.size);
      grid.classList.toggle("with-dot", settings.dot);
      grid.textContent = "";
      nums.forEach((v) => {
        const b = document.createElement("button");
        b.className = "cell";
        b.textContent = v;
        b.dataset.v = v;
        if (settings.shuffleColors) b.style.color = `hsl(${Math.floor(Math.random() * 360)} 60% 45%)`;
        grid.appendChild(b);
      });
      $(".next").textContent = 1;
      $(".time").textContent = fmt(0);
      $(".miss").textContent = 0;
      $(".schulte-msg").textContent = "";
      showBest();
    }

    grid.addEventListener("click", (e) => {
      const cell = e.target.closest(".cell");
      if (!cell || cell.classList.contains("done") || next > settings.size ** 2) return;
      if (+cell.dataset.v === next) {
        if (next === 1) {
          startedAt = performance.now();
          clock = setInterval(() => ($(".time").textContent = fmt(performance.now() - startedAt)), 100);
        }
        cell.classList.add("done");
        next++;
        $(".next").textContent = next <= settings.size ** 2 ? next : "끝";
        if (next > settings.size ** 2) finish();
      } else {
        mistakes++;
        $(".miss").textContent = mistakes;
        cell.classList.remove("wrong");
        void cell.offsetWidth; // 애니메이션 다시 시작
        cell.classList.add("wrong");
      }
    });

    function finish() {
      clearInterval(clock);
      const ms = performance.now() - startedAt;
      $(".time").textContent = fmt(ms);
      const best = RL.store.get(bestKey(), 0);
      const msg = $(".schulte-msg");
      if (!best || ms < best) {
        RL.store.set(bestKey(), Math.round(ms));
        msg.textContent = `새 최고 기록! ${fmt(ms)}` + (mistakes ? ` (실수 ${mistakes}번)` : "");
      } else msg.textContent = `${fmt(ms)} 걸렸어요. 최고 기록은 ${fmt(best)}이에요.`;
      showBest();
    }

    const save = () => RL.store.set("schulte:settings", settings);
    $(".size").value = settings.size;
    $(".size").addEventListener("change", (e) => {
      settings.size = +e.target.value;
      save();
      newGrid();
    });
    $(".dot").checked = settings.dot;
    $(".dot").addEventListener("change", (e) => {
      settings.dot = e.target.checked;
      save();
      grid.classList.toggle("with-dot", settings.dot);
    });
    $(".colors").checked = settings.shuffleColors;
    $(".colors").addEventListener("change", (e) => {
      settings.shuffleColors = e.target.checked;
      save();
      newGrid();
    });
    $(".restart").addEventListener("click", newGrid);

    newGrid();
    return { destroy() { clearInterval(clock); host.innerHTML = ""; } };
  }

  RL.trainers.push({ id: "schulte", label: "슐테 표", mount });
})();
