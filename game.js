'use strict';

// ─── CONFIG ────────────────────────────────────────────────────────────────────
const CONFIG = {
  W: 800,
  H: 600,
  STARTING_LIVES: 3,
  EGGS_PER_LEVEL: 10,
  EGG_SCORE: 10,

  BASE_FALL_SPEED: 0.9,      // px per frame at level 1 (slow & relaxed)
  SPEED_INCREMENT: 0.25,     // per level
  BASE_DROP_INTERVAL: 5000,  // ms between drops per chicken at level 1
  INTERVAL_DECREMENT: 300,   // ms faster per level
  MIN_DROP_INTERVAL: 600,    // floor

  CHICKEN_COUNT: 3,
  CHICKEN_SIZE: 46,
  CHICKEN_LANES: [80, 150, 220],   // y positions for the 3 flying chickens
  CHICKEN_MIN_VX: 1.0,             // min horizontal speed
  CHICKEN_MAX_VX: 2.2,             // max horizontal speed

  BALL_START_LEVEL: 3,
  BALL_CHANCE: 0.28,
  BALL_TYPES: ['⚽', '🏀', '🎳', '🎾', '🏈', '🏐'],

  BASKET_W: 110,
  BASKET_H: 55,
  BASKET_Y_OFFSET: 55,   // from bottom of canvas
  BASKET_SPEED: 7,

  PHOTO_R: 28,           // radius of player photo circle
};

// ─── PLAYER ────────────────────────────────────────────────────────────────────
class Player {
  constructor() {
    this.photo = null;
    this.ready = false;
  }

  loadFromSrc(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.photo = img;
        this.ready = true;
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = src;
    });
  }

  loadFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          this.photo = img;
          this.ready = true;
          resolve(true);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }
}

// ─── CHICKEN ───────────────────────────────────────────────────────────────────
class Chicken {
  constructor(x, yLane, vx) {
    this.x = x;
    this.y = yLane;
    this.vx = vx;              // horizontal velocity (px/frame), signed
    this.phase = Math.random() * Math.PI * 2;
    this.nextDrop = 0;
  }

  update(dt) {
    this.x += this.vx * (dt / 16.667);
    // Bounce off walls with a small margin
    if (this.x < 30)  { this.x = 30;              this.vx =  Math.abs(this.vx); }
    if (this.x > 770) { this.x = 770;             this.vx = -Math.abs(this.vx); }
  }

