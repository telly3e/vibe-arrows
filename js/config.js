// 游戏配置、角色英雄、技能库与常量
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  G.CONFIG = {
    WORLD_SIZE: 2600,
    GRID_SIZE: 65,
    BOT_COUNT_CLASSIC: 16,
    BOT_COUNT_BLITZ: 16,
    BOT_COUNT_ROYALE: 19,
    BLITZ_DURATION: 180, // 3分钟
    MAX_XP_ORBS: 150,
    MAX_HEARTS: 22,
    PLAYER_RADIUS: 20,
    MAX_SIZE_LEVEL: 15,          // 等级成长体型与减速达到上限的等级
    MAX_RADIUS_BONUS: 12,        // 满级体型半径增量（20 -> 32）
    MAX_LEVEL_SPEED_PENALTY: 0.24, // 满级体型带来的移速惩罚上限（-24%）
    SPAWN_INVULN_DURATION: 3.5,  // 复活站立不动时的无敌时间（秒）
    SPAWN_INVULN_MOVE_DRAIN: 3.8, // 移动时无敌时间加速消耗倍率
    STORAGE_KEY: "arrow_io_offline_save_v1",
  };

  // 可选英雄（不同外观 + 轻微初始天赋）
  G.HEROES = [
    {
      id: "robin",
      name: "游侠罗宾",
      icon: "🏹",
      perkText: "初始移速 +12%",
      bodyColor: "#22c55e",
      trimColor: "#15803d",
      hatColor: "#166534",
      applyStart(archer) {
        archer.baseMoveSpeed *= 1.12;
        archer.recalcLevelStats();
      },
    },
    {
      id: "knight",
      name: "皇家骑士",
      icon: "🛡️",
      perkText: "初始生命 +35",
      bodyColor: "#3b82f6",
      trimColor: "#1d4ed8",
      hatColor: "#cbd5e1",
      applyStart(archer) {
        archer.maxHp += 35;
        archer.hp += 35;
      },
    },
    {
      id: "ninja",
      name: "暗影忍者",
      icon: "🥷",
      perkText: "初始射速 +18%",
      bodyColor: "#334155",
      trimColor: "#0f172a",
      hatColor: "#ef4444",
      applyStart(archer) {
        archer.fireRate *= 1.18;
      },
    },
    {
      id: "mage",
      name: "秘法弓手",
      icon: "🔮",
      perkText: "自带 追踪箭 Lv.1",
      bodyColor: "#a855f7",
      trimColor: "#7e22ce",
      hatColor: "#facc15",
      applyStart(archer) {
        archer.addSkill("homing");
      },
    },
    {
      id: "bomber",
      name: "爆破工匠",
      icon: "💣",
      perkText: "自带 爆裂箭 Lv.1",
      bodyColor: "#f97316",
      trimColor: "#c2410c",
      hatColor: "#475569",
      applyStart(archer) {
        archer.addSkill("explosive");
      },
    },
    {
      id: "cyber",
      name: "霓虹机械",
      icon: "⚡",
      perkText: "自带 墙壁反弹 Lv.1",
      bodyColor: "#06b6d4",
      trimColor: "#0e7490",
      hatColor: "#38bdf8",
      applyStart(archer) {
        archer.addSkill("bounce");
      },
    },
  ];

  // 技能库（高度还原弓箭手大作战的构筑乐趣）
  G.SKILLS = [
    {
      id: "front_arrow",
      name: "前方箭 +1",
      icon: "⬆️",
      rarity: "rare",
      maxLevel: 3,
      desc: "正前方额外增加 1 支平行箭矢（多箭会缩短射程）",
      apply(a) {
        a.frontArrows += 1;
      },
    },
    {
      id: "diag_arrow",
      name: "斜向扇形箭",
      icon: "🔱",
      rarity: "rare",
      maxLevel: 3,
      desc: "左右斜前方各增 1 支扇形箭（多箭会缩短射程）",
      apply(a) {
        a.diagArrows += 1;
      },
    },
    {
      id: "rear_arrow",
      name: "后方箭",
      icon: "⬇️",
      rarity: "common",
      maxLevel: 2,
      desc: "同时向正后方射出箭矢（多箭会缩短射程）",
      apply(a) {
        a.rearArrows += 1;
      },
    },
    {
      id: "side_arrow",
      name: "两侧箭",
      icon: "↔️",
      rarity: "common",
      maxLevel: 2,
      desc: "同时向左右两侧射出箭矢（多箭会缩短射程）",
      apply(a) {
        a.sideArrows += 1;
      },
    },
    {
      id: "attack_speed",
      name: "连射强化",
      icon: "⚡",
      rarity: "common",
      maxLevel: 5,
      desc: "射击速度提升 +20%",
      apply(a) {
        a.fireRate *= 1.2;
      },
    },
    {
      id: "damage_up",
      name: "强力弓弦",
      icon: "💥",
      rarity: "common",
      maxLevel: 5,
      desc: "箭矢基础伤害提升 +24%",
      apply(a) {
        a.damage *= 1.24;
      },
    },
    {
      id: "move_speed",
      name: "疾风步",
      icon: "👟",
      rarity: "common",
      maxLevel: 4,
      desc: "基础移动速度 +14%，有效缓解高体型减速",
      apply(a) {
        a.baseMoveSpeed *= 1.14;
        a.recalcLevelStats();
      },
    },
    {
      id: "max_hp",
      name: "体魄强化",
      icon: "❤️",
      rarity: "common",
      maxLevel: 5,
      desc: "最大生命 +35 并立即回复 45 点生命",
      apply(a) {
        a.maxHp += 35;
        a.hp = Math.min(a.maxHp, a.hp + 45);
      },
    },
    {
      id: "range_up",
      name: "远距狙击",
      icon: "🎯",
      rarity: "common",
      maxLevel: 4,
      desc: "射程 +22%，箭矢飞行速度 +15%",
      apply(a) {
        a.arrowRange *= 1.22;
        a.arrowSpeed *= 1.15;
      },
    },
    {
      id: "giant_arrow",
      name: "巨型重箭",
      icon: "🪨",
      rarity: "common",
      maxLevel: 3,
      desc: "箭矢体积变大，伤害 +18%，击退增强",
      apply(a) {
        a.arrowSize *= 1.28;
        a.damage *= 1.18;
        a.knockback += 70;
      },
    },
    {
      id: "crit",
      name: "致命暴击",
      icon: "✨",
      rarity: "common",
      maxLevel: 4,
      desc: "暴击率 +16%，造成双倍伤害",
      apply(a) {
        a.critChance = Math.min(0.8, a.critChance + 0.16);
      },
    },
    {
      id: "vampire",
      name: "嗜血箭矢",
      icon: "🩸",
      rarity: "rare",
      maxLevel: 3,
      desc: "命中回复 3 HP，击杀回复 22 HP",
      apply(a) {
        a.lifeSteal += 3;
        a.killHeal += 22;
      },
    },
    {
      id: "wall_pierce",
      name: "穿墙幽灵箭",
      icon: "👻",
      rarity: "epic",
      maxLevel: 1,
      desc: "箭矢可直接穿透所有石墙与障碍物",
      apply(a) {
        a.wallPierce = true;
      },
    },
    {
      id: "enemy_pierce",
      name: "穿透射击",
      icon: "🗡️",
      rarity: "rare",
      maxLevel: 2,
      desc: "箭矢穿透敌人继续飞行（+2 穿透次数）",
      apply(a) {
        a.enemyPierce += 2;
      },
    },
    {
      id: "bounce",
      name: "墙壁反弹",
      icon: "🏀",
      rarity: "rare",
      maxLevel: 3,
      desc: "箭矢撞墙可反弹 +2 次，狭路封神",
      apply(a) {
        a.wallBounce += 2;
      },
    },
    {
      id: "homing",
      name: "追踪魔箭",
      icon: "🧲",
      rarity: "epic",
      maxLevel: 3,
      desc: "箭矢在飞行中自动拐弯追踪附近敌人",
      apply(a) {
        a.homingStrength += 3.2;
      },
    },
    {
      id: "orbit_blade",
      name: "环绕护盾刃",
      icon: "🌀",
      rarity: "rare",
      maxLevel: 4,
      desc: "增加 1 把环绕飞刃，伤害近身敌人并抵挡箭矢",
      apply(a) {
        a.orbitBlades += 1;
      },
    },
    {
      id: "magnet",
      name: "经验磁铁",
      icon: "💎",
      rarity: "common",
      maxLevel: 3,
      desc: "大幅扩大拾取经验宝石和红心的吸附范围",
      apply(a) {
        a.pickupRadius += 65;
      },
    },
    {
      id: "explosive",
      name: "爆裂火箭",
      icon: "🔥",
      rarity: "epic",
      maxLevel: 3,
      desc: "命中时触发范围爆炸，造成溅射伤害",
      apply(a) {
        a.explosionRadius = a.explosionRadius === 0 ? 78 : a.explosionRadius + 24;
      },
    },
    {
      id: "weapon_laser",
      name: "武器变异·激光束",
      icon: "⚡",
      rarity: "epic",
      maxLevel: 1,
      desc: "将弓箭变异为瞬间穿透敌人的高能激光！",
      canPick(a) {
        return a.weaponType === "arrow" && a.level >= 2;
      },
      apply(a) {
        a.weaponType = "laser";
        a.damage *= 1.15;
      },
    },
    {
      id: "weapon_boomerang",
      name: "武器变异·回旋镖",
      icon: "🪃",
      rarity: "epic",
      maxLevel: 1,
      desc: "将弓箭变异为穿透往返的回旋镖，可造成两次伤害！",
      canPick(a) {
        return a.weaponType === "arrow" && a.level >= 2;
      },
      apply(a) {
        a.weaponType = "boomerang";
        a.enemyPierce = Math.max(a.enemyPierce, 6);
      },
    },
    {
      id: "weapon_crossbow",
      name: "武器变异·连发霰弹弩",
      icon: "🔫",
      rarity: "epic",
      maxLevel: 1,
      desc: "每次额外散射 2 支高速短距弩箭，近战爆发极高！",
      canPick(a) {
        return a.weaponType === "arrow" && a.level >= 2;
      },
      apply(a) {
        a.weaponType = "crossbow";
        a.fireRate *= 1.15;
      },
    },
  ];

  G.SKILL_MAP = {};
  G.SKILLS.forEach((s) => {
    G.SKILL_MAP[s.id] = s;
  });

  G.BOT_NAMES = [
    "后羿射日", "精灵射手", "暗夜猎手", "百步穿杨", "孤狼游侠",
    "寒冰箭雨", "烈焰狙神", "疾风剑豪", "星辰弓影", "黄金骑士",
    "幽灵刺客", "暴走萝莉", "机械战警", "秘术大师", "丛林之王",
    "落日余晖", "追风少年", "冷血杀手", "破晓之光", "银翼猎鹰",
    "幻影射手", "霸王硬上弓", "一箭双雕", "精准制导", "箭无虚发",
    "狂暴战士", "铁甲小宝", "闪电侠", "雷霆万钧", "雪地伏击"
  ];

  // 生成对称又有趣的竞技场障碍物布局
  G.generateObstacles = function (worldSize) {
    const walls = [];
    const pad = 260;
    const center = worldSize / 2;

    // 中心区域 4 个 L 形/方柱掩体（留出中心交火通道）
    const cOff = 230;
    walls.push({ x: center - cOff - 80, y: center - cOff - 28, w: 120, h: 48 });
    walls.push({ x: center + cOff - 40, y: center - cOff - 28, w: 120, h: 48 });
    walls.push({ x: center - cOff - 80, y: center + cOff - 20, w: 120, h: 48 });
    walls.push({ x: center + cOff - 40, y: center + cOff - 20, w: 120, h: 48 });

    // 四个象限的对称墙壁群
    const quadrants = [
      { sx: 1, sy: 1 },
      { sx: -1, sy: 1 },
      { sx: 1, sy: -1 },
      { sx: -1, sy: -1 },
    ];

    quadrants.forEach(({ sx, sy }) => {
      // 中环立柱
      walls.push({
        x: center + sx * 520 - 38,
        y: center + sy * 170 - 90,
        w: 76,
        h: 180,
      });
      // 横向掩体
      walls.push({
        x: center + sx * 260 - 95,
        y: center + sy * 620 - 34,
        w: 190,
        h: 68,
      });
      // 外环双柱
      walls.push({
        x: center + sx * 820 - 52,
        y: center + sy * 540 - 52,
        w: 104,
        h: 104,
      });
      walls.push({
        x: center + sx * 760 - 95,
        y: center + sy * 920 - 34,
        w: 190,
        h: 68,
      });
      walls.push({
        x: center + sx * 1020 - 36,
        y: center + sy * 220 - 85,
        w: 72,
        h: 170,
      });
    });

    // 确保都在边界内
    return walls.filter(
      (r) => r.x > pad * 0.4 && r.y > pad * 0.4 && r.x + r.w < worldSize - pad * 0.4 && r.y + r.h < worldSize - pad * 0.4
    );
  };
})(window.ArrowGame);
