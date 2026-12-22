// readlab 화면 구성
//   #        글 고르기 페이지 (이어 읽기, 예제 글, 파일 불러오기, 붙여 넣기)
//   #read    읽기 페이지 (읽기 방식 탭 + 큰 글 화면 + ⚙ 설정)
//   #train   눈 훈련 페이지
(function () {
  const RL = window.ReadLab;
  const $ = (s) => document.querySelector(s);

  let currentDoc = null;
  let currentMode = null;
  let modeInstance = null;

  function hashText(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // ---------- 페이지 전환 ----------
  let trainer = null;
  function route() {
    let view = location.hash.slice(1);
    if (view === "read" && !currentDoc) view = "";
    if (!["read", "train"].includes(view)) view = "library";
    document.body.dataset.view = view;
    $("#view-library").hidden = view !== "library";
    $("#view-read").hidden = view !== "read";
    $("#view-train").hidden = view !== "train";
    document.querySelectorAll(".view-tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
    $("#nav-read").hidden = !currentDoc;
    if (view !== "read") {
      // 읽기 페이지를 떠나면 재생을 멈추고 위치를 저장합니다.
      if (modeInstance) {
        modeInstance.destroy();
        modeInstance = null;
      }
      closeSettings();
    } else if (!modeInstance) mountMode();
    if (view !== "train" && trainer) {
      trainer.destroy();
      trainer = null;
      $("#trainer-tabs").textContent = "";
    }
    if (view === "train" && !trainer) {
      const tabs = $("#trainer-tabs");
      (RL.trainers || []).forEach((t, i) => {
        const b = document.createElement("button");
        b.className = "tab" + (i === 0 ? " active" : "");
        b.textContent = t.label;
        tabs.appendChild(b);
      });
      trainer = RL.trainers[0].mount($("#trainer-host"));
    }
    if (view === "library") renderRecent();
  }
  function go(view) {
    const h = view === "library" ? "" : view;
    if (location.hash.slice(1) !== h) location.hash = h; // hashchange 가 route() 를 부릅니다
    else route();
  }
  addEventListener("hashchange", route);
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));

  // ---------- 글 고르기 ----------
  function renderLibrary() {
    const list = $("#library");
    list.textContent = "";
    RL.library.forEach((item) => {
      const words = RL.tokenize(item.text).length;
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.className = "lib-item";
      btn.dataset.id = item.id;
      const t = document.createElement("strong");
      t.textContent = item.title;
      const m = document.createElement("span");
      m.className = "meta";
      m.textContent = `${item.author} · ${item.year} · ${words.toLocaleString()}단어`;
      const s = document.createElement("span");
      s.className = "src";
      s.textContent = `출처: ${item.source} — ${item.note}`;
      btn.append(t, m, s);
      btn.addEventListener("click", () => openDoc(item));
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  function showError(msg) {
    const el = $("#import-error");
    el.textContent = msg;
    el.hidden = !msg;
  }
  function busy(msg) {
    const el = $("#busy");
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function openDoc(item) {
    busy("글을 준비하는 중…");
    // 큰 글은 나누는 데 시간이 걸리므로 안내 문구가 먼저 그려지게 한 박자 쉽니다.
    setTimeout(() => {
      const words = RL.tokenize(item.text);
      busy("");
      if (!words.length) {
        showError("읽을 수 있는 글자가 없어요. 다른 파일을 골라 주세요.");
        return;
      }
      if (modeInstance) {
        modeInstance.destroy();
        modeInstance = null;
      }
      currentDoc = { ...item, words };
      touchRecent(currentDoc);
      $("#doc-title").textContent = item.title;
      $("#doc-meta").textContent = item.author ? " · " + item.author : "";
      go("read");
    }, 30);
  }

  // 한국어 .txt 파일은 UTF-8 이 아니라 EUC-KR(CP949)로 저장된 경우가 많아서 둘 다 시도합니다.
  async function readTextFile(file) {
    const buf = await file.arrayBuffer();
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^\uFEFF/, "");
    } catch (e) {
      return new TextDecoder("euc-kr").decode(buf);
    }
  }

  const MAX_FILE_MB = 30;
  async function importFile(file) {
    showError("");
    if (!file) return;
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      showError(`파일이 너무 커요 (${MAX_FILE_MB}MB까지).`);
      return;
    }
    if (!/\.(txt|text|md)$/i.test(file.name) && file.type && !file.type.startsWith("text/")) {
      showError("텍스트 파일(.txt)만 불러올 수 있어요.");
      return;
    }
    busy("파일을 읽는 중…");
    const text = await readTextFile(file);
    const title = file.name.replace(/\.[^.]+$/, "");
    openDoc({ id: "file:" + title + ":" + hashText(text), title, author: "내 파일", text, custom: true });
  }

  $("#file-input").addEventListener("change", (e) => {
    importFile(e.target.files[0]);
    e.target.value = "";
  });

  $("#paste-go").addEventListener("click", () => {
    showError("");
    const text = $("#paste-text").value.trim();
    if (!text) {
      showError("붙여 넣은 글이 없어요.");
      return;
    }
    openDoc({ id: "paste:" + hashText(text), title: "붙여 넣은 글", author: "", text, custom: true });
  });

  // 파일을 화면 어디든 끌어다 놓아도 불러옵니다.
  ["dragenter", "dragover"].forEach((t) =>
    document.addEventListener(t, (e) => {
      e.preventDefault();
      document.body.classList.add("dragging");
    })
  );
  ["dragleave", "drop"].forEach((t) =>
    document.addEventListener(t, (e) => {
      e.preventDefault();
      if (t === "dragleave" && e.relatedTarget) return;
      document.body.classList.remove("dragging");
    })
  );
  document.addEventListener("drop", (e) => importFile(e.dataTransfer.files[0]));

  // ---------- 이어 읽기 ----------
  // recent: 연 글 목록 [{ id, title, author, custom, pos, total, at }]
  // 불러온 글마다 읽던 위치를 기억합니다. 본문은 IndexedDB 에 따로 보관합니다.
  const MAX_RECENT = 50;
  const recent = () => RL.store.get("recent", []);

  function touchRecent(doc) {
    const all = recent();
    const old = all.find((r) => r.id === doc.id);
    const list = all.filter((r) => r.id !== doc.id);
    if (doc.custom && !(old && old.custom)) RL.docStore.set(doc.id, doc.text);
    list.unshift({
      id: doc.id,
      title: doc.title,
      author: doc.author || "",
      custom: !!doc.custom,
      pos: old ? old.pos : legacyPos(doc.id),
      total: doc.words.length,
      at: Date.now(),
    });
    list.slice(MAX_RECENT).forEach((r) => r.custom && RL.docStore.remove(r.id));
    RL.store.set("recent", list.slice(0, MAX_RECENT));
  }

  // 예전 버전은 읽기 방식마다 위치를 따로 저장했으므로, 있으면 그 값을 이어받습니다.
  function legacyPos(id) {
    return Math.max(RL.store.get("mode:rsvp:pos:" + id, 0), RL.store.get("mode:pacer:pos:" + id, 0));
  }

  function setPosition(doc, pos) {
    const list = recent();
    const r = list.find((x) => x.id === doc.id);
    if (!r || r.pos === pos) return;
    r.pos = pos;
    RL.store.set("recent", list);
  }

  async function recentItem(r) {
    if (!r.custom) return RL.library.find((x) => x.id === r.id);
    const text = await RL.docStore.get(r.id);
    return text ? { id: r.id, title: r.title, author: r.author, text, custom: true } : null;
  }

  // 조금이라도 읽었으면 최소 1%로 보여 줍니다.
  const pctOf = (r) => (r.total && r.pos ? Math.max(1, Math.min(100, Math.round((r.pos / r.total) * 100))) : 0);

  function renderRecent() {
    const list = recent();
    $("#recent").hidden = !list.length;
    const ul = $("#recent-list");
    ul.textContent = "";
    list.forEach((r) => {
      const pct = pctOf(r);
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = "recent-item";
      const t = document.createElement("strong");
      t.textContent = r.title;
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent =
        (pct >= 100 ? "다 읽음" : pct + "% 읽음") + " · " + r.total.toLocaleString() + "단어" + (r.author ? " · " + r.author : "");
      const bar = document.createElement("span");
      bar.className = "recent-bar";
      const fill = document.createElement("i");
      fill.style.width = pct + "%";
      bar.appendChild(fill);
      const goTxt = document.createElement("span");
      goTxt.className = "go";
      goTxt.textContent = pct > 0 && pct < 100 ? "이어 읽기 →" : "열기 →";
      b.append(t, meta, bar, goTxt);
      b.addEventListener("click", async () => {
        busy("글을 불러오는 중…");
        const item = await recentItem(r);
        if (item) openDoc(item);
        else {
          busy("");
          showError("이 글의 본문이 브라우저에 남아 있지 않아요. 파일을 다시 불러와 주세요. (읽던 위치는 그대로 이어져요)");
        }
      });
      const del = document.createElement("button");
      del.className = "recent-del";
      del.title = "목록에서 지우기";
      del.setAttribute("aria-label", r.title + " 목록에서 지우기");
      del.textContent = "×";
      del.addEventListener("click", () => {
        RL.store.set("recent", recent().filter((x) => x.id !== r.id));
        if (r.custom) RL.docStore.remove(r.id);
        renderRecent();
      });
      li.append(b, del);
      ul.appendChild(li);
    });
    // 예제 글 목록에도 진행률을 보여 줍니다.
    document.querySelectorAll(".lib-item").forEach((btn) => {
      const r = list.find((x) => x.id === btn.dataset.id);
      let tag = btn.querySelector(".progress-tag");
      if (!r || !r.pos) return tag && tag.remove();
      if (!tag) {
        tag = document.createElement("span");
        tag.className = "progress-tag";
        btn.appendChild(tag);
      }
      const pct = pctOf(r);
      tag.textContent = pct >= 100 ? "다 읽음" : pct + "% 읽음";
    });
  }

  // ---------- 읽기 페이지 ----------
  function renderModeTabs() {
    const tabs = $("#mode-tabs");
    tabs.textContent = "";
    RL.modes
      .filter((m) => m.ready)
      .forEach((mode) => {
        const b = document.createElement("button");
        b.className = "tab";
        b.setAttribute("role", "tab");
        b.dataset.id = mode.id;
        b.title = mode.description;
        b.textContent = mode.label;
        b.addEventListener("click", () => selectMode(mode.id));
        tabs.appendChild(b);
      });
  }

  function selectMode(id) {
    const mode = RL.modes.find((m) => m.id === id && m.ready) || RL.modes.find((m) => m.ready);
    currentMode = mode;
    RL.store.set("mode", mode.id);
    document.querySelectorAll("#mode-tabs .tab").forEach((t) => {
      const on = t.dataset.id === mode.id;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on);
    });
    $("#settings-title").textContent = mode.label + " 설정";
    $("#mode-name").textContent = mode.label;
    if (document.body.dataset.view === "read") mountMode();
  }

  function mountMode() {
    if (!currentDoc || !currentMode) return;
    if (modeInstance) modeInstance.destroy();
    const doc = currentDoc;
    const prefix = "mode:" + currentMode.id + ":";
    modeInstance = currentMode.mount($("#mode-host"), doc, {
      settingsHost: $("#settings-host"),
      store: {
        get: (k, d) => RL.store.get(prefix + k, d),
        set: (k, v) => RL.store.set(prefix + k, v),
      },
      position: {
        get: () => {
          const r = recent().find((x) => x.id === doc.id);
          return r ? r.pos : 0;
        },
        set: (i) => setPosition(doc, i),
      },
    });
    RL.stepButtons($("#settings-host"));
  }

  // ⚙ 설정 메뉴
  function openSettings() {
    // 설정을 여는 동안 글이 넘어가지 않게 일시정지합니다.
    if (modeInstance && modeInstance.pause) modeInstance.pause();
    $("#settings-drawer").hidden = false;
    $("#settings-btn").setAttribute("aria-expanded", "true");
    $("#settings-close").focus();
  }
  function closeSettings() {
    $("#settings-drawer").hidden = true;
    $("#settings-btn").setAttribute("aria-expanded", "false");
  }
  $("#settings-btn").addEventListener("click", () => ($("#settings-drawer").hidden ? openSettings() : closeSettings()));
  $("#settings-close").addEventListener("click", closeSettings);
  $("#settings-scrim").addEventListener("click", closeSettings);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#settings-drawer").hidden) closeSettings();
  });

  // 지금 읽기 방식의 설정(속도, 글자 크기 등)을 처음 값으로 되돌립니다. 읽던 위치는 그대로 둡니다.
  // 실수로 누르는 일이 없게 두 번 눌러야 초기화됩니다.
  let resetArmed = null;
  const resetBtn = $("#reset-settings");
  function disarmReset() {
    clearTimeout(resetArmed);
    resetArmed = null;
    resetBtn.textContent = "↺ 이 방식 설정 초기화";
    resetBtn.classList.remove("danger");
  }
  resetBtn.addEventListener("click", () => {
    if (!resetArmed) {
      resetBtn.textContent = "한 번 더 누르면 초기화돼요";
      resetBtn.classList.add("danger");
      resetArmed = setTimeout(disarmReset, 3000);
      return;
    }
    disarmReset();
    RL.store.set("mode:" + currentMode.id + ":settings", {});
    mountMode();
    resetBtn.textContent = "✓ 초기화했어요";
    setTimeout(disarmReset, 1500);
  });

  // ---------- 테마 ----------
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    document.querySelectorAll(".theme-toggle").forEach((b) => (b.textContent = t === "dark" ? "☀️ 밝게" : "🌙 어둡게"));
    applyColors();
  }

  // ---------- 강조색 · 글자색 (밝게/어둡게 테마마다 알맞은 색) ----------
  // accent: 버튼·진행 막대, mark: 초점 글자·밑줄, hl: 형광펜
  const ACCENTS = [
    { id: "default", name: "기본", light: ["#2f6fde", "#e0342b", "#ffd84d"], dark: ["#6c9cff", "#ff6b5e", "#ffd84d"] },
    { id: "blue", name: "파랑", light: ["#2f6fde", "#2f6fde", "#9cc2ff"], dark: ["#6c9cff", "#6c9cff", "#7fa8ff"] },
    { id: "green", name: "초록", light: ["#1f8a4c", "#1f8a4c", "#8fe0a8"], dark: ["#4cc27a", "#4cc27a", "#5fd08a"] },
    { id: "purple", name: "보라", light: ["#7a46d8", "#7a46d8", "#cdb4ff"], dark: ["#a888ff", "#a888ff", "#b49bff"] },
    { id: "orange", name: "주황", light: ["#d9690f", "#d9690f", "#ffc27a"], dark: ["#ff9a45", "#ff9a45", "#ffb06b"] },
    { id: "red", name: "빨강", light: ["#d22f3c", "#d22f3c", "#ffb0b0"], dark: ["#ff6b6b", "#ff6b6b", "#ff8f8f"] },
    { id: "pink", name: "분홍", light: ["#d23b8a", "#d23b8a", "#ffb3da"], dark: ["#ff7ab8", "#ff7ab8", "#ff94c6"] },
  ];
  const TEXTS = [
    { id: "default", name: "기본", light: "#1d1d1f", dark: "#ececef" },
    { id: "strong", name: "진하게", light: "#000000", dark: "#ffffff" },
    { id: "soft", name: "부드럽게", light: "#45454b", dark: "#b8b8c0" },
    { id: "sepia", name: "세피아", light: "#5b4331", dark: "#e3cfae" },
    { id: "navy", name: "남색", light: "#1d3557", dark: "#b9d0f2" },
    { id: "green", name: "녹색", light: "#1e4d36", dark: "#b6e2c6" },
  ];
  function applyColors() {
    const root = document.documentElement;
    const dark = root.dataset.theme === "dark";
    const a = ACCENTS.find((x) => x.id === RL.store.get("accent", "default")) || ACCENTS[0];
    const t = TEXTS.find((x) => x.id === RL.store.get("textColor", "default")) || TEXTS[0];
    const ao = RL.store.get("accentAlpha", 100);
    const to = RL.store.get("textAlpha", 100);
    const mix = (c, p) => (p >= 100 ? c : "color-mix(in srgb, " + c + " " + p + "%, transparent)");
    ["--accent", "--mark", "--hl"].forEach((v, i) => root.style.setProperty(v, mix((dark ? a.dark : a.light)[i], ao)));
    root.style.setProperty("--text", mix(dark ? t.dark : t.light, to));
    renderColorRow("#accent-colors", ACCENTS, a.id, "accent", (x) => (dark ? x.dark : x.light)[0]);
    renderColorRow("#text-colors", TEXTS, t.id, "textColor", (x) => (dark ? x.dark : x.light));
    renderAlphaRow("#accent-alpha", [100, 85, 70, 55], ao, "accentAlpha");
    renderAlphaRow("#text-alpha", [100, 85, 70, 55], to, "textAlpha");
  }
  function renderAlphaRow(sel, steps, cur, key) {
    const row = document.querySelector(sel);
    if (!row) return;
    row.textContent = "";
    steps.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "step-btn" + (p === cur ? " on" : "");
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", p === cur ? "true" : "false");
      b.textContent = p + "%";
      b.addEventListener("click", () => {
        RL.store.set(key, p);
        applyColors();
      });
      row.append(b);
    });
  }
  function renderColorRow(sel, list, cur, key, swatch) {
    const row = document.querySelector(sel);
    if (!row) return;
    row.textContent = "";
    list.forEach((x) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "color-btn" + (x.id === cur ? " on" : "");
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", x.id === cur ? "true" : "false");
      const i = document.createElement("i");
      i.style.setProperty("--sw", swatch(x));
      b.append(i, x.name);
      b.addEventListener("click", () => {
        RL.store.set(key, x.id);
        applyColors();
      });
      row.append(b);
    });
  }
  document.querySelectorAll(".theme-toggle").forEach((b) =>
    b.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      RL.store.set("theme", next);
      applyTheme(next);
    })
  );
  applyTheme(RL.store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

  // ---------- 시작 ----------
  renderLibrary();
  renderModeTabs();
  selectMode(RL.store.get("mode", "rsvp"));

  // 예전 버전의 "마지막 글"을 이어 읽기 목록으로 옮깁니다.
  const last = RL.store.get("lastDoc", null);
  if (last) {
    const item = last.text ? last : RL.library.find((x) => x.id === last.id);
    if (item && !recent().some((r) => r.id === item.id)) touchRecent({ ...item, words: RL.tokenize(item.text) });
    RL.store.set("lastDoc", null);
  }

  // 새로고침했을 때 읽기 페이지였다면 가장 최근 글을 다시 엽니다.
  if (location.hash === "#read" && recent()[0]) {
    recentItem(recent()[0]).then((item) => (item ? openDoc(item) : route()));
  } else route();

  // ---------- 웹앱(PWA): 인터넷 주소(https)로 열었을 때만 설치·오프라인 기능을 켭니다 ----------
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      /* 미리보기 화면처럼 서비스 워커를 막는 곳에서는 그냥 웹페이지로 동작합니다 */
    });
  }
})();
