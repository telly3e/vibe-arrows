// 游戏实体、碰撞工具、弹幕与技能结算
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  let nextEntityId = 1;
  G.genId = () => nextEntityId++;

  G.MathUtil = {
    clamp(v, min, max) {
      return v < min ? min : v > max ? max : v;
    },
    dist(ax, ay, bx, by) {
      return Math.hypot(bx - ax, by - ay);
    },
    distSq(ax, ay, bx, by) {
      const dx = bx - ax;
      const dy = by - ay;
      return dx * dx + dy * dy;
    },
    angleDiff(a, b) {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    },
    circleRectCollide(cx, cy, cr, rect) {
      const closestX = G.MathUtil.clamp(cx, rect.x, rect.x + rect.w);
      const closestY = G.MathUtil.clamp(cy, rect.y, rect.y + rect.h);
      const dx = cx - closestX;
      const dy = cy - closestY;
      return dx * dx + dy * dy < cr * cr;
    },
    resolveCircleRect(entity, rect) {
      const closestX = G.MathUtil.clamp(entity.x, rect.x, rect.x + rect.w);
      const closestY = G.MathUtil.clamp(entity.y, rect.y, rect.y + rect.h);
      const dx = entity.x - closestX;
      const dy = entity.y - closestY;
      const dSq = dx * dx + dy * dy;
      const r = entity.radius;
      if (dSq >= r * r) return false;

      if (dSq === 0) {
        // 圆心正好落在矩形内部，推向最近边缘
        const left = entity.x - rect.x;
        const right = rect.x + rect.w - entity.x;
        const top = entity.y - rect.y;
        const bottom = rect.y + rect.h - entity.y;
        const m = Math.min(left, right, top, bottom);
        if (m === left) entity.x = rect.x - r;
        else if (m === right) entity.x = rect.x + rect.w + r;
        else if (m === top) entity.y = rect.y - r;
        else entity.y = rect.y + rect.h + r;
        return true;
      }

      const d = Math.sqrt(dSq);
      const overlap = r - d;
      entity.x += (dx / d) * overlap;
      entity.y += (dy / d) * overlap;
      return true;
    },
    // 射线与矩形相交（用于激光 & AI 视线检查）
    segmentRectIntersect(x1, y1, x2, y2, rect) {
      let t0 = 0;
      let t1 = 1;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const p = [-dx, dx, -dy, dy];
      const q = [x1 - rect.x, rect.x + rect.w - x1, y1 - rect.y, rect.y + rect.h - y1];
      for (let i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-8) {
          if (q[i] < 0) return null;
        } else {
          const t = q[i] / p[i];
          if (p[i] < 0) {
            if (t > t1) return null;
            if (t > t0) t0 = t;
          } else {
            if (t < t0) return null;
            if (t < t1) t1 = t;
          }
        }
      }
      return t0;
    },
    pointToSegmentDist(px, py, x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq === 0) return Math.hypot(px - x1, py - y1);
      const t = G.MathUtil.clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    },
  };

  class Archer {
    constructor({ name, isPlayer = false, hero, x, y }) {
      this.id = G.genId();
      this.name = name;
      this.isPlayer = isPlayer;
      this.hero = hero || G.HEROES[0];
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.knockVx = 0;
      this.knockVy = 0;
      this.radius = G.CONFIG.PLAYER_RADIUS;
      this.aimAngle = 0;

      // 核心属性
      this.maxHp = 110;
      this.hp = this.maxHp;
      this.baseMoveSpeed = 175;
      this.moveSpeed = this.baseMoveSpeed;
      this.fireRate = 1.55; // 每秒射击次数
      this.fireCooldown = 0;
      this.damage = 22;
      this.arrowSpeed = 600;
      this.arrowRange = 460;
      this.arrowSize = 1;
      this.knockback = 120;
      this.critChance = 0.08;
      this.lifeSteal = 0;
      this.killHeal = 12;
      this.pickupRadius = 64;

      // 多重与特效技能属性
      this.frontArrows = 1;
      this.diagArrows = 0;
      this.rearArrows = 0;
      this.sideArrows = 0;
      this.wallPierce = false;
      this.enemyPierce = 0;
      this.wallBounce = 0;
      this.homingStrength = 0;
      this.orbitBlades = 0;
      this.orbitAngle = Math.random() * Math.PI * 2;
      this.explosionRadius = 0;
      this.weaponType = "arrow"; // arrow | laser | boomerang | crossbow

      // 成长与积分
      this.level = 1;
      this.xp = 0;
      this.xpToNext = 85;
      this.pendingSkillPicks = 0;
      this.score = 0;
      this.kills = 0;
      this.skills = {}; // skillId -> count

      // 状态
      this.alive = true;
      this.hitFlash = 0;
      this.spawnInvuln = G.CONFIG.SPAWN_INVULN_DURATION;
      this.shootRecoil = 0;
      this.walkPhase = 0;
      this.bladeHitCooldowns = new Map();

      // 应用英雄初始天赋并计算等级体型/移速
      if (this.hero && this.hero.applyStart) {
        this.hero.applyStart(this);
      }
      this.recalcLevelStats();
    }

    getSkillLevel(id) {
      return this.skills[id] || 0;
    }

    addSkill(skillId) {
      const def = G.SKILL_MAP[skillId];
      if (!def) return false;
      this.skills[skillId] = (this.skills[skillId] || 0) + 1;
      def.apply(this);
      return true;
    }

    getAvailableSkills() {
      return G.SKILLS.filter((s) => {
        const lv = this.getSkillLevel(s.id);
        if (lv >= s.maxLevel) return false;
        if (s.canPick && !s.canPick(this)) return false;
        return true;
      });
    }

    rollSkillChoices(count = 3) {
      const pool = this.getAvailableSkills();
      if (pool.length === 0) return [];
      const weighted = pool.map((s) => ({
        skill: s,
        weight: s.rarity === "epic" ? 0.55 : s.rarity === "rare" ? 0.85 : 1.15,
      }));
      const picked = [];
      for (let i = 0; i < count && weighted.length > 0; i++) {
        const total = weighted.reduce((acc, item) => acc + item.weight, 0);
        let r = Math.random() * total;
        let idx = 0;
        for (let j = 0; j < weighted.length; j++) {
          r -= weighted[j].weight;
          if (r <= 0) {
            idx = j;
            break;
          }
        }
        picked.push(weighted[idx].skill);
        weighted.splice(idx, 1);
      }
      return picked;
    }

    recalcLevelStats() {
      const cfg = G.CONFIG;
      const progress = G.MathUtil.clamp((this.level - 1) / (cfg.MAX_SIZE_LEVEL - 1), 0, 1);
      this.radius = cfg.PLAYER_RADIUS + cfg.MAX_RADIUS_BONUS * progress;
      this.moveSpeed = this.baseMoveSpeed * (1 - cfg.MAX_LEVEL_SPEED_PENALTY * progress);
    }

    gainXp(amount) {
      this.xp += amount;
      this.score += Math.round(amount);
      let leveled = 0;
      while (this.xp >= this.xpToNext) {
        this.xp -= this.xpToNext;
        this.level += 1;
        this.xpToNext = Math.round(85 * Math.pow(1.26, this.level - 1));
        this.maxHp += 6;
        this.hp = Math.min(this.maxHp, this.hp + 18);
        this.pendingSkillPicks += 1;
        leveled += 1;
      }
      if (leveled > 0) {
        this.recalcLevelStats();
      }
      return leveled;
    }

    getTotalShotCount() {
      return (
        this.frontArrows +
        (this.weaponType === "crossbow" ? 2 : 0) +
        this.diagArrows * 2 +
        this.rearArrows +
        this.sideArrows * 2
      );
    }

    // 射出箭矢越多，单支射程越短（有下限，保持多箭构筑的平衡性）
    getMultishotRangeFactor(shotCount = this.getTotalShotCount()) {
      if (shotCount <= 1) return 1;
      return Math.max(0.45, 1 / (1 + (shotCount - 1) * 0.14));
    }

    getEffectiveRange() {
      return this.arrowRange * this.getMultishotRangeFactor();
    }

    getOrbitBladePositions() {
      const list = [];
      if (this.orbitBlades <= 0) return list;
      const orbitDist = this.radius + 30;
      for (let i = 0; i < this.orbitBlades; i++) {
        const ang = this.orbitAngle + (i * Math.PI * 2) / this.orbitBlades;
        list.push({
          x: this.x + Math.cos(ang) * orbitDist,
          y: this.y + Math.sin(ang) * orbitDist,
          angle: ang,
          radius: 11,
        });
      }
      return list;
    }

    // 计算本次射击生成的所有弹道角度和偏移
    buildShotDescriptors() {
      const shots = [];
      const base = this.aimAngle;

      // 正前方平行箭
      const frontCount = this.frontArrows;
      const spacing = 11;
      const perpX = -Math.sin(base);
      const perpY = Math.cos(base);
      for (let i = 0; i < frontCount; i++) {
        const offset = (i - (frontCount - 1) / 2) * spacing;
        shots.push({
          angle: base,
          ox: perpX * offset,
          oy: perpY * offset,
          dmgMult: frontCount > 1 ? 0.88 : 1,
        });
      }

      // 霰弹弩额外自带2发窄散射
      if (this.weaponType === "crossbow") {
        shots.push({ angle: base - 0.14, ox: 0, oy: 0, dmgMult: 0.72, speedMult: 1.18, rangeMult: 0.72 });
        shots.push({ angle: base + 0.14, ox: 0, oy: 0, dmgMult: 0.72, speedMult: 1.18, rangeMult: 0.72 });
      }

      // 斜向扇形箭
      for (let k = 1; k <= this.diagArrows; k++) {
        const spread = 0.24 * k;
        shots.push({ angle: base - spread, ox: 0, oy: 0, dmgMult: 0.85 });
        shots.push({ angle: base + spread, ox: 0, oy: 0, dmgMult: 0.85 });
      }

      // 后方箭
      for (let k = 0; k < this.rearArrows; k++) {
        const off = (k - (this.rearArrows - 1) / 2) * 10;
        shots.push({ angle: base + Math.PI, ox: perpX * off, oy: perpY * off, dmgMult: 0.85 });
      }

      // 两侧箭
      for (let k = 0; k < this.sideArrows; k++) {
        const spread = (k - (this.sideArrows - 1) / 2) * 0.14;
        shots.push({ angle: base + Math.PI / 2 + spread, ox: 0, oy: 0, dmgMult: 0.82 });
        shots.push({ angle: base - Math.PI / 2 + spread, ox: 0, oy: 0, dmgMult: 0.82 });
      }

      // 射出的箭矢越多，射程越短
      const rangeFactor = this.getMultishotRangeFactor(shots.length);
      for (let i = 0; i < shots.length; i++) {
        shots[i].rangeMult = (shots[i].rangeMult || 1) * rangeFactor;
      }

      return shots;
    }
  }

  class Projectile {
    constructor({
      owner,
      x,
      y,
      angle,
      speed,
      range,
      damage,
      radius,
      isCrit,
      weaponType,
      wallPierce,
      enemyPierce,
      wallBounce,
      homingStrength,
      explosionRadius,
      knockback,
      color,
    }) {
      this.id = G.genId();
      this.owner = owner;
      this.ownerId = owner.id;
      this.x = x;
      this.y = y;
      this.angle = angle;
      this.speed = speed;
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
      this.range = range;
      this.traveled = 0;
      this.damage = damage;
      this.radius = radius;
      this.isCrit = isCrit;
      this.weaponType = weaponType;
      this.wallPierce = wallPierce;
      this.pierceLeft = enemyPierce;
      this.bounceLeft = wallBounce;
      this.homingStrength = homingStrength;
      this.explosionRadius = explosionRadius;
      this.knockback = knockback;
      this.color = color;
      this.alive = true;
      this.hitIds = new Set();

      // 回旋镖专属状态
      this.returning = false;
      this.spin = 0;
      this.age = 0;
    }
  }

  class LaserBeam {
    constructor({ x1, y1, x2, y2, color, width = 6 }) {
      this.x1 = x1;
      this.y1 = y1;
      this.x2 = x2;
      this.y2 = y2;
      this.color = color;
      this.width = width;
      this.life = 0.18;
      this.maxLife = 0.18;
    }
  }

  class Pickup {
    constructor({ type, x, y, value = 20 }) {
      this.id = G.genId();
      this.type = type; // "xp" | "big_xp" | "heart"
      this.x = x;
      this.y = y;
      this.value = value;
      this.radius = type === "big_xp" ? 10 : type === "heart" ? 11 : 7;
      this.bobPhase = Math.random() * Math.PI * 2;
      this.alive = true;
    }
  }

  class Particle {
    constructor({ x, y, vx, vy, color, size, life, ring = false, ringMax = 60 }) {
      this.x = x;
      this.y = y;
      this.vx = vx;
      this.vy = vy;
      this.color = color;
      this.size = size;
      this.life = life;
      this.maxLife = life;
      this.ring = ring;
      this.ringMax = ringMax;
    }
  }

  class FloatingText {
    constructor({ x, y, text, color = "#ffffff", size = 14, life = 0.75 }) {
      this.x = x;
      this.y = y;
      this.text = text;
      this.color = color;
      this.size = size;
      this.life = life;
      this.maxLife = life;
      this.vy = -42;
    }
  }

  G.Archer = Archer;
  G.Projectile = Projectile;
  G.LaserBeam = LaserBeam;
  G.Pickup = Pickup;
  G.Particle = Particle;
  G.FloatingText = FloatingText;
})(window.ArrowGame);
