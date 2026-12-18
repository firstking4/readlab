// readlab 화면 구성: 텍스트 고르기 → 읽기 방식 고르기 → 읽기
(function () {
  const RL = window.ReadLab;
  const $ = (s) => document.querySelector(s);

  let currentDoc = null;
  let currentMode = null;
  let modeInstance = null;

  // ---------- 텍스트 고르기 ----------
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

  function hashText(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function openDoc(item, opts = {}) {
    const words = RL.tokenize(item.text);
    if (!words.length) {
      showError("읽을 수 있는 글자가 없어요. 다른 파일을 골라 주세요.");
      return;
    }
    currentDoc = { ...item, words };
    touchRecent(currentDoc);
    document.querySelectorAll(".lib-item").forEach((b) =>
      b.classList.toggle("active", b.dataset.id === item.id)
    );
    $("#doc-title").textContent = item.title;
    $("#doc-meta").textContent = item.author ? item.author : "";
    $("#reader").hidden = false;
    mountMode();
    if (opts.scroll !== false) $("#reader").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showError(msg) {
    const el = $("#import-error");
    el.textContent = msg;
    el.hidden = !msg;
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

  async function importFile(file) {
    showError("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showError("파일이 너무 커요 (5MB까지).");
      return;
    }
    if (!/\.(txt|text|md)$/i.test(file.name) && file.type && !file.type.startsWith("text/")) {
      showError("텍스트 파일(.txt)만 불러올 수 있어요.");
      return;
    }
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

  // ---------- 읽기 방식 ----------
  function renderModeTabs() {
    const tabs = $("#mode-tabs");
    tabs.textContent = "";
    RL.modes.forEach((mode) => {
      const b = document.createElement("button");
      b.className = "tab";
      b.setAttribute("role", "tab");
      b.dataset.id = mode.id;
      b.title = mode.description;
      b.textContent = mode.label + (mode.ready ? "" : " (준비 중)");
      b.disabled = !mode.ready;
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
    $("#mode-desc").textContent = mode.description;
    mountMode();
  }

  // ---------- 이어 읽기 ----------
  // recent: 최근에 연 글 목록 [{ id, title, author, custom, pos, total, at }]
  const MAX_RECENT = 50; // 불러온 글마다 위치를 기억합니다. 본문은 브라우저 저장 공간이 허락하는 만큼 보관
  const recent = () => RL.store.get("recent", []);

  function touchRecent(doc) {
    let list = recent().filter((r) => r.id !== doc.id);
    const old = recent().find((r) => r.id === doc.id);
    if (doc.custom && !RL.docStore.get(doc.id)) RL.docStore.set(doc.id, doc.text);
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
    renderRecent();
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
    renderRecent();
  }

  function recentItem(r) {
    if (!r.custom) return RL.library.find((x) => x.id === r.id);
    const text = RL.docStore.get(r.id);
    return text ? { id: r.id, title: r.title, author: r.author, text, custom: true } : null;
  }

  function renderRecent() {
    const box = $("#recent");
    const list = recent().filter((r) => !r.custom || RL.docStore.get(r.id) !== null);
    box.hidden = !list.length;
    const ul = $("#recent-list");
    ul.textContent = "";
    list.forEach((r) => {
      const pct = r.total ? Math.min(100, Math.round((r.pos / r.total) * 100)) : 0;
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.className = "recent-item";
      const t = document.createElement("strong");
      t.textContent = r.title;
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = (pct >= 100 ? "다 읽음" : pct + "% 읽음") + (r.author ? " · " + r.author : "");
      const bar = document.createElement("span");
      bar.className = "recent-bar";
      const fill = document.createElement("i");
      fill.style.width = pct + "%";
      bar.appendChild(fill);
      const go = document.createElement("span");
      go.className = "go";
      go.textContent = pct > 0 && pct < 100 ? "이어 읽기 →" : "열기 →";
      b.append(t, meta, bar, go);
      b.addEventListener("click", () => {
        const item = recentItem(r);
        if (item) openDoc(item);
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
      const pct = Math.min(100, Math.round((r.pos / r.total) * 100));
      tag.textContent = pct >= 100 ? "다 읽음" : pct + "% 읽음";
    });
  }

  function mountMode() {
    if (!currentDoc || !currentMode) return;
    if (modeInstance) modeInstance.destroy();
    const doc = currentDoc;
    const prefix = "mode:" + currentMode.id + ":";
    modeInstance = currentMode.mount($("#mode-host"), currentDoc, {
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
  }

  // ---------- 테마 ----------
  const themeBtn = $("#theme-toggle");
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === "dark" ? "☀️ 밝게" : "🌙 어둡게";
  }
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    RL.store.set("theme", next);
    applyTheme(next);
  });
  applyTheme(
    RL.store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
  );

  // ---------- 화면 전환: 글 읽기 / 눈 훈련 ----------
  let trainer = null;
  function showView(view) {
    if (view !== "train") view = "read";
    $("#view-read").hidden = view !== "read";
    $("#view-train").hidden = view !== "train";
    document.querySelectorAll(".view-tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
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
  }
  document.querySelectorAll(".view-tab").forEach((t) =>
    t.addEventListener("click", () => {
      location.hash = t.dataset.view === "train" ? "train" : "";
      showView(t.dataset.view);
    })
  );
  addEventListener("hashchange", () => showView(location.hash.slice(1)));

  // ---------- 시작 ----------
  showView(location.hash.slice(1));
  renderLibrary();
  renderModeTabs();
  selectMode(RL.store.get("mode", "rsvp"));
  // 예전 버전의 "마지막 글"을 이어 읽기 목록으로 옮깁니다.
  const last = RL.store.get("lastDoc", null);
  if (last && !recent().length) {
    const item = last.text ? last : RL.library.find((x) => x.id === last.id);
    if (item) {
      currentDoc = { ...item, words: RL.tokenize(item.text) };
      touchRecent(currentDoc);
    }
  }
  RL.store.set("lastDoc", null);
  renderRecent();
  // 가장 최근 글을 바로 열어 둡니다.
  const first = recent()[0];
  const firstItem = first && recentItem(first);
  if (firstItem) openDoc(firstItem, { scroll: false });
})();
