// readlab 공통 기능: 텍스트 나누기, 설정 저장, 읽기 방식(모드) 등록.
// 새 읽기 방식은 js/modes/ 에 파일을 하나 만들고 ReadLab.registerMode() 로 등록하면 됩니다.
(function () {
  const RL = (window.ReadLab = window.ReadLab || {});

  /**
   * 문단 나누는 방법을 정합니다.
   * - 프로젝트 구텐베르크처럼 한 문단을 여러 줄로 끊어 쓴 글(하드랩)은 빈 줄을 문단 경계로 봅니다.
   * - 한국 txt 소설처럼 한 줄이 한 문단인 글은 줄바꿈마다 문단으로 봅니다.
   */
  function isHardWrapped(lines) {
    const sample = lines.filter((l) => l.trim()).slice(0, 400);
    if (sample.length < 8) return false;
    const ends = sample.filter((l) => /[.!?…。？！"'”’)\]>」』:]\s*$/.test(l)).length;
    const lens = sample.map((l) => l.length).sort((a, b) => a - b);
    const median = lens[lens.length >> 1];
    return ends / sample.length < 0.4 && median < 100;
  }

  /**
   * 본문을 읽기 단위(단어/어절) 목록으로 나눕니다.
   * 각 단어는 { text, para, sentenceEnd, paraEnd } 를 가집니다.
   */
  RL.tokenize = function (text) {
    const words = [];
    const norm = text.replace(/\r\n?/g, "\n");
    const lines = norm.split("\n");
    const paragraphs = (isHardWrapped(lines) ? norm.split(/\n\s*\n/) : lines)
      .map((p) => p.trim())
      .filter(Boolean);
    const endRe = /(?:[.!?…。？！]|\.\.\.)["'”’)\]>」』]*$/;
    for (let pi = 0; pi < paragraphs.length; pi++) {
      const parts = paragraphs[pi].split(/\s+/);
      for (let wi = 0; wi < parts.length; wi++) {
        const w = parts[wi];
        if (!w) continue;
        words.push({ text: w, para: pi, sentenceEnd: endRe.test(w), paraEnd: wi === parts.length - 1 });
      }
    }
    return words;
  };

  /** 문단 번호별로 단어 시작 위치를 모아 둡니다. */
  RL.paragraphStarts = function (words) {
    const starts = [];
    words.forEach((w, i) => {
      if (i === 0 || words[i - 1].para !== w.para) starts.push(i);
    });
    return starts;
  };

  // ---- 설정 저장 (localStorage) ----
  const KEY = "readlab:v1";
  function loadAll() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  function saveAll(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      /* 저장 공간이 없거나 막혀 있으면 조용히 넘어갑니다 */
    }
  }
  RL.store = {
    get(path, fallback) {
      const v = loadAll()[path];
      return v === undefined ? fallback : v;
    },
    set(path, value) {
      const all = loadAll();
      all[path] = value;
      saveAll(all);
    },
  };

  // 불러온 글 본문은 수 MB가 될 수 있어서 IndexedDB 에 따로 저장합니다.
  // (IndexedDB 를 못 쓰는 환경이면 localStorage 로 대신하고, 그것도 안 되면 저장하지 않습니다.)
  RL.docStore = (function () {
    const LS = "readlab:doc:";
    let dbp = null;
    function db() {
      if (!dbp)
        dbp = new Promise((res, rej) => {
          try {
            const r = indexedDB.open("readlab", 1);
            r.onupgradeneeded = () => r.result.createObjectStore("docs");
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
          } catch (e) {
            rej(e);
          }
        });
      return dbp;
    }
    function tx(mode, fn) {
      return db().then(
        (d) =>
          new Promise((res, rej) => {
            const t = d.transaction("docs", mode);
            const req = fn(t.objectStore("docs"));
            t.oncomplete = () => res(req && req.result);
            t.onerror = () => rej(t.error);
          })
      );
    }
    const lsGet = (id) => {
      try {
        return localStorage.getItem(LS + id);
      } catch (e) {
        return null;
      }
    };
    return {
      async get(id) {
        try {
          const v = await tx("readonly", (st) => st.get(id));
          if (v != null) return v;
        } catch (e) {}
        return lsGet(id); // 예전 버전이 localStorage 에 저장한 글
      },
      async set(id, text) {
        try {
          await tx("readwrite", (st) => st.put(text, id));
          return true;
        } catch (e) {
          try {
            localStorage.setItem(LS + id, text);
            return true;
          } catch (e2) {
            return false;
          }
        }
      },
      async remove(id) {
        try {
          await tx("readwrite", (st) => st.delete(id));
        } catch (e) {}
        try {
          localStorage.removeItem(LS + id);
        } catch (e) {}
      },
    };
  })();

  /**
   * 긴 글을 위한 "보이는 부분만 그리기" 화면.
   * 단어 수십만 개를 한꺼번에 <span> 으로 만들면 휴대폰이 멈추므로,
   * 지금 위치 앞뒤 몇천 단어만 그리고 스크롤하거나 진행하면 창을 옮겨 다시 그립니다.
   *
   * view = RL.wordView(box, words, { bionic, before, size, onShift })
   *   view.renderAround(i)  i 번째 단어 둘레를 그림
   *   view.span(i)          그려져 있으면 그 단어의 <span>, 아니면 null
   *   view.range()          [처음, 끝) 지금 그려진 단어 범위
   *   view.firstVisible()   화면 맨 위에 보이는 단어 번호
   *   view.setBionic(r)     굵게 비율 바꾸고 다시 그림
   */
  RL.wordView = function (box, words, opts) {
    const o = Object.assign({ bionic: 0, before: 500, size: 2500, edge: 300 }, opts);
    let a = 0,
      b = 0,
      spans = [];

    function draw(from, to) {
      const frag = document.createDocumentFragment();
      const list = [];
      let p = null;
      for (let i = from; i < to; i++) {
        const w = words[i];
        if (!p || words[i - 1].para !== w.para) {
          p = document.createElement("p");
          if (i === from && i > 0 && words[i - 1].para === w.para) p.className = "cont";
          frag.appendChild(p);
        }
        const s = RL.wordSpan(w.text, o.bionic);
        s.dataset.i = i;
        p.append(s, " ");
        list.push(s);
      }
      box.textContent = "";
      box.appendChild(frag);
      a = from;
      b = to;
      spans = list;
    }

    // 다시 그려도 화면에서 보던 단어가 같은 자리에 있도록 스크롤을 맞춥니다.
    function redraw(from, to, anchor) {
      const el = anchor != null && span(anchor);
      const delta = el ? el.offsetTop - box.scrollTop : 0;
      draw(from, to);
      const el2 = anchor != null && span(anchor);
      if (el2) box.scrollTop = el2.offsetTop - delta;
      if (o.onShift) o.onShift(a, b);
    }

    function span(i) {
      return i >= a && i < b ? spans[i - a] : null;
    }

    function firstVisible() {
      // 이진 탐색으로 맨 위에 보이는 단어를 찾습니다.
      let lo = 0,
        hi = spans.length - 1;
      const top = box.scrollTop;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (spans[mid].offsetTop + spans[mid].offsetHeight <= top) lo = mid + 1;
        else hi = mid;
      }
      return a + lo;
    }

    function renderAround(i, anchor) {
      const from = Math.max(0, Math.min(i - o.before, words.length - o.size));
      redraw(from, Math.min(words.length, from + o.size), anchor);
    }

    // 사용자가 직접 스크롤해서 끝에 가까워지면 창을 옮깁니다.
    let ticking = false;
    function onScroll() {
      if (ticking || !o.scrollShift) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const nearBottom = box.scrollTop + box.clientHeight > box.scrollHeight - 400;
        const nearTop = box.scrollTop < 400;
        if (nearBottom && b < words.length) {
          const v = firstVisible();
          const from = Math.max(0, v - o.before);
          redraw(from, Math.min(words.length, from + o.size), v);
        } else if (nearTop && a > 0) {
          const v = firstVisible();
          const from = Math.max(0, v - (o.size - o.before));
          redraw(from, Math.min(words.length, from + o.size), v);
        }
        if (o.onScroll) o.onScroll();
      });
    }
    box.addEventListener("scroll", onScroll, { passive: true });

    return {
      renderAround,
      span,
      range: () => [a, b],
      spans: () => spans,
      firstVisible,
      setBionic(r) {
        o.bionic = r;
        const v = spans.length ? firstVisible() : a;
        redraw(a, b, v);
      },
      redraw: () => redraw(a, b, spans.length ? firstVisible() : a),
      destroy() {
        box.removeEventListener("scroll", onScroll);
      },
    };
  };

  // ---- 읽기 방식 등록 ----
  RL.modes = [];
  /**
   * mode = {
   *   id, label, description, ready (false면 "준비 중"으로 표시),
   *   mount(host, doc, api) → { destroy() }
   * }
   * doc = { id, title, author, text, words }
   * api = {
   *   store: 모드 전용 설정 저장소,
   *   position: { get(), set(단어 위치) } — 글마다 하나, 모든 읽기 방식이 같이 씀 (이어 읽기)
   * }
   */
  RL.registerMode = function (mode) {
    RL.modes.push(mode);
  };

  /**
   * 바이오닉 읽기: 단어 앞부분을 굵게 할 길이를 나눕니다.
   * 한글 어절은 글자 하나에 정보가 많아서 비율을 조금 낮춰 계산합니다.
   */
  RL.bionicSplit = function (word, ratio) {
    const chars = Array.from(word);
    let lead = 0;
    while (lead < chars.length && /[^\p{L}\p{N}]/u.test(chars[lead])) lead++;
    const core = chars.length - lead;
    if (core <= 0) return ["", word];
    const hangul = /[\uAC00-\uD7A3]/.test(chars[lead]);
    const n = Math.max(1, Math.round(core * ratio * (hangul ? 0.75 : 1)));
    return [chars.slice(0, lead + n).join(""), chars.slice(lead + n).join("")];
  };

  /** 단어 하나를 담은 <span> 을 만듭니다. bionic 이 숫자면 앞부분을 <b> 로 감쌉니다. */
  RL.wordSpan = function (text, bionic) {
    const s = document.createElement("span");
    s.className = "w";
    if (bionic) {
      const [a, b] = RL.bionicSplit(text, bionic);
      const strong = document.createElement("b");
      strong.textContent = a;
      s.append(strong, b);
    } else s.textContent = text;
    return s;
  };

  /**
   * 글 전체를 문단(<p>)과 단어(<span class="w">)로 그립니다.
   * 돌려주는 spans[i] 는 words[i] 에 해당합니다.
   */
  RL.renderWords = function (host, words, bionic) {
    host.textContent = "";
    const spans = [];
    let p = null;
    words.forEach((w, i) => {
      if (!p || words[i - 1].para !== w.para) {
        p = document.createElement("p");
        host.appendChild(p);
      }
      const s = RL.wordSpan(w.text, bionic);
      s.dataset.i = i;
      p.append(s, " ");
      spans.push(s);
    });
    return spans;
  };

  /** 짧은 안내 상자 같은 HTML 을 만들 때 쓰는 이스케이프 */
  RL.esc = function (s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  };

  RL.formatDuration = function (ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h) return h + "시간 " + m + "분";
    return m + ":" + String(r).padStart(2, "0");
  };

  /**
   * 슬라이더(input[type=range][data-steps])를 단계 버튼으로 바꾼다.
   * 슬라이더는 숨겨 두고 값만 그대로 쓰므로, 각 모드의 기존 이벤트 처리가 그대로 동작한다.
   */
  const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  RL.stepButtons = function (root) {
    root.querySelectorAll('input[type="range"][data-steps]').forEach((input) => {
      if (input._steps) return;
      const steps = input.dataset.steps.trim().split(/\s+/).map(Number);
      const labels = input.dataset.labels ? input.dataset.labels.split(",") : steps.map(String);
      const group = document.createElement("div");
      group.className = "step-group";
      group.setAttribute("role", "radiogroup");
      const btns = steps.map((v, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "step-btn";
        b.textContent = labels[i] || String(v);
        b.setAttribute("role", "radio");
        b.addEventListener("click", (e) => {
          e.preventDefault();
          input.value = v;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        });
        group.append(b);
        return b;
      });
      const sync = () => {
        const cur = +valueDesc.get.call(input);
        let best = 0;
        steps.forEach((v, i) => { if (Math.abs(v - cur) < Math.abs(steps[best] - cur)) best = i; });
        btns.forEach((b, i) => {
          const on = i === best;
          b.classList.toggle("on", on);
          b.setAttribute("aria-checked", on ? "true" : "false");
        });
      };
      // 키보드 단축키처럼 코드에서 값을 바꿔도 버튼 표시가 따라가게
      Object.defineProperty(input, "value", {
        configurable: true,
        get: () => valueDesc.get.call(input),
        set: (v) => { valueDesc.set.call(input, v); sync(); },
      });
      input._steps = true;
      input.hidden = true;
      input.after(group);
      const field = input.closest(".field");
      if (field) field.classList.add("wide");
      sync();
    });
  };
})();
