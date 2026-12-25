// 高清 Canvas 2D 渲染器（弓箭手大作战经典清新低多边形/方块风格 + 小地图）
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  class Renderer {
    constructor(canvas, minimapCanvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.minimapCanvas = minimapCanvas;
      this.mctx = minimapCanvas.getContext("2d");
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.resize();
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      // 手机横屏等小屏设备适当拉远视角，保证和电脑端接近的战术视野
      const zoomX = this.width / 980;
      const zoomY = this.height / 540;
      this.zoom = G.MathUtil.clamp(Math.min(zoomX, zoomY), 0.64, 1);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    screenToWorld(sx, sy, camX, camY) {
      return {
        x: (sx - this.width / 2) / this.zoom + camX,
        y: (sy - this.height / 2) / this.zoom + camY,
      };
    }

    render(game, timeSec) {
      const ctx = this.ctx;
      const world = G.CONFIG.WORLD_SIZE;
      const camX = game.camera.x + game.camera.shakeX;
      const camY = game.camera.y + game.camera.shakeY;
      const zoom = this.zoom || 1;
      const viewHalfW = this.width / (2 * zoom);
      const viewHalfH = this.height / (2 * zoom);

      // 背景深色边界外区域
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.save();
      ctx.translate(this.width / 2, this.height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-camX, -camY);

      // 1. 竞技场地板 + 网格（经典清爽亮灰蓝网格）
      ctx.fillStyle = "#e8f0f7";
      ctx.fillRect(0, 0, world, world);

      const grid = G.CONFIG.GRID_SIZE;
      const startX = Math.max(0, Math.floor((camX - viewHalfW) / grid) * grid);
      const endX = Math.min(world, Math.ceil((camX + viewHalfW) / grid) * grid);
      const startY = Math.max(0, Math.floor((camY - viewHalfH) / grid) * grid);
      const endY = Math.min(world, Math.ceil((camY + viewHalfH) / grid) * grid);

      ctx.strokeStyle = "#d3e0ec";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = startX; x <= endX; x += grid) {
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
      for (let y = startY; y <= endY; y += grid) {
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
      ctx.stroke();

      // 竞技场外框墙体警戒线
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, world, world);

      // 2. 地面拾取物（经验宝石 & 红心）
      this.drawPickups(ctx, game.pickups, camX, camY, viewHalfW, viewHalfH, timeSec);

      // 3. 3D 立体石墙障碍物
      this.drawWalls(ctx, game.walls, camX, camY, viewHalfW, viewHalfH);

      // 3.5 触屏瞄准摇杆引导线（清晰展示瞄准方向与当前有效射程）
      if (
        game.state === "playing" &&
        game.isTouch &&
        game.player &&
        game.player.alive &&
        game.input.touchAimActive
      ) {
        this.drawAimGuide(ctx, game.player, game.input.touchFiring);
      }

      // 4. 激光束
      this.drawLasers(ctx, game.lasers);

      // 5. 角色（含阴影、身体、弓箭武器、护盾飞刃、血条、名字、皇冠）
      const leaderId = game.leaderId;
      for (let i = 0; i < game.archers.length; i++) {
        const a = game.archers[i];
        if (!a.alive) continue;
        if (
          Math.abs(a.x - camX) > viewHalfW + 120 ||
          Math.abs(a.y - camY) > viewHalfH + 120
        ) {
          continue;
        }
        this.drawArcher(ctx, a, a.id === leaderId, timeSec);
      }

      // 6. 弹幕（普通箭、巨箭、追踪箭、爆裂箭、回旋镖）
      this.drawProjectiles(ctx, game.projectiles, camX, camY, viewHalfW, viewHalfH);

      // 7. 粒子与爆炸波纹
      this.drawParticles(ctx, game.particles);

      // 8. 浮动伤害/提示文字
      this.drawFloatingTexts(ctx, game.floatingTexts);

      // 9. 大逃杀毒圈
      if (game.mode === "royale" && game.zone) {
        this.drawZone(ctx, game.zone, world, timeSec);
      }

      ctx.restore();

      // 10. 玩家自身低血量屏幕红边预警
      if (game.player && game.player.alive && game.player.hp / game.player.maxHp < 0.32) {
        const pulse = 0.22 + Math.sin(timeSec * 8) * 0.1;
        const grad = ctx.createRadialGradient(
          this.width / 2,
          this.height / 2,
          Math.min(this.width, this.height) * 0.3,
          this.width / 2,
          this.height / 2,
          Math.max(this.width, this.height) * 0.65
        );
        grad.addColorStop(0, "rgba(239, 68, 68, 0)");
        grad.addColorStop(1, `rgba(239, 68, 68, ${pulse.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      // 11. 瞄准准星（玩家存活且非菜单状态）
      if (game.state === "playing" && game.player && game.player.alive && !game.isTouch) {
        this.drawCrosshair(ctx, game.input.mouseX, game.input.mouseY);
      }

      // 12. 渲染小地图
      this.drawMinimap(game);
    }

    drawAimGuide(ctx, player, isFiring) {
      const range = player.getEffectiveRange();
      const startDist = player.radius + 14;
      const sx = player.x + Math.cos(player.aimAngle) * startDist;
      const sy = player.y + Math.sin(player.aimAngle) * startDist;
      const ex = player.x + Math.cos(player.aimAngle) * (range + player.radius);
      const ey = player.y + Math.sin(player.aimAngle) * (range + player.radius);

      ctx.save();
      ctx.strokeStyle = isFiring ? "rgba(249, 115, 22, 0.72)" : "rgba(56, 189, 248, 0.65)";
      ctx.lineWidth = isFiring ? 3.5 : 2.5;
      ctx.setLineDash([10, 8]);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // 射程末端小圆点
      ctx.setLineDash([]);
      ctx.fillStyle = isFiring ? "rgba(249, 115, 22, 0.85)" : "rgba(56, 189, 248, 0.8)";
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawWalls(ctx, walls, camX, camY, viewHalfW, viewHalfH) {
      const halfW = viewHalfW + 240;
      const halfH = viewHalfH + 240;
      const depth = 12;

      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w.x + w.w < camX - halfW || w.x > camX + halfW || w.y + w.h < camY - halfH || w.y > camY + halfH) {
          continue;
        }
        // 投影
        ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
        drawRoundedRect(ctx, w.x + 6, w.y + depth + 4, w.w, w.h, 8);
        ctx.fill();

        // 侧面厚度
        ctx.fillStyle = "#64748b";
        drawRoundedRect(ctx, w.x, w.y + depth, w.w, w.h, 8);
        ctx.fill();

        // 顶面砖块
        ctx.fillStyle = "#94a3b8";
        drawRoundedRect(ctx, w.x, w.y, w.w, w.h, 8);
        ctx.fill();

        // 顶面高光内框
        ctx.fillStyle = "#cbd5e1";
        drawRoundedRect(ctx, w.x + 5, w.y + 5, w.w - 10, w.h - 10, 5);
        ctx.fill();

        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, w.x, w.y, w.w, w.h, 8);
        ctx.stroke();
      }
    }

    drawPickups(ctx, pickups, camX, camY, viewHalfW, viewHalfH, timeSec) {
      const halfW = viewHalfW + 60;
      const halfH = viewHalfH + 60;

      for (let i = 0; i < pickups.length; i++) {
        const p = pickups[i];
        if (!p.alive) continue;
        if (Math.abs(p.x - camX) > halfW || Math.abs(p.y - camY) > halfH) continue;

        const bob = Math.sin(timeSec * 4 + p.bobPhase) * 2.5;
        const y = p.y + bob;

        // 地面小阴影
        ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + p.radius + 3, p.radius * 0.75, p.radius * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();

        if (p.type === "heart") {
          // 红色回血心形
          ctx.save();
          ctx.translate(p.x, y);
          ctx.fillStyle = "#ef4444";
          ctx.strokeStyle = "#991b1b";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          const s = 9;
          ctx.moveTo(0, s * 0.85);
          ctx.bezierCurveTo(-s * 1.4, s * 0.1, -s * 1.1, -s * 1.05, 0, -s * 0.3);
          ctx.bezierCurveTo(s * 1.1, -s * 1.05, s * 1.4, s * 0.1, 0, s * 0.85);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          // 棱形经验水晶
          const r = p.radius;
          ctx.save();
          ctx.translate(p.x, y);
          ctx.fillStyle = p.type === "big_xp" ? "#a855f7" : "#0ea5e9";
          ctx.strokeStyle = p.type === "big_xp" ? "#581c87" : "#0369a1";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.15);
          ctx.lineTo(r * 0.9, 0);
          ctx.lineTo(0, r * 1.15);
          ctx.lineTo(-r * 0.9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 水晶内部反光
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.75);
          ctx.lineTo(r * 0.35, -r * 0.1);
          ctx.lineTo(0, r * 0.1);
          ctx.lineTo(-r * 0.35, -r * 0.1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    drawArcher(ctx, a, isLeader, timeSec) {
      const r = a.radius;
      const scale = r / G.CONFIG.PLAYER_RADIUS;
      const bob = Math.sin(a.walkPhase) * 2.2;

      // 环绕护盾刃
      const blades = a.getOrbitBladePositions();
      for (let i = 0; i < blades.length; i++) {
        const b = blades[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(timeSec * 9 + i);
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#0c4a6e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2;
          ctx.lineTo(Math.cos(ang) * 12, Math.sin(ang) * 12);
          ctx.lineTo(Math.cos(ang + Math.PI / 4) * 4.5, Math.sin(ang + Math.PI / 4) * 4.5);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 出生无敌保护圈（按剩余比例实时缩短；移动时变橙预警，静止时淡蓝）
      if (a.spawnInvuln > 0) {
        const invRatio = G.MathUtil.clamp(a.spawnInvuln / G.CONFIG.SPAWN_INVULN_DURATION, 0, 1);
        const moving = Math.hypot(a.vx, a.vy) > 10;
        ctx.save();
        ctx.strokeStyle = moving ? "rgba(250, 204, 21, 0.35)" : "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(a.x, a.y, r + 9, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = moving ? "rgba(250, 204, 21, 0.92)" : "rgba(56, 189, 248, 0.92)";
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(a.x, a.y, r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * invRatio);
        ctx.stroke();
        ctx.restore();
      }

      // 脚底阴影
      ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
      ctx.beginPath();
      ctx.ellipse(a.x, a.y + r * 0.9, r * 0.95, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      // 武器（弓 / 激光发射器 / 霰弹弩）随瞄准角旋转并随体型微调比例
      ctx.save();
      ctx.translate(a.x, a.y + bob * 0.5);
      ctx.rotate(a.aimAngle);
      const recoil = a.shootRecoil * 6;
      const bowX = r + 5 - recoil;
      const wScale = 0.85 + scale * 0.15;

      if (a.weaponType === "laser") {
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, bowX - 6, -6 * wScale, 18 * wScale, 12 * wScale, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(bowX + 8 * wScale, -3 * wScale, 5 * wScale, 6 * wScale);
      } else if (a.weaponType === "boomerang") {
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bowX - 2, -13 * wScale);
        ctx.quadraticCurveTo(bowX + 10 * wScale, 0, bowX - 2, 13 * wScale);
        ctx.stroke();
      } else {
        // 经典木弓/十字弩
        ctx.strokeStyle = a.weaponType === "crossbow" ? "#475569" : "#92400e";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(bowX - 6, 0, 14 * wScale, -Math.PI * 0.44, Math.PI * 0.44);
        ctx.stroke();

        // 弓弦
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bowX - 4, -13 * wScale);
        ctx.lineTo(bowX - 10 - recoil * 0.6, 0);
        ctx.lineTo(bowX - 4, 13 * wScale);
        ctx.stroke();

        // 搭在弦上的箭
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bowX - 9, 0);
        ctx.lineTo(bowX + 10 * wScale, 0);
        ctx.stroke();
      }
      ctx.restore();

      // 角色方块主体（等级越高体型越大）
      ctx.save();
      ctx.translate(a.x, a.y + bob);
      const size = r * 1.92;
      const cornerR = 10 * scale;
      const bodyColor = a.hitFlash > 0 ? "#ffffff" : a.hero.bodyColor;
      const trimColor = a.hitFlash > 0 ? "#fecaca" : a.hero.trimColor;

      // 底部深色立体边
      ctx.fillStyle = trimColor;
      drawRoundedRect(ctx, -size / 2, -size / 2 + 4 * scale, size, size, cornerR);
      ctx.fill();

      // 正面主色
      ctx.fillStyle = bodyColor;
      drawRoundedRect(ctx, -size / 2, -size / 2, size, size - 2, cornerR);
      ctx.fill();

      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.4;
      drawRoundedRect(ctx, -size / 2, -size / 2, size, size + 2, cornerR);
      ctx.stroke();

      // 顶部装饰帽檐/头带
      ctx.fillStyle = a.hitFlash > 0 ? "#ffffff" : a.hero.hatColor;
      drawRoundedRect(ctx, -size / 2 + 2, -size / 2 + 2, size - 4, 10 * scale, 6 * scale);
      ctx.fill();

      // 灵动双眼（看向瞄准方向，随体型缩放）
      const lookX = Math.cos(a.aimAngle) * 3.5 * scale;
      const lookY = Math.sin(a.aimAngle) * 2.5 * scale;
      const eyeOffsetX = 6 * scale;
      const eyeOffsetY = 2 * scale;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-eyeOffsetX + lookX * 0.5, eyeOffsetY + lookY * 0.5, 4.3 * scale, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + lookX * 0.5, eyeOffsetY + lookY * 0.5, 4.3 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-eyeOffsetX + lookX, eyeOffsetY + lookY, 2.2 * scale, 0, Math.PI * 2);
      ctx.arc(eyeOffsetX + lookX, eyeOffsetY + lookY, 2.2 * scale, 0, Math.PI * 2);
      ctx.fill();

      // 榜首黄金皇冠
      if (isLeader) {
        const cs = 0.85 + scale * 0.2;
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#854d0e";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-10 * cs, -size / 2 - 4);
        ctx.lineTo(-12 * cs, -size / 2 - 15 * cs);
        ctx.lineTo(-4 * cs, -size / 2 - 9 * cs);
        ctx.lineTo(0, -size / 2 - 18 * cs);
        ctx.lineTo(4 * cs, -size / 2 - 9 * cs);
        ctx.lineTo(12 * cs, -size / 2 - 15 * cs);
        ctx.lineTo(10 * cs, -size / 2 - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 名字 + 等级 + 血条
      const barW = Math.round(48 * (0.85 + scale * 0.18));
      const barH = 7;
      const barX = a.x - barW / 2;
      const barY = a.y + r + 10;

      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      drawRoundedRect(ctx, barX - 1, barY - 1, barW + 2, barH + 2, 4);
      ctx.fill();

      const hpRatio = G.MathUtil.clamp(a.hp / a.maxHp, 0, 1);
      ctx.fillStyle = a.isPlayer ? "#22c55e" : hpRatio > 0.35 ? "#ef4444" : "#f97316";
      if (hpRatio > 0) {
        drawRoundedRect(ctx, barX, barY, barW * hpRatio, barH, 3);
        ctx.fill();
      }

      ctx.font = "700 12px 'Microsoft YaHei', sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      const label = `${a.name} Lv.${a.level}`;
      ctx.strokeText(label, a.x, a.y - r - (isLeader ? 24 : 10));
      ctx.fillStyle = a.isPlayer ? "#fef08a" : "#ffffff";
      ctx.fillText(label, a.x, a.y - r - (isLeader ? 24 : 10));
    }

    drawProjectiles(ctx, projectiles, camX, camY, viewHalfW, viewHalfH) {
      const halfW = viewHalfW + 80;
      const halfH = viewHalfH + 80;

      for (let i = 0; i < projectiles.length; i++) {
        const p = projectiles[i];
        if (!p.alive) continue;
        if (Math.abs(p.x - camX) > halfW || Math.abs(p.y - camY) > halfH) continue;

        ctx.save();
        ctx.translate(p.x, p.y);

        if (p.weaponType === "boomerang") {
          ctx.rotate(p.spin);
          const s = 12 * Math.min(1.6, p.radius / 6);
          ctx.strokeStyle = p.isCrit ? "#facc15" : "#f59e0b";
          ctx.lineWidth = 5;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-s, -s * 0.7);
          ctx.quadraticCurveTo(s * 0.7, 0, -s, s * 0.7);
          ctx.stroke();
          ctx.strokeStyle = "#78350f";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.rotate(p.angle);
          const scale = p.radius / 5.5;

          // 尾迹
          ctx.strokeStyle = p.explosionRadius > 0
            ? "rgba(249, 115, 22, 0.45)"
            : p.homingStrength > 0
            ? "rgba(192, 132, 252, 0.5)"
            : "rgba(148, 163, 184, 0.38)";
          ctx.lineWidth = 3.2 * scale;
          ctx.beginPath();
          ctx.moveTo(-14 * scale, 0);
          ctx.lineTo(-28 * scale, 0);
          ctx.stroke();

          // 箭杆
          ctx.strokeStyle = p.wallPierce ? "#a78bfa" : "#334155";
          ctx.lineWidth = 3 * scale;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-12 * scale, 0);
          ctx.lineTo(10 * scale, 0);
          ctx.stroke();

          // 箭头
          ctx.fillStyle = p.isCrit
            ? "#facc15"
            : p.explosionRadius > 0
            ? "#f97316"
            : p.homingStrength > 0
            ? "#c084fc"
            : p.color || "#0ea5e9";
          ctx.beginPath();
          ctx.moveTo(15 * scale, 0);
          ctx.lineTo(6 * scale, -5 * scale);
          ctx.lineTo(6 * scale, 5 * scale);
          ctx.closePath();
          ctx.fill();

          // 箭羽
          ctx.strokeStyle = "#f8fafc";
          ctx.lineWidth = 2 * scale;
          ctx.beginPath();
          ctx.moveTo(-12 * scale, 0);
          ctx.lineTo(-16 * scale, -4 * scale);
          ctx.moveTo(-12 * scale, 0);
          ctx.lineTo(-16 * scale, 4 * scale);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawLasers(ctx, lasers) {
      for (let i = 0; i < lasers.length; i++) {
        const l = lasers[i];
        const alpha = G.MathUtil.clamp(l.life / l.maxLife, 0, 1);
        ctx.save();
        ctx.lineCap = "round";

        // 外发光
        ctx.strokeStyle = l.color;
        ctx.globalAlpha = alpha * 0.45;
        ctx.lineWidth = l.width * 2.4;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();

        // 激光核心白线
        ctx.strokeStyle = "#ffffff";
        ctx.globalAlpha = alpha;
        ctx.lineWidth = l.width * 0.85;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawParticles(ctx, particles) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const ratio = G.MathUtil.clamp(p.life / p.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = ratio;
        if (p.ring) {
          const rad = p.ringMax * (1 - ratio * 0.75);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4 * ratio;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * ratio, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawFloatingTexts(ctx, texts) {
      for (let i = 0; i < texts.length; i++) {
        const ft = texts[i];
        const alpha = G.MathUtil.clamp(ft.life / ft.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${ft.size}px 'Microsoft YaHei', sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }

    drawZone(ctx, zone, world, timeSec) {
      ctx.save();
      // 毒圈外半透明紫色区域（使用 evenodd 抠出安全区圆）
      ctx.fillStyle = "rgba(168, 85, 247, 0.28)";
      ctx.beginPath();
      ctx.rect(-1000, -1000, world + 2000, world + 2000);
      ctx.arc(zone.x, zone.y, Math.max(0, zone.radius), 0, Math.PI * 2, true);
      ctx.fill("evenodd");

      // 安全区边界脉冲线
      ctx.strokeStyle = "#d946ef";
      ctx.lineWidth = 5;
      ctx.setLineDash([16, 10]);
      ctx.lineDashOffset = -timeSec * 40;
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, Math.max(0, zone.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCrosshair(ctx, x, y) {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.moveTo(-14, 0);
      ctx.lineTo(-5, 0);
      ctx.moveTo(5, 0);
      ctx.lineTo(14, 0);
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -5);
      ctx.moveTo(0, 5);
      ctx.lineTo(0, 14);
      ctx.stroke();
      ctx.restore();
    }

    drawMinimap(game) {
      const mctx = this.mctx;
      const mw = this.minimapCanvas.width;
      const mh = this.minimapCanvas.height;
      const scale = mw / G.CONFIG.WORLD_SIZE;

      mctx.clearRect(0, 0, mw, mh);
      mctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      mctx.fillRect(0, 0, mw, mh);

      // 墙体
      mctx.fillStyle = "rgba(148, 163, 184, 0.45)";
      for (let i = 0; i < game.walls.length; i++) {
        const w = game.walls[i];
        mctx.fillRect(w.x * scale, w.y * scale, w.w * scale, w.h * scale);
      }

      // 毒圈
      if (game.mode === "royale" && game.zone) {
        mctx.strokeStyle = "#e879f9";
        mctx.lineWidth = 1.5;
        mctx.beginPath();
        mctx.arc(game.zone.x * scale, game.zone.y * scale, game.zone.radius * scale, 0, Math.PI * 2);
        mctx.stroke();
      }

      // 角色点位
      for (let i = 0; i < game.archers.length; i++) {
        const a = game.archers[i];
        if (!a.alive) continue;
        const mx = a.x * scale;
        const my = a.y * scale;
        if (a.isPlayer) {
          mctx.fillStyle = "#22c55e";
          mctx.beginPath();
          mctx.arc(mx, my, 4.2, 0, Math.PI * 2);
          mctx.fill();
          mctx.strokeStyle = "#ffffff";
          mctx.lineWidth = 1.2;
          mctx.stroke();
        } else if (a.id === game.leaderId) {
          mctx.fillStyle = "#facc15";
          mctx.beginPath();
          mctx.arc(mx, my, 3.6, 0, Math.PI * 2);
          mctx.fill();
        } else {
          mctx.fillStyle = "#ef4444";
          mctx.beginPath();
          mctx.arc(mx, my, 2.4, 0, Math.PI * 2);
          mctx.fill();
        }
      }
    }
  }

  G.Renderer = Renderer;
})(window.ArrowGame);
