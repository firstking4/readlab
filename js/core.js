// readlab 공통 기능: 텍스트 나누기, 설정 저장, 읽기 방식(모드) 등록.
// 새 읽기 방식은 js/modes/ 에 파일을 하나 만들고 ReadLab.registerMode() 로 등록하면 됩니다.
(function () {
  const RL = (window.ReadLab = window.ReadLab || {});

  /**
   * 본문을 읽기 단위(단어/어절) 목록으로 나눕니다.
   * 각 단어는 { text, para, sentenceEnd, paraEnd } 를 가집니다.
   */
  RL.tokenize = function (text) {
    const words = [];
    const paragraphs = text
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    paragraphs.forEach((p, pi) => {
      const parts = p.split(/\s+/).filter(Boolean);
      parts.forEach((w, wi) => {
        words.push({
          text: w,
          para: pi,
          sentenceEnd: /[.!?…。？！]["'”’)\]>」』]*$/.test(w) || /\.\.\.$/.test(w),
          paraEnd: wi === parts.length - 1,
        });
      });
    });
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

  // 불러온 글 본문은 크기가 클 수 있어서 설정과 따로 저장합니다.
  RL.docStore = {
    get(id) {
      try {
        return localStorage.getItem("readlab:doc:" + id);
      } catch (e) {
        return null;
      }
    },
    set(id, text) {
      try {
        localStorage.setItem("readlab:doc:" + id, text);
        return true;
      } catch (e) {
        return false; // 저장 공간이 모자라면 이어 읽기 목록에서만 빠집니다
      }
    },
    remove(id) {
      try {
        localStorage.removeItem("readlab:doc:" + id);
      } catch (e) {}
    },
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
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + String(r).padStart(2, "0");
  };
})();
