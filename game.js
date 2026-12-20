/**
 * 《人體白海豹部隊 Body SEALs》v2.0.0 四幕 16 跨頁課堂互動遊戲主程式
 */
(function () {
  const DATA = window.BODY_SEALS_DATA;
  const SFX = window.SoundFX;
  const MIC = window.MicBreathDetector;
  const TTS = window.SpeechReader;

  // ==================== Safe DOM Helpers & Input Sanitization ====================
  function createEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function sanitizeTeamName(raw, fallback) {
    const cleaned = String(raw || "")
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .trim()
      .slice(0, 12);
    return cleaned || fallback;
  }

  function sanitizeScore(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(9999, Math.floor(num)));
  }

  function assetUrl(relPath) {
    if (window.INLINE_ASSETS && window.INLINE_ASSETS[relPath]) {
      return window.INLINE_ASSETS[relPath];
    }
    return relPath;
  }

  function hydrateInlineImages() {
    if (!window.INLINE_ASSETS) return;
    document.querySelectorAll("img").forEach((img) => {
      const rawSrc = img.getAttribute("data-inline-src") || img.getAttribute("src");
      if (rawSrc && window.INLINE_ASSETS[rawSrc]) {
        img.src = window.INLINE_ASSETS[rawSrc];
      }
    });
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function triggerScopedPrint(isModalPrint) {
    document.body.classList.toggle("printing-modal", !!isModalPrint);
    window.print();
  }

  window.addEventListener("afterprint", () => {
    document.body.classList.remove("printing-modal");
  });

  // ==================== Global State ====================
  const DEFAULT_TEAMS = [
    { id: "t1", name: "泡泡隊", score: 0 },
    { id: "t2", name: "迪西隊", score: 0 },
    { id: "t3", name: "T隊長隊", score: 0 },
    { id: "t4", name: "B博士隊", score: 0 },
  ];

  function loadTeams() {
    try {
      const saved = localStorage.getItem("body_seals_teams_v2");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return parsed.slice(0, 6).map((item, idx) => ({
            id: sanitizeTeamName(item && item.id, `t${idx + 1}`),
            name: sanitizeTeamName(item && item.name, `第 ${idx + 1} 隊`),
            score: sanitizeScore(item && item.score),
          }));
        }
      }
    } catch (_) {}
    return DEFAULT_TEAMS.map((t) => ({ ...t }));
  }

  function loadPrefs() {
    const defaults = { mode: "classroom", largeText: false };
    try {
      const saved = localStorage.getItem("body_seals_prefs_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return {
            mode: parsed.mode === "tablet" ? "tablet" : "classroom",
            largeText: parsed.largeText === true,
          };
        }
      }
    } catch (_) {}
    return defaults;
  }

  function createFreshAnalytics() {
    return {
      sessionStartedAt: new Date().toISOString(),
      stage1Attempts: {},
      act2DockAttempt: { wrong: 0, solved: false, firstTry: null },
      act3SnacksPicked: [],
      corkShots: { hits: 0, misses: 0 },
      tummyAcheShown: false,
      tummyRescued: false,
      stage4OrderChecks: 0,
      stage4QuizAttempts: {},
    };
  }

  function createFreshCratesState() {
    const map = {};
    DATA.act3Crates.forEach((c) => {
      map[c.id] = [];
    });
    return map;
  }

  const initialPrefs = loadPrefs();

  const state = {
    view: "cover", // cover | story | stage1 | stage2 | stage3 | stage4
    storyTargetStage: 1,
    stars: 0,
    awardedKeys: new Set(),
    completedStages: new Set(),

    learningMode: initialPrefs.mode,
    largeText: initialPrefs.largeText,
    activeInfoTab: "guide",
    analytics: createFreshAnalytics(),

    // Act 1 (Cross-Spreads 2-4)
    act1Sub: 1, // 1=Explore, 2=Crew, 3=Alarm
    stage1Discovered: new Set(),
    activeHotspotId: null,
    crewVisited: new Set(),
    alarmRevealedCount: 1,

    // Act 2 (Cross-Spreads 5-9)
    act2Sub: 1, // 1=Bubble, 2=Dixi, 3=CaptainT, 4=DrB, 5=Crisis
    bubbleStep: 1, // 1..5
    vitC: 100, // Per storyboard Cross-Spread 5 default ready; teacher toggle switches 100 <-> 10
    germs: [],
    arenaRaf: null,
    arenaLastTs: 0,
    breathCharge: 0,
    breathHoldTimer: null,
    micActive: false,
    tummyAcheTriggered: false,
    emergencyUsed: new Set(),
    burstingNow: false,

    // Dixi
    dixiBubbleX: 14,
    dixiBubbleDir: 1,
    dixiSlideRaf: null,
    dixiCaught: false,
    dixiChipScanned: false,

    // Captain T
    tSignalStep: 1, // 1..3
    tDocked: false,
    tStamped: false,

    // Dr. B
    drbTransformed: false,
    drbGerms: [],
    drbArenaRaf: null,

    // Act 3 (Cross-Spreads 10-13)
    act3Sub: 1, // 1=Crates, 2=Powerups, 3=Counterattack, 4=Calm
    crateFills: createFreshCratesState(),
    shuffledAct3Foods: [],
    act3FoodPicked: new Set(),
    powerupsLit: new Set(),
    comboProgress: 0, // 0..4
    cleanViewS12: false,
    calmHighFiveDone: false,

    // Act 4 (Cross-Spreads 14-16)
    stage4Mode: "reveal", // reveal | order | quiz | finale
    bigBossRevealed: false,
    directivesLit: new Set(),
    shuffledOrderCards: [],
    orderSlots: [null, null, null, null],
    orderStatus: [null, null, null, null],
    orderVerified: false,
    quizIndex: 0,
    quizLocked: false,

    // Teams
    teams: loadTeams(),
  };

  function savePrefs() {
    try {
      localStorage.setItem(
        "body_seals_prefs_v1",
        JSON.stringify({ mode: state.learningMode, largeText: state.largeText })
      );
    } catch (_) {}
  }

  // ==================== DOM References ====================
  const screens = {
    cover: document.getElementById("screen-cover"),
    story: document.getElementById("screen-story"),
    stage1: document.getElementById("screen-stage-1"),
    stage2: document.getElementById("screen-stage-2"),
    stage3: document.getElementById("screen-stage-3"),
    stage4: document.getElementById("screen-stage-4"),
  };

  const starCountVal = document.getElementById("star-count-val");
  const teamDrawer = document.getElementById("team-drawer");
  const teacherDrawer = document.getElementById("teacher-drawer");
  const stage1Modal = document.getElementById("stage1-modal");
  const handbookModal = document.getElementById("handbook-modal");
  const infoModal = document.getElementById("info-modal");
  const reportModal = document.getElementById("report-modal");

  // ==================== Navigation & Stars ====================
  function addStars(n) {
    state.stars += n;
    starCountVal.textContent = String(state.stars);
  }

  function awardStarsOnce(key, n) {
    if (state.awardedKeys.has(key)) return false;
    state.awardedKeys.add(key);
    addStars(n);
    return true;
  }

  function updateStepperUI() {
    const activeNum =
      state.view === "story"
        ? state.storyTargetStage
        : state.view.startsWith("stage")
        ? Number(state.view.replace("stage", ""))
        : 0;

    document.querySelectorAll(".step-pill").forEach((btn) => {
      const num = Number(btn.dataset.jumpStage);
      btn.classList.toggle("active", num === activeNum);
      btn.classList.toggle("done", state.completedStages.has(num));
    });
  }

  function stopBackgroundLoops() {
    if (state.arenaRaf) {
      cancelAnimationFrame(state.arenaRaf);
      state.arenaRaf = null;
    }
    if (state.dixiSlideRaf) {
      cancelAnimationFrame(state.dixiSlideRaf);
      state.dixiSlideRaf = null;
    }
    if (state.drbArenaRaf) {
      cancelAnimationFrame(state.drbArenaRaf);
      state.drbArenaRaf = null;
    }
    stopHoldBreath();
    if (state.micActive) {
      MIC.stop();
      state.micActive = false;
      updateMicButtonUI();
    }
    if (TTS) {
      TTS.stop();
    }
  }

  function showScreen(name) {
    stopBackgroundLoops();
    state.view = name;
    Object.entries(screens).forEach(([k, el]) => {
      el.classList.toggle("hidden", k !== name);
    });
    updateStepperUI();
    renderTeacherGuide();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyPreferencesUI() {
    document.body.classList.toggle("mode-tablet", state.learningMode === "tablet");
    document.body.classList.toggle("a11y-large", state.largeText);

    document.querySelectorAll(".mode-pill[data-learning-mode]").forEach((btn) => {
      const active = btn.dataset.learningMode === state.learningMode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const a11yBtn = document.getElementById("btn-toggle-a11y");
    if (a11yBtn) {
      a11yBtn.classList.toggle("active", state.largeText);
      a11yBtn.setAttribute("aria-pressed", state.largeText ? "true" : "false");
    }
  }

  function setLearningMode(mode) {
    state.learningMode = mode === "tablet" ? "tablet" : "classroom";
    savePrefs();
    applyPreferencesUI();
  }

  function setLargeTextMode(flag) {
    state.largeText = !!flag;
    savePrefs();
    applyPreferencesUI();
  }

  function maybeSpeakTablet(text, delayMs = 140) {
    if (state.learningMode === "tablet" && TTS && !SFX.isMuted()) {
      setTimeout(() => TTS.speak(text), delayMs);
    }
  }

  function openStoryForStage(stageNum) {
    const ch = DATA.chapters.find((c) => c.id === stageNum);
    if (!ch) return;
    const sp = DATA.characters[ch.storySpeaker] || DATA.characters.bubble;
    state.storyTargetStage = stageNum;
    document.getElementById("story-bg-img").src = assetUrl(ch.storyBg);
    document.getElementById("story-avatar-img").src = assetUrl(sp.avatar);
    document.getElementById("story-speaker-name").textContent = sp.name;
    document.getElementById("story-dialogue-text").textContent = ch.storyText;
    document.getElementById("btn-story-continue").textContent = ch.ctaLabel;
    showScreen("story");
    if (stageNum === 2) SFX.alarm();
    else SFX.click();
    maybeSpeakTablet(`${sp.name}說：${ch.storyText}`, stageNum === 2 ? 600 : 140);
  }

  function enterStageDirect(stageNum) {
    if (stageNum === 1) {
      showScreen("stage1");
      setAct1Sub(state.act1Sub || 1);
    } else if (stageNum === 2) {
      showScreen("stage2");
      setAct2Sub(state.act2Sub || 1);
    } else if (stageNum === 3) {
      showScreen("stage3");
      setAct3Sub(state.act3Sub || 1);
    } else if (stageNum === 4) {
      showScreen("stage4");
      setAct4Mode(state.stage4Mode || "reveal");
    }
  }

  // ==================== Act 1: Cross-Spreads 2, 3, 4 ====================
  function setAct1Sub(subNum) {
    stopBackgroundLoops();
    state.act1Sub = subNum;
    document.querySelectorAll("[data-act1-step]").forEach((btn) => {
      const n = Number(btn.dataset.act1Step);
      btn.classList.toggle("active", n === subNum);
      btn.classList.toggle("done", n < subNum);
    });
    for (let i = 1; i <= 3; i++) {
      document.getElementById(`act1-sub-${i}`).classList.toggle("hidden", i !== subNum);
    }

    const subText =
      subNum === 1
        ? "點擊跨頁 2 畫面中閃爍的偵測點，揭曉 6 個身體秘密！"
        : subNum === 2
        ? "點擊藍色指揮基地裡的 4 位白海豹，認識每位隊員的專長與台詞！"
        : "雷達亮起紅燈！一步步聆聽現場緊急通報，準備出擊！";
    document.getElementById("act1-subtitle").textContent = subText;

    const pill = document.getElementById("stage1-progress");
    if (subNum === 1) {
      pill.textContent = `已發現：${state.stage1Discovered.size} / 6 個秘密`;
      renderStage1Board();
    } else if (subNum === 2) {
      pill.textContent = `已報到：${state.crewVisited.size} / 4 位隊員`;
      renderAct1CrewBoard();
    } else {
      pill.textContent = "跨頁 4・危機警報";
      renderAlarmFeed();
    }
  }

  function renderStage1Board() {
    const container = document.getElementById("explore-overlays");
    container.replaceChildren();

    DATA.stage1Hotspots.forEach((hs) => {
      const isDone = state.stage1Discovered.has(hs.id);

      const cover = createEl("button", "label-cover" + (isDone ? " revealed" : ""), `🔒 秘密 ${hs.order}`);
      cover.type = "button";
      cover.id = `cover-${hs.id}`;
      cover.style.left = `${hs.labelCover.cx}%`;
      cover.style.top = `${hs.labelCover.cy}%`;
      cover.style.width = `${hs.labelCover.w}%`;
      cover.style.height = `${hs.labelCover.h}%`;
      cover.addEventListener("click", () => openHotspotModal(hs.id));
      container.appendChild(cover);

      const dot = createEl("button", "scan-dot" + (isDone ? " discovered" : ""), isDone ? "✓" : String(hs.order));
      dot.type = "button";
      dot.id = `hotspot-${hs.id}`;
      dot.style.left = `${hs.target.x}%`;
      dot.style.top = `${hs.target.y}%`;
      dot.setAttribute("aria-label", `探索點 ${hs.order}：${hs.title}`);
      dot.addEventListener("click", () => openHotspotModal(hs.id));
      container.appendChild(dot);
    });

    const count = state.stage1Discovered.size;
    if (state.act1Sub === 1) {
      document.getElementById("stage1-progress").textContent = `已發現：${count} / 6 個秘密`;
    }
    const nextBtn = document.getElementById("btn-stage1-next");
    nextBtn.classList.toggle("hidden", count < DATA.stage1Hotspots.length);
  }

  function openHotspotModal(hotspotId) {
    const hs = DATA.stage1Hotspots.find((h) => h.id === hotspotId);
    if (!hs) return;
    SFX.radar();
    state.activeHotspotId = hotspotId;

    if (!state.analytics.stage1Attempts[hs.id]) {
      state.analytics.stage1Attempts[hs.id] = { wrong: 0, solved: false, firstTry: null };
    }

    const loupe = document.getElementById("modal-loupe");
    loupe.style.backgroundImage = `url('${assetUrl("assets/slide2_body.webp")}')`;
    loupe.style.backgroundPosition = hs.zoomPos;

    document.getElementById("modal-hotspot-tag").textContent = `顯微偵測點 ${hs.order} / 6`;
    document.getElementById("modal-q-text").textContent = hs.question;

    const fb = document.getElementById("modal-feedback");
    fb.className = "feedback-banner hidden";
    fb.textContent = "";

    const doneBtn = document.getElementById("btn-modal-done");
    doneBtn.classList.add("hidden");

    const correctText = hs.options[hs.correctIndex];
    const shuffled = shuffleArray(hs.options);
    const optsEl = document.getElementById("modal-options");
    optsEl.replaceChildren();
    const letters = ["A", "B", "C"];
    const alreadyDone = state.stage1Discovered.has(hs.id);

    shuffled.forEach((optText, idx) => {
      const btn = createEl("button", "quiz-option-btn");
      btn.type = "button";
      btn.append(createEl("span", "opt-letter", letters[idx]), createEl("span", null, optText));
      if (alreadyDone && optText === correctText) btn.classList.add("correct");
      btn.addEventListener("click", () => {
        const entry = state.analytics.stage1Attempts[hs.id];
        if (optText === correctText) {
          SFX.correct();
          btn.classList.add("correct");
          optsEl.querySelectorAll("button").forEach((b) => (b.disabled = true));
          fb.className = "feedback-banner ok";
          fb.textContent = `🎉 ${hs.explain}`;
          if (!entry.solved) {
            entry.solved = true;
            entry.firstTry = entry.wrong === 0;
          }
          if (!state.stage1Discovered.has(hs.id)) {
            state.stage1Discovered.add(hs.id);
            awardStarsOnce(`s1_${hs.id}`, 1);
          }
          renderStage1Board();
          doneBtn.classList.remove("hidden");
        } else {
          SFX.wrong();
          btn.classList.add("wrong");
          btn.disabled = true;
          entry.wrong += 1;
          fb.className = "feedback-banner err";
          fb.textContent = "差一點點！看看左邊圓形放大鏡裡的畫面，再猜一次喔！";
        }
      });
      optsEl.appendChild(btn);
    });

    if (alreadyDone) {
      optsEl.querySelectorAll("button").forEach((b) => (b.disabled = true));
      fb.className = "feedback-banner ok";
      fb.textContent = `✅ 已解鎖「${hs.title}」：${hs.explain}`;
      doneBtn.classList.remove("hidden");
    }

    stage1Modal.classList.remove("hidden");
  }

  function closeHotspotModal() {
    stage1Modal.classList.add("hidden");
    state.activeHotspotId = null;
    if (TTS) TTS.stop();
  }

  // Act 1 Sub 2: Cross-Spread 3 Crew
  function renderAct1CrewBoard() {
    const overlays = document.getElementById("crew-overlays");
    overlays.replaceChildren();

    DATA.stage1CrewHotspots.forEach((crew) => {
      const ch = DATA.characters[crew.charId];
      const visited = state.crewVisited.has(crew.id);
      const pin = createEl("button", "crew-pin" + (visited ? " visited" : ""), (visited ? "✓ " : "👋 ") + ch.name);
      pin.type = "button";
      pin.id = `pin-${crew.id}`;
      pin.style.left = `${crew.pos.x}%`;
      pin.style.top = `${crew.pos.y}%`;
      pin.addEventListener("click", () => selectCrewMember(crew.id));
      overlays.appendChild(pin);
    });

    const roster = document.getElementById("crew-roster-pills");
    roster.replaceChildren();
    DATA.stage1CrewHotspots.forEach((crew) => {
      const ch = DATA.characters[crew.charId];
      const done = state.crewVisited.has(crew.id);
      roster.appendChild(createEl("span", "crew-mini-badge" + (done ? " done" : ""), (done ? "✓ " : "○ ") + ch.name));
    });

    document.getElementById("stage1-progress").textContent = `已報到：${state.crewVisited.size} / 4 位隊員`;
    const allVisited = state.crewVisited.size === DATA.stage1CrewHotspots.length;
    document.getElementById("btn-crew-to-alarm").classList.toggle("hidden", !allVisited);
  }

  function selectCrewMember(crewId) {
    const crew = DATA.stage1CrewHotspots.find((c) => c.id === crewId);
    if (!crew) return;
    const ch = DATA.characters[crew.charId];
    SFX.click();
    state.crewVisited.add(crew.id);
    awardStarsOnce(`s1_crew_${crew.id}`, 1);

    document.getElementById("crew-detail-avatar").src = assetUrl(ch.avatar);
    document.getElementById("crew-detail-name").textContent = crew.name;
    document.getElementById("crew-detail-duty").textContent = `專長：${crew.duty} ・ 營養關鍵：${ch.nutrient}`;
    document.getElementById("crew-detail-line").textContent = crew.line;
    document.getElementById("crew-detail-desc").textContent = crew.desc;

    renderAct1CrewBoard();
    maybeSpeakTablet(`${ch.name}說：${crew.line}`);
  }

  // Act 1 Sub 3: Cross-Spread 4 Alarm
  function renderAlarmFeed() {
    const feed = document.getElementById("alarm-dialogue-feed");
    feed.replaceChildren();
    const lines = DATA.stage1AlarmLines;
    const shownCount = Math.min(state.alarmRevealedCount, lines.length);

    for (let i = 0; i < shownCount; i++) {
      const item = lines[i];
      const ch = DATA.characters[item.charId] || DATA.characters.bubble;
      const row = createEl("div", `dialogue-item tone-${item.tone}`);
      if (item.tone !== "alert" && item.tone !== "germ") {
        const img = document.createElement("img");
        img.src = assetUrl(ch.avatar);
        img.alt = item.speaker;
        row.appendChild(img);
      } else {
        const icon = createEl("div", null, item.tone === "alert" ? "🚨" : "👾");
        icon.style.fontSize = "28px";
        icon.style.width = "46px";
        icon.style.textAlign = "center";
        row.appendChild(icon);
      }
      const textWrap = document.createElement("div");
      textWrap.append(createEl("strong", null, item.speaker), createEl("p", null, item.line));
      row.appendChild(textWrap);
      feed.appendChild(row);
    }

    const allDone = shownCount >= lines.length;
    document.getElementById("btn-alarm-advance").classList.toggle("hidden", allDone);
    document.getElementById("btn-act1-to-2").classList.toggle("hidden", !allDone);
    if (allDone) {
      state.completedStages.add(1);
      updateStepperUI();
    }
  }

  // ==================== Act 2: Relay 4 Steps + Crisis ====================
  function setAct2Sub(subNum) {
    stopBackgroundLoops();
    state.act2Sub = subNum;
    document.querySelectorAll("[data-act2-step]").forEach((btn) => {
      const n = Number(btn.dataset.act2Step);
      btn.classList.toggle("active", n === subNum);
      btn.classList.toggle("done", n < subNum);
    });
    for (let i = 1; i <= 5; i++) {
      document.getElementById(`act2-sub-${i}`).classList.toggle("hidden", i !== subNum);
    }

    if (subNum === 1) {
      if (!state.germs || state.germs.length === 0) state.germs = createBattleGerms();
      setBubbleStep(state.bubbleStep || 1);
    } else if (subNum === 2) {
      initDixiStage();
    } else if (subNum === 3) {
      initCaptainTStage();
    } else if (subNum === 4) {
      initDrBStage();
    } else if (subNum === 5) {
      initCrisisStage();
    }
    updateTeacherVitCButtonLabel();
  }

  // Act 2 Sub 1: Bubble 5-step combat (preserving cork arena, gulp, breath burst + vitC contrast)
  function createBattleGerms() {
    const specs = [
      { kind: "purple_big", angry: "assets/sprite_germ_purple_angry.webp", dizzy: "assets/sprite_germ_purple_dizzy.webp", x: 42, y: 26 },
      { kind: "green", angry: "assets/sprite_germ_green_angry.webp", dizzy: "assets/sprite_germ_green_dizzy.webp", x: 64, y: 24 },
      { kind: "purple_small", angry: "assets/sprite_germ_purple_small.webp", dizzy: "assets/sprite_germ_purple_dizzy.webp", x: 86, y: 30 },
      { kind: "green", angry: "assets/sprite_germ_green_angry.webp", dizzy: "assets/sprite_germ_green_dizzy.webp", x: 38, y: 68 },
      { kind: "purple_big", angry: "assets/sprite_germ_purple_angry.webp", dizzy: "assets/sprite_germ_purple_dizzy.webp", x: 60, y: 54 },
      { kind: "purple_small", angry: "assets/sprite_germ_purple_small.webp", dizzy: "assets/sprite_germ_purple_dizzy.webp", x: 84, y: 66 },
      { kind: "green", angry: "assets/sprite_germ_green_angry.webp", dizzy: "assets/sprite_germ_green_dizzy.webp", x: 56, y: 82 },
    ];
    return specs.map((s, idx) => ({
      id: `germ-${idx}`,
      ...s,
      vx: (idx % 2 === 0 ? 1 : -1) * (0.042 + (idx % 3) * 0.014),
      vy: (idx % 3 === 0 ? 1 : -1) * (0.036 + (idx % 2) * 0.016),
      stunned: false,
      swallowed: false,
    }));
  }

  function setBubbleStep(stepNum) {
    stopBackgroundLoops();
    if (!state.germs || state.germs.length === 0) state.germs = createBattleGerms();
    state.bubbleStep = stepNum;
    const stepInfo = DATA.act2BubbleSteps.find((s) => s.step === stepNum);
    if (stepInfo) document.getElementById("act2-subtitle").textContent = stepInfo.hint;

    document.querySelectorAll(".battle-step-chip[data-bstep]").forEach((el) => {
      const n = Number(el.dataset.bstep);
      el.classList.toggle("active", n === stepNum);
      el.classList.toggle("done", n < stepNum);
    });

    for (let i = 1; i <= 5; i++) {
      document.getElementById(`battle-step-${i}`).classList.toggle("hidden", i !== stepNum);
    }

    if (stepNum === 2) {
      renderCorkArena();
      startCorkArenaLoop();
    } else if (stepNum === 3) {
      renderGulpTray();
    } else if (stepNum === 4) {
      renderBurstStep();
    } else if (stepNum === 5) {
      SFX.burp();
    }
  }

  function renderCorkArena() {
    const layer = document.getElementById("arena-germs-layer");
    layer.replaceChildren();
    state.germs.forEach((g) => {
      const btn = createEl("button", "germ-entity" + (g.stunned ? " stunned" : ""));
      btn.type = "button";
      btn.id = g.id;
      btn.style.left = `${g.x}%`;
      btn.style.top = `${g.y}%`;
      btn.setAttribute("aria-label", g.stunned ? "暈眩的壞菌" : "壞菌目標，點擊發射軟木塞");
      const img = document.createElement("img");
      img.src = assetUrl(g.stunned ? g.dizzy : g.angry);
      img.alt = "壞菌";
      btn.appendChild(img);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        shootCorkAtGerm(g.id);
      });
      layer.appendChild(btn);
    });
    updateCorkCounter();
  }

  function updateCorkCounter() {
    const stunnedCount = state.germs.filter((g) => g.stunned).length;
    const total = state.germs.length;
    document.getElementById("cork-arena-counter").textContent =
      `🎯 點擊壞菌發射軟木塞！已定住：${stunnedCount} / ${total}`;
    document.getElementById("btn-step2-to-3").classList.toggle("hidden", stunnedCount < total);
  }

  function launchCorkProjectile(targetX, targetY, onArrive) {
    const shooter = document.getElementById("bubble-shooter-wrap");
    const angle = Math.max(-14, Math.min(14, (targetY - 64) * 0.35));
    shooter.style.transform = `rotate(${angle}deg) scale(1.04)`;
    setTimeout(() => (shooter.style.transform = "rotate(0deg) scale(1)"), 180);

    const fxLayer = document.getElementById("arena-fx-layer");
    const cork = document.createElement("img");
    cork.src = assetUrl("assets/sprite_cork.webp");
    cork.className = "cork-projectile";
    cork.style.left = "24%";
    cork.style.top = "66%";
    fxLayer.appendChild(cork);
    SFX.corkPop();

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        cork.style.left = `${targetX}%`;
        cork.style.top = `${targetY}%`;
        cork.style.transform = "translate(-50%, -50%) rotate(220deg) scale(0.95)";
      });
    });

    setTimeout(() => {
      cork.remove();
      onArrive(fxLayer);
    }, 205);
  }

  function shootCorkAtGerm(germId) {
    const germ = state.germs.find((g) => g.id === germId);
    if (!germ || germ.stunned) return;
    launchCorkProjectile(germ.x, germ.y, (fxLayer) => {
      if (!germ.stunned) {
        germ.stunned = true;
        state.analytics.corkShots.hits += 1;
        SFX.dizzy();
        const el = document.getElementById(germ.id);
        if (el) {
          el.classList.add("stunned");
          el.querySelector("img").src = assetUrl(germ.dizzy);
        }
        const pop = createEl("div", "pop-fx", "啵！");
        pop.style.left = `${germ.x}%`;
        pop.style.top = `${Math.max(18, germ.y - 8)}%`;
        fxLayer.appendChild(pop);
        setTimeout(() => pop.remove(), 580);
        updateCorkCounter();
        if (state.germs.every((item) => item.stunned)) {
          awardStarsOnce("a2_bubble_cork", 2);
          SFX.correct();
        }
      }
    });
  }

  function startCorkArenaLoop() {
    state.arenaLastTs = performance.now();
    const tick = (now) => {
      if (state.view !== "stage2" || state.act2Sub !== 1 || state.bubbleStep !== 2) return;
      const dt = Math.min(48, now - state.arenaLastTs) / 16.67;
      state.arenaLastTs = now;

      for (let i = 0; i < state.germs.length; i++) {
        const a = state.germs[i];
        if (a.stunned) continue;
        for (let j = 0; j < state.germs.length; j++) {
          if (i === j) continue;
          const b = state.germs[j];
          const dx = a.x - b.x;
          const dy = (a.y - b.y) * 0.65;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.01 && dist < 13.5) {
            const push = (13.5 - dist) * 0.03 * dt;
            a.x += (dx / dist) * push;
            a.y += (dy / dist) * push;
          }
        }
      }

      state.germs.forEach((g) => {
        if (g.stunned) return;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        if (g.x < 36) { g.x = 36; g.vx = Math.abs(g.vx); }
        else if (g.x > 92) { g.x = 92; g.vx = -Math.abs(g.vx); }
        if (g.y < 22) { g.y = 22; g.vy = Math.abs(g.vy); }
        else if (g.y > 84) { g.y = 84; g.vy = -Math.abs(g.vy); }
        const el = document.getElementById(g.id);
        if (el) {
          el.style.left = `${g.x}%`;
          el.style.top = `${g.y}%`;
        }
      });

      state.arenaRaf = requestAnimationFrame(tick);
    };
    state.arenaRaf = requestAnimationFrame(tick);
  }

  function renderGulpTray() {
    const grid = document.getElementById("gulp-germs-grid");
    grid.replaceChildren();
    state.germs.forEach((g) => {
      const btn = createEl("button", "gulp-germ-btn" + (g.swallowed ? " swallowed" : ""));
      btn.type = "button";
      btn.id = `gulp-${g.id}`;
      const img = document.createElement("img");
      img.src = assetUrl(g.dizzy);
      img.alt = "頭暈壞菌";
      btn.appendChild(img);
      btn.addEventListener("click", () => swallowSingleGerm(g.id));
      grid.appendChild(btn);
    });
    updateGulpCounter();
  }

  function swallowSingleGerm(germId) {
    const germ = state.germs.find((g) => g.id === germId);
    if (!germ || germ.swallowed) return;
    germ.swallowed = true;
    SFX.gulp();
    const btn = document.getElementById(`gulp-${germId}`);
    if (btn) btn.classList.add("swallowed");
    document.getElementById("gulp-dialogue").textContent = "「放我出去！」——亮橘色護盾肚子通通鎖住！";
    updateGulpCounter();
  }

  function updateGulpCounter() {
    const left = state.germs.filter((g) => !g.swallowed).length;
    const counter = document.getElementById("gulp-counter-text");
    const allBtn = document.getElementById("btn-gulp-all");
    const nextBtn = document.getElementById("btn-step3-to-4");
    if (left === 0) {
      counter.textContent = "🎉 7 隻壞菌通通進到泡泡肚子裡啦！";
      allBtn.classList.add("hidden");
      nextBtn.classList.remove("hidden");
      awardStarsOnce("a2_bubble_gulp", 1);
      SFX.correct();
    } else {
      counter.textContent = `剩餘 ${left} 隻頭暈壞菌在外面！`;
      allBtn.classList.remove("hidden");
      nextBtn.classList.add("hidden");
    }
  }

  function syncBurstVisualOverlay() {
    const overlay = document.getElementById("burst-visual-overlay");
    if (!overlay) return;
    overlay.replaceChildren();
    if (state.tummyAcheTriggered && state.vitC < 75) {
      overlay.className = "burst-visual-overlay is-tummy-ache";
      overlay.appendChild(createEl("span", "burst-overlay-badge", "💥 哎呀！維生素 C 防爆護盾不足！泡泡肚子好痛！"));
    } else if (state.tummyAcheTriggered && state.vitC >= 75) {
      overlay.className = "burst-visual-overlay is-shield-ready";
      overlay.appendChild(createEl("span", "burst-overlay-badge", "🛡️ 亮橘色維生素 C 防爆護盾 100% READY！"));
    } else {
      overlay.className = "burst-visual-overlay hidden";
    }
  }

  function renderBurstStep() {
    const ready = state.vitC >= 75;
    const pill = document.getElementById("burst-shield-pill");
    const status = document.getElementById("burst-shield-status");
    const storyLine = document.getElementById("burst-story-line");
    const tummyBox = document.getElementById("tummy-ache-box");
    const holdBtn = document.getElementById("btn-breath-charge");

    pill.className = "shield-status-pill " + (ready ? "ready" : "low");
    if (ready) {
      status.textContent = `🛡️ 維生素 C 防爆護盾：${state.vitC}%（平常已存滿，準備就緒！）`;
      storyLine.textContent = DATA.act2BubbleSteps[3].line;
    } else {
      status.textContent = `⚠️ 維生素 C 防爆護盾：${state.vitC}%（反差示範：護盾不足！）`;
      storyLine.textContent = "「咦？我肚子裡的維生素 C 防爆護盾好像空空的……深呼吸看看會怎樣？」";
    }

    tummyBox.classList.toggle("hidden", !state.tummyAcheTriggered);
    holdBtn.disabled = state.tummyAcheTriggered;
    syncBurstVisualOverlay();
    updateBreathMeterUI();
    updateTeacherVitCButtonLabel();
  }

  function updateBreathMeterUI() {
    const pct = Math.min(100, Math.round(state.breathCharge));
    document.getElementById("breath-pct-text").textContent = `${pct}%`;
    document.getElementById("breath-meter-fill").style.width = `${pct}%`;
  }

  function incrementBreathCharge(amount) {
    if (state.view !== "stage2" || state.act2Sub !== 1 || state.bubbleStep !== 4) return;
    if (state.tummyAcheTriggered || state.burstingNow) return;
    const prev = state.breathCharge;
    state.breathCharge = Math.min(100, state.breathCharge + amount);
    if (Math.floor(state.breathCharge / 20) > Math.floor(prev / 20)) SFX.breathTick(state.breathCharge);
    updateBreathMeterUI();
    if (state.breathCharge >= 100) triggerBreathBurstOutcome();
  }

  function startHoldBreath() {
    if (state.tummyAcheTriggered || state.burstingNow) return;
    document.getElementById("btn-breath-charge").classList.add("charging");
    incrementBreathCharge(15);
    if (state.breathHoldTimer) clearInterval(state.breathHoldTimer);
    state.breathHoldTimer = setInterval(() => incrementBreathCharge(11), 85);
  }

  function stopHoldBreath() {
    const btn = document.getElementById("btn-breath-charge");
    if (btn) btn.classList.remove("charging");
    if (state.breathHoldTimer) {
      clearInterval(state.breathHoldTimer);
      state.breathHoldTimer = null;
    }
  }

  function updateMicButtonUI() {
    const btn = document.getElementById("btn-toggle-mic");
    btn.textContent = state.micActive ? "🛑 關閉麥克風" : "🎙️ 開啟麥克風喊「呼！」";
    if (!state.micActive) document.getElementById("mic-level-fill").style.width = "0%";
  }

  async function toggleMicrophone() {
    if (state.micActive) {
      MIC.stop();
      state.micActive = false;
      updateMicButtonUI();
      document.getElementById("mic-status-msg").textContent = "已關閉麥克風，也可隨時使用下方按鈕集氣！";
      return;
    }
    const res = await MIC.start((level) => {
      document.getElementById("mic-level-fill").style.width = `${level}%`;
      const sens = Number(document.getElementById("mic-sensitivity").value);
      const threshold = Math.max(8, 75 - sens);
      if (level >= threshold) incrementBreathCharge(4.5);
    });
    state.micActive = !!res.ok;
    updateMicButtonUI();
    document.getElementById("mic-status-msg").textContent = res.ok
      ? "🎙️ 收音中！請全班一起深吸一口氣，大喊「呼——！」"
      : res.reason;
  }

  function triggerBreathBurstOutcome() {
    stopHoldBreath();
    if (state.micActive) {
      MIC.stop();
      state.micActive = false;
      updateMicButtonUI();
    }

    if (state.vitC >= 75) {
      state.burstingNow = true;
      SFX.burstBoom();
      awardStarsOnce("a2_bubble_burst", 2);
      const card = document.getElementById("burst-visual-card");
      const pop = createEl("div", "pop-fx", "碰！呼吸爆破！");
      pop.style.left = "62%";
      pop.style.top = "45%";
      pop.style.fontSize = "44px";
      card.querySelector(".battle-panel-visual").appendChild(pop);
      setTimeout(() => {
        pop.remove();
        state.burstingNow = false;
        setBubbleStep(5);
      }, 720);
    } else {
      state.tummyAcheTriggered = true;
      state.analytics.tummyAcheShown = true;
      SFX.tummyAche();
      const step4El = document.getElementById("battle-step-4");
      step4El.classList.add("shake-screen");
      setTimeout(() => step4El.classList.remove("shake-screen"), 500);
      document.getElementById("burst-story-line").textContent = DATA.act2BubbleSteps[3].lowVitCLine;
      renderEmergencyProduceRow();
      renderBurstStep();
    }
  }

  function renderEmergencyProduceRow() {
    const row = document.getElementById("emergency-produce-row");
    row.replaceChildren();
    const retryBtn = document.getElementById("btn-retry-burst");
    retryBtn.classList.toggle("hidden", state.vitC < 75);

    DATA.emergencyVitCFoods.forEach((item) => {
      const used = state.emergencyUsed.has(item.id);
      const btn = createEl("button", "emergency-food-btn" + (used ? " used" : ""));
      btn.type = "button";
      btn.disabled = used;
      const img = document.createElement("img");
      img.src = assetUrl(item.img);
      img.alt = item.name;
      btn.append(img, createEl("span", null, item.name));

      btn.addEventListener("click", () => {
        if (state.emergencyUsed.has(item.id)) return;
        state.emergencyUsed.add(item.id);
        state.vitC = Math.min(100, state.vitC + 34);
        SFX.vitcUp();
        renderEmergencyProduceRow();
        syncBurstVisualOverlay();
        updateTeacherVitCButtonLabel();
        const pill = document.getElementById("burst-shield-pill");
        const status = document.getElementById("burst-shield-status");
        if (state.vitC >= 75) {
          state.analytics.tummyRescued = true;
          pill.className = "shield-status-pill ready";
          status.textContent = `🛡️ 緊急空投成功！維生素 C 防爆護盾：${state.vitC}%`;
          document.getElementById("tummy-ache-msg").textContent =
            "太棒了！亮橘色維生素 C 防爆護盾亮起來囉！快再啟動一次呼吸爆破！";
          retryBtn.classList.remove("hidden");
        } else {
          status.textContent = `🛡️ 補充中！維生素 C 防爆護盾：${state.vitC}%`;
        }
      });
      row.appendChild(btn);
    });
  }

  // Act 2 Sub 2: Dixi Belly Slide + Calm Chip + Flipper Bump
  function initDixiStage() {
    const d = DATA.act2DixiData;
    document.getElementById("act2-subtitle").textContent = d.subtitle;
    document.getElementById("dixi-story-line").textContent = d.bubbleHandoffLine;

    document.getElementById("dixi-phase-slide").classList.toggle("hidden", state.dixiCaught);
    document.getElementById("dixi-phase-chip").classList.toggle("hidden", !state.dixiCaught || state.dixiChipScanned);
    document.getElementById("dixi-phase-bump").classList.toggle("hidden", !state.dixiChipScanned);
    document.getElementById("dixi-slide-feedback").classList.add("hidden");

    const chipPill = document.getElementById("dixi-chip-status");
    chipPill.className = "calm-chip-pill" + (state.dixiChipScanned ? " scanned" : "");
    chipPill.textContent = state.dixiChipScanned
      ? "🟥 冷靜辨識晶片掃描完成：確認入侵者紅燈！"
      : "🟩 冷靜辨識晶片：待命掃描中…";

    if (!state.dixiCaught) {
      startDixiSlideLoop();
    }
  }

  function startDixiSlideLoop() {
    if (state.dixiSlideRaf) cancelAnimationFrame(state.dixiSlideRaf);
    const bubble = document.getElementById("dixi-fragment-bubble");
    let last = performance.now();
    const step = (now) => {
      if (state.view !== "stage2" || state.act2Sub !== 2 || state.dixiCaught) return;
      const dt = Math.min(48, now - last) / 16.67;
      last = now;
      state.dixiBubbleX += state.dixiBubbleDir * 0.62 * dt;
      if (state.dixiBubbleX >= 88) {
        state.dixiBubbleX = 88;
        state.dixiBubbleDir = -1;
      } else if (state.dixiBubbleX <= 12) {
        state.dixiBubbleX = 12;
        state.dixiBubbleDir = 1;
      }
      if (bubble) bubble.style.left = `${state.dixiBubbleX}%`;
      state.dixiSlideRaf = requestAnimationFrame(step);
    };
    state.dixiSlideRaf = requestAnimationFrame(step);
  }

  function attemptDixiSlide() {
    if (state.dixiCaught) return;
    const glider = document.getElementById("dixi-glider");
    const fb = document.getElementById("dixi-slide-feedback");
    glider.style.left = `${state.dixiBubbleX}%`;
    glider.classList.add("gliding");
    setTimeout(() => glider.classList.remove("gliding"), 350);

    // Wide kid-friendly catch window [24, 76] around golden 34..66 catch zone
    if (state.dixiBubbleX >= 24 && state.dixiBubbleX <= 76) {
      state.dixiCaught = true;
      SFX.iceSlide();
      awardStarsOnce("a2_dixi_catch", 2);
      document.getElementById("dixi-story-line").textContent = DATA.act2DixiData.slideLine;
      fb.className = "feedback-banner ok";
      fb.textContent = "🎉 咻——啪！俐落肚皮滑壘空手接殺，碎片拍進展示盤！";
      setTimeout(() => initDixiStage(), 550);
    } else {
      SFX.wrong();
      fb.className = "feedback-banner err";
      fb.textContent = "差一點點！等紫色星星泡泡漂進中間金色接殺區再按下滑壘！";
    }
  }

  // Act 2 Sub 3: Captain T 3-Signal Dock
  function initCaptainTStage() {
    const t = DATA.act2CaptainTData;
    document.getElementById("act2-subtitle").textContent = t.subtitle;
    document.getElementById("captaint-story-line").textContent = t.introLine;

    const phase = state.tSignalStep;
    document.getElementById("t-phase-1").classList.toggle("hidden", phase !== 1);
    document.getElementById("t-phase-2").classList.toggle("hidden", phase !== 2);
    document.getElementById("t-phase-3").classList.toggle("hidden", phase !== 3);

    if (phase === 1) {
      renderCaptainTDockQuiz();
    } else if (phase === 2) {
      document.getElementById("captaint-story-line").textContent = t.stampLine;
      document.getElementById("t-red-stamp").classList.toggle("hidden", !state.tStamped);
    } else if (phase === 3) {
      document.getElementById("captaint-story-line").textContent = t.zincLine;
    }
  }

  function renderCaptainTDockQuiz() {
    const t = DATA.act2CaptainTData;
    document.getElementById("t-dock-question").textContent = t.dockQuestion;
    const optsEl = document.getElementById("t-dock-options");
    const fb = document.getElementById("t-dock-feedback");
    optsEl.replaceChildren();
    fb.className = "feedback-banner hidden";

    const shuffled = shuffleArray(t.dockOptions);
    const letters = ["A", "B", "C"];
    shuffled.forEach((opt, idx) => {
      const btn = createEl("button", "quiz-option-btn");
      btn.type = "button";
      btn.append(createEl("span", "opt-letter", letters[idx]), createEl("span", null, opt.label));
      btn.addEventListener("click", () => {
        if (state.tDocked) return;
        const entry = state.analytics.act2DockAttempt;
        if (opt.correct) {
          state.tDocked = true;
          SFX.lockClick();
          btn.classList.add("correct");
          optsEl.querySelectorAll("button").forEach((b) => (b.disabled = true));
          if (!entry.solved) {
            entry.solved = true;
            entry.firstTry = entry.wrong === 0;
          }
          awardStarsOnce("a2_t_dock", 2);
          fb.className = "feedback-banner ok";
          fb.textContent = `🎉 ${opt.feedback}`;
          setTimeout(() => {
            state.tSignalStep = 2;
            initCaptainTStage();
          }, 720);
        } else {
          SFX.wrong();
          btn.classList.add("wrong");
          btn.disabled = true;
          entry.wrong += 1;
          fb.className = "feedback-banner err";
          fb.textContent = opt.feedback;
        }
      });
      optsEl.appendChild(btn);
    });
  }

  // Act 2 Sub 4: Dr. B Plasma Sniper
  function initDrBStage() {
    const b = DATA.act2DrBData;
    document.getElementById("act2-subtitle").textContent = b.subtitle;
    document.getElementById("drb-story-line").textContent = state.drbTransformed ? b.fireLine : b.introLine;

    document.getElementById("drb-transform-box").classList.toggle("hidden", state.drbTransformed);
    document.getElementById("drb-sniper-box").classList.toggle("hidden", !state.drbTransformed);

    if (!state.drbGerms || state.drbGerms.length === 0) {
      state.drbGerms = [
        { id: "drbg-1", img: "assets/sprite_germ_purple_angry.webp", x: 24, y: 34, vx: 0.24, vy: 0.14, tagged: false },
        { id: "drbg-2", img: "assets/sprite_germ_green_angry.webp", x: 74, y: 30, vx: -0.21, vy: 0.17, tagged: false },
        { id: "drbg-3", img: "assets/sprite_germ_purple_small.webp", x: 32, y: 72, vx: 0.19, vy: -0.15, tagged: false },
        { id: "drbg-4", img: "assets/sprite_germ_green_angry.webp", x: 72, y: 70, vx: -0.22, vy: -0.14, tagged: false },
      ];
    }

    if (state.drbTransformed) {
      renderDrBArena();
      startDrBArenaLoop();
    }
  }

  function renderDrBArena() {
    const arena = document.getElementById("drb-arena");
    arena.replaceChildren();
    state.drbGerms.forEach((g) => {
      const btn = createEl("button", "drb-germ-btn");
      btn.type = "button";
      btn.id = g.id;
      btn.style.left = `${g.x}%`;
      btn.style.top = `${g.y}%`;
      const img = document.createElement("img");
      img.src = assetUrl(g.img);
      img.alt = "入侵壞菌";
      btn.appendChild(img);
      if (g.tagged) {
        btn.appendChild(createEl("span", "y-tag-chip", "Y 鎖定!"));
      }
      btn.addEventListener("click", () => {
        if (g.tagged) return;
        g.tagged = true;
        SFX.antibodyPew();
        renderDrBArena();
        const taggedCount = state.drbGerms.filter((item) => item.tagged).length;
        if (taggedCount === state.drbGerms.length) {
          awardStarsOnce("a2_drb_sniper", 2);
          SFX.correct();
          document.getElementById("drb-story-line").textContent = DATA.act2DrBData.cliffhangerLine;
        }
      });
      arena.appendChild(btn);
    });

    const taggedCount = state.drbGerms.filter((g) => g.tagged).length;
    document.getElementById("drb-counter").textContent = `🎯 點擊壞菌發射 Y 抗體標籤：${taggedCount} / ${state.drbGerms.length}`;
    document.getElementById("btn-b-to-crisis").classList.toggle("hidden", taggedCount < state.drbGerms.length);
  }

  function startDrBArenaLoop() {
    if (state.drbArenaRaf) cancelAnimationFrame(state.drbArenaRaf);
    let last = performance.now();
    const tick = (now) => {
      if (state.view !== "stage2" || state.act2Sub !== 4 || !state.drbTransformed) return;
      const dt = Math.min(48, now - last) / 16.67;
      last = now;
      state.drbGerms.forEach((g) => {
        if (g.tagged) return;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        if (g.x < 14) { g.x = 14; g.vx = Math.abs(g.vx); }
        else if (g.x > 86) { g.x = 86; g.vx = -Math.abs(g.vx); }
        if (g.y < 20) { g.y = 20; g.vy = Math.abs(g.vy); }
        else if (g.y > 80) { g.y = 80; g.vy = -Math.abs(g.vy); }
        const el = document.getElementById(g.id);
        if (el) {
          el.style.left = `${g.x}%`;
          el.style.top = `${g.y}%`;
        }
      });
      state.drbArenaRaf = requestAnimationFrame(tick);
    };
    state.drbArenaRaf = requestAnimationFrame(tick);
  }

  // Act 2 Sub 5: Crisis Wave (Cross-Spread 9)
  function initCrisisStage() {
    const c = DATA.act2CrisisData;
    document.getElementById("act2-subtitle").textContent = c.subtitle;
    const feed = document.getElementById("crisis-dialogue-feed");
    feed.replaceChildren();
    c.lines.forEach((item) => {
      const ch = DATA.characters[item.charId] || DATA.characters.bubble;
      const row = createEl("div", "dialogue-item tone-alert");
      const img = document.createElement("img");
      img.src = assetUrl(ch.avatar);
      img.alt = item.speaker;
      const textWrap = document.createElement("div");
      textWrap.append(createEl("strong", null, item.speaker), createEl("p", null, item.text));
      row.append(img, textWrap);
      feed.appendChild(row);
    });
    state.completedStages.add(2);
    updateStepperUI();
    SFX.alarm();
  }

  // ==================== Act 3: Airdrop Crates -> Powerup -> Counterattack -> Calm ====================
  function setAct3Sub(subNum) {
    stopBackgroundLoops();
    state.act3Sub = subNum;
    document.querySelectorAll("[data-act3-step]").forEach((btn) => {
      const n = Number(btn.dataset.act3Step);
      btn.classList.toggle("active", n === subNum);
      btn.classList.toggle("done", n < subNum);
    });
    for (let i = 1; i <= 4; i++) {
      document.getElementById(`act3-sub-${i}`).classList.toggle("hidden", i !== subNum);
    }

    if (subNum === 1) {
      document.getElementById("act3-subtitle").textContent = "點名原型食物幫橘／藍／綠／金四個科技補給箱「拆箱」（小心別選到零食喔）！";
      initAct3Crates(false);
    } else if (subNum === 2) {
      document.getElementById("act3-subtitle").textContent = "跨頁 11 全員滿血升級！點擊啟動四位白海豹的新裝備！";
      renderAct3Powerups();
    } else if (subNum === 3) {
      document.getElementById("act3-subtitle").textContent = "跨頁 12 四步合擊大反攻！請依序發動 ① 迪西 → ② T 隊長 → ③ B 博士 → ④ 泡泡清場！";
      renderAct3Combo();
    } else {
      document.getElementById("act3-subtitle").textContent = "跨頁 13 危機穩定下來了！讓四位白海豹互相擊掌慶祝！";
      renderAct3Calm();
    }
  }

  function initAct3Crates(resetAll) {
    if (resetAll || state.shuffledAct3Foods.length === 0) {
      state.shuffledAct3Foods = shuffleArray(DATA.act3FoodDeck);
    }
    if (resetAll) {
      state.crateFills = createFreshCratesState();
      state.act3FoodPicked = new Set();
      updateAct3ReactionStrip("captainT", "轟隆——四大發光補給箱降落！請點選下方正確的原型食物幫箱子「拆箱」（小心別誤拿高糖油炸零食喔）！");
    }
    renderCratesGrid();
    renderAct3FoodGrid();
  }

  function updateAct3ReactionStrip(charKey, text) {
    const ch = DATA.characters[charKey] || DATA.characters.captainT;
    document.getElementById("act3-reaction-avatar").src = assetUrl(ch.avatar);
    document.getElementById("act3-reaction-speaker").textContent = ch.name;
    document.getElementById("act3-reaction-text").textContent = text;
  }

  function renderCratesGrid() {
    const grid = document.getElementById("crates-grid");
    grid.replaceChildren();
    let unlockedCount = 0;

    DATA.act3Crates.forEach((crate) => {
      const filled = state.crateFills[crate.id] || [];
      const isUnlocked = filled.length >= crate.targetFoodIds.length;
      if (isUnlocked) unlockedCount += 1;

      const card = createEl("div", `crate-card ${crate.themeClass}${isUnlocked ? " unlocked" : ""}`);
      card.append(
        createEl("strong", null, crate.title),
        createEl("span", null, `${crate.nutrient} → ${crate.recipientName}`)
      );

      const filledNames = filled.map((fid) => {
        const f = DATA.act3FoodDeck.find((item) => item.id === fid);
        return f ? f.name : fid;
      });
      const statusText = isUnlocked
        ? `📦 已拆箱解鎖！（${filledNames.join("、")}）`
        : `待拆箱：${filled.length} / ${crate.targetFoodIds.length}${filledNames.length ? "・已入箱：" + filledNames.join("、") : ""}`;
      card.appendChild(createEl("div", "crate-slots-status", statusText));
      grid.appendChild(card);
    });

    const nextBtn = document.getElementById("btn-crates-to-powerup");
    nextBtn.classList.toggle("hidden", unlockedCount < DATA.act3Crates.length);
  }

  function renderAct3FoodGrid(justPickedId = null) {
    const grid = document.getElementById("act3-food-grid");
    grid.replaceChildren();

    state.shuffledAct3Foods.forEach((food) => {
      const picked = state.act3FoodPicked.has(food.id);
      const card = createEl("button", "food-card");
      card.type = "button";
      card.id = `a3-food-${food.id}`;
      if (picked) {
        card.classList.add(food.isSnack ? "picked-snack" : "picked-good");
        card.appendChild(createEl("span", "food-pick-count", food.isSnack ? "干擾零食" : "已拆箱 ✓"));
      }

      const img = document.createElement("img");
      img.src = assetUrl(food.img);
      img.alt = food.name;
      card.append(img, createEl("span", "food-name", food.name));

      if (picked) {
        card.appendChild(createEl("span", `food-nutrient-tag ${food.isSnack ? "snack" : "whole"}`, food.badge));
      }

      if (justPickedId === food.id) {
        const crate = DATA.act3Crates.find((c) => c.id === food.crateId);
        const toast = createEl("span", "food-float-toast", food.isSnack ? "不是原型食物喔！" : `裝入${crate ? crate.colorName : ""}箱 ✓`);
        card.appendChild(toast);
        setTimeout(() => toast.remove(), 860);
      }

      card.addEventListener("click", () => {
        if (state.act3FoodPicked.has(food.id)) {
          SFX.click();
          updateAct3ReactionStrip(food.speaker, `「${food.name}」已經點名過囉！試試其他還沒裝箱的食物！`);
          return;
        }
        state.act3FoodPicked.add(food.id);

        if (food.isSnack) {
          SFX.snackBuzzer();
          state.analytics.act3SnacksPicked.push(food.name);
          updateAct3ReactionStrip(food.speaker, food.reaction);
          maybeSpeakTablet(food.reaction);
        } else {
          const arr = state.crateFills[food.crateId] || [];
          if (!arr.includes(food.id)) arr.push(food.id);
          state.crateFills[food.crateId] = arr;
          const crate = DATA.act3Crates.find((c) => c.id === food.crateId);
          if (crate && arr.length >= crate.targetFoodIds.length) {
            SFX.crateOpen();
            awardStarsOnce(`a3_crate_${crate.id}`, 1);
            updateAct3ReactionStrip(crate.recipientId, `${crate.unlockLine}`);
            maybeSpeakTablet(crate.unlockLine);
          } else {
            SFX.vitcUp();
            updateAct3ReactionStrip(food.speaker, food.reaction);
            maybeSpeakTablet(food.reaction);
          }
        }
        renderCratesGrid();
        renderAct3FoodGrid(food.id);
      });

      grid.appendChild(card);
    });
  }

  // Act 3 Sub 2: Powerups (Cross-Spread 11)
  function renderAct3Powerups() {
    const grid = document.getElementById("powerup-quad-grid");
    grid.replaceChildren();

    DATA.act3Powerups.forEach((pu) => {
      const ch = DATA.characters[pu.charId];
      const lit = state.powerupsLit.has(pu.id);
      const card = createEl("button", "powerup-card" + (lit ? " lit" : ""));
      card.type = "button";
      const head = createEl("div", "powerup-card-head");
      const img = document.createElement("img");
      img.src = assetUrl(ch.avatar);
      img.alt = ch.name;
      const meta = document.createElement("div");
      meta.append(createEl("strong", null, pu.title), createEl("span", "code-chip", pu.nutrient));
      head.append(img, meta);
      card.append(head, createEl("p", null, pu.desc));

      card.addEventListener("click", () => {
        state.powerupsLit.add(pu.id);
        SFX.powerUp();
        renderAct3Powerups();
      });
      grid.appendChild(card);
    });

    const allLit = state.powerupsLit.size >= DATA.act3Powerups.length;
    document.getElementById("btn-powerup-all").classList.toggle("hidden", allLit);
    document.getElementById("btn-powerup-to-combo").classList.toggle("hidden", !allLit);
    if (allLit) awardStarsOnce("a3_powerups", 2);
  }

  // Act 3 Sub 3: Cross-Spread 12 4-Step Hero Combo
  function renderAct3Combo() {
    const grid = document.getElementById("combo-buttons-grid");
    grid.replaceChildren();
    const banner = document.getElementById("combo-fx-banner");
    const statusLine = document.getElementById("combo-status-line");

    DATA.act3ComboSteps.forEach((stepObj) => {
      const done = state.comboProgress >= stepObj.step;
      const isNext = state.comboProgress + 1 === stepObj.step;
      const btn = createEl("button", "combo-hero-btn" + (done ? " done" : isNext ? " next-up" : ""));
      btn.type = "button";
      btn.id = `combo-btn-${stepObj.step}`;
      btn.textContent = (done ? "✅ " : "") + stepObj.btnLabel;
      btn.addEventListener("click", () => {
        if (done) return;
        if (state.comboProgress + 1 !== stepObj.step) {
          SFX.wrong();
          statusLine.textContent = `團隊接力講求默契！請先按「第 ${state.comboProgress + 1} 步」英雄出招喔！`;
          return;
        }
        state.comboProgress = stepObj.step;
        if (stepObj.step === 4) {
          SFX.burstBoom();
          setTimeout(() => SFX.fanfare(), 350);
          awardStarsOnce("a3_combo_win", 3);
        } else if (stepObj.step === 3) {
          SFX.antibodyPew();
        } else {
          SFX.charge();
        }
        banner.classList.remove("hidden");
        banner.textContent = stepObj.fxText;
        statusLine.textContent = stepObj.desc;
        renderAct3Combo();
      });
      grid.appendChild(btn);
    });

    const finished = state.comboProgress >= 4;
    document.getElementById("btn-combo-to-calm").classList.toggle("hidden", !finished);
    document.getElementById("btn-toggle-clean-s12").classList.toggle("hidden", !finished);
    const shell = document.getElementById("counterattack-shell");
    shell.classList.toggle("is-clean-view", state.cleanViewS12);
    document.getElementById("btn-toggle-clean-s12").textContent = state.cleanViewS12
      ? "↩ 返回操作面板"
      : "🔍 切換純淨大圖欣賞";
  }

  // Act 3 Sub 4: Cross-Spread 13 Calm & High-Five
  function renderAct3Calm() {
    const feed = document.getElementById("calm-dialogue-feed");
    feed.replaceChildren();
    DATA.act3CalmLines.forEach((item) => {
      const ch = DATA.characters[item.charId] || DATA.characters.bubble;
      const row = createEl("div", "dialogue-item");
      const img = document.createElement("img");
      img.src = assetUrl(ch.avatar);
      img.alt = item.speaker;
      const textWrap = document.createElement("div");
      textWrap.append(createEl("strong", null, item.speaker), createEl("p", null, item.text));
      row.append(img, textWrap);
      feed.appendChild(row);
    });

    document.getElementById("btn-squad-highfive").classList.toggle("hidden", state.calmHighFiveDone);
    document.getElementById("btn-act3-to-4").classList.toggle("hidden", !state.calmHighFiveDone);
  }

  // ==================== Act 4: Big Boss Reveal + 4-Step Ordering + 5 Quiz + Finale ====================
  function setAct4Mode(mode) {
    stopBackgroundLoops();
    state.stage4Mode = mode;

    document.querySelectorAll("[data-act4-step]").forEach((btn) => {
      const m = btn.dataset.act4Step;
      const order = ["reveal", "order", "quiz", "finale"];
      btn.classList.toggle("active", m === mode);
      btn.classList.toggle("done", order.indexOf(m) < order.indexOf(mode));
    });

    document.getElementById("stage4-reveal-section").classList.toggle("hidden", mode !== "reveal");
    document.getElementById("stage4-order-section").classList.toggle("hidden", mode !== "order");
    document.getElementById("stage4-quiz-section").classList.toggle("hidden", mode !== "quiz");
    document.getElementById("stage4-finale-section").classList.toggle("hidden", mode !== "finale");
    document.getElementById("btn-order-reset").classList.toggle("hidden", mode !== "order");

    if (mode === "reveal") {
      document.getElementById("stage4-subtitle").textContent = "跨頁 14–15：猜猜看是誰幫白海豹部隊準備營養？點亮三大超級指令！";
      renderRevealStage();
    } else if (mode === "order") {
      document.getElementById("stage4-subtitle").textContent = "先把免疫情報接力「步驟一～步驟四」圖卡依序排好！";
      if (state.shuffledOrderCards.length === 0) state.shuffledOrderCards = shuffleArray(DATA.act4OrderCards);
      renderOrderGame();
    } else if (mode === "quiz") {
      document.getElementById("stage4-subtitle").textContent = "全書總複習 5 題快問快答：檢查今天的收穫！";
      renderStage4Quiz();
    } else {
      document.getElementById("stage4-subtitle").textContent = "任務大成功！領取「身體大老闆」認證勳章與機密手冊！";
      renderFinaleMedal();
    }
  }

  function renderRevealStage() {
    document.getElementById("reveal-teaser-card").classList.toggle("hidden", state.bigBossRevealed);
    document.getElementById("reveal-grand-card").classList.toggle("hidden", !state.bigBossRevealed);
    if (!state.bigBossRevealed) return;

    document.getElementById("reveal-speech-text").textContent = DATA.act4Reveal.revealSpeech;
    const grid = document.getElementById("directives-grid");
    grid.replaceChildren();

    DATA.act4Reveal.directives.forEach((dir) => {
      const lit = state.directivesLit.has(dir.id);
      const card = createEl("button", "directive-card" + (lit ? " lit" : ""));
      card.type = "button";
      card.id = `dir-${dir.id}`;
      const img = document.createElement("img");
      img.src = assetUrl(dir.img);
      img.alt = dir.title;
      card.append(
        img,
        createEl("strong", null, (lit ? "✅ " : "✨ ") + dir.title),
        createEl("span", null, dir.sub),
        createEl("span", null, lit ? dir.detail : "點擊點亮這張超級指令！")
      );
      card.addEventListener("click", () => {
        state.directivesLit.add(dir.id);
        SFX.correct();
        awardStarsOnce(`a4_${dir.id}`, 1);
        renderRevealStage();
      });
      grid.appendChild(card);
    });

    const allLit = state.directivesLit.size >= DATA.act4Reveal.directives.length;
    document.getElementById("btn-reveal-to-order").classList.toggle("hidden", !allLit);
  }

  function renderOrderGame() {
    const slotsEl = document.getElementById("order-slots-grid");
    const trayEl = document.getElementById("order-tray-grid");
    slotsEl.replaceChildren();
    trayEl.replaceChildren();

    for (let i = 0; i < 4; i++) {
      const cardId = state.orderSlots[i];
      const card = cardId ? DATA.act4OrderCards.find((c) => c.id === cardId) : null;
      const status = state.orderStatus[i];

      const slot = createEl("div", "order-slot");
      slot.id = `order-slot-${i}`;
      if (card) slot.classList.add("filled");
      if (status === "ok") slot.classList.add("slot-correct");
      if (status === "err") slot.classList.add("slot-wrong");

      slot.appendChild(createEl("span", "slot-num", `第 ${i + 1} 步`));

      if (card) {
        const img = document.createElement("img");
        img.src = assetUrl(card.img);
        img.alt = card.shortTitle;
        const titleEl = createEl("strong", null, card.shortTitle);
        titleEl.style.fontSize = "14px";
        slot.append(img, titleEl);

        slot.addEventListener("click", () => {
          if (state.orderVerified) return;
          SFX.click();
          state.orderSlots[i] = null;
          state.orderStatus = [null, null, null, null];
          document.getElementById("order-feedback").classList.add("hidden");
          renderOrderGame();
        });
      } else {
        const placeholder = createEl("span");
        placeholder.style.fontSize = "14px";
        placeholder.style.fontWeight = "800";
        placeholder.style.color = "#bae6fd";
        placeholder.append(document.createTextNode("點擊下方圖卡"), document.createElement("br"), document.createTextNode("放進這裡"));
        slot.appendChild(placeholder);
      }

      slot.addEventListener("dragover", (e) => e.preventDefault());
      slot.addEventListener("drop", (e) => {
        e.preventDefault();
        if (state.orderVerified) return;
        const droppedId = e.dataTransfer.getData("text/plain");
        if (!droppedId) return;
        const prevIdx = state.orderSlots.indexOf(droppedId);
        if (prevIdx !== -1) state.orderSlots[prevIdx] = state.orderSlots[i];
        state.orderSlots[i] = droppedId;
        state.orderStatus = [null, null, null, null];
        SFX.click();
        renderOrderGame();
      });

      slotsEl.appendChild(slot);
    }

    state.shuffledOrderCards.forEach((card) => {
      const placedIdx = state.orderSlots.indexOf(card.id);
      const btn = createEl("button", "order-card");
      btn.type = "button";
      btn.id = `tray-${card.id}`;
      if (placedIdx !== -1) {
        btn.style.opacity = "0.42";
        btn.disabled = true;
      } else {
        btn.draggable = true;
        btn.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", card.id));
      }

      const img = document.createElement("img");
      img.src = assetUrl(card.img);
      img.alt = card.shortTitle;
      btn.append(
        img,
        createEl("strong", null, card.shortTitle),
        createEl("span", null, placedIdx !== -1 ? `已放入第 ${placedIdx + 1} 步` : card.clue)
      );

      btn.addEventListener("click", () => {
        if (state.orderVerified) return;
        const emptyIdx = state.orderSlots.indexOf(null);
        if (emptyIdx === -1) return;
        SFX.click();
        state.orderSlots[emptyIdx] = card.id;
        state.orderStatus = [null, null, null, null];
        document.getElementById("order-feedback").classList.add("hidden");
        renderOrderGame();
      });
      trayEl.appendChild(btn);
    });

    document.getElementById("btn-check-order").classList.toggle("hidden", state.orderVerified);
    document.getElementById("btn-order-to-quiz").classList.toggle("hidden", !state.orderVerified);
  }

  function checkOrderSolution() {
    const fb = document.getElementById("order-feedback");
    if (state.orderSlots.includes(null)) {
      SFX.wrong();
      fb.className = "feedback-banner err";
      fb.textContent = "還有格子沒放圖卡喔！請先把 4 個接力步驟都放滿再檢查！";
      return;
    }

    state.analytics.stage4OrderChecks += 1;
    let allCorrect = true;
    state.orderStatus = state.orderSlots.map((cardId, idx) => {
      const card = DATA.act4OrderCards.find((c) => c.id === cardId);
      const ok = card && card.correctOrder === idx + 1;
      if (!ok) allCorrect = false;
      return ok ? "ok" : "err";
    });

    if (allCorrect) {
      state.orderVerified = true;
      SFX.correct();
      awardStarsOnce("s4_order", 3);
      fb.className = "feedback-banner ok";
      fb.textContent = "🎉 太強啦！1 泡泡前線吞噬 → 2 迪西蒐集線索 → 3 T 隊長指揮 → 4 B 博士 Y 字抗體！";
    } else {
      SFX.wrong();
      fb.className = "feedback-banner err";
      fb.textContent = "有幾張紅框框的接力順序不對喔！點擊紅框格子可退回重放～";
    }
    renderOrderGame();
  }

  function renderStage4Quiz() {
    const q = DATA.act4Quiz[state.quizIndex];
    state.quizLocked = false;
    if (!state.analytics.stage4QuizAttempts[q.id]) {
      state.analytics.stage4QuizAttempts[q.id] = { wrong: 0, solved: false, firstTry: null };
    }

    document.getElementById("s4-quiz-avatar").src = assetUrl(q.avatar);
    document.getElementById("s4-quiz-speaker").textContent = q.speaker;
    document.getElementById("s4-quiz-progress").textContent = `全書總複習第 ${state.quizIndex + 1} / ${DATA.act4Quiz.length} 題`;
    document.getElementById("s4-quiz-question").textContent = q.question;

    const fb = document.getElementById("s4-quiz-feedback");
    fb.className = "feedback-banner hidden";
    const nextBtn = document.getElementById("btn-s4-quiz-next");
    nextBtn.classList.add("hidden");
    nextBtn.textContent = state.quizIndex === DATA.act4Quiz.length - 1 ? "🏅 領取大老闆認證勳章 ➔" : "下一題 ➔";

    const optsEl = document.getElementById("s4-quiz-options");
    optsEl.replaceChildren();
    const letters = ["A", "B", "C"];
    const correctText = q.options[q.correctIndex];
    const shuffled = shuffleArray(q.options);

    shuffled.forEach((optText, idx) => {
      const btn = createEl("button", "quiz-option-btn");
      btn.type = "button";
      btn.append(createEl("span", "opt-letter", letters[idx]), createEl("span", null, optText));
      btn.addEventListener("click", () => {
        if (state.quizLocked) return;
        const entry = state.analytics.stage4QuizAttempts[q.id];
        if (optText === correctText) {
          state.quizLocked = true;
          SFX.correct();
          if (!entry.solved) {
            entry.solved = true;
            entry.firstTry = entry.wrong === 0;
          }
          awardStarsOnce(`s4_quiz_${q.id}`, 2);
          btn.classList.add("correct");
          optsEl.querySelectorAll("button").forEach((b) => (b.disabled = true));
          fb.className = "feedback-banner ok";
          fb.textContent = `🎉 ${q.explain}`;
          nextBtn.classList.remove("hidden");
        } else {
          SFX.wrong();
          btn.classList.add("wrong");
          btn.disabled = true;
          entry.wrong += 1;
          fb.className = "feedback-banner err";
          fb.textContent = "再想一下繪本裡的線索喔！";
        }
      });
      optsEl.appendChild(btn);
    });
  }

  function updateFinaleTeamPodium() {
    const hasTeamPoints = state.teams.some((t) => t.score > 0);
    const podium = document.getElementById("finale-team-podium");
    const list = document.getElementById("finale-team-list");
    if (!podium || !list) return;
    podium.classList.toggle("hidden", !hasTeamPoints);
    list.replaceChildren();
    if (hasTeamPoints) {
      const sorted = state.teams.slice().sort((a, b) => b.score - a.score);
      sorted.forEach((t, i) => {
        const badge = document.createElement("div");
        badge.style.background = "#fef3c7";
        badge.style.border = "2px solid #f59e0b";
        badge.style.borderRadius = "12px";
        badge.style.padding = "8px 16px";
        badge.style.fontWeight = "900";
        badge.appendChild(document.createTextNode(`${i === 0 ? "👑 " : ""}${t.name}：`));
        const scoreSpan = document.createElement("span");
        scoreSpan.style.color = "#c2410c";
        scoreSpan.textContent = `${t.score} 分`;
        badge.appendChild(scoreSpan);
        list.appendChild(badge);
      });
    }
  }

  function launchFinaleConfetti() {
    const box = document.getElementById("finale-confetti");
    if (!box) return;
    box.replaceChildren();
    const colors = ["#F97316", "#FACC15", "#38BDF8", "#10B981", "#FB7185"];
    for (let i = 0; i < 28; i++) {
      const piece = createEl("span", "confetti-piece");
      piece.style.left = `${(i * 3.6 + (i % 3) * 2) % 98}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${(i % 7) * 0.16}s`;
      piece.style.animationDuration = `${2.2 + (i % 4) * 0.35}s`;
      box.appendChild(piece);
    }
  }

  function countUnlockedCrates() {
    return DATA.act3Crates.filter((c) => (state.crateFills[c.id] || []).length >= c.targetFoodIds.length).length;
  }

  function renderFinaleMedal() {
    state.completedStages.add(4);
    updateStepperUI();
    SFX.fanfare();
    document.getElementById("finale-stars").textContent = `${state.stars} 顆`;
    document.getElementById("finale-crates").textContent = `${countUnlockedCrates()} / 4 箱`;
    document.getElementById("finale-vitc").textContent = `${state.vitC}%`;
    updateFinaleTeamPodium();
    launchFinaleConfetti();
  }

  // ==================== Cross-Spread 16 Handbook Modal ====================
  function openHandbookModal() {
    renderHandbookModal();
    handbookModal.classList.remove("hidden");
  }

  function closeHandbookModal() {
    handbookModal.classList.add("hidden");
    if (TTS) TTS.stop();
  }

  function renderHandbookModal() {
    const hb = DATA.handbookData;
    const body = document.getElementById("handbook-body");
    body.replaceChildren();

    const spread = createEl("div", "handbook-spread");

    // Left Page: Immune 4 Steps x Nutrition
    const leftPage = createEl("div", "handbook-page");
    leftPage.appendChild(createEl("h4", null, "左頁｜免疫情報傳遞四步驟 × 營養補給清單"));
    hb.steps.forEach((st) => {
      const ch = DATA.characters[st.charId];
      const row = createEl("div", "handbook-step-row");
      const av = document.createElement("img");
      av.src = assetUrl(ch.avatar);
      av.alt = st.roleName;
      av.className = "hb-avatar";

      const txt = document.createElement("div");
      txt.style.flex = "1";
      const title = createEl("strong", null, `${st.num}：${st.title}（${st.roleName}）`);
      title.style.display = "block";
      title.style.fontSize = "14px";
      title.style.color = "var(--navy)";

      const missionP = createEl("p", null, `任務：${st.mission}`);
      missionP.style.margin = "2px 0";
      missionP.style.fontSize = "13px";
      missionP.style.color = "var(--ink)";

      const supP = createEl("p", null, `生活補給：${st.supply}`);
      supP.style.margin = "2px 0 0";
      supP.style.fontSize = "13px";
      supP.style.fontWeight = "800";
      supP.style.color = "#0369a1";

      txt.append(title, missionP, supP);

      const foodImg = document.createElement("img");
      foodImg.src = assetUrl(st.foodIcon);
      foodImg.alt = "補給食物圖示";
      foodImg.className = "hb-food";

      row.append(av, txt, foodImg);
      leftPage.appendChild(row);
    });

    // Right Page: Daily Logistics Weapons
    const rightPage = createEl("div", "handbook-page");
    rightPage.appendChild(createEl("h4", null, "右頁｜大老闆的日常後勤三大秘密武器"));
    hb.logistics.forEach((logi) => {
      const card = createEl("div", "handbook-logistics-card");
      const icon = document.createElement("img");
      icon.src = assetUrl(logi.icon);
      icon.alt = logi.title;
      const box = document.createElement("div");
      box.style.flex = "1";
      const t = createEl("strong", null, logi.title);
      t.style.fontSize = "14px";
      t.style.color = "var(--navy)";
      const ul = document.createElement("ul");
      logi.bullets.forEach((b) => ul.appendChild(createEl("li", null, b)));
      box.append(t, ul);
      card.append(icon, box);
      rightPage.appendChild(card);
    });

    rightPage.appendChild(createEl("div", "handbook-core-box", `⭐ 核心觀念「持久戰」：${hb.coreTakeaway}`));

    spread.append(leftPage, rightPage);
    body.appendChild(spread);
  }

  // ==================== Team Scoreboard Drawer ====================
  function saveTeams() {
    try {
      localStorage.setItem("body_seals_teams_v2", JSON.stringify(state.teams));
    } catch (_) {}
  }

  function renderTeamDrawer() {
    const container = document.getElementById("team-list-container");
    container.replaceChildren();
    state.teams.forEach((team, idx) => {
      const row = createEl("div", "team-row");

      const nameInput = createEl("input", "team-name-input");
      nameInput.type = "text";
      nameInput.value = team.name;
      nameInput.maxLength = 12;
      nameInput.setAttribute("aria-label", `第 ${idx + 1} 小隊名稱`);
      nameInput.addEventListener("input", () => {
        team.name = sanitizeTeamName(nameInput.value, `第 ${idx + 1} 隊`);
        saveTeams();
        if (state.view === "stage4" && state.stage4Mode === "finale") updateFinaleTeamPodium();
      });

      const scoreSpan = createEl("span", "team-score-val", String(team.score));
      const minusBtn = createEl("button", "score-mini-btn minus", "-1");
      minusBtn.type = "button";
      minusBtn.addEventListener("click", () => {
        team.score = Math.max(0, team.score - 1);
        saveTeams();
        renderTeamDrawer();
      });

      const plus1 = createEl("button", "score-mini-btn plus", "+1");
      plus1.type = "button";
      plus1.addEventListener("click", () => {
        SFX.correct();
        team.score += 1;
        saveTeams();
        renderTeamDrawer();
      });

      const plus5 = createEl("button", "score-mini-btn", "+5");
      plus5.type = "button";
      plus5.addEventListener("click", () => {
        SFX.fanfare();
        team.score += 5;
        saveTeams();
        renderTeamDrawer();
      });

      row.append(nameInput, minusBtn, scoreSpan, plus1, plus5);

      if (state.teams.length > 2) {
        const delBtn = createEl("button", "score-mini-btn minus", "✕");
        delBtn.type = "button";
        delBtn.title = "移除此隊";
        delBtn.addEventListener("click", () => {
          state.teams.splice(idx, 1);
          saveTeams();
          renderTeamDrawer();
        });
        row.appendChild(delBtn);
      }
      container.appendChild(row);
    });

    if (state.view === "stage4" && state.stage4Mode === "finale") updateFinaleTeamPodium();
  }

  // ==================== Teacher Guide Drawer ====================
  function updateTeacherVitCButtonLabel() {
    const btn = document.getElementById("btn-teacher-toggle-vitc");
    if (!btn) return;
    btn.textContent =
      state.vitC >= 75
        ? `🧪 維C ${state.vitC}% → 切 10% 示範肚子痛`
        : `🧪 維C ${state.vitC}% → 切 100% 滿護盾`;
  }

  function renderTeacherGuide() {
    let key = "cover";
    if (state.view === "story") key = `stage${state.storyTargetStage}`;
    else if (state.view.startsWith("stage")) key = state.view;

    const g = DATA.teacherGuides[key] || DATA.teacherGuides.cover;
    const body = document.getElementById("teacher-guide-body");
    body.replaceChildren();

    const secGoal = createEl("div", "teacher-section");
    secGoal.appendChild(createEl("h4", null, `${g.title}（${g.duration}）`));
    const goalP = createEl("p", null, g.goal);
    goalP.style.margin = "0";
    goalP.style.fontSize = "14px";
    goalP.style.fontWeight = "700";
    goalP.style.color = "var(--muted)";
    secGoal.appendChild(goalP);

    const secPrompts = createEl("div", "teacher-section");
    secPrompts.style.borderLeftColor = "var(--gold)";
    secPrompts.appendChild(createEl("h4", null, "💬 課堂可直接唸的提問話術"));
    const ul = document.createElement("ul");
    g.prompts.forEach((p) => ul.appendChild(createEl("li", null, p)));
    secPrompts.appendChild(ul);

    const secTip = createEl("div", "teacher-section");
    secTip.style.borderLeftColor = "var(--green)";
    secTip.appendChild(createEl("h4", null, "🔬 科普亮點補充"));
    const tipP = createEl("p", null, g.scienceTip);
    tipP.style.margin = "0";
    tipP.style.fontSize = "14px";
    tipP.style.lineHeight = "1.5";
    secTip.appendChild(tipP);

    body.append(secGoal, secPrompts, secTip);
    updateTeacherVitCButtonLabel();
  }

  // ==================== Product Info, 108 Curriculum & Security Modal ====================
  function openInfoModal(tab = "guide") {
    state.activeInfoTab = tab;
    renderInfoModal();
    infoModal.classList.remove("hidden");
  }

  function closeInfoModal() {
    infoModal.classList.add("hidden");
  }

  function renderInfoModal() {
    const tab = state.activeInfoTab || "guide";
    document.querySelectorAll(".info-tab-btn[data-info-tab]").forEach((btn) => {
      const isAct = btn.dataset.infoTab === tab;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    });

    const body = document.getElementById("info-tab-body");
    body.replaceChildren();

    if (tab === "guide") {
      const secModes = createEl("div", "info-section-box");
      secModes.appendChild(createEl("h4", null, "🖥️ 課堂共學 ✕ 📱 平板自學 雙模式指引"));
      const ulModes = document.createElement("ul");
      [
        "課堂大螢幕共學模式：適合教師投影於電子白板或觸控電視，搭配上方「🏆 分組」與「📖 小抄」帶動全班互動。",
        "平板自主學習模式：適合學生一對一使用平板，切入過場頁會自動語音朗讀，各關皆附「🗣️ 朗讀」與「📘 手冊」輔助低年級閱讀。",
        "無障礙與彈性節奏：右上角「Aa」切換大字高對比，上方四幕切換條與各幕子步驟條可自由跳轉，方便單堂教完或分兩節課進行。",
      ].forEach((t) => ulModes.appendChild(createEl("li", null, t)));
      secModes.appendChild(ulModes);

      const secFlow = createEl("div", "info-section-box");
      secFlow.appendChild(createEl("h4", null, "🎮 v2.0 四幕 16 跨頁互動與快速鍵說明"));
      const ulFlow = document.createElement("ul");
      [
        "第一幕（跨頁 1–4）：顯微鏡揭曉 6 個身體構造秘密 → 點名藍色指揮基地 4 位白海豹（泡泡、B 博士、T 隊長、迪西）→ 聆聽危機入侵警報。",
        "第二幕（跨頁 5–9）：體驗「泡泡前線 5 步作戰 → 迪西滑壘接殺碎片 → T 隊長形狀對接＋雙重認證＋鋅徽章 → B 博士漿細胞 Y 字抗體 → 敵軍湧來危機」；老師小抄隨時可切換維 C 護盾至 10% 示範肚子痛反差救援。",
        "第三幕（跨頁 10–13）：分辨 8 原型食物與 4 干擾零食拆開橘／藍／綠／金四大補給箱 → 全員升級 → 依序點選四步合擊大反攻（可切純淨無字大圖）→ 擊掌收尾。",
        "第四幕（跨頁 14–16）：揭曉「真正的大老闆就是你」並點亮均衡餐盤、1,500ml 溫開水與 9–12 小時睡眠指令 → 免疫四步驟排序 → 5 題快問快答 → 認證勳章＆可列印跨頁 16 機密手冊。",
        "快捷鍵：Esc 可快速關閉視窗／抽屜；Space 空白鍵可操作「泡泡呼吸爆破集氣」與「迪西滑壘接殺」。",
      ].forEach((t) => ulFlow.appendChild(createEl("li", null, t)));
      secFlow.appendChild(ulFlow);

      body.append(secModes, secFlow);
    } else if (tab === "curriculum") {
      const c = DATA.curriculum108;

      const secOverview = createEl("div", "info-section-box");
      secOverview.appendChild(createEl("h4", null, "🎯 十二年國民基本教育（108 課綱）適用領域與學段"));
      secOverview.appendChild(createEl("p", null, `適用領域與議題：${c.domainSummary}`));
      secOverview.appendChild(createEl("p", null, `適用學習階段：${c.stagesSummary}`));

      const secCore = createEl("div", "info-section-box");
      secCore.appendChild(createEl("h4", null, "🧩 領域核心素養對應"));
      const ulCore = document.createElement("ul");
      c.coreCompetencies.forEach((item) => {
        const li = document.createElement("li");
        li.appendChild(createEl("span", "code-chip", item.code));
        li.appendChild(document.createTextNode(item.text));
        ulCore.appendChild(li);
      });
      secCore.appendChild(ulCore);

      const secStages = createEl("div", "info-section-box");
      secStages.appendChild(createEl("h4", null, "📋 各幕學習目標與 108 課綱對照表"));
      const table = createEl("table", "curriculum-table");
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["單元章節", "核心教學目標", "對應學習表現與學習內容代碼"].forEach((h) => headRow.appendChild(createEl("th", null, h)));
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      c.stageMappings.forEach((m) => {
        const tr = document.createElement("tr");
        tr.appendChild(createEl("td", null, m.unit));
        tr.appendChild(createEl("td", null, m.goal));
        const tdCodes = document.createElement("td");
        m.codes.forEach((code) => tdCodes.appendChild(createEl("span", "code-chip", code)));
        tr.appendChild(tdCodes);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      secStages.appendChild(table);

      const secDetails = createEl("div", "info-section-box");
      secDetails.appendChild(createEl("h4", null, "📖 學習表現與學習內容指標明細"));
      const ulDetails = document.createElement("ul");
      c.learningPerformances.concat(c.learningContents).forEach((entry) => {
        const li = document.createElement("li");
        li.appendChild(createEl("span", "code-chip", entry.code));
        li.appendChild(document.createTextNode(`[${entry.stage}] ${entry.text}`));
        ulDetails.appendChild(li);
      });
      secDetails.appendChild(ulDetails);

      body.append(secOverview, secCore, secStages, secDetails);
    } else {
      const m = DATA.meta;

      const secVer = createEl("div", "info-section-box");
      secVer.appendChild(createEl("h4", null, "📦 產品版本、授權與相容環境"));
      const ulVer = document.createElement("ul");
      [
        `產品名稱：${m.title}（${m.subtitle}）`,
        `發行版本：${m.releaseLabel}（釋出日期：${m.releaseDate}）`,
        `適用對象：${m.targetAudience}`,
        "支援平台與載具：跨平台免安裝瀏覽器架構，相容 Windows 10/11、macOS、ChromeOS、iPadOS、Android 平板及校園大屏；單檔離線版供無網路教室使用。",
      ].forEach((t) => ulVer.appendChild(createEl("li", null, t)));
      secVer.appendChild(ulVer);

      const secSec = createEl("div", "info-section-box");
      secSec.appendChild(createEl("h4", null, "🛡️ 資通安全・對外連線・個資保護與 AI 揭露聲明"));
      const ulSec = document.createElement("ul");
      [
        `對外連線清單聲明：${m.networkPolicy}。本軟體套用嚴格內容安全政策（CSP connect-src 'none'），無任何外部 CDN、無遠端呼叫。`,
        `AI 產品資訊揭露：${m.aiDisclosure}。`,
        "個人資料保護聲明：全程免登入，不蒐集學生姓名、學號、身分證字號；麥克風僅即時計算音量均方根（RMS）觸發呼吸爆破動畫，絕不錄音或上傳。",
        "兒少安全與 XSS 防護：圖像與文案經教學檢核，班級小隊名稱輸入採純文字 DOM 建立與長度過濾消毒。",
      ].forEach((t) => ulSec.appendChild(createEl("li", null, t)));
      secSec.appendChild(ulSec);

      body.append(secVer, secSec);
    }
  }

  // ==================== Anonymous Learning Report & Exports ====================
  function computeReportSummary() {
    const s1List = DATA.stage1Hotspots.map((hs) => {
      const rec = state.analytics.stage1Attempts[hs.id] || {
        wrong: 0,
        solved: state.stage1Discovered.has(hs.id),
        firstTry: null,
      };
      return {
        stage: "第一幕",
        id: hs.id,
        title: hs.title,
        solved: rec.solved || state.stage1Discovered.has(hs.id),
        wrong: rec.wrong,
        firstTry: rec.firstTry === true || (state.stage1Discovered.has(hs.id) && rec.wrong === 0),
        code: hs.order <= 3 ? "1a-I-1 / Da-I-2" : "1a-II-1 / Fb-I-1",
      };
    });

    const tRec = state.analytics.act2DockAttempt;
    const act2DockItem = {
      stage: "第二幕",
      id: "act2_t_dock",
      title: "T 隊長淋巴結物理對接形狀辨識",
      solved: tRec.solved || state.tDocked,
      wrong: tRec.wrong,
      firstTry: tRec.firstTry === true,
      code: "1a-II-2 / Fb-II-1",
    };

    const s4List = DATA.act4Quiz.map((q) => {
      const rec = state.analytics.stage4QuizAttempts[q.id] || { wrong: 0, solved: false, firstTry: null };
      return {
        stage: "第四幕",
        id: q.id,
        title: q.question,
        solved: rec.solved,
        wrong: rec.wrong,
        firstTry: rec.firstTry === true,
        code: q.code,
      };
    });

    const allQuestions = s1List.concat([act2DockItem], s4List);
    const solvedItems = allQuestions.filter((item) => item.solved);
    const firstTryItems = solvedItems.filter((item) => item.firstTry);
    const firstTryRate =
      solvedItems.length > 0 ? Math.round((firstTryItems.length / solvedItems.length) * 100) : null;

    return {
      completedCount: state.completedStages.size,
      totalStars: state.stars,
      cratesUnlocked: countUnlockedCrates(),
      vitC: state.vitC,
      solvedCount: solvedItems.length,
      totalQuestions: allQuestions.length,
      firstTryRate,
      orderChecks: state.analytics.stage4OrderChecks,
      corkHits: state.analytics.corkShots.hits,
      corkMisses: state.analytics.corkShots.misses,
      tummyAcheShown: state.analytics.tummyAcheShown,
      tummyRescued: state.analytics.tummyRescued,
      snacksPicked: state.analytics.act3SnacksPicked,
      needReviewItems: allQuestions.filter((item) => item.wrong > 0),
      questionBreakdown: allQuestions,
    };
  }

  function openReportModal() {
    renderReportModal();
    reportModal.classList.remove("hidden");
  }

  function closeReportModal() {
    reportModal.classList.add("hidden");
  }

  function renderReportModal() {
    const r = computeReportSummary();
    const body = document.getElementById("report-body");
    body.replaceChildren();

    const grid = createEl("div", "report-grid");
    const metrics = [
      { val: `${r.completedCount} / 4`, label: "已完成學習大幕" },
      {
        val: r.firstTryRate === null ? "尚未作答" : `${r.firstTryRate}%`,
        label: `知識題一次答對率 (${r.solvedCount}/${r.totalQuestions})`,
      },
      { val: `${r.cratesUnlocked} / 4 箱`, label: "戰備補給箱拆箱" },
      { val: `${r.orderChecks} 次`, label: "免疫四步驟排序檢查" },
    ];
    metrics.forEach((m) => {
      const card = createEl("div", "report-metric-card");
      card.append(createEl("strong", null, m.val), createEl("span", null, m.label));
      grid.appendChild(card);
    });

    const insight = createEl("div", "report-insight-box");
    insight.appendChild(createEl("h4", null, "🩺 形成性評量與課堂補救建議"));
    const ulInsight = document.createElement("ul");

    if (r.needReviewItems.length > 0) {
      r.needReviewItems.forEach((item) => {
        ulInsight.appendChild(
          createEl(
            "li",
            null,
            `[${item.stage}] 「${item.title}」曾答錯 ${item.wrong} 次，建議課堂再次帶讀（對應課綱 ${item.code}）。`
          )
        );
      });
    } else if (r.solvedCount > 0) {
      ulInsight.appendChild(createEl("li", null, "🌟 目前已作答之知識與對接題皆一次答對，概念掌握極佳！"));
    } else {
      ulInsight.appendChild(createEl("li", null, "尚無知識問答紀錄；進行第一、二或四幕問答後將自動分析迷思概念。"));
    }

    if (r.snacksPicked.length > 0) {
      ulInsight.appendChild(
        createEl(
          "li",
          null,
          `第三幕拆補給箱曾誤選高糖／油炸零食（${r.snacksPicked.join("、")}），可藉此強調「原型食物 vs 零食營養差異」（Ea-II-3）。`
        )
      );
    }

    if (r.tummyAcheShown) {
      ulInsight.appendChild(
        createEl(
          "li",
          null,
          r.tummyRescued
            ? "已完整示範「維生素 C 不足肚子痛 → 緊急蔬果救援」對比實驗！"
            : "已觸發維生素 C 不足肚子痛情境，待緊急空投蔬果完成救援。"
        )
      );
    }

    ulInsight.appendChild(
      createEl(
        "li",
        null,
        `第二幕泡泡軟木塞射擊：命中 ${r.corkHits} 次、空發 ${r.corkMisses} 次；全班累積防禦星 ${r.totalStars} 顆。`
      )
    );
    insight.appendChild(ulInsight);

    const detailBox = createEl("div", "info-section-box");
    detailBox.appendChild(createEl("h4", null, "📑 108 課綱知識指標逐項檢核表"));
    const table = createEl("table", "curriculum-table");
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    ["學習大幕", "檢核項目", "課綱代碼", "作答狀態"].forEach((h) => hr.appendChild(createEl("th", null, h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    r.questionBreakdown.forEach((item) => {
      const tr = document.createElement("tr");
      tr.appendChild(createEl("td", null, item.stage));
      tr.appendChild(createEl("td", null, item.title));
      const tdCode = createEl("td");
      tdCode.appendChild(createEl("span", "code-chip", item.code));
      tr.appendChild(tdCode);
      const statusText = !item.solved ? "未作答" : item.wrong === 0 ? "✅ 一次答對" : `✅ 完成（試錯 ${item.wrong} 次）`;
      tr.appendChild(createEl("td", null, statusText));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    detailBox.appendChild(table);

    body.append(grid, insight, detailBox);
  }

  function csvEscape(val) {
    let s = String(val === undefined || val === null ? "" : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  }

  function triggerDownload(filename, mimeType, content) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportReportCSV() {
    const r = computeReportSummary();
    const rows = [
      ["類別", "大幕/項目", "課綱代碼", "狀態", "數值/備註"],
      ["整體摘要", "已完成大幕數", "健體-E-A1", "紀錄", `${r.completedCount} / 4`],
      ["整體摘要", "全班累積防禦星", "健體-E-C2", "紀錄", String(r.totalStars)],
      ["整體摘要", "知識題一次答對率", "1a-I-1 / 1a-II-1", "統計", r.firstTryRate === null ? "尚未作答" : `${r.firstTryRate}% (${r.solvedCount}/${r.totalQuestions})`],
      ["第三幕空投", "四大戰備補給箱解鎖", "Ea-I-2 / Ea-II-1", "紀錄", `${r.cratesUnlocked} / 4 箱`],
      ["第三幕空投", "誤選高糖油炸零食次數", "Ea-II-3", "紀錄", `${r.snacksPicked.length} 次`],
      ["第二幕實戰", "軟木塞命中 / 空發", "2b-I-2 / Fb-I-2", "紀錄", `${r.corkHits} / ${r.corkMisses}`],
      ["第四幕複習", "免疫四步驟排序檢查次數", "1a-II-2 / 4a-I-1", "紀錄", `${r.orderChecks} 次`],
    ];
    r.questionBreakdown.forEach((item) => {
      rows.push(["逐題檢核", `${item.stage}：${item.title}`, item.code, item.solved ? "已作答" : "未作答", `試錯 ${item.wrong} 次`]);
    });
    const csvContent = "\uFEFF" + rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
    triggerDownload("body-seals-learning-report.csv", "text/csv;charset=utf-8", csvContent);
  }

  function exportReportXAPI() {
    const r = computeReportSummary();
    const anonActor = {
      objectType: "Agent",
      name: "Anonymous Classroom Session",
      account: { homePage: "urn:body-seals:offline-classroom", name: "anonymous-session" },
    };
    const contextBase = {
      platform: "Body SEALs v2.0.0 Offline WebApp",
      language: "zh-TW",
      extensions: {
        "https://w3id.org/xapi/acrossx/extensions/curriculum-standard": "Taiwan-108-Health-and-PE",
        "urn:body-seals:learning-mode": state.learningMode,
      },
    };
    const timestamp = new Date().toISOString();

    const statements = r.questionBreakdown.map((item) => ({
      actor: anonActor,
      verb: {
        id: item.solved ? "http://adlnet.gov/expapi/verbs/answered" : "http://adlnet.gov/expapi/verbs/experienced",
        display: { "zh-TW": item.solved ? "回答" : "瀏覽", "en-US": item.solved ? "answered" : "experienced" },
      },
      object: {
        objectType: "Activity",
        id: `urn:body-seals:v2:question:${item.id}`,
        definition: {
          name: { "zh-TW": item.title },
          type: "http://adlnet.gov/expapi/activities/cmi.interaction",
          extensions: { "urn:body-seals:curriculum-code": item.code },
        },
      },
      result: {
        completion: item.solved,
        success: item.solved ? item.wrong === 0 : false,
        score: { raw: item.solved ? Math.max(0, 1 - item.wrong * 0.25) : 0, min: 0, max: 1 },
      },
      context: contextBase,
      timestamp,
    }));

    statements.push({
      actor: anonActor,
      verb: { id: "http://adlnet.gov/expapi/verbs/completed", display: { "zh-TW": "完成四幕課程", "en-US": "completed" } },
      object: {
        objectType: "Activity",
        id: "urn:body-seals:v2:course-session",
        definition: {
          name: { "zh-TW": DATA.meta.title },
          type: "http://adlnet.gov/expapi/activities/lesson",
          extensions: { "urn:body-seals:version": DATA.meta.version },
        },
      },
      result: {
        completion: r.completedCount === 4,
        score: { raw: r.totalStars, min: 0, max: 30 },
        extensions: {
          "urn:body-seals:completed-acts": r.completedCount,
          "urn:body-seals:crates-unlocked": r.cratesUnlocked,
          "urn:body-seals:order-checks": r.orderChecks,
        },
      },
      context: contextBase,
      timestamp,
    });

    triggerDownload("body-seals-xapi-records.json", "application/json;charset=utf-8", JSON.stringify(statements, null, 2));
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    document.getElementById("btn-home").addEventListener("click", () => {
      SFX.click();
      showScreen("cover");
    });

    document.getElementById("btn-start-adventure").addEventListener("click", () => openStoryForStage(1));

    document.querySelectorAll(".mode-pill[data-learning-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        setLearningMode(btn.dataset.learningMode);
      });
    });

    document.getElementById("btn-toggle-a11y").addEventListener("click", () => {
      SFX.click();
      setLargeTextMode(!state.largeText);
    });

    // TTS buttons
    document.getElementById("btn-tts-story").addEventListener("click", () => {
      if (TTS) TTS.speak(`${document.getElementById("story-speaker-name").textContent}說：${document.getElementById("story-dialogue-text").textContent}`);
    });
    document.getElementById("btn-tts-stage1").addEventListener("click", () => {
      if (TTS) TTS.speak(document.getElementById("modal-q-text").textContent);
    });
    document.getElementById("btn-tts-crew").addEventListener("click", () => {
      if (TTS) TTS.speak(`${document.getElementById("crew-detail-name").textContent}。${document.getElementById("crew-detail-line").textContent}`);
    });
    document.getElementById("btn-tts-dixi").addEventListener("click", () => {
      if (TTS) TTS.speak(document.getElementById("dixi-story-line").textContent);
    });
    document.getElementById("btn-tts-captaint").addEventListener("click", () => {
      if (TTS) TTS.speak(document.getElementById("captaint-story-line").textContent);
    });
    document.getElementById("btn-tts-drb").addEventListener("click", () => {
      if (TTS) TTS.speak(document.getElementById("drb-story-line").textContent);
    });
    document.getElementById("btn-tts-crisis").addEventListener("click", () => {
      if (TTS) TTS.speak(DATA.act2CrisisData.lines.map((l) => `${l.speaker}說：${l.text}`).join(" "));
    });
    document.getElementById("btn-tts-act3").addEventListener("click", () => {
      if (TTS) TTS.speak(`${document.getElementById("act3-reaction-speaker").textContent}說：${document.getElementById("act3-reaction-text").textContent}`);
    });
    document.getElementById("btn-tts-reveal").addEventListener("click", () => {
      if (TTS) TTS.speak(DATA.act4Reveal.revealSpeech);
    });
    document.getElementById("btn-tts-stage4").addEventListener("click", () => {
      if (TTS) TTS.speak(document.getElementById("s4-quiz-question").textContent);
    });
    document.getElementById("btn-tts-handbook").addEventListener("click", () => {
      if (TTS) TTS.speak(DATA.handbookData.coreTakeaway);
    });

    document.querySelectorAll("[data-jump-stage]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const num = Number(btn.dataset.jumpStage);
        if (btn.classList.contains("quick-stage-card")) openStoryForStage(num);
        else {
          SFX.click();
          enterStageDirect(num);
        }
      });
    });

    document.getElementById("btn-story-continue").addEventListener("click", () => {
      SFX.click();
      enterStageDirect(state.storyTargetStage);
    });

    // Act 1 bindings
    document.querySelectorAll("[data-act1-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        setAct1Sub(Number(btn.dataset.act1Step));
      });
    });
    stage1Modal.addEventListener("click", (e) => { if (e.target === stage1Modal) closeHotspotModal(); });
    document.getElementById("btn-close-modal").addEventListener("click", closeHotspotModal);
    document.getElementById("btn-modal-done").addEventListener("click", () => { SFX.click(); closeHotspotModal(); });
    document.getElementById("btn-stage1-reset").addEventListener("click", () => {
      SFX.click();
      state.stage1Discovered.clear();
      renderStage1Board();
    });
    document.getElementById("btn-stage1-next").addEventListener("click", () => {
      SFX.click();
      setAct1Sub(2);
    });
    document.getElementById("btn-crew-to-alarm").addEventListener("click", () => {
      SFX.alarm();
      setAct1Sub(3);
    });
    document.getElementById("btn-alarm-advance").addEventListener("click", () => {
      state.alarmRevealedCount = Math.min(DATA.stage1AlarmLines.length, state.alarmRevealedCount + 1);
      SFX.click();
      renderAlarmFeed();
    });
    document.getElementById("btn-act1-to-2").addEventListener("click", () => {
      SFX.charge();
      state.act2Sub = 1;
      openStoryForStage(2);
    });

    // Act 2 bindings
    document.querySelectorAll("[data-act2-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        setAct2Sub(Number(btn.dataset.act2Step));
      });
    });
    document.querySelectorAll(".battle-step-chip[data-bstep]").forEach((chip) => {
      chip.addEventListener("click", () => {
        SFX.click();
        setBubbleStep(Number(chip.dataset.bstep));
      });
    });

    document.getElementById("cork-arena").addEventListener("click", (e) => {
      if (state.view !== "stage2" || state.act2Sub !== 1 || state.bubbleStep !== 2) return;
      if (e.target.closest(".germ-entity") || e.target.closest(".arena-hud")) return;
      state.analytics.corkShots.misses += 1;
      const rect = e.currentTarget.getBoundingClientRect();
      const xPct = Math.max(30, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(15, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
      launchCorkProjectile(xPct, yPct, (fxLayer) => {
        const pop = createEl("div", "pop-fx", "咻！");
        pop.style.left = `${xPct}%`;
        pop.style.top = `${yPct}%`;
        pop.style.fontSize = "24px";
        fxLayer.appendChild(pop);
        setTimeout(() => pop.remove(), 450);
      });
    });

    document.getElementById("btn-battle-charge").addEventListener("click", () => { SFX.charge(); setBubbleStep(2); });
    document.getElementById("btn-step2-to-3").addEventListener("click", () => { SFX.click(); setBubbleStep(3); });
    document.getElementById("btn-gulp-all").addEventListener("click", () => {
      state.germs.forEach((g) => (g.swallowed = true));
      SFX.gulp();
      renderGulpTray();
    });
    document.getElementById("btn-step3-to-4").addEventListener("click", () => { SFX.click(); setBubbleStep(4); });

    const holdBtn = document.getElementById("btn-breath-charge");
    holdBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); startHoldBreath(); });
    window.addEventListener("pointerup", stopHoldBreath);
    window.addEventListener("pointercancel", stopHoldBreath);

    document.getElementById("btn-toggle-mic").addEventListener("click", toggleMicrophone);
    document.getElementById("btn-retry-burst").addEventListener("click", () => {
      state.tummyAcheTriggered = false;
      state.breathCharge = 100;
      triggerBreathBurstOutcome();
    });
    document.getElementById("btn-bubble-to-dixi").addEventListener("click", () => { SFX.click(); setAct2Sub(2); });

    // Dixi bindings
    document.getElementById("btn-dixi-slide").addEventListener("click", attemptDixiSlide);
    document.getElementById("btn-dixi-chip").addEventListener("click", () => {
      state.dixiChipScanned = true;
      SFX.radar();
      document.getElementById("dixi-story-line").textContent = DATA.act2DixiData.chipLine;
      initDixiStage();
    });
    document.getElementById("btn-dixi-bump").addEventListener("click", () => {
      SFX.highFive();
      awardStarsOnce("a2_dixi_bump", 1);
      setAct2Sub(3);
    });

    // Captain T bindings
    document.getElementById("btn-t-stamp").addEventListener("click", () => {
      if (state.tStamped) return;
      state.tStamped = true;
      SFX.stampThud();
      document.getElementById("t-red-stamp").classList.remove("hidden");
      setTimeout(() => {
        state.tSignalStep = 3;
        initCaptainTStage();
      }, 780);
    });
    document.getElementById("btn-t-activate-b").addEventListener("click", () => {
      SFX.charge();
      awardStarsOnce("a2_t_zinc_cmd", 1);
      setAct2Sub(4);
    });

    // Dr. B bindings
    document.getElementById("btn-drb-transform").addEventListener("click", () => {
      state.drbTransformed = true;
      SFX.powerUp();
      initDrBStage();
    });
    document.getElementById("btn-b-to-crisis").addEventListener("click", () => {
      SFX.alarm();
      setAct2Sub(5);
    });
    document.getElementById("btn-act2-to-3").addEventListener("click", () => {
      SFX.airdrop();
      state.act3Sub = 1;
      openStoryForStage(3);
    });

    // Act 3 bindings
    document.querySelectorAll("[data-act3-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        setAct3Sub(Number(btn.dataset.act3Step));
      });
    });
    document.getElementById("btn-act3-crates-reset").addEventListener("click", () => {
      SFX.click();
      initAct3Crates(true);
    });
    document.getElementById("btn-crates-to-powerup").addEventListener("click", () => {
      SFX.powerUp();
      setAct3Sub(2);
    });
    document.getElementById("btn-powerup-all").addEventListener("click", () => {
      DATA.act3Powerups.forEach((p) => state.powerupsLit.add(p.id));
      SFX.powerUp();
      renderAct3Powerups();
    });
    document.getElementById("btn-powerup-to-combo").addEventListener("click", () => {
      SFX.charge();
      setAct3Sub(3);
    });
    document.getElementById("btn-toggle-clean-s12").addEventListener("click", () => {
      SFX.click();
      state.cleanViewS12 = !state.cleanViewS12;
      renderAct3Combo();
    });
    document.getElementById("btn-combo-to-calm").addEventListener("click", () => {
      SFX.click();
      setAct3Sub(4);
    });
    document.getElementById("btn-squad-highfive").addEventListener("click", () => {
      state.calmHighFiveDone = true;
      SFX.highFive();
      awardStarsOnce("a3_highfive", 2);
      state.completedStages.add(3);
      updateStepperUI();
      renderAct3Calm();
    });
    document.getElementById("btn-act3-to-4").addEventListener("click", () => {
      SFX.click();
      state.stage4Mode = "reveal";
      openStoryForStage(4);
    });

    // Act 4 bindings
    document.querySelectorAll("[data-act4-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        setAct4Mode(btn.dataset.act4Step);
      });
    });
    document.getElementById("btn-reveal-bigboss").addEventListener("click", () => {
      state.bigBossRevealed = true;
      SFX.drumrollReveal();
      awardStarsOnce("a4_bigboss_reveal", 2);
      renderRevealStage();
    });
    document.getElementById("btn-reveal-to-order").addEventListener("click", () => {
      SFX.click();
      setAct4Mode("order");
    });

    document.getElementById("btn-order-reset").addEventListener("click", () => {
      SFX.click();
      state.orderSlots = [null, null, null, null];
      state.orderStatus = [null, null, null, null];
      state.orderVerified = false;
      document.getElementById("order-feedback").classList.add("hidden");
      renderOrderGame();
    });
    document.getElementById("btn-check-order").addEventListener("click", checkOrderSolution);
    document.getElementById("btn-order-to-quiz").addEventListener("click", () => {
      SFX.click();
      setAct4Mode("quiz");
    });
    document.getElementById("btn-s4-quiz-next").addEventListener("click", () => {
      SFX.click();
      if (state.quizIndex < DATA.act4Quiz.length - 1) {
        state.quizIndex += 1;
        renderStage4Quiz();
      } else {
        setAct4Mode("finale");
      }
    });

    document.getElementById("btn-replay-all").addEventListener("click", () => {
      resetEntireAdventure();
      openStoryForStage(1);
    });
    document.getElementById("btn-finale-handbook").addEventListener("click", () => {
      SFX.click();
      openHandbookModal();
    });
    document.getElementById("btn-finale-report").addEventListener("click", () => {
      SFX.click();
      openReportModal();
    });
    document.getElementById("btn-print-medal").addEventListener("click", () => {
      SFX.click();
      triggerScopedPrint(false);
    });
    document.getElementById("btn-finale-home").addEventListener("click", () => {
      SFX.click();
      showScreen("cover");
    });

    // Handbook Modal
    document.getElementById("btn-open-handbook").addEventListener("click", () => {
      SFX.click();
      openHandbookModal();
    });
    document.getElementById("btn-close-handbook").addEventListener("click", closeHandbookModal);
    handbookModal.addEventListener("click", (e) => { if (e.target === handbookModal) closeHandbookModal(); });
    document.getElementById("btn-print-handbook").addEventListener("click", () => {
      SFX.click();
      triggerScopedPrint(true);
    });

    // Info / 108 Curriculum / Security Modal
    document.getElementById("btn-open-info").addEventListener("click", () => {
      SFX.click();
      openInfoModal("guide");
    });
    document.getElementById("btn-close-info").addEventListener("click", closeInfoModal);
    infoModal.addEventListener("click", (e) => { if (e.target === infoModal) closeInfoModal(); });
    document.querySelectorAll(".info-tab-btn[data-info-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.click();
        state.activeInfoTab = btn.dataset.infoTab;
        renderInfoModal();
      });
    });

    // Report Modal
    document.getElementById("btn-open-report").addEventListener("click", () => {
      SFX.click();
      openReportModal();
    });
    document.getElementById("btn-close-report").addEventListener("click", closeReportModal);
    reportModal.addEventListener("click", (e) => { if (e.target === reportModal) closeReportModal(); });
    document.getElementById("btn-export-csv").addEventListener("click", () => { SFX.click(); exportReportCSV(); });
    document.getElementById("btn-export-xapi").addEventListener("click", () => { SFX.click(); exportReportXAPI(); });
    document.getElementById("btn-print-report").addEventListener("click", () => {
      SFX.click();
      triggerScopedPrint(true);
    });

    // Global Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!stage1Modal.classList.contains("hidden")) closeHotspotModal();
        if (!handbookModal.classList.contains("hidden")) closeHandbookModal();
        if (!infoModal.classList.contains("hidden")) closeInfoModal();
        if (!reportModal.classList.contains("hidden")) closeReportModal();
        if (!teamDrawer.classList.contains("hidden")) {
          teamDrawer.classList.add("hidden");
          document.getElementById("btn-toggle-teams").classList.remove("active");
        }
        if (!teacherDrawer.classList.contains("hidden")) {
          teacherDrawer.classList.add("hidden");
          document.getElementById("btn-toggle-teacher").classList.remove("active");
        }
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        if (document.activeElement && document.activeElement.tagName === "INPUT") return;
        if (state.view === "stage2" && state.act2Sub === 1 && state.bubbleStep === 4 && !state.tummyAcheTriggered && !state.burstingNow) {
          e.preventDefault();
          if (!e.repeat) startHoldBreath();
        } else if (state.view === "stage2" && state.act2Sub === 2 && !state.dixiCaught) {
          e.preventDefault();
          if (!e.repeat) attemptDixiSlide();
        }
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Space" || e.key === " ") stopHoldBreath();
    });

    // Topbar Tools
    const toggleTeamsBtn = document.getElementById("btn-toggle-teams");
    const toggleTeacherBtn = document.getElementById("btn-toggle-teacher");

    toggleTeamsBtn.addEventListener("click", () => {
      SFX.click();
      const willOpen = teamDrawer.classList.contains("hidden");
      teamDrawer.classList.toggle("hidden", !willOpen);
      teacherDrawer.classList.add("hidden");
      toggleTeamsBtn.classList.toggle("active", willOpen);
      toggleTeacherBtn.classList.remove("active");
      if (willOpen) renderTeamDrawer();
    });
    document.getElementById("btn-close-teams").addEventListener("click", () => {
      teamDrawer.classList.add("hidden");
      toggleTeamsBtn.classList.remove("active");
    });
    document.getElementById("btn-add-team").addEventListener("click", () => {
      if (state.teams.length >= 6) return;
      state.teams.push({ id: `t${Date.now()}`, name: `第${state.teams.length + 1}小隊`, score: 0 });
      saveTeams();
      renderTeamDrawer();
    });
    document.getElementById("btn-reset-teams").addEventListener("click", () => {
      state.teams.forEach((t) => (t.score = 0));
      saveTeams();
      renderTeamDrawer();
    });

    toggleTeacherBtn.addEventListener("click", () => {
      SFX.click();
      const willOpen = teacherDrawer.classList.contains("hidden");
      teacherDrawer.classList.toggle("hidden", !willOpen);
      teamDrawer.classList.add("hidden");
      toggleTeacherBtn.classList.toggle("active", willOpen);
      toggleTeamsBtn.classList.remove("active");
      if (willOpen) renderTeacherGuide();
    });
    document.getElementById("btn-close-teacher").addEventListener("click", () => {
      teacherDrawer.classList.add("hidden");
      toggleTeacherBtn.classList.remove("active");
    });

    // Teacher quick controls
    document.getElementById("btn-teacher-replay").addEventListener("click", () => {
      SFX.click();
      if (state.view === "stage1") {
        if (state.act1Sub === 1) state.stage1Discovered.clear();
        else if (state.act1Sub === 2) state.crewVisited.clear();
        else state.alarmRevealedCount = 1;
        setAct1Sub(state.act1Sub);
      } else if (state.view === "stage2") {
        if (state.act2Sub === 1) {
          state.germs = createBattleGerms();
          state.breathCharge = 0;
          state.tummyAcheTriggered = false;
          state.emergencyUsed.clear();
          setBubbleStep(1);
        } else if (state.act2Sub === 2) {
          state.dixiCaught = false;
          state.dixiChipScanned = false;
          initDixiStage();
        } else if (state.act2Sub === 3) {
          state.tSignalStep = 1;
          state.tDocked = false;
          state.tStamped = false;
          initCaptainTStage();
        } else if (state.act2Sub === 4) {
          state.drbTransformed = false;
          state.drbGerms = [];
          initDrBStage();
        } else {
          initCrisisStage();
        }
      } else if (state.view === "stage3") {
        if (state.act3Sub === 1) initAct3Crates(true);
        else if (state.act3Sub === 2) { state.powerupsLit.clear(); renderAct3Powerups(); }
        else if (state.act3Sub === 3) { state.comboProgress = 0; state.cleanViewS12 = false; renderAct3Combo(); }
        else { state.calmHighFiveDone = false; renderAct3Calm(); }
      } else if (state.view === "stage4") {
        if (state.stage4Mode === "reveal") {
          state.bigBossRevealed = false;
          state.directivesLit.clear();
        } else if (state.stage4Mode === "order") {
          state.orderSlots = [null, null, null, null];
          state.orderStatus = [null, null, null, null];
          state.orderVerified = false;
        } else if (state.stage4Mode === "quiz") {
          state.quizIndex = 0;
        }
        setAct4Mode(state.stage4Mode);
      } else {
        openStoryForStage(1);
      }
    });

    document.getElementById("btn-teacher-skip").addEventListener("click", () => {
      SFX.click();
      if (state.view === "cover") enterStageDirect(1);
      else if (state.view === "story") enterStageDirect(state.storyTargetStage);
      else if (state.view === "stage1") enterStageDirect(2);
      else if (state.view === "stage2") enterStageDirect(3);
      else if (state.view === "stage3") enterStageDirect(4);
      else showScreen("cover");
    });

    document.getElementById("btn-teacher-toggle-vitc").addEventListener("click", () => {
      SFX.click();
      state.vitC = state.vitC >= 75 ? 10 : 100;
      updateTeacherVitCButtonLabel();
      if (state.view === "stage2" && state.act2Sub === 1 && state.bubbleStep === 4) {
        state.tummyAcheTriggered = false;
        state.breathCharge = 0;
        renderBurstStep();
      }
    });

    document.getElementById("btn-teacher-reveal-s1").addEventListener("click", () => {
      SFX.correct();
      DATA.stage1Hotspots.forEach((hs) => {
        state.stage1Discovered.add(hs.id);
        awardStarsOnce(`s1_${hs.id}`, 1);
      });
      if (state.view !== "stage1" || state.act1Sub !== 1) {
        state.act1Sub = 1;
        enterStageDirect(1);
      } else {
        renderStage1Board();
      }
    });

    document.getElementById("btn-teacher-reset-all").addEventListener("click", () => {
      SFX.click();
      resetEntireAdventure();
      showScreen("cover");
    });

    const muteBtn = document.getElementById("btn-toggle-mute");
    muteBtn.addEventListener("click", () => {
      const m = SFX.setMuted(!SFX.isMuted());
      muteBtn.textContent = m ? "🔇" : "🔊";
      muteBtn.setAttribute("aria-pressed", m ? "true" : "false");
      muteBtn.title = m ? "目前靜音（點擊開啟音效）" : "音效與語音朗讀開啟（點擊靜音）";
    });

    document.getElementById("btn-fullscreen").addEventListener("click", () => {
      SFX.click();
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });
  }

  function resetEntireAdventure() {
    state.stars = 0;
    state.awardedKeys.clear();
    starCountVal.textContent = "0";
    state.completedStages.clear();
    state.act1Sub = 1;
    state.stage1Discovered.clear();
    state.crewVisited.clear();
    state.alarmRevealedCount = 1;

    state.act2Sub = 1;
    state.bubbleStep = 1;
    state.vitC = 100;
    state.germs = createBattleGerms();
    state.breathCharge = 0;
    state.tummyAcheTriggered = false;
    state.emergencyUsed.clear();
    state.dixiCaught = false;
    state.dixiChipScanned = false;
    state.tSignalStep = 1;
    state.tDocked = false;
    state.tStamped = false;
    state.drbTransformed = false;
    state.drbGerms = [];

    state.act3Sub = 1;
    state.crateFills = createFreshCratesState();
    state.shuffledAct3Foods = [];
    state.act3FoodPicked = new Set();
    state.powerupsLit.clear();
    state.comboProgress = 0;
    state.cleanViewS12 = false;
    state.calmHighFiveDone = false;

    state.stage4Mode = "reveal";
    state.bigBossRevealed = false;
    state.directivesLit.clear();
    state.shuffledOrderCards = [];
    state.orderSlots = [null, null, null, null];
    state.orderStatus = [null, null, null, null];
    state.orderVerified = false;
    state.quizIndex = 0;
    state.quizLocked = false;

    state.analytics = createFreshAnalytics();
    updateStepperUI();
    updateTeacherVitCButtonLabel();
  }

  // ==================== Boot ====================
  hydrateInlineImages();
  applyPreferencesUI();
  bindEvents();
  renderTeacherGuide();
  updateStepperUI();
})();
