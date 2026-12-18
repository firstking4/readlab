// 읽기 방식: 속도 측정 + 이해도 퀴즈
// 평소처럼 글을 읽고 "다 읽었어요"를 누르면 분당 단어 수를 재고, 퀴즈로 이해도를 확인해 기록합니다.
(function () {
  const RL = window.ReadLab;
  const SHORT = 300; // "짧게" 구간의 목표 단어 수
  const MAX_Q = 5;

  // 퀴즈 기록은 모든 글에 걸쳐 쌓이도록 공통 저장소에 둡니다.
  const HISTORY_KEY = "speed:history";
  const history = {
    all: () => RL.store.get(HISTORY_KEY, []),
    add(rec) {
      const h = history.all();
      h.push(rec);
      RL.store.set(HISTORY_KEY, h.slice(-200));
    },
  };

  // 문단별 시작 단어 위치와, 퀴즈 문제가 어느 문단에 근거하는지 계산합니다.
  function paragraphs(words) {
    const out = [];
    words.forEach((w, i) => {
      if (!out[w.para]) out[w.para] = { start: i, text: [] };
      out[w.para].text.push(w.text);
    });
    return out.map((p) => ({ start: p.start, text: p.text.join(" ") }));
  }
  function questionPara(paras, q) {
    const needle = q.find.replace(/\s+/g, " ");
    return paras.findIndex((p) => p.text.includes(needle));
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function mount(host, doc, api) {
    const words = doc.words;
    const paras = paragraphs(words);
    const settings = Object.assign({ length: "short", bionic: 0, fontSize: 20 }, api.store.get("settings", {}));
    let state = null; // { endPara, wordsCount, startedAt, seconds }

    // 짧게: 처음부터 문단을 이어 붙여 300단어를 넘는 지점까지
    const ALL_LIMIT = 5000; // 이보다 긴 글은 "전체" 측정을 내지 않습니다
    function segmentEnd(len) {
      len = len || settings.length;
      if (len === "all" && words.length > ALL_LIMIT) len = "mid";
      if (len === "all") return paras.length - 1;
      const target = len === "mid" ? 1000 : SHORT;
      // 문단이 아주 긴 글도 있으므로 목표 단어 수를 넘는 첫 문단에서 끊습니다.
      for (let p = 0; p < paras.length; p++) {
        const end = p + 1 < paras.length ? paras[p + 1].start : words.length;
        if (end >= target) return p;
      }
      return paras.length - 1;
    }
    function segmentWords(endPara) {
      return endPara + 1 < paras.length ? paras[endPara + 1].start : words.length;
    }

    // ---------- 1. 시작 화면 ----------
    function showIntro() {
      const endShort = segmentWords(segmentEnd("short"));
      const endMid = segmentWords(segmentEnd("mid"));
      if (settings.length === "all" && words.length > ALL_LIMIT) settings.length = "mid";
      host.innerHTML = `
        <div class="speed">
          <div class="speed-card">
            <h4>평소처럼 읽고, 다 읽으면 버튼을 누르세요</h4>
            <p class="muted">읽은 시간으로 분당 단어 수를 재고, 끝나면 내용 확인 문제를 풀어요.
            ${doc.quiz && doc.quiz.length ? "" : "이 글에는 준비된 문제가 없어서, 대신 이해한 정도를 직접 골라요."}</p>
            <div class="rsvp-settings">
              <label class="field">
                <span>읽을 분량</span>
                <select class="len">
                  <option value="short">앞부분 (약 ${endShort.toLocaleString()}단어)</option>
                  ${endMid > endShort ? `<option value="mid">앞부분 (약 ${endMid.toLocaleString()}단어)</option>` : ""}
                  ${words.length <= ALL_LIMIT && words.length > endMid ? `<option value="all">전체 (${words.length.toLocaleString()}단어)</option>` : ""}
                </select>
              </label>
              <label class="field">
                <span>앞부분 굵게 (바이오닉)</span>
                <select class="bionic">
                  <option value="0">끔</option>
                  <option value="0.5">켬</option>
                </select>
              </label>
              <label class="field"><span>글자 크기</span><input type="range" class="font" min="14" max="34" step="1" data-steps="16 20 24 28 34" data-labels="작게,보통,크게,더 크게,최대" /></label>
            </div>
            <button class="btn primary big start">측정 시작</button>
          </div>
          <div class="speed-history"></div>
        </div>`;
      const $ = (s) => host.querySelector(s);
      $(".len").value = settings.length;
      if (!$(".len").value) $(".len").value = "short";
      $(".bionic").value = settings.bionic;
      $(".font").value = settings.fontSize;
      $(".len").addEventListener("change", (e) => save({ length: e.target.value }));
      $(".bionic").addEventListener("change", (e) => save({ bionic: +e.target.value }));
      $(".font").addEventListener("input", (e) => save({ fontSize: +e.target.value }));
      $(".start").addEventListener("click", startReading);
      RL.stepButtons(host);
      renderHistory($(".speed-history"));
    }
    function save(patch) {
      Object.assign(settings, patch);
      api.store.set("settings", settings);
    }

    // ---------- 2. 읽는 중 ----------
    let clock = null;
    function startReading() {
      const endPara = segmentEnd();
      let count = segmentWords(endPara);
      // 문단 하나가 아주 길면 목표 분량 뒤 첫 문장 끝에서 자릅니다.
      const target = { short: SHORT, mid: 1000 }[settings.length];
      if (target && count > target * 1.5) {
        let i = target;
        while (i < count - 1 && !words[i - 1].sentenceEnd) i++;
        count = i;
      }
      state = { endPara, wordsCount: count, startedAt: performance.now() };
      host.innerHTML = `
        <div class="speed">
          <div class="speed-bar">
            <span class="muted">${state.wordsCount.toLocaleString()}단어 · 경과 <b class="elapsed">0:00</b></span>
            <span>
              <button class="btn cancel">취소</button>
              <button class="btn primary done">다 읽었어요</button>
            </span>
          </div>
          <div class="pacer-text speed-text" tabindex="0"></div>
          <div class="speed-bar end"><span></span><button class="btn primary done">다 읽었어요</button></div>
        </div>`;
      const box = host.querySelector(".speed-text");
      box.style.fontSize = settings.fontSize + "px";
      RL.renderWords(box, words.slice(0, state.wordsCount), settings.bionic);
      box.focus({ preventScroll: true });
      const el = host.querySelector(".elapsed");
      clock = setInterval(() => {
        el.textContent = RL.formatDuration(performance.now() - state.startedAt);
      }, 500);
      host.querySelectorAll(".done").forEach((b) => b.addEventListener("click", finishReading));
      host.querySelector(".cancel").addEventListener("click", () => {
        clearInterval(clock);
        showIntro();
      });
    }

    function finishReading() {
      clearInterval(clock);
      state.seconds = (performance.now() - state.startedAt) / 1000;
      state.wpm = Math.round(state.wordsCount / (state.seconds / 60));
      const qs = (doc.quiz || []).filter((q) => {
        const p = questionPara(paras, q);
        return p >= 0 && p <= state.endPara;
      });
      if (qs.length) showQuiz(shuffle(qs).slice(0, MAX_Q));
      else showSelfRate();
    }

    // ---------- 3. 퀴즈 ----------
    function showQuiz(qs) {
      // 보기 순서를 섞되 정답 위치를 기억해 둡니다.
      const items = qs.map((q) => {
        const order = shuffle(q.choices.map((c, i) => i));
        return { q: q.q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer) };
      });
      host.innerHTML = `
        <div class="speed">
          <div class="speed-card">
            <h4>내용 확인 (${items.length}문제)</h4>
            <p class="muted">읽은 시간: ${RL.formatDuration(state.seconds * 1000)} · 다시 보지 말고 기억나는 대로 고르세요.</p>
            <ol class="quiz">
              ${items
                .map(
                  (it, n) => `<li><p>${RL.esc(it.q)}</p>${it.choices
                    .map(
                      (c, i) =>
                        `<label class="choice"><input type="radio" name="q${n}" value="${i}" /> ${RL.esc(c)}</label>`
                    )
                    .join("")}</li>`
                )
                .join("")}
            </ol>
            <p class="error quiz-error" hidden>모든 문제에 답해 주세요.</p>
            <button class="btn primary big submit">채점하기</button>
          </div>
        </div>`;
      host.querySelector(".submit").addEventListener("click", () => {
        const picks = items.map((it, n) => {
          const c = host.querySelector(`input[name="q${n}"]:checked`);
          return c ? +c.value : null;
        });
        if (picks.includes(null)) {
          host.querySelector(".quiz-error").hidden = false;
          return;
        }
        const correct = picks.filter((p, n) => p === items[n].answer).length;
        showResult(correct / items.length, `${correct} / ${items.length} 정답`, items, picks);
      });
    }

    function showSelfRate() {
      host.innerHTML = `
        <div class="speed">
          <div class="speed-card">
            <h4>얼마나 이해했나요?</h4>
            <p class="muted">읽은 시간: ${RL.formatDuration(state.seconds * 1000)}</p>
            <div class="rate">
              ${[
                ["거의 모름", 0.2],
                ["조금", 0.4],
                ["절반쯤", 0.6],
                ["대부분", 0.8],
                ["완전히", 1],
              ]
                .map(([l, v]) => `<button class="btn" data-v="${v}">${l}</button>`)
                .join("")}
            </div>
          </div>
        </div>`;
      host.querySelectorAll(".rate .btn").forEach((b) =>
        b.addEventListener("click", () => showResult(+b.dataset.v, "직접 평가: " + b.textContent))
      );
    }

    // ---------- 4. 결과 ----------
    function showResult(score, scoreLabel, items, picks) {
      const effective = Math.round(state.wpm * score);
      const prev = history.all().filter((r) => r.docId === doc.id);
      // 훑어보기만 하고 누른 경우는 기록을 망치지 않도록 저장하지 않습니다.
      const tooFast = state.wpm > 1500;
      if (!tooFast) history.add({
        date: today(),
        docId: doc.id,
        title: doc.title,
        words: state.wordsCount,
        seconds: Math.round(state.seconds),
        wpm: state.wpm,
        score: Math.round(score * 100) / 100,
        effective,
        bionic: !!settings.bionic,
      });
      const best = prev.reduce((m, r) => Math.max(m, r.effective), 0);
      const review = items
        ? `<details class="review"><summary>문제 다시 보기</summary><ol>${items
            .map(
              (it, n) =>
                `<li class="${picks[n] === it.answer ? "ok" : "ng"}">${RL.esc(it.q)} — 정답: <b>${RL.esc(
                  it.choices[it.answer]
                )}</b>${picks[n] === it.answer ? "" : ` (고른 답: ${RL.esc(it.choices[picks[n]])})`}</li>`
            )
            .join("")}</ol></details>`
        : "";
      host.innerHTML = `
        <div class="speed">
          <div class="speed-card result">
            <div class="stats">
              <div><b>${state.wpm.toLocaleString()}</b><span>단어/분</span></div>
              <div><b>${Math.round(score * 100)}%</b><span>${RL.esc(scoreLabel)}</span></div>
              <div><b>${effective.toLocaleString()}</b><span>실질 속도 (속도 × 이해도)</span></div>
            </div>
            <p class="muted">${
              tooFast
                ? "분당 1,500단어가 넘어서 기록에 남기지 않았어요. 끝까지 읽고 눌러 주세요."
                : best && effective > best
                ? "이 글에서 가장 좋은 기록이에요!"
                : best
                ? `이 글의 최고 실질 속도는 ${best.toLocaleString()}이에요.`
                : "첫 기록이에요. 다른 방식으로 연습한 뒤 다시 재 보세요."
            }</p>
            ${review}
            <button class="btn primary big again">다시 측정</button>
          </div>
          <div class="speed-history"></div>
        </div>`;
      host.querySelector(".again").addEventListener("click", showIntro);
      renderHistory(host.querySelector(".speed-history"));
    }

    function renderHistory(el) {
      const h = history.all().slice(-10).reverse();
      if (!h.length) {
        el.innerHTML = `<p class="muted">아직 기록이 없어요.</p>`;
        return;
      }
      const max = Math.max(...h.map((r) => r.wpm));
      el.innerHTML = `
        <h4>최근 기록</h4>
        <div class="hist">
          ${h
            .map(
              (r) => `
            <div class="hist-row">
              <span class="hist-label">${RL.esc(r.date.slice(5))} · ${RL.esc(r.title)}</span>
              <span class="hist-bar"><i class="wpm" style="width:${(r.wpm / max) * 100}%"></i><i class="eff" style="width:${
                (r.effective / max) * 100
              }%"></i></span>
              <span class="hist-num">${r.wpm} / <b>${r.effective}</b></span>
            </div>`
            )
            .join("")}
        </div>
        <p class="muted small">막대: 연한색 = 단어/분, 진한색 = 실질 속도</p>`;
    }

    api.settingsHost.innerHTML = `<p class="muted">읽을 분량, 바이오닉, 글자 크기는 측정 시작 화면에서 고를 수 있어요.</p>`;
    host.classList.add("scroll-host");
    showIntro();
    return {
      destroy() {
        clearInterval(clock);
        host.classList.remove("scroll-host");
        host.innerHTML = "";
        api.settingsHost.innerHTML = "";
      },
    };
  }

  RL.registerMode({
    id: "speed",
    label: "속도 측정",
    description: "평소 읽는 속도를 재고, 내용 확인 문제로 얼마나 이해했는지 함께 기록합니다.",
    ready: true,
    mount,
  });
})();
