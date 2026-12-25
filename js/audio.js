// 纯离线 Web Audio API 合成音效系统（无需任何外部音频文件）
window.ArrowGame = window.ArrowGame || {};

(function (G) {
  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastPlayTime = {};
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
    }

    canPlay(key, minGapMs = 35) {
      if (this.muted || !this.ctx) return false;
      const now = performance.now();
      if (this.lastPlayTime[key] && now - this.lastPlayTime[key] < minGapMs) {
        return false;
      }
      this.lastPlayTime[key] = now;
      return true;
    }

    playTone({ type = "sine", freqStart = 440, freqEnd = 220, duration = 0.1, gain = 0.12, delay = 0 }) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    playNoise({ duration = 0.12, gain = 0.12, filterFreq = 1200 }) {
      if (this.muted || !this.ctx) return;
      const bufferSize = Math.floor(this.ctx.sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = filterFreq;

      const g = this.ctx.createGain();
      g.gain.value = gain;

      noise.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      noise.start();
    }

    shoot(weaponType = "arrow") {
      if (!this.canPlay("shoot", 45)) return;
      if (weaponType === "laser") {
        this.playTone({ type: "sawtooth", freqStart: 980, freqEnd: 240, duration: 0.11, gain: 0.09 });
      } else if (weaponType === "boomerang") {
        this.playTone({ type: "triangle", freqStart: 360, freqEnd: 620, duration: 0.11, gain: 0.08 });
      } else if (weaponType === "bomb") {
        this.playTone({ type: "triangle", freqStart: 280, freqEnd: 120, duration: 0.12, gain: 0.1 });
      } else {
        this.playTone({ type: "triangle", freqStart: 540, freqEnd: 190, duration: 0.075, gain: 0.09 });
      }
    }

    hit(isCrit = false) {
      if (!this.canPlay("hit", 30)) return;
      if (isCrit) {
        this.playTone({ type: "square", freqStart: 780, freqEnd: 1180, duration: 0.09, gain: 0.1 });
      } else {
        this.playTone({ type: "sine", freqStart: 260, freqEnd: 110, duration: 0.06, gain: 0.09 });
      }
    }

    explode() {
      if (!this.canPlay("explode", 55)) return;
      this.playNoise({ duration: 0.22, gain: 0.18, filterFreq: 650 });
      this.playTone({ type: "sawtooth", freqStart: 130, freqEnd: 38, duration: 0.2, gain: 0.12 });
    }

    pickup(isHeal = false) {
      if (!this.canPlay("pickup", 28)) return;
      if (isHeal) {
        this.playTone({ type: "sine", freqStart: 523, freqEnd: 784, duration: 0.12, gain: 0.1 });
        this.playTone({ type: "sine", freqStart: 659, freqEnd: 1046, duration: 0.14, gain: 0.09, delay: 0.07 });
      } else {
        this.playTone({ type: "sine", freqStart: 660 + Math.random() * 140, freqEnd: 920, duration: 0.055, gain: 0.055 });
      }
    }

    kill() {
      if (!this.canPlay("kill", 60)) return;
      this.playTone({ type: "triangle", freqStart: 440, freqEnd: 660, duration: 0.1, gain: 0.11 });
      this.playTone({ type: "triangle", freqStart: 660, freqEnd: 990, duration: 0.14, gain: 0.11, delay: 0.07 });
    }

    levelUp() {
      if (this.muted || !this.ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this.playTone({ type: "triangle", freqStart: n, freqEnd: n * 1.02, duration: 0.16, gain: 0.11, delay: idx * 0.06 });
      });
    }

    dash() {
      if (!this.canPlay("dash", 80)) return;
      this.playNoise({ duration: 0.1, gain: 0.1, filterFreq: 2200 });
      this.playTone({ type: "sine", freqStart: 320, freqEnd: 640, duration: 0.09, gain: 0.07 });
    }

    gameOver(victory = false) {
      if (this.muted || !this.ctx) return;
      if (victory) {
        [523, 659, 784, 1046, 1318].forEach((n, i) => {
          this.playTone({ type: "triangle", freqStart: n, freqEnd: n, duration: 0.22, gain: 0.12, delay: i * 0.09 });
        });
      } else {
        [392, 349, 311, 240].forEach((n, i) => {
          this.playTone({ type: "sawtooth", freqStart: n, freqEnd: n * 0.92, duration: 0.2, gain: 0.08, delay: i * 0.1 });
        });
      }
    }
  }

  G.sound = new SoundManager();
})(window.ArrowGame);