  draw(ctx, ts) {
    const bobY = Math.sin(ts / 500 + this.phase) * 5;
    ctx.save();
    ctx.font = `${CONFIG.CHICKEN_SIZE}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (this.vx < 0) {
      // Flying left — flip horizontally
      ctx.translate(this.x, this.y + bobY);
      ctx.scale(-1, 1);
      ctx.fillText('🐔', 0, 0);
    } else {
      ctx.fillText('🐔', this.x, this.y + bobY);
    }
    ctx.restore();
  }

  readyToDrop(ts) {
    return ts >= this.nextDrop;
  }

  scheduleDrop(ts, interval) {
    this.nextDrop = ts + interval + Math.random() * interval * 0.5;
  }
}

// ─── FALLING ITEM (base) ────────────────────────────────────────────────────────
class FallingItem {
  constructor(x, y, speed) {
    this.x = x;
    this.y = y;
    this.speed = speed;
    this.active = true;
    this.rotation = 0;
    this.rotSpeed = (Math.random() - 0.5) * 0.08;
  }

  update(dt) {
    this.y += this.speed * (dt / 16.667);
    this.rotation += this.rotSpeed;
    if (this.y > CONFIG.H + 30) {
      this.active = false;
      this.onFloor();
    }
  }

  onFloor() {}  // override

  hitbox() {
    const r = 18;
    return { x: this.x - r, y: this.y - r, w: r * 2, h: r * 2 };
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.font = '30px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.emoji, 0, 0);
    ctx.restore();
  }
}

// ─── EGG ───────────────────────────────────────────────────────────────────────
class Egg extends FallingItem {
  constructor(x, y, speed, onFloorCb) {
    super(x, y, speed);
    this.emoji = '🥚';
    this.type = 'egg';
    this._onFloor = onFloorCb;
  }
  onFloor() { if (this._onFloor) this._onFloor(this); }
}

// ─── BALL ──────────────────────────────────────────────────────────────────────
class Ball extends FallingItem {
  constructor(x, y, speed) {
    super(x, y, speed);
    const types = CONFIG.BALL_TYPES;
    this.emoji = types[Math.floor(Math.random() * types.length)];
    this.type = 'ball';
    // balls spin faster
    this.rotSpeed = (Math.random() - 0.5) * 0.18;
  }
  onFloor() {}  // no penalty for missing a ball
}

// ─── BASKET ────────────────────────────────────────────────────────────────────
class Basket {
  constructor(player) {
    this.player = player;
    this.x = CONFIG.W / 2;
    this.y = CONFIG.H - CONFIG.BASKET_Y_OFFSET;
    this.w = CONFIG.BASKET_W;
    this.h = CONFIG.BASKET_H;
    this.targetX = this.x;
    this.leftDown = false;
    this.rightDown = false;
  }

  update(dt) {
    const spd = CONFIG.BASKET_SPEED * (dt / 16.667);
    if (this.leftDown)  this.x -= spd;
    if (this.rightDown) this.x += spd;

    // smooth mouse follow (only when no keys)
    if (!this.leftDown && !this.rightDown) {
      this.x += (this.targetX - this.x) * 0.18;
    }

    const half = this.w / 2;
    this.x = Math.max(half, Math.min(CONFIG.W - half, this.x));
  }

  // catch zone: top strip of basket
  catchBox() {
    return {
      x: this.x - this.w / 2,
      y: this.y - this.h / 2 - 8,
      w: this.w,
      h: 28,
    };
  }

  draw(ctx) {
    const cx = this.x;
    const cy = this.y;
    const hw = this.w / 2;
    const hh = this.h / 2;
    const top = cy - hh;
    const bot = cy + hh;
    const hwBot = hw * 0.72;

    // Basket body (trapezoid)
    ctx.beginPath();
    ctx.moveTo(cx - hw,    top);
    ctx.lineTo(cx + hw,    top);
    ctx.lineTo(cx + hwBot, bot);
    ctx.lineTo(cx - hwBot, bot);
    ctx.closePath();
    ctx.fillStyle = '#8B6914';
    ctx.fill();
    ctx.strokeStyle = '#5C4008';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Weave lines
    for (let ly = top + 11; ly < bot; ly += 12) {
      ctx.beginPath();
      ctx.moveTo(cx - hw + 4, ly);
      ctx.lineTo(cx + hw - 4, ly);
      ctx.strokeStyle = 'rgba(60,35,5,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Rim highlight
    ctx.beginPath();
    ctx.moveTo(cx - hw, top);
    ctx.lineTo(cx + hw, top);
    ctx.strokeStyle = '#D4A017';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Player photo — to the LEFT of the basket
    const pr = CONFIG.PHOTO_R;
    const photoX = cx - hw - pr - 8;
    const photoY = cy - pr / 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(photoX, photoY, pr, 0, Math.PI * 2);

    if (this.player.ready && this.player.photo) {
      ctx.clip();
      ctx.drawImage(this.player.photo, photoX - pr, photoY - pr, pr * 2, pr * 2);
    } else {
      // placeholder circle
      ctx.fillStyle = '#444';
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = `${pr * 1.2}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧑', photoX, photoY);
    }
    ctx.restore();

    // Gold ring around photo
    ctx.beginPath();
    ctx.arc(photoX, photoY, pr, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}

// ─── PARTICLE ─────────────────────────────────────────────────────────────────
class Particle {
  constructor(x, y, emoji, vx, vy, life) {
    this.x = x; this.y = y;
    this.emoji = emoji;
    this.vx = vx; this.vy = vy;
    this.life = life;
    this.maxLife = life;
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.35;
    this.life--;
  }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.font = '22px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.emoji, this.x, this.y);
    ctx.restore();
  }
  get dead() { return this.life <= 0; }
}

// ─── FLOATING TEXT ────────────────────────────────────────────────────────────
class FloatingText {
  constructor(x, y, text, color) {
    this.x = x; this.y = y;
    this.text = text;
    this.color = color;
    this.life = 55;
    this.maxLife = 55;
    this.vy = -1.6;
  }
  update() { this.y += this.vy; this.life--; }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.font = 'bold 18px Arial';
    ctx.fillStyle = this.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.text, this.x, this.y);
    ctx.restore();
  }
  get dead() { return this.life <= 0; }
}

