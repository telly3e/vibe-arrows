// 主游戏控制器：输入、主循环、战斗碰撞、模式逻辑、UI联动与离线存档
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  const { clamp, dist, distSq, circleRectCollide, resolveCircleRect, segmentRectIntersect, pointToSegmentDist, angleDiff } =
    G.MathUtil;

  class ArrowGameApp {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.minimapCanvas = document.getElementById("minimapCanvas");
      this.renderer = new G.Renderer(this.canvas, this.minimapCanvas);
      this.ai = new G.AIController();

      // DOM 引用
      this.el = {
        hud: document.getElementById("hud"),
        startScreen: document.getElementById("startScreen"),
        pauseScreen: document.getElementById("pauseScreen"),
        gameOverScreen: document.getElementById("gameOverScreen"),
        playerNameInput: document.getElementById("playerNameInput"),
        modeSelector: document.getElementById("modeSelector"),
        heroSelector: document.getElementById("heroSelector"),
        bestScoreText: document.getElementById("bestScoreText"),
        bestKillsText: document.getElementById("bestKillsText"),
        totalWinsText: document.getElementById("totalWinsText"),
        btnStartGame: document.getElementById("btnStartGame"),
        btnAutoFire: document.getElementById("btnAutoFire"),
        btnFullscreen: document.getElementById("btnFullscreen"),
        btnMute: document.getElementById("btnMute"),
        btnPause: document.getElementById("btnPause"),
        btnResume: document.getElementById("btnResume"),
        btnRestartFromPause: document.getElementById("btnRestartFromPause"),
        btnQuitToMenu: document.getElementById("btnQuitToMenu"),
        btnPlayAgain: document.getElementById("btnPlayAgain"),
        btnBackMenu: document.getElementById("btnBackMenu"),
        hudScore: document.getElementById("hudScore"),
        hudKills: document.getElementById("hudKills"),
        hudModePill: document.getElementById("hudModePill"),
        hudModeLabel: document.getElementById("hudModeLabel"),
        hudModeValue: document.getElementById("hudModeValue"),
        xpBarFill: document.getElementById("xpBarFill"),
        hudLevelText: document.getElementById("hudLevelText"),
        killFeed: document.getElementById("killFeed"),
        leaderboardList: document.getElementById("leaderboardList"),
        activeSkills: document.getElementById("activeSkills"),
        skillPicker: document.getElementById("skillPicker"),
        skillCards: document.getElementById("skillCards"),
        pendingLevelsBadge: document.getElementById("pendingLevelsBadge"),
        resultBadge: document.getElementById("resultBadge"),
        resultTitle: document.getElementById("resultTitle"),
        resultSub: document.getElementById("resultSub"),
        resScore: document.getElementById("resScore"),
        resKills: document.getElementById("resKills"),
        resLevel: document.getElementById("resLevel"),
        resRank: document.getElementById("resRank"),
        resSkillsWrap: document.getElementById("resSkillsWrap"),
        touchControls: document.getElementById("touchControls"),
        joyMoveBase: document.getElementById("joyMoveBase"),
        joyMoveKnob: document.getElementById("joyMoveKnob"),
        joyAimBase: document.getElementById("joyAimBase"),
        joyAimKnob: document.getElementById("joyAimKnob"),
        rotateOverlay: document.getElementById("rotateOverlay"),
        btnLockLandscape: document.getElementById("btnLockLandscape"),
        btnDismissRotate: document.getElementById("btnDismissRotate"),
      };

      // 存档数据
      this.save = this.loadSave();
      this.selectedMode = this.save.lastMode || "classic";
      this.selectedHeroId = this.save.lastHeroId || G.HEROES[0].id;
      this.autoFire = !!this.save.autoFire;
      G.sound.setMuted(!!this.save.muted);

      // 游戏状态
      this.state = "menu"; // menu | playing | paused | gameover
      this.mode = "classic";
      this.walls = [];
      this.archers = [];
      this.projectiles = [];
      this.lasers = [];
      this.pickups = [];
      this.particles = [];
      this.floatingTexts = [];
      this.player = null;
      this.leaderId = null;
      this.currentSkillChoices = [];
      this.timeLeft = 0;
      this.zone = null;
      this.zoneDamageTick = 0;
      this.elapsedTime = 0;
      this.hudRefreshTimer = 0;
      this.respawnTimers = [];
      this.killFeedItems = [];

      this.camera = {
        x: G.CONFIG.WORLD_SIZE / 2,
        y: G.CONFIG.WORLD_SIZE / 2,
        shake: 0,
        shakeX: 0,
        shakeY: 0,
      };

      // 输入状态：优先以粗指针判断手机/平板，避免带触屏的 Windows 笔记本误判；触碰屏幕时自动切换触控模式
      this.isTouch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      this.dismissedRotatePrompt = false;
      document.body.classList.toggle("is-touch", this.isTouch);
      this.input = {
        keys: new Set(),
        mouseX: window.innerWidth / 2,
        mouseY: window.innerHeight / 2,
        mouseDown: false,
        touchMoveX: 0,
        touchMoveY: 0,
        touchAimX: 0,
        touchAimY: 0,
        touchAimActive: false,
        touchFiring: false,
      };
      this.touchState = {
        moveId: null,
        moveOriginX: 0,
        moveOriginY: 0,
        aimId: null,
        aimOriginX: 0,
        aimOriginY: 0,
      };

      this.initMenuUI();
      this.bindEvents();
      this.checkOrientationPrompt();
      this.prepareMenuBackdrop();

      this.lastFrameTime = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }

    loadSave() {
      const defaults = {
        playerName: "神射手",
        bestScore: 0,
        bestKills: 0,
        totalWins: 0,
        lastMode: "classic",
        lastHeroId: G.HEROES[0].id,
        muted: false,
        autoFire: false,
      };
      try {
        const raw = localStorage.getItem(G.CONFIG.STORAGE_KEY);
        if (!raw) return defaults;
        return Object.assign(defaults, JSON.parse(raw));
      } catch (e) {
        return defaults;
      }
    }

    persistSave() {
      try {
        localStorage.setItem(G.CONFIG.STORAGE_KEY, JSON.stringify(this.save));
      } catch (e) {
        // 离线隐私模式可能禁用 localStorage，安全忽略
      }
    }

    initMenuUI() {
      this.el.playerNameInput.value = this.save.playerName || "神射手";
      this.updateRecordsUI();
      this.updateMuteBtn();
      this.updateAutoFireBtn();

      // 同步模式按钮高亮
      this.el.modeSelector.querySelectorAll(".mode-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mode === this.selectedMode);
      });

      // 渲染英雄卡片
      this.el.heroSelector.innerHTML = "";
      G.HEROES.forEach((hero) => {
        const btn = document.createElement("button");
        btn.className = "hero-card" + (hero.id === this.selectedHeroId ? " active" : "");
        btn.dataset.heroId = hero.id;
        btn.innerHTML = `
          <div class="hero-swatch" style="background:${hero.bodyColor}; border-color:${hero.hatColor}">${hero.icon}</div>
          <div class="hero-info">
            <div class="hero-name">${hero.name}</div>
            <div class="hero-perk">${hero.perkText}</div>
          </div>
        `;
        btn.addEventListener("click", () => {
          this.selectedHeroId = hero.id;
          this.save.lastHeroId = hero.id;
          this.persistSave();
          this.el.heroSelector.querySelectorAll(".hero-card").forEach((c) => {
            c.classList.toggle("active", c.dataset.heroId === hero.id);
          });
        });
        this.el.heroSelector.appendChild(btn);
      });
    }

    updateRecordsUI() {
      this.el.bestScoreText.textContent = this.save.bestScore;
      this.el.bestKillsText.textContent = this.save.bestKills;
      this.el.totalWinsText.textContent = this.save.totalWins;
    }

    updateMuteBtn() {
      this.el.btnMute.textContent = G.sound.muted ? "🔇" : "🔊";
    }

    updateAutoFireBtn() {
      this.el.btnAutoFire.textContent = `自动射击: ${this.autoFire ? "开" : "关"}`;
      this.el.btnAutoFire.classList.toggle("active", this.autoFire);
    }

    prepareMenuBackdrop() {
      // 主菜单背景里也渲染一个静态竞技场预览
      this.walls = G.generateObstacles(G.CONFIG.WORLD_SIZE);
      this.archers = [];
      this.pickups = [];
      this.projectiles = [];
      this.lasers = [];
      this.particles = [];
      this.floatingTexts = [];
      this.spawnInitialPickups();
      this.camera.x = G.CONFIG.WORLD_SIZE / 2;
      this.camera.y = G.CONFIG.WORLD_SIZE / 2;
    }

    bindEvents() {
      window.addEventListener("resize", () => {
        this.renderer.resize();
        this.checkOrientationPrompt();
      });
      window.addEventListener("orientationchange", () => {
        setTimeout(() => {
          this.renderer.resize();
          this.checkOrientationPrompt();
        }, 120);
      });

      this.el.btnFullscreen.addEventListener("click", (e) => {
        e.currentTarget.blur();
        this.toggleFullscreenAndLandscape();
      });

      this.el.btnLockLandscape.addEventListener("click", () => {
        this.requestFullscreenLandscape();
      });

      this.el.btnDismissRotate.addEventListener("click", () => {
        this.dismissedRotatePrompt = true;
        this.el.rotateOverlay.classList.add("hidden");
      });

      // 模式选择
      this.el.modeSelector.querySelectorAll(".mode-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.selectedMode = btn.dataset.mode;
          this.save.lastMode = this.selectedMode;
          this.persistSave();
          this.el.modeSelector.querySelectorAll(".mode-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.mode === this.selectedMode);
          });
        });
      });

      this.el.btnStartGame.addEventListener("click", () => {
        G.sound.init();
        this.startMatch();
      });

      this.el.btnPlayAgain.addEventListener("click", () => {
        G.sound.init();
        this.startMatch();
      });

      this.el.btnBackMenu.addEventListener("click", () => this.returnToMenu());
      this.el.btnQuitToMenu.addEventListener("click", () => this.returnToMenu());
      this.el.btnResume.addEventListener("click", () => this.togglePause(false));
      this.el.btnRestartFromPause.addEventListener("click", () => this.startMatch());
      this.el.btnPause.addEventListener("click", (e) => {
        e.currentTarget.blur();
        this.togglePause();
      });

      this.el.btnMute.addEventListener("click", (e) => {
        e.currentTarget.blur();
        G.sound.init();
        G.sound.setMuted(!G.sound.muted);
        this.save.muted = G.sound.muted;
        this.persistSave();
        this.updateMuteBtn();
      });

      this.el.btnAutoFire.addEventListener("click", (e) => {
        e.currentTarget.blur();
        this.autoFire = !this.autoFire;
        this.save.autoFire = this.autoFire;
        this.persistSave();
        this.updateAutoFireBtn();
      });

      // 键盘输入
      window.addEventListener("keydown", (e) => {
        if (document.activeElement === this.el.playerNameInput) {
          if (e.key === "Enter") {
            G.sound.init();
            this.startMatch();
          }
          return;
        }
        const code = e.code;
        this.input.keys.add(code);

        if (this.state === "playing") {
          if (code === "KeyE") {
            this.autoFire = !this.autoFire;
            this.save.autoFire = this.autoFire;
            this.persistSave();
            this.updateAutoFireBtn();
          } else if (code === "KeyM") {
            G.sound.setMuted(!G.sound.muted);
            this.save.muted = G.sound.muted;
            this.persistSave();
            this.updateMuteBtn();
          } else if (code === "Escape") {
            this.togglePause(true);
          } else if (this.currentSkillChoices.length > 0) {
            if (code === "Digit1" || code === "Numpad1") this.chooseSkill(0);
            if (code === "Digit2" || code === "Numpad2") this.chooseSkill(1);
            if (code === "Digit3" || code === "Numpad3") this.chooseSkill(2);
          }
        } else if (this.state === "paused" && code === "Escape") {
          this.togglePause(false);
        }
      });

      window.addEventListener("keyup", (e) => {
        this.input.keys.delete(e.code);
      });

      // 鼠标输入
      this.canvas.addEventListener("mousemove", (e) => {
        this.input.mouseX = e.clientX;
        this.input.mouseY = e.clientY;
      });

      this.canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        G.sound.init();
        this.input.mouseDown = true;
      });

      window.addEventListener("mouseup", () => {
        this.input.mouseDown = false;
      });

      this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

      // 移动端双浮动虚拟摇杆（左半屏移动，右半屏瞄准+射击，支持多指同时操控）
      this.bindTwinStickTouch();
    }

    enableTouchMode() {
      if (!this.isTouch) {
        this.isTouch = true;
        document.body.classList.add("is-touch");
        if (this.state === "playing") {
          this.el.touchControls.classList.remove("hidden");
        }
        this.checkOrientationPrompt();
      }
    }

    checkOrientationPrompt() {
      if (!this.isTouch || this.dismissedRotatePrompt) {
        this.el.rotateOverlay.classList.add("hidden");
        return;
      }
      const isPortrait = window.innerHeight > window.innerWidth * 1.05;
      this.el.rotateOverlay.classList.toggle("hidden", !isPortrait);
    }

    requestFullscreenLandscape() {
      const root = document.documentElement;
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      const tryLock = () => {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock("landscape").catch(() => {});
        }
      };
      if (req) {
        Promise.resolve(req.call(root))
          .then(tryLock)
          .catch(tryLock);
      } else {
        tryLock();
      }
    }

    toggleFullscreenAndLandscape() {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) exit.call(document);
      } else {
        this.requestFullscreenLandscape();
      }
    }

    resetTouchSticks() {
      this.touchState.moveId = null;
      this.touchState.aimId = null;
      this.input.touchMoveX = 0;
      this.input.touchMoveY = 0;
      this.input.touchAimX = 0;
      this.input.touchAimY = 0;
      this.input.touchAimActive = false;
      this.input.touchFiring = false;

      const mb = this.el.joyMoveBase;
      const ab = this.el.joyAimBase;
      mb.classList.remove("active");
      mb.style.left = "";
      mb.style.top = "";
      this.el.joyMoveKnob.style.transform = "translate3d(0, 0, 0)";

      ab.classList.remove("active", "firing");
      ab.style.left = "";
      ab.style.top = "";
      this.el.joyAimKnob.style.transform = "translate3d(0, 0, 0)";
    }

    bindTwinStickTouch() {
      const maxR = 46;
      const ts = this.touchState;

      const isUiElement = (target) => {
        if (!target || !target.closest) return false;
        return !!target.closest("button, input, .skill-picker, .overlay, .rotate-overlay, .hud-controls");
      };

      const updateMoveStick = (touch) => {
        let dx = touch.clientX - ts.moveOriginX;
        let dy = touch.clientY - ts.moveOriginY;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        this.el.joyMoveKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        const norm = d / maxR;
        if (norm < 0.12) {
          this.input.touchMoveX = 0;
          this.input.touchMoveY = 0;
        } else {
          this.input.touchMoveX = dx / maxR;
          this.input.touchMoveY = dy / maxR;
        }
      };

      const updateAimStick = (touch) => {
        let dx = touch.clientX - ts.aimOriginX;
        let dy = touch.clientY - ts.aimOriginY;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        this.el.joyAimKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        const norm = d / maxR;
        if (norm >= 0.14) {
          this.input.touchAimX = dx / maxR;
          this.input.touchAimY = dy / maxR;
          this.input.touchAimActive = true;
        }
        const firing = norm >= 0.24;
        this.input.touchFiring = firing;
        this.el.joyAimBase.classList.toggle("firing", firing);
      };

      window.addEventListener(
        "touchstart",
        (e) => {
          this.enableTouchMode();
          if (this.state !== "playing") return;
          if (isUiElement(e.target)) return;
          G.sound.init();

          let handled = false;
          const halfW = window.innerWidth * 0.5;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.clientX < halfW && ts.moveId === null) {
              ts.moveId = t.identifier;
              ts.moveOriginX = clamp(t.clientX, 68, halfW - 36);
              ts.moveOriginY = clamp(t.clientY, 80, window.innerHeight - 68);
              this.el.joyMoveBase.style.left = `${ts.moveOriginX}px`;
              this.el.joyMoveBase.style.top = `${ts.moveOriginY}px`;
              this.el.joyMoveBase.classList.add("active");
              updateMoveStick(t);
              handled = true;
            } else if (t.clientX >= halfW && ts.aimId === null) {
              ts.aimId = t.identifier;
              ts.aimOriginX = clamp(t.clientX, halfW + 36, window.innerWidth - 68);
              ts.aimOriginY = clamp(t.clientY, 80, window.innerHeight - 68);
              this.el.joyAimBase.style.left = `${ts.aimOriginX}px`;
              this.el.joyAimBase.style.top = `${ts.aimOriginY}px`;
              this.el.joyAimBase.classList.add("active");
              updateAimStick(t);
              handled = true;
            }
          }
          if (handled) e.preventDefault();
        },
        { passive: false }
      );

      window.addEventListener(
        "touchmove",
        (e) => {
          if (this.state !== "playing") return;
          let handled = false;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === ts.moveId) {
              updateMoveStick(t);
              handled = true;
            } else if (t.identifier === ts.aimId) {
              updateAimStick(t);
              handled = true;
            }
          }
          if (handled) e.preventDefault();
        },
        { passive: false }
      );

      const handleTouchEnd = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === ts.moveId) {
            ts.moveId = null;
            this.input.touchMoveX = 0;
            this.input.touchMoveY = 0;
            this.el.joyMoveBase.classList.remove("active");
            this.el.joyMoveBase.style.left = "";
            this.el.joyMoveBase.style.top = "";
            this.el.joyMoveKnob.style.transform = "translate3d(0, 0, 0)";
          } else if (t.identifier === ts.aimId) {
            ts.aimId = null;
            this.input.touchAimX = 0;
            this.input.touchAimY = 0;
            this.input.touchAimActive = false;
            this.input.touchFiring = false;
            this.el.joyAimBase.classList.remove("active", "firing");
            this.el.joyAimBase.style.left = "";
            this.el.joyAimBase.style.top = "";
            this.el.joyAimKnob.style.transform = "translate3d(0, 0, 0)";
          }
        }
      };

      window.addEventListener("touchend", handleTouchEnd, { passive: true });
      window.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    }

    // ==================== 局内生命周期 ====================
    startMatch() {
      const nick = (this.el.playerNameInput.value || "").trim() || "神射手";
      this.save.playerName = nick;
      this.persistSave();

      this.mode = this.selectedMode;
      this.state = "playing";
      this.elapsedTime = 0;
      this.walls = G.generateObstacles(G.CONFIG.WORLD_SIZE);
      this.archers = [];
      this.projectiles = [];
      this.lasers = [];
      this.pickups = [];
      this.particles = [];
      this.floatingTexts = [];
      this.respawnTimers = [];
      this.killFeedItems = [];
      this.currentSkillChoices = [];
      this.el.killFeed.innerHTML = "";
      this.el.skillPicker.classList.add("hidden");

      // 模式专属状态
      if (this.mode === "blitz") {
        this.timeLeft = G.CONFIG.BLITZ_DURATION;
        this.zone = null;
        this.el.hudModePill.classList.remove("hidden");
        this.el.hudModeLabel.textContent = "剩余时间";
      } else if (this.mode === "royale") {
        const half = G.CONFIG.WORLD_SIZE / 2;
        this.zone = {
          x: half + (Math.random() - 0.5) * 320,
          y: half + (Math.random() - 0.5) * 320,
          radius: G.CONFIG.WORLD_SIZE * 0.72,
          minRadius: 150,
          shrinkRate: 13.5,
        };
        this.zoneDamageTick = 0;
        this.el.hudModePill.classList.remove("hidden");
        this.el.hudModeLabel.textContent = "存活人数";
      } else {
        this.zone = null;
        this.el.hudModePill.classList.add("hidden");
      }

      // 生成玩家
      const hero = G.HEROES.find((h) => h.id === this.selectedHeroId) || G.HEROES[0];
      const spawnPos = this.findSafeSpawnPos(true);
      this.player = new G.Archer({
        name: nick,
        isPlayer: true,
        hero,
        x: spawnPos.x,
        y: spawnPos.y,
      });
      this.archers.push(this.player);

      this.camera.x = this.player.x;
      this.camera.y = this.player.y;

      // 生成 AI 机器人
      const botCount =
        this.mode === "royale"
          ? G.CONFIG.BOT_COUNT_ROYALE
          : this.mode === "blitz"
          ? G.CONFIG.BOT_COUNT_BLITZ
          : G.CONFIG.BOT_COUNT_CLASSIC;

      const shuffledNames = [...G.BOT_NAMES].sort(() => Math.random() - 0.5);
      for (let i = 0; i < botCount; i++) {
        this.spawnBot(shuffledNames[i % shuffledNames.length], false);
      }

      this.spawnInitialPickups();

      // 切换界面
      this.el.startScreen.classList.add("hidden");
      this.el.pauseScreen.classList.add("hidden");
      this.el.gameOverScreen.classList.add("hidden");
      this.el.hud.classList.remove("hidden");
      this.resetTouchSticks();
      if (this.isTouch) {
        this.el.touchControls.classList.remove("hidden");
      }

      this.refreshActiveSkillsUI();
      this.refreshHUD();
    }

    returnToMenu() {
      this.state = "menu";
      this.resetTouchSticks();
      this.el.hud.classList.add("hidden");
      this.el.touchControls.classList.add("hidden");
      this.el.pauseScreen.classList.add("hidden");
      this.el.gameOverScreen.classList.add("hidden");
      this.el.startScreen.classList.remove("hidden");
      this.updateRecordsUI();
      this.prepareMenuBackdrop();
    }

    togglePause(forceState) {
      if (this.state !== "playing" && this.state !== "paused") return;
      const pause = typeof forceState === "boolean" ? forceState : this.state === "playing";
      this.state = pause ? "paused" : "playing";
      this.el.pauseScreen.classList.toggle("hidden", !pause);
      this.input.mouseDown = false;
      this.input.keys.clear();
      if (pause) this.resetTouchSticks();
    }

    findSafeSpawnPos(avoidEnemies = true) {
      const world = G.CONFIG.WORLD_SIZE;
      const margin = 120;
      for (let attempt = 0; attempt < 60; attempt++) {
        let x, y;
        if (this.mode === "royale" && this.zone) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * Math.min(this.zone.radius - 120, world * 0.45);
          x = clamp(this.zone.x + Math.cos(ang) * r, margin, world - margin);
          y = clamp(this.zone.y + Math.sin(ang) * r, margin, world - margin);
        } else {
          x = margin + Math.random() * (world - margin * 2);
          y = margin + Math.random() * (world - margin * 2);
        }
        let blocked = false;
        for (let i = 0; i < this.walls.length; i++) {
          if (circleRectCollide(x, y, G.CONFIG.PLAYER_RADIUS + 26, this.walls[i])) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        if (avoidEnemies) {
          let tooClose = false;
          for (let i = 0; i < this.archers.length; i++) {
            const a = this.archers[i];
            if (a.alive && distSq(x, y, a.x, a.y) < 260 * 260) {
              tooClose = true;
              break;
            }
          }
          if (tooClose) continue;
        }
        return { x, y };
      }
      return { x: world / 2, y: world / 2 };
    }

    spawnBot(name, catchUpLevel = true) {
      const pos = this.findSafeSpawnPos(true);
      const hero = G.HEROES[Math.floor(Math.random() * G.HEROES.length)];
      const bot = new G.Archer({
        name: name || G.BOT_NAMES[Math.floor(Math.random() * G.BOT_NAMES.length)],
        isPlayer: false,
        hero,
        x: pos.x,
        y: pos.y,
      });

      // 中途复活的机器人稍微追赶一点等级，保证对局有挑战性
      if (catchUpLevel && this.player && this.player.level > 2) {
        const targetLv = Math.max(1, Math.floor(this.player.level * (0.45 + Math.random() * 0.35)));
        for (let lv = 1; lv < targetLv; lv++) {
          bot.gainXp(bot.xpToNext);
        }
      }
      this.archers.push(bot);
      return bot;
    }

    spawnInitialPickups() {
      for (let i = 0; i < G.CONFIG.MAX_XP_ORBS; i++) {
        this.spawnRandomPickup(Math.random() < 0.14 ? "big_xp" : "xp");
      }
      for (let i = 0; i < G.CONFIG.MAX_HEARTS; i++) {
        this.spawnRandomPickup("heart");
      }
    }

    spawnRandomPickup(type) {
      const world = G.CONFIG.WORLD_SIZE;
      const margin = 80;
      for (let tries = 0; tries < 25; tries++) {
        const x = margin + Math.random() * (world - margin * 2);
        const y = margin + Math.random() * (world - margin * 2);
        let inWall = false;
        for (let i = 0; i < this.walls.length; i++) {
          if (circleRectCollide(x, y, 16, this.walls[i])) {
            inWall = true;
            break;
          }
        }
        if (!inWall) {
          const val = type === "big_xp" ? 42 : type === "heart" ? 38 : 16;
          this.pickups.push(new G.Pickup({ type, x, y, value: val }));
          return;
        }
      }
    }

    // ==================== 玩家动作与技能选择 ====================
    showSkillPickerIfNeeded() {
      if (!this.player || !this.player.alive) return;
      if (this.currentSkillChoices.length > 0) {
        this.updatePendingBadge();
        return;
      }
      if (this.player.pendingSkillPicks <= 0) {
        this.el.skillPicker.classList.add("hidden");
        return;
      }

      const choices = this.player.rollSkillChoices(3);
      if (choices.length === 0) {
        // 全技能满级则给予满血和分数奖励
        this.player.pendingSkillPicks = 0;
        this.player.hp = this.player.maxHp;
        this.player.score += 150;
        this.el.skillPicker.classList.add("hidden");
        return;
      }

      this.currentSkillChoices = choices;
      this.el.skillCards.innerHTML = "";
      choices.forEach((skill, idx) => {
        const curLv = this.player.getSkillLevel(skill.id);
        const card = document.createElement("button");
        card.className = `skill-card ${skill.rarity}`;
        card.innerHTML = `
          <span class="skill-key">${idx + 1}</span>
          <span class="skill-lv-tag">Lv.${curLv} → ${curLv + 1}</span>
          <div class="skill-icon">${skill.icon}</div>
          <div class="skill-name">${skill.name}</div>
          <div class="skill-desc">${skill.desc}</div>
        `;
        card.addEventListener("click", () => this.chooseSkill(idx));
        this.el.skillCards.appendChild(card);
      });

      this.updatePendingBadge();
      this.el.skillPicker.classList.remove("hidden");
    }

    updatePendingBadge() {
      const rem = this.player ? this.player.pendingSkillPicks : 0;
      if (rem > 1) {
        this.el.pendingLevelsBadge.textContent = `还有 ${rem} 次选择`;
        this.el.pendingLevelsBadge.classList.remove("hidden");
      } else {
        this.el.pendingLevelsBadge.classList.add("hidden");
      }
    }

    chooseSkill(index) {
      if (!this.player || !this.player.alive) return;
      const skill = this.currentSkillChoices[index];
      if (!skill) return;

      this.player.addSkill(skill.id);
      this.player.pendingSkillPicks = Math.max(0, this.player.pendingSkillPicks - 1);
      this.currentSkillChoices = [];
      G.sound.pickup(true);

      this.floatingTexts.push(
        new G.FloatingText({
          x: this.player.x,
          y: this.player.y - 34,
          text: `${skill.icon} ${skill.name}`,
          color: "#fde047",
          size: 16,
          life: 1.0,
        })
      );

      this.refreshActiveSkillsUI();
      this.showSkillPickerIfNeeded();
    }

    refreshActiveSkillsUI() {
      if (!this.player) return;
      this.el.activeSkills.innerHTML = "";
      Object.entries(this.player.skills).forEach(([id, lv]) => {
        const def = G.SKILL_MAP[id];
        if (!def) return;
        const chip = document.createElement("div");
        chip.className = "skill-chip";
        chip.innerHTML = `<span>${def.icon}</span><span>${def.name}</span><span class="lv">x${lv}</span>`;
        this.el.activeSkills.appendChild(chip);
      });
    }

    // ==================== 射击与战斗逻辑 ====================
    tryFireArcher(archer) {
      if (!archer.alive || archer.fireCooldown > 0) return;

      // 攻击后立刻解除复活无敌
      archer.spawnInvuln = 0;

      archer.fireCooldown = 1 / archer.fireRate;
      archer.shootRecoil = 1;
      const shots = archer.buildShotDescriptors();

      if (archer.isPlayer) {
        G.sound.shoot(archer.explosionRadius > 0 ? "bomb" : archer.weaponType);
      }

      if (archer.weaponType === "laser") {
        shots.forEach((s) => this.fireLaserBeam(archer, s));
        return;
      }

      shots.forEach((s) => {
        const isCrit = Math.random() < archer.critChance;
        const dmg = Math.round(archer.damage * (s.dmgMult || 1) * (isCrit ? 2.0 : 1));
        const speed = archer.arrowSpeed * (s.speedMult || 1) * (archer.weaponType === "boomerang" ? 0.85 : 1);
        const range = archer.arrowRange * (s.rangeMult || 1);
        const spawnDist = archer.radius + 10;
        const px = archer.x + Math.cos(s.angle) * spawnDist + s.ox;
        const py = archer.y + Math.sin(s.angle) * spawnDist + s.oy;

        const proj = new G.Projectile({
          owner: archer,
          x: px,
          y: py,
          angle: s.angle,
          speed,
          range,
          damage: dmg,
          radius: 5.5 * archer.arrowSize,
          isCrit,
          weaponType: archer.weaponType,
          wallPierce: archer.wallPierce,
          enemyPierce: archer.enemyPierce,
          wallBounce: archer.wallBounce,
          homingStrength: archer.homingStrength,
          explosionRadius: archer.explosionRadius,
          knockback: archer.knockback,
          color: archer.hero.bodyColor,
        });
        this.projectiles.push(proj);
      });
    }

    fireLaserBeam(archer, shot) {
      const startX = archer.x + Math.cos(shot.angle) * (archer.radius + 8) + shot.ox;
      const startY = archer.y + Math.sin(shot.angle) * (archer.radius + 8) + shot.oy;
      const maxLen = archer.arrowRange * 1.15 * (shot.rangeMult || 1);
      let endX = startX + Math.cos(shot.angle) * maxLen;
      let endY = startY + Math.sin(shot.angle) * maxLen;

      // 未拥有穿墙技能则被石墙截断
      if (!archer.wallPierce) {
        let bestT = 1;
        for (let i = 0; i < this.walls.length; i++) {
          const t = segmentRectIntersect(startX, startY, endX, endY, this.walls[i]);
          if (t !== null && t < bestT) bestT = t;
        }
        endX = startX + (endX - startX) * bestT;
        endY = startY + (endY - startY) * bestT;
      }

      this.lasers.push(
        new G.LaserBeam({
          x1: startX,
          y1: startY,
          x2: endX,
          y2: endY,
          color: archer.isPlayer ? "#38bdf8" : archer.hero.bodyColor,
          width: 5.5 * archer.arrowSize,
        })
      );

      // 判定激光路径上的所有敌人
      const isCrit = Math.random() < archer.critChance;
      const dmg = Math.round(archer.damage * (shot.dmgMult || 1) * (isCrit ? 2.0 : 1));
      for (let i = 0; i < this.archers.length; i++) {
        const target = this.archers[i];
        if (!target.alive || target.id === archer.id) continue;
        const d = pointToSegmentDist(target.x, target.y, startX, startY, endX, endY);
        if (d <= target.radius + 7 * archer.arrowSize) {
          this.applyDamage(target, archer, dmg, isCrit, Math.cos(shot.angle), Math.sin(shot.angle), archer.knockback * 0.5);
          if (archer.explosionRadius > 0) {
            this.triggerExplosion(target.x, target.y, archer, archer.explosionRadius, dmg * 0.55);
          }
        }
      }
    }

    triggerExplosion(x, y, attacker, radius, dmg) {
      if (attacker && attacker.isPlayer) {
        G.sound.explode();
        this.addShake(6);
      }
      this.particles.push(
        new G.Particle({
          x,
          y,
          vx: 0,
          vy: 0,
          color: "#fb923c",
          size: 8,
          life: 0.28,
          ring: true,
          ringMax: radius,
        })
      );
      this.spawnBurst(x, y, "#f97316", 12, 190);

      for (let i = 0; i < this.archers.length; i++) {
        const t = this.archers[i];
        if (!t.alive || (attacker && t.id === attacker.id)) continue;
        const d = dist(x, y, t.x, t.y);
        if (d <= radius + t.radius) {
          const ang = Math.atan2(t.y - y, t.x - x);
          this.applyDamage(t, attacker, Math.max(8, Math.round(dmg)), false, Math.cos(ang), Math.sin(ang), 140);
        }
      }
    }

    applyDamage(target, attacker, amount, isCrit, dirX = 0, dirY = 0, knock = 0) {
      if (!target.alive || target.spawnInvuln > 0) return;

      target.hp -= amount;
      target.hitFlash = 0.12;
      target.knockVx += dirX * knock;
      target.knockVy += dirY * knock;

      if (attacker && attacker.alive && attacker.lifeSteal > 0) {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + attacker.lifeSteal);
      }

      // 飘字 & 音效
      const nearPlayer =
        this.player && distSq(target.x, target.y, this.camera.x, this.camera.y) < 760 * 760;
      if (nearPlayer) {
        this.floatingTexts.push(
          new G.FloatingText({
            x: target.x + (Math.random() - 0.5) * 18,
            y: target.y - target.radius - 6,
            text: isCrit ? `-${amount}!` : `-${amount}`,
            color: isCrit ? "#fde047" : target.isPlayer ? "#fca5a5" : "#ffffff",
            size: isCrit ? 18 : 13,
            life: 0.65,
          })
        );
        this.spawnBurst(target.x, target.y, isCrit ? "#facc15" : "#ef4444", isCrit ? 9 : 5, 130);
      }

      if (attacker && attacker.isPlayer) {
        G.sound.hit(isCrit);
        if (isCrit) this.addShake(4);
      } else if (target.isPlayer) {
        G.sound.hit(false);
        this.addShake(5);
      }

      if (target.hp <= 0) {
        this.handleArcherDeath(target, attacker);
      }
    }

    handleArcherDeath(victim, killer) {
      victim.alive = false;
      this.spawnBurst(victim.x, victim.y, victim.hero.bodyColor, 22, 240);
      this.spawnBurst(victim.x, victim.y, "#ffffff", 10, 160);

      // 爆出一地经验宝石和回血红心
      const dropCount = Math.min(12, 4 + victim.level);
      for (let i = 0; i < dropCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = 12 + Math.random() * 44;
        const px = clamp(victim.x + Math.cos(ang) * r, 50, G.CONFIG.WORLD_SIZE - 50);
        const py = clamp(victim.y + Math.sin(ang) * r, 50, G.CONFIG.WORLD_SIZE - 50);
        this.pickups.push(new G.Pickup({ type: i < 2 ? "big_xp" : "xp", x: px, y: py, value: i < 2 ? 48 : 22 }));
      }
      this.pickups.push(new G.Pickup({ type: "heart", x: victim.x, y: victim.y, value: 45 }));

      if (killer && killer.id !== victim.id) {
        killer.kills += 1;
        killer.score += 120 + victim.level * 35;
        if (killer.alive) {
          killer.hp = Math.min(killer.maxHp, killer.hp + killer.killHeal);
          const lvUps = killer.gainXp(55 + victim.level * 18);
          if (killer.isPlayer) {
            G.sound.kill();
            this.addShake(8);
            if (lvUps > 0) {
              G.sound.levelUp();
              this.showSkillPickerIfNeeded();
            }
          }
        }
        this.pushKillFeed(
          `${killer.name} 击败了 ${victim.name}`,
          killer.isPlayer || victim.isPlayer
        );
      } else {
        this.pushKillFeed(`${victim.name} 倒在了毒圈中`, victim.isPlayer);
      }

      if (victim.isPlayer) {
        this.finishMatch(false, killer ? `被 ${killer.name} 击败` : "倒在了毒圈中");
      } else {
        this.ai.cleanup(victim.id);
        if (this.mode !== "royale") {
          this.respawnTimers.push(2.2 + Math.random() * 1.5);
        } else {
          // 大逃杀检查是否吃鸡
          const aliveList = this.archers.filter((a) => a.alive);
          if (aliveList.length === 1 && aliveList[0].isPlayer) {
            this.finishMatch(true, "大吉大利，你是最后的弓箭之王！");
          }
        }
      }
    }

    pushKillFeed(text, highlight = false) {
      this.killFeedItems.unshift({ text, highlight, life: 4.0 });
      if (this.killFeedItems.length > 3) this.killFeedItems.pop();
      this.renderKillFeed();
    }

    renderKillFeed() {
      this.el.killFeed.innerHTML = "";
      this.killFeedItems.forEach((item) => {
        const div = document.createElement("div");
        div.className = "kill-item" + (item.highlight ? " highlight" : "");
        div.textContent = item.text;
        this.el.killFeed.appendChild(div);
      });
    }

    finishMatch(victory, reasonText) {
      if (this.state === "gameover") return;
      this.state = "gameover";
      this.resetTouchSticks();
      this.el.skillPicker.classList.add("hidden");
      this.el.touchControls.classList.add("hidden");
      G.sound.gameOver(victory);

      // 计算最终排名
      let rank = 1;
      if (this.mode === "royale") {
        rank = victory ? 1 : this.archers.filter((a) => a.alive).length + 1;
      } else {
        const sorted = [...this.archers].sort((a, b) => b.score - a.score);
        rank = Math.max(1, sorted.findIndex((a) => a.isPlayer) + 1);
      }
      const isWin = victory || (this.mode === "blitz" && rank === 1);

      // 更新离线记录
      if (this.player.score > this.save.bestScore) this.save.bestScore = this.player.score;
      if (this.player.kills > this.save.bestKills) this.save.bestKills = this.player.kills;
      if (isWin) this.save.totalWins += 1;
      this.persistSave();

      // 填充结算弹窗
      this.el.resultBadge.textContent = isWin ? "🏆 胜利！" : "战斗结束";
      this.el.resultBadge.classList.toggle("victory", isWin);
      this.el.resultTitle.textContent = isWin ? "恭喜夺冠！" : "下次一定能吃鸡！";
      this.el.resultSub.textContent = reasonText;
      this.el.resScore.textContent = this.player.score;
      this.el.resKills.textContent = this.player.kills;
      this.el.resLevel.textContent = `Lv.${this.player.level}`;
      this.el.resRank.textContent = `#${rank}`;

      this.el.resSkillsWrap.innerHTML = "";
      Object.entries(this.player.skills).forEach(([id, lv]) => {
        const def = G.SKILL_MAP[id];
        if (!def) return;
        const chip = document.createElement("div");
        chip.className = "skill-chip";
        chip.innerHTML = `<span>${def.icon}</span><span>${def.name}</span><span class="lv">x${lv}</span>`;
        this.el.resSkillsWrap.appendChild(chip);
      });

      this.el.gameOverScreen.classList.remove("hidden");
    }

    spawnBurst(x, y, color, count, maxSpeed) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 30 + Math.random() * maxSpeed;
        this.particles.push(
          new G.Particle({
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color,
            size: 3 + Math.random() * 4.5,
            life: 0.25 + Math.random() * 0.3,
          })
        );
      }
    }

    addShake(amount) {
      this.camera.shake = Math.min(14, this.camera.shake + amount);
    }

    // ==================== 主循环更新 ====================
    loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      if (this.state === "playing") {
        // 升级三选一弹出时进入轻微子弹时间（0.18x），既不突然暴毙又能看清战局
        const timeScale = this.currentSkillChoices.length > 0 ? 0.18 : 1;
        this.update(dt * timeScale, dt);
      } else if (this.state === "menu") {
        // 主菜单背景缓慢旋转视角
        this.elapsedTime += dt;
        const c = G.CONFIG.WORLD_SIZE / 2;
        this.camera.x = c + Math.cos(this.elapsedTime * 0.22) * 260;
        this.camera.y = c + Math.sin(this.elapsedTime * 0.22) * 200;
      }

      this.renderer.render(this, now / 1000);
      requestAnimationFrame((t) => this.loop(t));
    }

    update(dt, realDt) {
      this.elapsedTime += dt;

      // 限时排位模式倒计时
      if (this.mode === "blitz") {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        if (this.timeLeft <= 0) {
          this.finishMatch(false, "3分钟计时结束，已按总分结算排名！");
          return;
        }
      }

      // 大逃杀毒圈收缩与扣血
      if (this.mode === "royale" && this.zone) {
        if (this.zone.radius > this.zone.minRadius) {
          this.zone.radius = Math.max(this.zone.minRadius, this.zone.radius - this.zone.shrinkRate * dt);
        }
        this.zoneDamageTick += dt;
        if (this.zoneDamageTick >= 0.7) {
          this.zoneDamageTick = 0;
          for (let i = 0; i < this.archers.length; i++) {
            const a = this.archers[i];
            if (!a.alive) continue;
            if (dist(a.x, a.y, this.zone.x, this.zone.y) > this.zone.radius) {
              this.applyDamage(a, null, 9, false);
            }
          }
        }
      }

      // 玩家输入控制
      if (this.player && this.player.alive) {
        this.updatePlayerInput();
      }

      // AI 更新
      for (let i = 0; i < this.archers.length; i++) {
        const a = this.archers[i];
        if (!a.alive || a.isPlayer) continue;
        this.ai.updateBot(a, this, dt);
      }

      // 角色物理、冲刺、碰撞与护盾飞刃更新
      this.updateArchers(dt);

      // 弹幕更新与碰撞
      this.updateProjectiles(dt);

      // 激光视觉寿命
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        this.lasers[i].life -= dt;
        if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
      }

      // 拾取物吸附与补充
      this.updatePickups(dt);

      // 粒子与飘字
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }

      // 机器人定时复活（非大逃杀）
      for (let i = this.respawnTimers.length - 1; i >= 0; i--) {
        this.respawnTimers[i] -= dt;
        if (this.respawnTimers[i] <= 0) {
          this.respawnTimers.splice(i, 1);
          this.spawnBot(null, true);
        }
      }

      // 清理已死亡非玩家机器人（大逃杀保留用于排名统计，仅经典/排位清理防数组膨胀）
      if (this.mode !== "royale" && this.archers.length > 35) {
        this.archers = this.archers.filter((a) => a.alive || a.isPlayer);
      }

      // 摄像机平滑追踪 + 震动衰减
      if (this.player) {
        const lerp = 1 - Math.exp(-10 * realDt);
        this.camera.x += (this.player.x - this.camera.x) * lerp;
        this.camera.y += (this.player.y - this.camera.y) * lerp;
      }
      if (this.camera.shake > 0.1) {
        this.camera.shakeX = (Math.random() - 0.5) * this.camera.shake * 2;
        this.camera.shakeY = (Math.random() - 0.5) * this.camera.shake * 2;
        this.camera.shake *= Math.exp(-16 * realDt);
      } else {
        this.camera.shake = 0;
        this.camera.shakeX = 0;
        this.camera.shakeY = 0;
      }

      // 击杀播报过期
      let feedDirty = false;
      for (let i = this.killFeedItems.length - 1; i >= 0; i--) {
        this.killFeedItems[i].life -= realDt;
        if (this.killFeedItems[i].life <= 0) {
          this.killFeedItems.splice(i, 1);
          feedDirty = true;
        }
      }
      if (feedDirty) this.renderKillFeed();

      // 定期刷新 HUD（约每秒 12 次，减少 DOM 压力）
      this.hudRefreshTimer += realDt;
      if (this.hudRefreshTimer >= 0.08) {
        this.hudRefreshTimer = 0;
        this.refreshHUD();
      }
    }

    updatePlayerInput() {
      const p = this.player;
      let mx = 0;
      let my = 0;
      const k = this.input.keys;
      if (k.has("KeyW") || k.has("ArrowUp")) my -= 1;
      if (k.has("KeyS") || k.has("ArrowDown")) my += 1;
      if (k.has("KeyA") || k.has("ArrowLeft")) mx -= 1;
      if (k.has("KeyD") || k.has("ArrowRight")) mx += 1;

      if (this.isTouch && (Math.abs(this.input.touchMoveX) > 0.05 || Math.abs(this.input.touchMoveY) > 0.05)) {
        mx = this.input.touchMoveX;
        my = this.input.touchMoveY;
      }

      const len = Math.hypot(mx, my);
      if (len > 0.01) {
        p.vx = (mx / Math.max(1, len)) * p.moveSpeed;
        p.vy = (my / Math.max(1, len)) * p.moveSpeed;
      } else {
        p.vx = 0;
        p.vy = 0;
      }

      // 瞄准方向
      if (this.isTouch && this.input.touchAimActive) {
        p.aimAngle = Math.atan2(this.input.touchAimY, this.input.touchAimX);
      } else if (!this.isTouch) {
        const worldMouse = this.renderer.screenToWorld(
          this.input.mouseX,
          this.input.mouseY,
          this.camera.x,
          this.camera.y
        );
        p.aimAngle = Math.atan2(worldMouse.y - p.y, worldMouse.x - p.x);
      }

      // 射击（未在选技能时可随时射击）
      const wantFire = this.input.mouseDown || this.autoFire || this.input.touchFiring;
      if (wantFire && this.currentSkillChoices.length === 0) {
        this.tryFireArcher(p);
      }
    }

    updateArchers(dt) {
      const world = G.CONFIG.WORLD_SIZE;
      const aliveArchers = [];

      for (let i = 0; i < this.archers.length; i++) {
        const a = this.archers[i];
        if (!a.alive) continue;
        aliveArchers.push(a);

        a.fireCooldown = Math.max(0, a.fireCooldown - dt);
        a.hitFlash = Math.max(0, a.hitFlash - dt);
        a.shootRecoil = Math.max(0, a.shootRecoil - dt * 7);
        a.orbitAngle += dt * 3.6;

        // 复活无敌规则：站立不动维持完整无敌时间；一旦移动无敌时间大幅加速衰减
        const moveVx = a.vx;
        const moveVy = a.vy;
        const isMoving = Math.hypot(moveVx, moveVy) > 10;
        if (a.spawnInvuln > 0) {
          const drainRate = isMoving ? G.CONFIG.SPAWN_INVULN_MOVE_DRAIN : 1;
          a.spawnInvuln = Math.max(0, a.spawnInvuln - dt * drainRate);
        }

        a.x += (moveVx + a.knockVx) * dt;
        a.y += (moveVy + a.knockVy) * dt;
        a.knockVx *= Math.exp(-10 * dt);
        a.knockVy *= Math.exp(-10 * dt);

        if (isMoving) {
          a.walkPhase += dt * 10;
        }

        // 世界边界限制
        a.x = clamp(a.x, a.radius + 6, world - a.radius - 6);
        a.y = clamp(a.y, a.radius + 6, world - a.radius - 6);

        // 墙体碰撞推出
        for (let w = 0; w < this.walls.length; w++) {
          resolveCircleRect(a, this.walls[w]);
        }

        // 冷却清理
        for (const [k, v] of a.bladeHitCooldowns.entries()) {
          if (v - dt <= 0) a.bladeHitCooldowns.delete(k);
          else a.bladeHitCooldowns.set(k, v - dt);
        }
      }

      // 角色间互相推开 + 环绕飞刃近战伤害
      for (let i = 0; i < aliveArchers.length; i++) {
        const a = aliveArchers[i];
        const blades = a.orbitBlades > 0 ? a.getOrbitBladePositions() : null;

        for (let j = i + 1; j < aliveArchers.length; j++) {
          const b = aliveArchers[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius;
          if (d > 0 && d < minDist) {
            const overlap = (minDist - d) * 0.5;
            const nx = dx / d;
            const ny = dy / d;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
        }

        // 飞刃伤害周围敌人
        if (blades) {
          for (let j = 0; j < aliveArchers.length; j++) {
            const enemy = aliveArchers[j];
            if (enemy.id === a.id || !enemy.alive) continue;
            if (a.bladeHitCooldowns.has(enemy.id)) continue;
            for (let bi = 0; bi < blades.length; bi++) {
              if (dist(blades[bi].x, blades[bi].y, enemy.x, enemy.y) < blades[bi].radius + enemy.radius) {
                a.spawnInvuln = 0;
                a.bladeHitCooldowns.set(enemy.id, 0.42);
                const ang = Math.atan2(enemy.y - a.y, enemy.x - a.x);
                this.applyDamage(enemy, a, Math.round(a.damage * 0.72), false, Math.cos(ang), Math.sin(ang), 140);
                break;
              }
            }
          }
        }
      }
    }

    updateProjectiles(dt) {
      const world = G.CONFIG.WORLD_SIZE;

      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i];
        if (!p.alive) {
          this.projectiles.splice(i, 1);
          continue;
        }

        p.age += dt;
        p.spin += dt * 18;

        // 回旋镖返回逻辑
        if (p.weaponType === "boomerang") {
          if (!p.returning && p.traveled >= p.range * 0.68) {
            p.returning = true;
            p.hitIds.clear(); // 返程可以再次造成伤害！
          }
          if (p.returning) {
            if (!p.owner || !p.owner.alive || p.age > 2.4) {
              p.alive = false;
              continue;
            }
            const angToOwner = Math.atan2(p.owner.y - p.y, p.owner.x - p.x);
            p.angle = angToOwner;
            p.vx = Math.cos(angToOwner) * p.speed * 1.15;
            p.vy = Math.sin(angToOwner) * p.speed * 1.15;
            if (dist(p.x, p.y, p.owner.x, p.owner.y) < p.owner.radius + 14) {
              p.alive = false;
              continue;
            }
          }
        } else if (p.homingStrength > 0) {
          // 追踪魔箭：锁定前方一定范围内最近敌人柔和拐弯
          let target = null;
          let bestD = 320;
          for (let j = 0; j < this.archers.length; j++) {
            const a = this.archers[j];
            if (!a.alive || a.id === p.ownerId || p.hitIds.has(a.id)) continue;
            const d = dist(p.x, p.y, a.x, a.y);
            if (d < bestD) {
              bestD = d;
              target = a;
            }
          }
          if (target) {
            const desired = Math.atan2(target.y - p.y, target.x - p.x);
            const diff = angleDiff(p.angle, desired);
            const maxTurn = p.homingStrength * dt;
            p.angle += clamp(diff, -maxTurn, maxTurn);
            p.vx = Math.cos(p.angle) * p.speed;
            p.vy = Math.sin(p.angle) * p.speed;
          }
        }

        const prevX = p.x;
        const prevY = p.y;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.traveled += Math.hypot(p.x - prevX, p.y - prevY);

        // 射程或边界检查
        if (p.weaponType !== "boomerang" && p.traveled >= p.range) {
          p.alive = false;
          continue;
        }
        if (p.x < 4 || p.x > world - 4 || p.y < 4 || p.y > world - 4) {
          if (p.bounceLeft > 0) {
            if (p.x < 4 || p.x > world - 4) p.vx = -p.vx;
            if (p.y < 4 || p.y > world - 4) p.vy = -p.vy;
            p.x = clamp(p.x, 6, world - 6);
            p.y = clamp(p.y, 6, world - 6);
            p.angle = Math.atan2(p.vy, p.vx);
            p.bounceLeft -= 1;
          } else {
            p.alive = false;
            continue;
          }
        }

        // 墙壁碰撞（穿墙箭忽略）
        if (!p.wallPierce) {
          for (let w = 0; w < this.walls.length; w++) {
            const rect = this.walls[w];
            if (circleRectCollide(p.x, p.y, p.radius, rect)) {
              if (p.bounceLeft > 0) {
                // 判断水平还是垂直反弹
                const hitX = circleRectCollide(p.x, prevY, p.radius, rect);
                const hitY = circleRectCollide(prevX, p.y, p.radius, rect);
                if (hitX) p.vx = -p.vx;
                if (hitY) p.vy = -p.vy;
                if (!hitX && !hitY) {
                  p.vx = -p.vx;
                  p.vy = -p.vy;
                }
                p.x = prevX + p.vx * dt * 0.5;
                p.y = prevY + p.vy * dt * 0.5;
                p.angle = Math.atan2(p.vy, p.vx);
                p.bounceLeft -= 1;
                this.spawnBurst(p.x, p.y, "#cbd5e1", 4, 90);
              } else {
                if (p.explosionRadius > 0) {
                  this.triggerExplosion(p.x, p.y, p.owner, p.explosionRadius, p.damage * 0.6);
                } else {
                  this.spawnBurst(p.x, p.y, "#94a3b8", 4, 80);
                }
                p.alive = false;
              }
              break;
            }
          }
          if (!p.alive) continue;
        }

        // 检测敌人护盾飞刃格挡箭矢 & 敌人本体命中
        for (let j = 0; j < this.archers.length; j++) {
          const target = this.archers[j];
          if (!target.alive || target.id === p.ownerId) continue;

          // 敌方护盾飞刃拦截普通箭矢
          if (target.orbitBlades > 0 && p.weaponType !== "boomerang") {
            const blades = target.getOrbitBladePositions();
            let blocked = false;
            for (let bi = 0; bi < blades.length; bi++) {
              if (dist(p.x, p.y, blades[bi].x, blades[bi].y) < p.radius + blades[bi].radius) {
                blocked = true;
                this.spawnBurst(p.x, p.y, "#38bdf8", 5, 110);
                p.alive = false;
                break;
              }
            }
            if (blocked) break;
          }

          if (p.hitIds.has(target.id)) continue;

          if (dist(p.x, p.y, target.x, target.y) <= p.radius + target.radius) {
            p.hitIds.add(target.id);
            const dirX = Math.cos(p.angle);
            const dirY = Math.sin(p.angle);
            this.applyDamage(target, p.owner, p.damage, p.isCrit, dirX, dirY, p.knockback);

            if (p.explosionRadius > 0) {
              this.triggerExplosion(p.x, p.y, p.owner, p.explosionRadius, p.damage * 0.55);
            }

            if (p.pierceLeft > 0) {
              p.pierceLeft -= 1;
            } else if (p.weaponType !== "boomerang") {
              p.alive = false;
              break;
            }
          }
        }
      }
    }

    updatePickups(dt) {
      let xpCount = 0;
      let heartCount = 0;

      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const p = this.pickups[i];
        if (!p.alive) {
          this.pickups.splice(i, 1);
          continue;
        }
        if (p.type === "heart") heartCount++;
        else xpCount++;

        // 被最近角色磁铁吸附并拾取
        for (let j = 0; j < this.archers.length; j++) {
          const a = this.archers[j];
          if (!a.alive) continue;
          const d = dist(p.x, p.y, a.x, a.y);
          if (d < a.pickupRadius) {
            const pull = 360 * dt;
            const ang = Math.atan2(a.y - p.y, a.x - p.x);
            p.x += Math.cos(ang) * pull;
            p.y += Math.sin(ang) * pull;
          }
          if (d < a.radius + p.radius + 6) {
            p.alive = false;
            if (p.type === "heart") {
              const healed = Math.min(a.maxHp - a.hp, p.value);
              a.hp = Math.min(a.maxHp, a.hp + p.value);
              if (a.isPlayer) {
                G.sound.pickup(true);
                if (healed > 0) {
                  this.floatingTexts.push(
                    new G.FloatingText({ x: a.x, y: a.y - 24, text: `+${Math.round(healed)} HP`, color: "#4ade80", size: 13 })
                  );
                }
              }
            } else {
              const lvUps = a.gainXp(p.value);
              if (a.isPlayer) {
                G.sound.pickup(false);
                if (lvUps > 0) {
                  G.sound.levelUp();
                  this.spawnBurst(a.x, a.y, "#facc15", 18, 220);
                  this.floatingTexts.push(
                    new G.FloatingText({ x: a.x, y: a.y - 38, text: `LEVEL UP! Lv.${a.level}`, color: "#fde047", size: 18, life: 1.0 })
                  );
                  this.showSkillPickerIfNeeded();
                }
              }
            }
            break;
          }
        }
      }

      // 保持地图上的经验宝石与红心充裕
      if (xpCount < G.CONFIG.MAX_XP_ORBS) {
        this.spawnRandomPickup(Math.random() < 0.14 ? "big_xp" : "xp");
      }
      if (heartCount < G.CONFIG.MAX_HEARTS && Math.random() < 0.08) {
        this.spawnRandomPickup("heart");
      }
    }

    refreshHUD() {
      if (!this.player) return;

      this.el.hudScore.textContent = this.player.score;
      this.el.hudKills.textContent = this.player.kills;

      const xpPct = clamp((this.player.xp / this.player.xpToNext) * 100, 0, 100);
      this.el.xpBarFill.style.width = `${xpPct.toFixed(1)}%`;
      this.el.hudLevelText.textContent = `Lv.${this.player.level} · ${Math.floor(this.player.xp)} / ${this.player.xpToNext}`;

      // 模式提示
      if (this.mode === "blitz") {
        const mins = Math.floor(this.timeLeft / 60);
        const secs = Math.floor(this.timeLeft % 60);
        this.el.hudModeValue.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      } else if (this.mode === "royale") {
        const aliveCount = this.archers.filter((a) => a.alive).length;
        this.el.hudModeValue.textContent = `${aliveCount} 人`;
      }

      // 排行榜 Top 6
      const aliveSorted = this.archers.filter((a) => a.alive).sort((a, b) => b.score - a.score);
      this.leaderId = aliveSorted.length > 0 ? aliveSorted[0].id : null;

      const top = aliveSorted.slice(0, 6);
      const playerInTop = top.some((a) => a.isPlayer);
      let html = "";
      top.forEach((a, idx) => {
        const crown = idx === 0 ? "👑 " : `${idx + 1}. `;
        html += `<li class="lb-row ${a.isPlayer ? "me" : ""}"><span class="lb-name">${crown}${this.escapeHtml(a.name)}</span><span class="lb-score">${a.score}</span></li>`;
      });
      if (!playerInTop && this.player.alive) {
        const myRank = aliveSorted.findIndex((a) => a.isPlayer) + 1;
        html += `<li class="lb-row me"><span class="lb-name">${myRank}. ${this.escapeHtml(this.player.name)}</span><span class="lb-score">${this.player.score}</span></li>`;
      }
      this.el.leaderboardList.innerHTML = html;
    }

    escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    G.app = new ArrowGameApp();
  });
})(window.ArrowGame);
