/**
 * Voice Fantasy Classic Auto-Battle Engine
 * Handles all 4 classic 2010 modes:
 *  - solo       (Fight Together: 1 vs 1)
 *  - tag        (Fight Together: 2 vs 2)
 *  - demon_king (Vs. Com: 3 Monster Waves + 2-Form Demon King Boss)
 *  - premium    (Vs. Com: Endless Score Attack)
 */

import { drawBattleBackground, drawPixelSprite } from '../graphics/pixelSprites.js';
import { playVoiceCry } from '../audio/voiceAnalyzer.js';
import { chiptune } from '../audio/chiptune.js';
import { createEnemyUnit } from './fighterGenerator.js';

const CANVAS_W = 320;
const CANVAS_H = 185;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AutoBattleEngine {
  constructor({
    canvas,
    mode, // 'solo' | 'tag' | 'demon_king' | 'premium'
    leftTeam,
    rightTeam,
    onHudUpdate,
    onSkillBanner,
    onTicker,
    onBattleEnd,
  }) {
    this.canvas = canvas;
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.mode = mode;
    this.onHudUpdate = onHudUpdate || (() => {});
    this.onSkillBanner = onSkillBanner || (() => {});
    this.onTicker = onTicker || (() => {});
    this.onBattleEnd = onBattleEnd || (() => {});

    this.running = false;
    this.destroyed = false;
    this.rafId = null;
    this.lastFrameTime = 0;
    this.elapsed = 0;

    this.wave = 1;
    this.maxWaves = mode === 'demon_king' ? 4 : null;
    this.score = 0;
    this.totalDamageDealt = 0;
    this.totalCrits = 0;
    this.bossTransformed = false;

    this.actionLock = false;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.screenFlash = null; // { color, alpha }

    this.particles = [];
    this.projectiles = [];
    this.floatTexts = [];
    this.voiceRings = [];

    this.bgTheme = this.pickBackgroundTheme();

    // Build combatant wrappers
    this.leftUnits = leftTeam.map((f, idx) => this.wrapUnit(f, 'left', idx, leftTeam.length));
    this.rightUnits = rightTeam.map((f, idx) => this.wrapUnit(f, 'right', idx, rightTeam.length));

    // In Vs Com modes, initialize Wave 1 enemies on the left
    if (this.mode === 'demon_king' || this.mode === 'premium') {
      this.spawnComWave(1);
    }
  }

  pickBackgroundTheme() {
    if (this.mode === 'solo') return 'plains';
    if (this.mode === 'tag') return 'arena';
    if (this.mode === 'premium') return 'spire';
    if (this.mode === 'demon_king') {
      if (this.wave >= 3) return 'castle';
      if (this.wave === 2) return 'arena';
      return 'plains';
    }
    return 'plains';
  }

  wrapUnit(fighter, side, index, teamSize) {
    const isBoss = !!fighter.isBoss;
    const baseX = side === 'left'
      ? (isBoss ? 72 : (teamSize === 1 ? 76 : (index === 0 ? 64 : 96)))
      : (teamSize === 1 ? 244 : (index === 0 ? 252 : 222));
    const baseY = teamSize === 1
      ? (isBoss ? 148 : 144)
      : (index === 0 ? 128 : 162);

    return {
      fighter,
      id: fighter.id,
      name: fighter.name,
      side, // 'left' | 'right'
      hp: fighter.stats.maxHp,
      maxHp: fighter.stats.maxHp,
      atb: 25 + Math.random() * 35,
      spirit: 25 + Math.random() * 20, // fills toward 100 for special skills
      homeX: baseX,
      homeY: baseY,
      x: baseX,
      y: baseY,
      pose: 'idle',
      flash: null,
      flashTimer: 0,
      atkBuff: 0,
      shielded: false,
      alive: true,
      scale: isBoss ? 3 : 2.75,
      // Sprite templates for players face LEFT by default; enemies face RIGHT by default
      flipX: fighter.isEnemy ? (side === 'right') : (side === 'left'),
    };
  }

  spawnComWave(waveNum) {
    this.wave = waveNum;
    this.bgTheme = this.pickBackgroundTheme();

    const heroCount = this.rightUnits.length;
    const scaleForParty = heroCount === 1 ? 0.8 : 1.05;

    let enemies = [];
    if (this.mode === 'demon_king') {
      if (waveNum === 1) {
        enemies = [
          createEnemyUnit('slime', 0.85 * scaleForParty),
          createEnemyUnit('goblin', 0.85 * scaleForParty),
        ];
      } else if (waveNum === 2) {
        enemies = [
          createEnemyUnit('skeleton', 0.95 * scaleForParty),
          createEnemyUnit('imp', 0.95 * scaleForParty),
        ];
      } else if (waveNum === 3) {
        enemies = [
          createEnemyUnit('golem', 1.0 * scaleForParty),
          createEnemyUnit('wyvern', 0.96 * scaleForParty),
        ];
      } else {
        // Wave 4: Multi-Form Demon King!
        this.bossTransformed = false;
        enemies = [createEnemyUnit('demon_king_1', 1.02 * scaleForParty)];
        chiptune.playBgm('boss');
      }
    } else if (this.mode === 'premium') {
      const pool = ['slime', 'goblin', 'skeleton', 'imp', 'golem', 'wyvern'];
      const diffScale = (0.78 + (waveNum - 1) * 0.14) * scaleForParty;
      if (waveNum % 5 === 0) {
        // Every 5th wave features a mini Demon King boss!
        enemies = [createEnemyUnit('demon_king_1', diffScale * 0.82, `DEMON LORD W${waveNum}`)];
        enemies[0].hasPhase2 = false;
      } else {
        const maxTier = Math.min(pool.length, 2 + Math.floor(waveNum / 2));
        const pick1 = pool[Math.floor(Math.random() * maxTier)];
        const pick2 = pool[Math.floor(Math.random() * maxTier)];
        enemies = [
          createEnemyUnit(pick1, diffScale),
          createEnemyUnit(pick2, diffScale),
        ];
      }
    }

    this.leftUnits = enemies.map((e, idx) => this.wrapUnit(e, 'left', idx, enemies.length));
    this.emitHud();
  }

  start() {
    this.running = true;
    this.lastFrameTime = performance.now();
    chiptune.setTempOverdrive(false);
    chiptune.playBgm(this.mode === 'demon_king' && this.wave === 4 ? 'boss' : 'battle');
    this.emitHud();

    // Opening battle cries!
    this.announceOpening();

    const loop = (now) => {
      if (this.destroyed) return;
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  async announceOpening() {
    this.actionLock = true;
    if (this.mode === 'solo') {
      this.onTicker('SOLO MATCH — FIGHT!');
    } else if (this.mode === 'tag') {
      this.onTicker('TAG MATCH — 2 ON 2 BATTLE!');
    } else if (this.mode === 'demon_king') {
      this.onTicker(`DEMON KING QUEST — WAVE ${this.wave} / 4`);
    } else {
      this.onTicker(`THE PREMIUM MODE — WAVE ${this.wave}`);
    }

    // Play a hero voice battle cry on battle start
    const sampleVoiceUnit = [...this.rightUnits, ...this.leftUnits].find((u) => u.fighter.voice);
    if (sampleVoiceUnit) {
      this.spawnVoiceRing(sampleVoiceUnit, '#4be3ff');
      playVoiceCry(sampleVoiceUnit.fighter.voice, 'attack', chiptune.muted);
    }

    await wait(650);
    if (!this.destroyed) {
      this.actionLock = false;
    }
  }

  stop() {
    this.running = false;
    this.destroyed = true;
    chiptune.setTempOverdrive(false);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  emitHud() {
    this.onHudUpdate({
      leftUnits: this.leftUnits,
      rightUnits: this.rightUnits,
      wave: this.wave,
      maxWaves: this.maxWaves,
      score: this.score,
    });
  }

  update(dt) {
    this.elapsed += dt;

    // Update shake & flash
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.screenFlash) {
      this.screenFlash.alpha -= dt * 2.4;
      if (this.screenFlash.alpha <= 0) this.screenFlash = null;
    }

    // Update unit flash timers
    for (const u of [...this.leftUnits, ...this.rightUnits]) {
      if (u.flashTimer > 0) {
        u.flashTimer -= dt;
        if (u.flashTimer <= 0) u.flash = null;
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t += dt / pr.duration;
      if (pr.t >= 1) {
        this.projectiles.splice(i, 1);
      }
    }

    // Update floating damage/heal texts
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.y += ft.vy * dt;
      ft.vy += 48 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatTexts.splice(i, 1);
    }

    // Update voice rings
    for (let i = this.voiceRings.length - 1; i >= 0; i--) {
      const vr = this.voiceRings[i];
      vr.r += 48 * dt;
      vr.alpha -= dt * 1.45;
      if (vr.alpha <= 0) this.voiceRings.splice(i, 1);
    }

    if (!this.running || this.actionLock) return;

    // Advance ATB gauges for all alive units
    const allUnits = [...this.leftUnits, ...this.rightUnits];
    let readyUnit = null;

    for (const u of allUnits) {
      if (!u.alive) continue;
      const spdBonus = u.atkBuff > 0 ? 1.18 : 1.0;
      const fillRate = (26 + u.fighter.stats.spd * 1.15) * spdBonus;
      u.atb = Math.min(100, u.atb + fillRate * dt);
      if (u.atb >= 100 && !readyUnit) {
        readyUnit = u;
      }
    }

    this.emitHud();

    if (readyUnit) {
      readyUnit.atb = 0;
      this.executeTurn(readyUnit);
    }
  }

  getAllies(unit) {
    const list = unit.side === 'left' ? this.leftUnits : this.rightUnits;
    return list.filter((u) => u.alive);
  }

  getEnemies(unit) {
    const list = unit.side === 'left' ? this.rightUnits : this.leftUnits;
    return list.filter((u) => u.alive);
  }

  spawnVoiceRing(unit, color = '#4be3ff') {
    this.voiceRings.push({
      x: unit.x,
      y: unit.y - 22,
      r: 6,
      alpha: 0.95,
      color,
    });
  }

  spawnBurst(x, y, color, count = 12, speed = 55) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        gravity: 90,
        size: Math.random() < 0.5 ? 2 : 3,
        color,
        life: 0.35 + Math.random() * 0.25,
      });
    }
  }

  spawnFloatText(x, y, text, color = '#ffffff', big = false) {
    this.floatTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      big,
      life: 0.95,
    });
  }

  triggerShake(intensity = 4, duration = 0.22) {
    this.shakeIntensity = intensity;
    this.shakeTimer = duration;
  }

  triggerFlash(color = '#ffffff', alpha = 0.6) {
    this.screenFlash = { color, alpha };
  }

  async executeTurn(actor) {
    if (this.destroyed || !actor.alive) return;
    this.actionLock = true;

    const allies = this.getAllies(actor);
    const enemies = this.getEnemies(actor);
    if (enemies.length === 0) {
      this.actionLock = false;
      return;
    }

    const job = actor.fighter.job;
    const personality = actor.fighter.personality?.id || 'brave';

    // Spirit buildup & Skill trigger decision
    actor.spirit = Math.min(100, actor.spirit + (personality === 'brave' ? 38 : 30));
    const skillChance = actor.spirit >= 100 ? 1.0 : (personality === 'brave' ? 0.3 : 0.2);
    const useSkill = Math.random() < skillChance;

    // Healer AI check (White Mage prioritizes healing injured allies!)
    const lowestAlly = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const shouldHeal =
      job.attackType === 'heal' &&
      lowestAlly &&
      lowestAlly.hp / lowestAlly.maxHp < (personality === 'loyal' ? 0.82 : 0.7);

    if (shouldHeal || (useSkill && job.skillType === 'party_heal')) {
      actor.spirit = 0;
      await this.performHealAction(actor, allies, useSkill);
    } else if (useSkill) {
      actor.spirit = 0;
      await this.performSpecialSkill(actor, allies, enemies);
    } else if (job.attackType === 'magic') {
      await this.performMagicAttack(actor, enemies[Math.floor(Math.random() * enemies.length)]);
    } else {
      await this.performMeleeAttack(actor, enemies[Math.floor(Math.random() * enemies.length)]);
    }

    if (this.destroyed) return;

    // Check Demon King Phase 2 transformation or Wave/Battle completion
    const handledTransition = await this.checkBattleState();
    if (!this.destroyed && !handledTransition) {
      await wait(160);
      this.actionLock = false;
    }
  }

  computeDamage(actor, target, powerMult = 1.0, isMagic = false) {
    const atkStat = isMagic ? actor.fighter.stats.mag : actor.fighter.stats.atk;
    const defStat = isMagic ? target.fighter.stats.def * 0.72 : target.fighter.stats.def;
    const personality = actor.fighter.personality?.id || 'brave';

    let buffMult = actor.atkBuff > 0 ? 1.25 : 1.0;
    if (personality === 'fierce' && actor.hp / actor.maxHp < 0.35) {
      buffMult *= 1.25;
    }

    // Evasion check
    const dodgeChance = Math.max(0.03, Math.min(0.18, (target.fighter.stats.spd - actor.fighter.stats.spd) * 0.005 + 0.04));
    if (personality !== 'calm' && Math.random() < dodgeChance) {
      return { missed: true, dmg: 0, crit: false };
    }

    // Crit check
    let critChance = 0.08 + actor.fighter.stats.lck * 0.004;
    if (personality === 'reckless') critChance += 0.14;
    const crit = Math.random() < critChance;

    const raw = (atkStat * 1.45 - defStat * 0.55) * powerMult * buffMult;
    const variance = 0.9 + Math.random() * 0.2;
    let dmg = Math.max(6, Math.round(raw * variance * (crit ? 1.55 : 1.0)));

    // Cautious damage reduction
    if (target.fighter.personality?.id === 'cautious') {
      dmg = Math.max(5, Math.round(dmg * 0.88));
    }

    // Paladin shield reduction
    let guarded = false;
    if (target.shielded) {
      dmg = Math.max(4, Math.round(dmg * 0.52));
      target.shielded = false;
      guarded = true;
    }

    return { missed: false, dmg, crit, guarded };
  }

  async applyHit(actor, target, powerMult = 1.0, isMagic = false, fxColor = '#ffffff') {
    if (!target.alive || this.destroyed) return;
    const res = this.computeDamage(actor, target, powerMult, isMagic);

    if (res.missed) {
      this.spawnFloatText(target.x, target.y - 34, 'MISS', '#b5c8ff');
      chiptune.cursor();
      return;
    }

    target.hp = Math.max(0, target.hp - res.dmg);
    target.pose = 'hurt';
    target.flash = res.crit ? 'gold' : 'white';
    target.flashTimer = 0.18;

    if (!actor.fighter.isEnemy) {
      this.totalDamageDealt += res.dmg;
      if (res.crit) this.totalCrits++;
    }

    if (res.crit) {
      chiptune.crit();
      this.triggerShake(5, 0.22);
      this.spawnFloatText(target.x, target.y - 38, `CRIT ${res.dmg}!`, '#ffd952', true);
    } else {
      chiptune.hit();
      this.triggerShake(2.5, 0.14);
      this.spawnFloatText(
        target.x,
        target.y - 34,
        res.guarded ? `GUARD ${res.dmg}` : `${res.dmg}`,
        res.guarded ? '#6ce8ff' : '#ffffff'
      );
    }

    this.spawnBurst(target.x, target.y - 22, res.crit ? '#ffd952' : fxColor, res.crit ? 16 : 10);

    // Play target's chopped hurt or KO voice cry!
    if (target.hp <= 0) {
      target.alive = false;
      target.pose = 'ko';
      chiptune.ko();
      if (target.fighter.voice) {
        this.spawnVoiceRing(target, '#ff5964');
        playVoiceCry(target.fighter.voice, 'ko', chiptune.muted);
      }
      if (target.fighter.isEnemy && target.fighter.scoreValue) {
        this.score += target.fighter.scoreValue;
      }
    } else if (target.fighter.voice && Math.random() < 0.65) {
      this.spawnVoiceRing(target, '#ff8c66');
      playVoiceCry(target.fighter.voice, 'hurt', chiptune.muted);
    }

    this.emitHud();
    await wait(200);
    if (target.alive && !this.destroyed) {
      target.pose = 'idle';
    }
  }

  async moveUnit(unit, toX, toY, durationMs = 170) {
    const startX = unit.x;
    const startY = unit.y;
    const start = performance.now();
    while (true) {
      if (this.destroyed) return;
      const p = Math.min(1, (performance.now() - start) / durationMs);
      unit.x = startX + (toX - startX) * p;
      unit.y = startY + (toY - startY) * p;
      if (p >= 1) break;
      await wait(16);
    }
  }

  async performMeleeAttack(actor, target) {
    this.onTicker(`${actor.name} attacks ${target.name}!`);
    const offset = actor.side === 'left' ? -28 : 28;

    // Play fighter's chopped attack voice!
    if (actor.fighter.voice) {
      this.spawnVoiceRing(actor, '#4be3ff');
      playVoiceCry(actor.fighter.voice, 'attack', chiptune.muted);
    } else if (actor.fighter.isEnemy) {
      chiptune.monsterRoar(actor.fighter.enemyPitch || 160);
    }

    await this.moveUnit(actor, target.x + offset, target.y, 175);
    actor.pose = 'attack';
    chiptune.slash();
    await this.applyHit(actor, target, 1.0, false, '#fff099');
    await wait(110);
    actor.pose = 'idle';
    await this.moveUnit(actor, actor.homeX, actor.homeY, 165);
  }

  async performMagicAttack(actor, target) {
    this.onTicker(`${actor.name} casts Arcane Bolt!`);
    actor.pose = 'cast';
    chiptune.magicCast();

    if (actor.fighter.voice) {
      this.spawnVoiceRing(actor, '#b45cff');
      playVoiceCry(actor.fighter.voice, 'attack', chiptune.muted);
    } else if (actor.fighter.isEnemy) {
      chiptune.monsterRoar(actor.fighter.enemyPitch || 320);
    }

    await wait(240);
    this.projectiles.push({
      x0: actor.x,
      y0: actor.y - 24,
      x1: target.x,
      y1: target.y - 22,
      t: 0,
      duration: 0.26,
      color: actor.fighter.isEnemy ? '#ff5468' : '#4be3ff',
      radius: 6,
    });
    chiptune.fireball();
    await wait(260);
    await this.applyHit(actor, target, 1.08, true, '#6ce8ff');
    actor.pose = 'idle';
  }

  async performHealAction(actor, allies, isSpecial) {
    const skillLabel = isSpecial ? actor.fighter.job.skillName : 'Cure Light';
    if (isSpecial) this.onSkillBanner(`✦ ${skillLabel.toUpperCase()} ✦`);
    this.onTicker(`${actor.name} chants ${skillLabel}!`);

    actor.pose = 'cast';
    chiptune.heal();
    if (actor.fighter.voice) {
      this.spawnVoiceRing(actor, '#38d973');
      playVoiceCry(actor.fighter.voice, isSpecial ? 'skill' : 'attack', chiptune.muted);
    }

    await wait(320);
    const targets = isSpecial ? allies : [[...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]];
    for (const ally of targets) {
      if (!ally || !ally.alive) continue;
      const healAmt = Math.round(actor.fighter.stats.mag * (isSpecial ? 1.55 : 1.15) + 18);
      ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
      this.spawnBurst(ally.x, ally.y - 20, '#63ff9c', 12, 40);
      this.spawnFloatText(ally.x, ally.y - 36, `+${healAmt}`, '#63ff9c', isSpecial);
    }
    this.emitHud();
    await wait(300);
    actor.pose = 'idle';
    if (isSpecial) this.onSkillBanner(null);
  }

  async performSpecialSkill(actor, allies, enemies) {
    const job = actor.fighter.job;
    const skillName = job.skillName || 'Voice Burst';
    const type = job.skillType || 'heavy_phys';

    this.onSkillBanner(`✦ ${skillName.toUpperCase()} ✦`);
    this.onTicker(`${actor.name} unleashes ${skillName}!`);

    // Signature chopped & echoed Voice Fantasy battle cry!
    if (actor.fighter.voice) {
      this.spawnVoiceRing(actor, '#ffd952');
      playVoiceCry(actor.fighter.voice, 'skill', chiptune.muted);
    } else if (actor.fighter.isEnemy) {
      chiptune.monsterRoar(actor.fighter.enemyPitch || 110);
    }

    const primaryTarget = enemies[Math.floor(Math.random() * enemies.length)];

    if (type === 'sky_jump') {
      // Dragon Knight iconic Sky Jump!
      chiptune.jump();
      actor.pose = 'sky';
      await wait(440);
      if (this.destroyed) return;
      actor.x = primaryTarget.x;
      actor.y = primaryTarget.y - 4;
      actor.pose = 'attack';
      this.triggerFlash('#7adfff', 0.45);
      await this.applyHit(actor, primaryTarget, 1.68, false, '#7adfff');
      await wait(160);
      actor.pose = 'idle';
      await this.moveUnit(actor, actor.homeX, actor.homeY, 190);
    } else if (type === 'multi_hit' || type === 'crit_strike') {
      // Monk 3-hit Flurry or Ninja Shadow Twin
      const hits = type === 'multi_hit' ? 3 : 2;
      const mult = type === 'multi_hit' ? 0.62 : 0.88;
      const offset = actor.side === 'left' ? -26 : 26;
      await this.moveUnit(actor, primaryTarget.x + offset, primaryTarget.y, 150);
      for (let i = 0; i < hits; i++) {
        if (!primaryTarget.alive || this.destroyed) break;
        actor.pose = 'attack';
        chiptune.slash();
        await this.applyHit(actor, primaryTarget, mult, false, '#ffd952');
        await wait(85);
      }
      actor.pose = 'idle';
      await this.moveUnit(actor, actor.homeX, actor.homeY, 155);
    } else if (type === 'aoe_magic' || type === 'aoe_phys') {
      actor.pose = 'cast';
      chiptune.magicCast();
      await wait(280);
      this.triggerFlash(type === 'aoe_magic' ? '#ff6a3d' : '#b45cff', 0.5);
      chiptune.fireball();
      for (const foe of enemies) {
        if (!foe.alive) continue;
        this.projectiles.push({
          x0: actor.x,
          y0: actor.y - 24,
          x1: foe.x,
          y1: foe.y - 22,
          t: 0,
          duration: 0.24,
          color: type === 'aoe_magic' ? '#ff783b' : '#c44dff',
          radius: 8,
        });
      }
      await wait(240);
      for (const foe of enemies) {
        if (!foe.alive) continue;
        await this.applyHit(actor, foe, 1.15, type === 'aoe_magic', '#ff884d');
      }
      actor.pose = 'idle';
    } else if (type === 'buff_wave') {
      // Voice Bard: Resonance Hymn!
      actor.pose = 'cast';
      chiptune.buff();
      await wait(260);
      for (const ally of allies) {
        ally.atkBuff = 3;
        this.spawnVoiceRing(ally, '#ffd952');
        this.spawnFloatText(ally.x, ally.y - 38, 'ATK+SPD UP!', '#ffd952');
      }
      await wait(160);
      await this.applyHit(actor, primaryTarget, 0.95, true, '#ff7ae5');
      actor.pose = 'idle';
    } else if (type === 'holy_guard') {
      // Paladin: Aegis Smite!
      const offset = actor.side === 'left' ? -26 : 26;
      await this.moveUnit(actor, primaryTarget.x + offset, primaryTarget.y, 165);
      actor.pose = 'attack';
      chiptune.buff();
      await this.applyHit(actor, primaryTarget, 1.32, false, '#ffe678');
      for (const ally of allies) {
        ally.shielded = true;
        this.spawnFloatText(ally.x, ally.y - 38, 'SHIELD!', '#6ce8ff');
      }
      actor.pose = 'idle';
      await this.moveUnit(actor, actor.homeX, actor.homeY, 165);
    } else if (type === 'dark_wave') {
      // Dark Knight: Abyssal Blade (sacrifices 10% HP for huge cleave)
      const recoil = Math.max(4, Math.round(actor.maxHp * 0.1));
      actor.hp = Math.max(1, actor.hp - recoil);
      this.spawnFloatText(actor.x, actor.y - 36, `-${recoil}`, '#c44dff');
      const offset = actor.side === 'left' ? -26 : 26;
      await this.moveUnit(actor, primaryTarget.x + offset, primaryTarget.y, 165);
      actor.pose = 'attack';
      this.triggerFlash('#b45cff', 0.45);
      chiptune.crit();
      await this.applyHit(actor, primaryTarget, 1.78, false, '#c44dff');
      actor.pose = 'idle';
      await this.moveUnit(actor, actor.homeX, actor.homeY, 165);
    } else {
      // Heavy Phys / Cross Slash / Wild Rampage
      const offset = actor.side === 'left' ? -26 : 26;
      await this.moveUnit(actor, primaryTarget.x + offset, primaryTarget.y, 160);
      actor.pose = 'attack';
      chiptune.crit();
      await this.applyHit(actor, primaryTarget, 1.55, false, '#ff8040');
      actor.pose = 'idle';
      await this.moveUnit(actor, actor.homeX, actor.homeY, 160);
    }

    if (actor.atkBuff > 0) actor.atkBuff--;
    this.onSkillBanner(null);
  }

  async checkBattleState() {
    const leftAlive = this.leftUnits.some((u) => u.alive);
    const rightAlive = this.rightUnits.some((u) => u.alive);

    // 1. Check Demon King Form 1 -> Form 2 Transformation!
    if (
      this.mode === 'demon_king' &&
      this.wave === 4 &&
      !leftAlive &&
      rightAlive &&
      !this.bossTransformed
    ) {
      this.bossTransformed = true;
      await this.triggerDemonKingPhase2();
      return true;
    }

    // 2. PvP Modes (Solo Match & Tag Match)
    if (this.mode === 'solo' || this.mode === 'tag') {
      if (!leftAlive || !rightAlive) {
        const winnerSide = rightAlive ? 'right' : 'left';
        await this.finishBattle({
          victory: true,
          winnerSide,
          winners: winnerSide === 'right' ? this.rightUnits : this.leftUnits,
        });
        return true;
      }
      return false;
    }

    // 3. Vs. Com Defeat (All Heroes KO)
    if (!rightAlive) {
      await this.finishBattle({
        victory: false,
        winnerSide: 'left',
        winners: this.leftUnits,
      });
      return true;
    }

    // 3b. Clutch Pinch Overdrive! When a surviving fighter drops below 28% HP, crank the chiptune into hype turbo!
    const inPinch = [...this.leftUnits, ...this.rightUnits].some(
      (u) => u.alive && !u.fighter.isEnemy && u.hp / u.maxHp <= 0.28
    );
    if (inPinch && !chiptune.tempOverdrive) {
      chiptune.setTempOverdrive(true);
    }

    // 4. Vs. Com Wave Clear!
    if (!leftAlive) {
      if (this.mode === 'demon_king' && this.wave >= 4) {
        // Defeated True Demon Lord!
        await this.finishBattle({
          victory: true,
          winnerSide: 'right',
          winners: this.rightUnits,
        });
        return true;
      }

      // Advance to next wave!
      const nextWave = this.wave + 1;
      const waveBonus = this.wave * 150;
      this.score += waveBonus;
      this.onSkillBanner(`WAVE ${this.wave} CLEAR! +${waveBonus} PTS`);
      this.onTicker('Heroes catch their breath and press onward...');

      // Heal surviving heroes slightly between waves
      const healPct = this.mode === 'demon_king' ? 0.36 : 0.28;
      for (const h of this.rightUnits) {
        if (!h.alive) continue;
        const rec = Math.round(h.maxHp * healPct);
        h.hp = Math.min(h.maxHp, h.hp + rec);
        h.pose = 'victory';
        this.spawnFloatText(h.x, h.y - 36, `+${rec} HP`, '#63ff9c');
      }
      chiptune.heal();
      this.emitHud();

      await wait(1150);
      if (this.destroyed) return true;

      for (const h of this.rightUnits) {
        if (h.alive) h.pose = 'idle';
      }
      this.onSkillBanner(null);

      this.spawnComWave(nextWave);
      if (this.mode === 'demon_king' && nextWave === 4) {
        this.onSkillBanner('⚠ THE DEMON KING APPEARS! ⚠');
        this.onTicker('FINAL BATTLE — DEFEAT THE DEMON KING!');
        this.triggerShake(6, 0.45);
        chiptune.bossTransform();
        await wait(1200);
        this.onSkillBanner(null);
      } else {
        this.onTicker(`WAVE ${nextWave} — NEW FOES APPROACH!`);
        await wait(500);
      }

      if (!this.destroyed) {
        this.actionLock = false;
      }
      return true;
    }

    return false;
  }

  async triggerDemonKingPhase2() {
    this.onSkillBanner('⚠ DEMON KING AWAKENS! ⚠');
    this.onTicker('The Demon King sheds his armor into his TRUE FORM!');
    this.triggerShake(8, 0.75);
    this.triggerFlash('#ff2b55', 0.85);
    chiptune.bossTransform();

    await wait(950);
    if (this.destroyed) return;

    const scale = this.rightUnits.length === 1 ? 0.78 : 1.02;
    const phase2 = createEnemyUnit('demon_king_2', scale);
    this.leftUnits = [this.wrapUnit(phase2, 'left', 0, 1)];
    this.spawnBurst(this.leftUnits[0].x, this.leftUnits[0].y - 32, '#c44dff', 26, 80);
    this.triggerFlash('#ffffff', 0.75);
    chiptune.setTempOverdrive(true);
    this.emitHud();

    await wait(900);
    this.onSkillBanner(null);
    this.onTicker('TRUE DEMON LORD enters the fray!');
    if (!this.destroyed) {
      this.actionLock = false;
    }
  }

  async finishBattle({ victory, winnerSide, winners }) {
    this.running = false;
    chiptune.stopBgm();

    if (victory) {
      chiptune.victoryFanfare();
      for (const w of winners) {
        if (w.alive) {
          w.pose = 'victory';
          if (w.fighter.voice) {
            this.spawnVoiceRing(w, '#ffd952');
            playVoiceCry(w.fighter.voice, 'victory', chiptune.muted);
          }
        }
      }
      this.onSkillBanner(
        this.mode === 'solo' || this.mode === 'tag'
          ? (winnerSide === 'left' ? '✦ PLAYER 1 WINS! ✦' : '✦ PLAYER 2 WINS! ✦')
          : '✦ VICTORY! ✦'
      );
    } else {
      chiptune.defeatJingle();
      this.onSkillBanner('DEFEATED...');
    }

    await wait(1600);
    if (this.destroyed) return;

    this.onBattleEnd({
      mode: this.mode,
      victory,
      winnerSide,
      winners: winners.map((u) => u.fighter),
      waveReached: this.wave,
      score: this.score,
      totalDamageDealt: this.totalDamageDealt,
      totalCrits: this.totalCrits,
    });
  }

  render() {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTimer > 0) {
      const ox = Math.round((Math.random() * 2 - 1) * this.shakeIntensity);
      const oy = Math.round((Math.random() * 2 - 1) * this.shakeIntensity);
      ctx.translate(ox, oy);
    }

    drawBattleBackground(ctx, this.bgTheme, CANVAS_W, CANVAS_H, this.elapsed);

    // Draw voice rings behind/around units
    for (const vr of this.voiceRings) {
      ctx.save();
      ctx.strokeStyle = vr.color;
      ctx.globalAlpha = Math.max(0, vr.alpha);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(vr.x, vr.y, vr.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw units sorted by Y depth so foreground sprites overlap naturally
    const allUnits = [...this.leftUnits, ...this.rightUnits].sort((a, b) => a.y - b.y);
    for (const u of allUnits) {
      drawPixelSprite(ctx, {
        jobId: u.fighter.jobId,
        paletteVariant: u.fighter.paletteVariant || 0,
        x: u.x,
        y: u.y,
        scale: u.scale,
        flipX: u.flipX,
        pose: u.pose,
        time: this.elapsed,
        flash: u.flash,
      });

      // Shield bubble aura
      if (u.alive && u.shielded) {
        ctx.save();
        ctx.strokeStyle = 'rgba(108, 232, 255, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(u.x, u.y - 22, 22 + Math.sin(this.elapsed * 8) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw projectiles
    for (const pr of this.projectiles) {
      const px = pr.x0 + (pr.x1 - pr.x0) * pr.t;
      const py = pr.y0 + (pr.y1 - pr.y0) * pr.t - Math.sin(pr.t * Math.PI) * 14;
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(px, py, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, pr.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw particles
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    // Draw floating retro damage / heal numbers
    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      ctx.font = ft.big ? 'bold 11px "Press Start 2P", monospace' : 'bold 9px "Press Start 2P", monospace';
      ctx.fillStyle = '#000000';
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }

    // Full-screen impact / transformation flash
    if (this.screenFlash) {
      ctx.fillStyle = this.screenFlash.color;
      ctx.globalAlpha = Math.max(0, this.screenFlash.alpha);
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    ctx.restore();
  }
}