// ─── GAME STATE ───────────────────────────────────────────────────────────────
class GameState {
  reset() {
    this.score = 0;
    this.lives = CONFIG.STARTING_LIVES;
    this.level = 1;
    this.eggsThisLevel = 0;
    this.totalEggs = 0;
    this.phase = 'start';   // 'start' | 'playing' | 'gameover'
  }

  get fallSpeed() {
    return CONFIG.BASE_FALL_SPEED + (this.level - 1) * CONFIG.SPEED_INCREMENT;
  }

  get dropInterval() {
    return Math.max(CONFIG.MIN_DROP_INTERVAL,
      CONFIG.BASE_DROP_INTERVAL - (this.level - 1) * CONFIG.INTERVAL_DECREMENT);
  }

  get ballsEnabled() { return this.level >= CONFIG.BALL_START_LEVEL; }

  catchEgg() {
    this.score += CONFIG.EGG_SCORE;
    this.eggsThisLevel++;
    this.totalEggs++;
    if (this.eggsThisLevel >= CONFIG.EGGS_PER_LEVEL) {
      this.level++;
      this.eggsThisLevel = 0;
      return 'levelup';
    }
    return null;
  }

  loseLife() {
    this.lives = Math.max(0, this.lives - 1);
    return this.lives <= 0;
  }
}

