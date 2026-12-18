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

  // ---- 읽기 방식 등록 ----
  RL.modes = [];
  /**
   * mode = {
   *   id, label, description, ready (false면 "준비 중"으로 표시),
   *   mount(host, doc, api) → { destroy() }
   * }
   * doc = { id, title, author, text, words }
   * api = { store: 모드 전용 설정 저장소 }
   */
  RL.registerMode = function (mode) {
    RL.modes.push(mode);
  };

  RL.formatDuration = function (ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + String(r).padStart(2, "0");
  };
})();
