// 智能 AI 机器人行为控制（拾取经验、走位拉扯、预判射击、躲墙、大逃杀进圈、自动加点）
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  const { dist, distSq, segmentRectIntersect } = G.MathUtil;

  class AIController {
    constructor() {
      this.memory = new Map();
    }

    getState(bot) {
      let st = this.memory.get(bot.id);
      if (!st) {
        st = {
          strafeDir: Math.random() < 0.5 ? -1 : 1,
          strafeTimer: 0.8 + Math.random() * 1.4,
          wanderAngle: Math.random() * Math.PI * 2,
          wanderTimer: 1 + Math.random() * 2,
          aggression: 0.45 + Math.random() * 0.45,
          aimJitter: (Math.random() - 0.5) * 0.14,
          jitterTimer: 0.4,
        };
        this.memory.set(bot.id, st);
      }
      return st;
    }

    cleanup(botId) {
      this.memory.delete(botId);
    }

    hasLineOfSight(x1, y1, x2, y2, walls) {
      for (let i = 0; i < walls.length; i++) {
        if (segmentRectIntersect(x1, y1, x2, y2, walls[i]) !== null) {
          return false;
        }
      }
      return true;
    }

    updateBot(bot, game, dt) {
      if (!bot.alive) return;
      const st = this.getState(bot);

      // AI 升级自动挑一个强力技能
      while (bot.pendingSkillPicks > 0) {
        bot.pendingSkillPicks -= 1;
        const choices = bot.rollSkillChoices(3);
        if (choices.length > 0) {
          // 优先选稀有度高的
          choices.sort((a, b) => {
            const rank = { epic: 3, rare: 2, common: 1 };
            return (rank[b.rarity] || 1) - (rank[a.rarity] || 1);
          });
          bot.addSkill(choices[0].id);
        }
      }

      st.strafeTimer -= dt;
      if (st.strafeTimer <= 0) {
        st.strafeDir *= -1;
        st.strafeTimer = 0.7 + Math.random() * 1.5;
      }

      st.wanderTimer -= dt;
      if (st.wanderTimer <= 0) {
        st.wanderAngle += (Math.random() - 0.5) * 2.2;
        st.wanderTimer = 1.2 + Math.random() * 2.0;
      }

      st.jitterTimer -= dt;
      if (st.jitterTimer <= 0) {
        st.aimJitter = (Math.random() - 0.5) * 0.15;
        st.jitterTimer = 0.35 + Math.random() * 0.3;
      }

      const world = G.CONFIG.WORLD_SIZE;
      const lowHp = bot.hp / bot.maxHp < 0.36;

      // 1. 寻找最近敌人
      let nearestEnemy = null;
      let nearestEnemyDist = Infinity;
      const detectRange = 540;
      for (let i = 0; i < game.archers.length; i++) {
        const other = game.archers[i];
        if (!other.alive || other.id === bot.id) continue;
        const d = dist(bot.x, bot.y, other.x, other.y);
        if (d < nearestEnemyDist && d < detectRange) {
          nearestEnemyDist = d;
          nearestEnemy = other;
        }
      }

      // 2. 寻找最近补给（低血量优先找红心，否则找高价值经验球）
      let bestPickup = null;
      let bestPickupScore = -Infinity;
      for (let i = 0; i < game.pickups.length; i++) {
        const p = game.pickups[i];
        if (!p.alive) continue;
        const d = dist(bot.x, bot.y, p.x, p.y);
        if (d > 420) continue;
        let weight = p.type === "heart" ? (lowHp ? 520 : 120) : p.type === "big_xp" ? 190 : 85;
        const sc = weight - d * 0.55;
        if (sc > bestPickupScore) {
          bestPickupScore = sc;
          bestPickup = p;
        }
      }

      let moveX = 0;
      let moveY = 0;
      let wantShoot = false;

      // 3. 大逃杀模式：如果快出安全区或已在毒圈外，强力向安全区中心移动
      if (game.mode === "royale" && game.zone) {
        const distCenter = dist(bot.x, bot.y, game.zone.x, game.zone.y);
        if (distCenter > game.zone.radius - 130) {
          const ang = Math.atan2(game.zone.y - bot.y, game.zone.x - bot.x);
          moveX += Math.cos(ang) * 2.4;
          moveY += Math.sin(ang) * 2.4;
        }
      }

      // 4. 战斗 vs 搜刮决策
      if (nearestEnemy) {
        const dx = nearestEnemy.x - bot.x;
        const dy = nearestEnemy.y - bot.y;
        const d = Math.max(1, nearestEnemyDist);
        const angleToEnemy = Math.atan2(dy, dx);

        // 简易弹道预判
        const leadTime = Math.min(0.45, d / Math.max(300, bot.arrowSpeed));
        const predX = nearestEnemy.x + nearestEnemy.vx * leadTime * 0.6;
        const predY = nearestEnemy.y + nearestEnemy.vy * leadTime * 0.6;
        bot.aimAngle = Math.atan2(predY - bot.y, predX - bot.x) + st.aimJitter;

        const canSee =
          bot.wallPierce || this.hasLineOfSight(bot.x, bot.y, nearestEnemy.x, nearestEnemy.y, game.walls);

        const effectiveRange = bot.getEffectiveRange();
        if (canSee && d < Math.min(effectiveRange + 45, 520)) {
          wantShoot = true;
        }

        const preferredDist = lowHp ? 380 : Math.min(effectiveRange * 0.78, 210 + (1 - st.aggression) * 110);
        if (lowHp) {
          // 残血撤退 + 顺路捡红心
          moveX -= Math.cos(angleToEnemy) * 1.1;
          moveY -= Math.sin(angleToEnemy) * 1.1;
          if (bestPickup && bestPickup.type === "heart") {
            const ha = Math.atan2(bestPickup.y - bot.y, bestPickup.x - bot.x);
            moveX += Math.cos(ha) * 1.3;
            moveY += Math.sin(ha) * 1.3;
          }
        } else {
          // 拉扯走位（环绕 + 距离控制）
          if (d > preferredDist + 45) {
            moveX += Math.cos(angleToEnemy) * 0.85;
            moveY += Math.sin(angleToEnemy) * 0.85;
          } else if (d < preferredDist - 45) {
            moveX -= Math.cos(angleToEnemy) * 0.75;
            moveY -= Math.sin(angleToEnemy) * 0.75;
          }
          const perp = angleToEnemy + (Math.PI / 2) * st.strafeDir;
          moveX += Math.cos(perp) * 0.9;
          moveY += Math.sin(perp) * 0.9;
        }
      } else if (bestPickup) {
        const pa = Math.atan2(bestPickup.y - bot.y, bestPickup.x - bot.x);
        moveX += Math.cos(pa);
        moveY += Math.sin(pa);
        bot.aimAngle = pa;
      } else {
        moveX += Math.cos(st.wanderAngle);
        moveY += Math.sin(st.wanderAngle);
        bot.aimAngle = st.wanderAngle;
      }

      // 5. 躲避近距离来袭敌方箭矢
      for (let i = 0; i < game.projectiles.length; i++) {
        const pr = game.projectiles[i];
        if (!pr.alive || pr.ownerId === bot.id) continue;
        const dSq = distSq(bot.x, bot.y, pr.x, pr.y);
        if (dSq < 130 * 130) {
          // 检查是否正朝向自己飞来
          const toBotX = bot.x - pr.x;
          const toBotY = bot.y - pr.y;
          const dot = toBotX * pr.vx + toBotY * pr.vy;
          if (dot > 0) {
            const perpAng = Math.atan2(pr.vy, pr.vx) + (Math.PI / 2) * st.strafeDir;
            moveX += Math.cos(perpAng) * 1.5;
            moveY += Math.sin(perpAng) * 1.5;
            break;
          }
        }
      }

      // 6. 避开世界边界与障碍物墙体
      const edgePad = 140;
      if (bot.x < edgePad) moveX += 1.6;
      if (bot.x > world - edgePad) moveX -= 1.6;
      if (bot.y < edgePad) moveY += 1.6;
      if (bot.y > world - edgePad) moveY -= 1.6;

      for (let i = 0; i < game.walls.length; i++) {
        const w = game.walls[i];
        const cx = G.MathUtil.clamp(bot.x, w.x, w.x + w.w);
        const cy = G.MathUtil.clamp(bot.y, w.y, w.y + w.h);
        const dx = bot.x - cx;
        const dy = bot.y - cy;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < bot.radius + 36) {
          const push = (bot.radius + 36 - d) / 36;
          moveX += (dx / d) * push * 1.8;
          moveY += (dy / d) * push * 1.8;
        }
      }

      // 归一化并设置速度
      const len = Math.hypot(moveX, moveY);
      if (len > 0.01) {
        bot.vx = (moveX / len) * bot.moveSpeed;
        bot.vy = (moveY / len) * bot.moveSpeed;
      } else {
        bot.vx = 0;
        bot.vy = 0;
      }

      if (wantShoot) {
        game.tryFireArcher(bot);
      }
    }
  }

  G.AIController = AIController;
})(window.ArrowGame);