// ─── GAME (main orchestrator) ─────────────────────────────────────────────────
class Game {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.state = new GameState();
    this.player = new Player();
    this.basket = null;
    this.chickens = [];
    this.items = [];       // Egg | Ball
    this.particles = [];
    this.floatTexts = [];
    this.dust = this._makeDust(40);
    this.rafId = null;
    this.lastTs = 0;
    this.shake = { mag: 0, dur: 0 };
    this.levelBanner = 0;   // countdown frames
    this.levelBannerText = '';
    this.levelBannerSub = '';
  }

  // ── Init ──────────────────────────────────────────────
  async init() {
    this.state.reset();
    this._bindEvents();
    this._showScreen('startScreen');

    // Try loading default photo
    await this.player.loadFromSrc('Korina.png');

    // Update preview on start screen if loaded
    if (this.player.ready) {
      const prev = document.getElementById('photoPreview');
      prev.src = this.player.photo.src;
      prev.style.display = 'block';
    }
  }

  // ── Start/Restart ─────────────────────────────────────
  _startGame() {
    this.state.reset();
    this.state.phase = 'playing';
    this.basket = new Basket(this.player);
    this.items = [];
    this.particles = [];
    this.floatTexts = [];
    this.levelBanner = 0;

    // Build flying chickens — one per y-lane
    this.chickens = [];
    const now = performance.now();
    const lanes = CONFIG.CHICKEN_LANES;
    for (let i = 0; i < CONFIG.CHICKEN_COUNT; i++) {
      const startX = 80 + Math.random() * 640;
      const speed = CONFIG.CHICKEN_MIN_VX +
        Math.random() * (CONFIG.CHICKEN_MAX_VX - CONFIG.CHICKEN_MIN_VX);
      const vx = Math.random() < 0.5 ? speed : -speed;
      const c = new Chicken(startX, lanes[i], vx);
      // Stagger first drops so they don't all fire simultaneously
      c.nextDrop = now + 1000 + i * 1200 + Math.random() * 1500;
      this.chickens.push(c);
    }

    this._showScreen(null);
    this._updateHUD();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(ts => this._loop(ts));
  }

  // ── Game Loop ─────────────────────────────────────────
  _loop(ts) {
    const dt = Math.min(ts - this.lastTs, 50);
    this.lastTs = ts;

    this._update(ts, dt);
    this._render(ts);

    if (this.state.phase === 'playing') {
      this.rafId = requestAnimationFrame(t => this._loop(t));
    }
  }

  // ── Update ────────────────────────────────────────────
  _update(ts, dt) {
    this.basket.update(dt);

    // Move chickens + check drops
    for (const ch of this.chickens) {
      ch.update(dt);
      if (ch.readyToDrop(ts)) {
        this._spawnItem(ch, ts);
        ch.scheduleDrop(ts, this.state.dropInterval);
      }
    }

    // Dust particles
    this._updateDust();

    // Falling items
    for (const item of this.items) {
      if (item.active) item.update(dt);
    }
    this.items = this.items.filter(i => i.active);

    // Collisions
    this._checkCollisions();

    // Particles / texts
    for (const p of this.particles) p.update();
    this.particles = this.particles.filter(p => !p.dead);
    for (const ft of this.floatTexts) ft.update();
    this.floatTexts = this.floatTexts.filter(ft => !ft.dead);

    if (this.levelBanner > 0) this.levelBanner--;

    // Shake decay
    if (this.shake.dur > 0) this.shake.dur -= dt;
  }

  _spawnItem(chicken, ts) {
    const speed = this.state.fallSpeed;
    const isBall = this.state.ballsEnabled && Math.random() < CONFIG.BALL_CHANCE;
    let item;
    if (isBall) {
      item = new Ball(chicken.x, chicken.y + 28, speed);
    } else {
      item = new Egg(chicken.x, chicken.y + 28, speed, (egg) => this._onEggFloor(egg));
    }
    this.items.push(item);
  }

  _onEggFloor(egg) {
    // Egg missed — lose life
    this._spawnBreak(egg.x, CONFIG.H - 10);
    this.floatTexts.push(new FloatingText(egg.x, CONFIG.H - 45, '-1 ❤️', '#ff4c4c'));
    const over = this.state.loseLife();
    this._updateHUD();
    if (over) this._endGame();
  }

  _checkCollisions() {
    const cb = this.basket.catchBox();
    for (const item of this.items) {
      if (!item.active) continue;
      const ib = item.hitbox();
      if (this._overlap(cb, ib)) {
        item.active = false;
        if (item.type === 'egg') {
          this._onCatchEgg(item);
        } else {
          this._onCatchBall(item);
        }
      }
    }
  }

  _overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
           a.y < b.y + b.h && a.y + a.h > b.y;
  }

  _onCatchEgg(egg) {
    const result = this.state.catchEgg();
    this.floatTexts.push(new FloatingText(egg.x, egg.y - 20, '+10', '#00ff88'));
    this._spawnCatch(egg.x, egg.y);
    this._updateHUD();
    if (result === 'levelup') this._triggerLevelUp();
  }

  _onCatchBall(ball) {
    const over = this.state.loseLife();
    this.floatTexts.push(new FloatingText(ball.x, ball.y - 20, '❌ -1 ❤️', '#ff4c4c'));
    this._spawnBreak(ball.x, ball.y);
    this.shake = { mag: 9, dur: 320 };
    this._updateHUD();
    if (over) this._endGame();
  }

  _triggerLevelUp() {
    this.levelBanner = 200;
    this.levelBannerText = `LEVEL ${this.state.level}!`;
    this.levelBannerSub = this.state.level === CONFIG.BALL_START_LEVEL
      ? '⚠️  Balls incoming! Avoid them!'
      : this.state.level > CONFIG.BALL_START_LEVEL
        ? '🏃 Getting faster...'
        : '';

    // Clear items; reset chicken timers
    this.items = [];
    const now = performance.now();
    for (const c of this.chickens) {
      c.nextDrop = now + Math.random() * 1500;
    }
  }

  _endGame() {
    this.state.phase = 'gameover';
    cancelAnimationFrame(this.rafId);
    document.getElementById('finalScore').textContent = this.state.score;
    document.getElementById('finalLevel').textContent = this.state.level;
    document.getElementById('finalEggs').textContent = this.state.totalEggs;
    this._showScreen('gameOverScreen');
  }

  // ── Particles ─────────────────────────────────────────
  _spawnBreak(x, y) {
    for (let i = 0; i < 5; i++) {
      this.particles.push(new Particle(x, y, '💥',
        (Math.random() - 0.5) * 4, -Math.random() * 3, 30 + Math.random() * 20));
    }
  }

  _spawnCatch(x, y) {
    const emojis = ['✨', '⭐', '🌟'];
    for (let i = 0; i < 4; i++) {
      this.particles.push(new Particle(x, y,
        emojis[Math.floor(Math.random() * emojis.length)],
        (Math.random() - 0.5) * 3.5, -Math.random() * 3.5 - 1, 28));
    }
  }

  // ── Render ────────────────────────────────────────────
  _render(ts) {
    const ctx = this.ctx;
    const { W, H } = CONFIG;

    // Screen shake offset
    let sx = 0, sy = 0;
    if (this.shake.dur > 0) {
      const intensity = this.shake.dur / 320;
      sx = (Math.random() - 0.5) * this.shake.mag * intensity;
      sy = (Math.random() - 0.5) * this.shake.mag * 0.5 * intensity;
    }

    ctx.save();
    ctx.translate(sx, sy);

    // Background
    this._drawBg(ctx, ts, W, H);

    // Chickens
    for (const ch of this.chickens) ch.draw(ctx, ts);

    // Falling items
    for (const item of this.items) if (item.active) item.draw(ctx);

    // Basket
    if (this.basket) this.basket.draw(ctx);

    // Particles & texts
    for (const p of this.particles) p.draw(ctx);
    for (const ft of this.floatTexts) ft.draw(ctx);

    // Level-up banner
    if (this.levelBanner > 0) this._drawLevelBanner(ctx, W, H);

    ctx.restore();
  }

  _drawBg(ctx, ts, W, H) {
    // ── 1. Back wall (warm wood planks) ──────────────────
    const wallGrad = ctx.createLinearGradient(0, 0, 0, H);
    wallGrad.addColorStop(0, '#7B4A1E');
    wallGrad.addColorStop(0.55, '#A0621E');
    wallGrad.addColorStop(1,  '#5C3010');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, W, H);

    // Vertical wooden planks
    const plankW = 80;
    const plankColors = ['#C8853A', '#B5722E', '#BE7D34', '#AD6B28'];
    for (let px = 0; px < W; px += plankW) {
      ctx.fillStyle = plankColors[Math.floor(px / plankW) % plankColors.length];
      ctx.fillRect(px + 1, 0, plankW - 2, H - 80);
      // Wood grain lines
      ctx.strokeStyle = 'rgba(80,40,10,0.25)';
      ctx.lineWidth = 1;
      for (let gy = 20; gy < H - 80; gy += 35) {
        ctx.beginPath();
        ctx.moveTo(px + 4, gy + Math.sin(px * 0.1) * 3);
        ctx.lineTo(px + plankW - 4, gy + Math.sin((px + plankW) * 0.1) * 3);
        ctx.stroke();
      }
    }
    // Plank gap shadows
    for (let px = plankW; px < W; px += plankW) {
      ctx.fillStyle = 'rgba(40,15,0,0.6)';
      ctx.fillRect(px - 1, 0, 2, H - 80);
    }

    // ── 2. Nesting boxes (back wall, upper area) ─────────
    const boxes = [
      { x: 60,  y: 140 },
      { x: 340, y: 130 },
      { x: 620, y: 145 },
    ];
    for (const b of boxes) {
      // box body
      ctx.fillStyle = '#5C3010';
      ctx.strokeStyle = '#3A1A05';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(b.x, b.y, 90, 65);
      ctx.fill();
      ctx.stroke();
      // straw inside
      ctx.fillStyle = '#D4A020';
      ctx.fillRect(b.x + 4, b.y + 42, 82, 19);
      // straw strokes
      ctx.strokeStyle = '#B8860B';
      ctx.lineWidth = 1.5;
      for (let si = 0; si < 8; si++) {
        const sx = b.x + 6 + si * 10;
        ctx.beginPath();
        ctx.moveTo(sx, b.y + 44);
        ctx.lineTo(sx + 6, b.y + 60);
        ctx.stroke();
      }
      // hole
      ctx.fillStyle = '#1A0800';
      ctx.beginPath();
      ctx.ellipse(b.x + 45, b.y + 28, 22, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 3. Wooden perch beams ─────────────────────────────
    const beams = [260, 350];
    for (const by of beams) {
      const beamGrad = ctx.createLinearGradient(0, by, 0, by + 14);
      beamGrad.addColorStop(0, '#8B5E1A');
      beamGrad.addColorStop(1, '#5C3A0A');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(0, by, W, 14);
      ctx.strokeStyle = 'rgba(30,12,0,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, by); ctx.lineTo(W, by); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, by + 14); ctx.lineTo(W, by + 14); ctx.stroke();
    }

    // ── 4. Straw floor ────────────────────────────────────
    const floorY = H - 80;
    ctx.fillStyle = '#C8940A';
    ctx.fillRect(0, floorY, W, 80);

    // Straw base shading
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, H);
    floorGrad.addColorStop(0, 'rgba(200,148,10,0)');
    floorGrad.addColorStop(1, 'rgba(80,50,5,0.55)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, W, 80);

    // Straw strands
    ctx.strokeStyle = '#B8860B';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 60; i++) {
      const sx = (i * 137 + 20) % W;
      const sy = floorY + 8 + (i * 47) % 55;
      ctx.globalAlpha = 0.5 + (i % 3) * 0.15;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 18 - (i % 7) * 2, sy + 10);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // ── 5. Floating dust motes ────────────────────────────
    for (const d of this.dust) {
      const pulse = 0.35 + 0.3 * Math.sin(ts / 1200 + d.phase);
      ctx.globalAlpha = d.alpha * pulse;
      ctx.fillStyle = '#E8C87A';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawLevelBanner(ctx, W, H) {
    const alpha = Math.min(1, this.levelBanner / 40);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, H / 2 - 58, W, 116);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 52px Arial';
    ctx.fillText(this.levelBannerText, W / 2, H / 2 - 10);

    if (this.levelBannerSub) {
      ctx.fillStyle = '#FF8C8C';
      ctx.font = 'bold 20px Arial';
      ctx.fillText(this.levelBannerSub, W / 2, H / 2 + 38);
    }
    ctx.restore();
  }

  // ── HUD ───────────────────────────────────────────────
  _updateHUD() {
    document.getElementById('scoreDisplay').textContent = this.state.score;
    document.getElementById('livesDisplay').textContent =
      '❤️'.repeat(Math.max(0, this.state.lives));
    document.getElementById('levelDisplay').textContent = this.state.level;
    const pct = (this.state.eggsThisLevel / CONFIG.EGGS_PER_LEVEL) * 100;
    document.getElementById('progressBar').style.width = pct + '%';
  }

  // ── Screens ───────────────────────────────────────────
  _showScreen(id) {
    document.getElementById('startScreen').style.display = 'none';
    document.getElementById('gameOverScreen').style.display = 'none';
    const hud = document.getElementById('hud');

    if (id) {
      document.getElementById(id).style.display = 'flex';
      hud.style.display = 'none';
    } else {
      hud.style.display = 'flex';
    }
  }

  // ── Events ────────────────────────────────────────────
  _bindEvents() {
    // Keyboard
    document.addEventListener('keydown', e => {
      if (this.state.phase !== 'playing') return;
      if (e.key === 'ArrowLeft')  this.basket.leftDown = true;
      if (e.key === 'ArrowRight') this.basket.rightDown = true;
      if (e.key === ' ') e.preventDefault();
    });
    document.addEventListener('keyup', e => {
      if (e.key === 'ArrowLeft')  { if (this.basket) this.basket.leftDown = false; }
      if (e.key === 'ArrowRight') { if (this.basket) this.basket.rightDown = false; }
    });

    // Mouse
    this.canvas.addEventListener('mousemove', e => {
      if (this.state.phase !== 'playing' || !this.basket) return;
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = CONFIG.W / rect.width;
      this.basket.targetX = (e.clientX - rect.left) * scaleX;
    });

    // Touch
    this.canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      if (this.state.phase !== 'playing' || !this.basket) return;
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = CONFIG.W / rect.width;
      this.basket.targetX = (e.touches[0].clientX - rect.left) * scaleX;
    }, { passive: false });

    // Buttons
    document.getElementById('startBtn').addEventListener('click', () => this._startGame());
    document.getElementById('restartBtn').addEventListener('click', () => this._startGame());

    // Photo upload
    document.getElementById('photoInput').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      await this.player.loadFile(file);
      const prev = document.getElementById('photoPreview');
      prev.src = this.player.photo.src;
      prev.style.display = 'block';
    });

    // label click → trigger hidden input
    document.querySelector('#photoUploadArea label').addEventListener('click', () => {
      document.getElementById('photoInput').click();
    });
  }

  // ── Helpers ───────────────────────────────────────────
  _makeDust(n) {
    return Array.from({ length: n }, () => ({
      x: Math.random() * CONFIG.W,
      y: Math.random() * CONFIG.H,
      vy: -(0.2 + Math.random() * 0.4),   // slow upward drift
      r: 1 + Math.random() * 2,
      alpha: 0.1 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  _updateDust() {
    for (const d of this.dust) {
      d.y += d.vy;
      if (d.y < -4) {
        d.y = CONFIG.H + 4;
        d.x = Math.random() * CONFIG.W;
      }
    }
  }
}

// ─── ENTRY POINT ──────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  game.init();
});
