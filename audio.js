/**
 * Procedural Web Audio synthesizer + Microphone Breath Detector
 * 100% offline, zero external audio assets required.
 */
(function () {
  class SoundEffects {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    _ensureCtx() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setMuted(flag) {
      this.muted = !!flag;
      if (this.muted && window.SpeechReader) {
        window.SpeechReader.stop();
      }
      return this.muted;
    }

    isMuted() {
      return this.muted;
    }

    _tone(freqStart, freqEnd, duration, type = "sine", gainPeak = 0.18, delay = 0) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.02, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    _noise(duration, filterFreq = 800, gainPeak = 0.2, delay = 0, q = 1) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(filterFreq, t0);
      filter.Q.setValueAtTime(q, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + duration + 0.02);
    }

    click() {
      this._tone(580, 740, 0.06, "triangle", 0.12);
    }

    radar() {
      this._tone(960, 1280, 0.12, "sine", 0.12, 0);
      this._tone(1280, 1600, 0.16, "sine", 0.08, 0.08);
    }

    correct() {
      this._tone(523.25, 523.25, 0.11, "triangle", 0.18, 0);
      this._tone(659.25, 659.25, 0.11, "triangle", 0.18, 0.09);
      this._tone(783.99, 783.99, 0.18, "triangle", 0.2, 0.18);
      this._tone(1046.5, 1046.5, 0.28, "sine", 0.16, 0.28);
    }

    wrong() {
      this._tone(260, 175, 0.18, "sawtooth", 0.12, 0);
      this._tone(195, 140, 0.22, "sawtooth", 0.1, 0.12);
    }

    airdrop() {
      this._tone(900, 380, 0.2, "sine", 0.14, 0);
      this._tone(420, 620, 0.12, "triangle", 0.15, 0.16);
    }

    vitcUp() {
      this._tone(523, 784, 0.14, "sine", 0.18, 0);
      this._tone(784, 1046, 0.18, "triangle", 0.16, 0.1);
    }

    zincUp() {
      this._tone(440, 660, 0.12, "triangle", 0.16, 0);
      this._tone(660, 880, 0.18, "triangle", 0.16, 0.09);
    }

    snackBuzzer() {
      this._tone(220, 165, 0.16, "square", 0.1, 0);
      this._tone(180, 130, 0.2, "square", 0.1, 0.13);
    }

    alarm() {
      for (let i = 0; i < 3; i++) {
        const d = i * 0.28;
        this._tone(640, 920, 0.14, "sawtooth", 0.12, d);
        this._tone(920, 620, 0.13, "sawtooth", 0.1, d + 0.14);
      }
    }

    charge() {
      this._tone(280, 620, 0.18, "triangle", 0.16, 0);
      this._tone(520, 980, 0.22, "sine", 0.18, 0.12);
    }

    corkPop() {
      // Crisp cork pop "啵!"
      this._tone(210, 860, 0.085, "sine", 0.26, 0);
      this._noise(0.05, 1800, 0.22, 0.02, 2.2);
    }

    dizzy() {
      this._tone(740, 420, 0.14, "sine", 0.14, 0.04);
      this._tone(420, 680, 0.14, "sine", 0.12, 0.14);
    }

    gulp() {
      // Playful swallow "啊嗚～咕嚕！"
      this._tone(340, 180, 0.11, "sine", 0.22, 0);
      this._tone(240, 440, 0.11, "sine", 0.2, 0.11);
      this._tone(360, 140, 0.14, "triangle", 0.16, 0.2);
    }

    breathTick(progressPct) {
      const f = 220 + (progressPct / 100) * 440;
      this._tone(f, f * 1.08, 0.08, "sine", 0.07, 0);
    }

    burstBoom() {
      // Big energetic shield burst "碰！"
      this._tone(180, 45, 0.45, "triangle", 0.34, 0);
      this._noise(0.38, 650, 0.32, 0, 0.8);
      this._tone(523.25, 1046.5, 0.3, "sine", 0.2, 0.08);
      this._tone(783.99, 1318.5, 0.35, "triangle", 0.18, 0.18);
    }

    tummyAche() {
      // Cartoonish tummy rumble
      this._tone(160, 88, 0.26, "sawtooth", 0.14, 0);
      this._tone(135, 72, 0.32, "sawtooth", 0.14, 0.22);
      this._noise(0.25, 220, 0.16, 0.05, 3);
    }

    burp() {
      // Cute bubble burp "嗝～" + sparkly stars
      this._tone(190, 110, 0.18, "sawtooth", 0.14, 0);
      this._tone(130, 260, 0.16, "triangle", 0.16, 0.14);
      this._tone(880, 1320, 0.18, "sine", 0.12, 0.32);
      this._tone(1046, 1568, 0.22, "sine", 0.12, 0.44);
    }

    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._tone(n, n, idx === 3 ? 0.45 : 0.14, "triangle", 0.18, idx * 0.11);
      });
      this._tone(1318.5, 1318.5, 0.5, "sine", 0.14, 0.44);
    }

    iceSlide() {
      // Smooth ice slide "咻——啪！"
      this._noise(0.28, 1200, 0.16, 0, 1.4);
      this._tone(360, 920, 0.22, "sine", 0.14, 0.02);
      this._tone(720, 1180, 0.08, "triangle", 0.22, 0.23);
    }

    lockClick() {
      // Sci-fi two-stage physical dock "喀嚓！"
      this._tone(420, 260, 0.06, "square", 0.16, 0);
      this._tone(980, 1480, 0.09, "triangle", 0.2, 0.07);
      this._tone(1320, 1760, 0.14, "sine", 0.12, 0.13);
    }

    stampThud() {
      // Confident stamp thud + confirmation chime
      this._tone(160, 62, 0.16, "triangle", 0.3, 0);
      this._noise(0.07, 420, 0.2, 0, 1.2);
      this._tone(659.25, 880, 0.15, "sine", 0.16, 0.12);
    }

    antibodyPew() {
      // Sci-fi sniper Y-antibody shot "咻！咻！"
      this._tone(1280, 440, 0.12, "sine", 0.16, 0);
      this._tone(1480, 560, 0.14, "triangle", 0.14, 0.09);
    }

    crateOpen() {
      // Tech supply crate unlock arpeggio
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        this._tone(freq, freq * 1.02, 0.16, "sine", 0.14, i * 0.06);
      });
    }

    powerUp() {
      // Rising full-heal squad energy surge
      [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((freq, i) => {
        this._tone(freq, freq * 1.04, 0.18, "triangle", 0.15, i * 0.07);
      });
    }

    highFive() {
      // Warm upbeat high-five clap & harmony
      this._noise(0.08, 1500, 0.24, 0, 1.0);
      this._tone(523.25, 523.25, 0.22, "sine", 0.16, 0.04);
      this._tone(659.25, 659.25, 0.22, "sine", 0.15, 0.06);
      this._tone(783.99, 783.99, 0.28, "triangle", 0.15, 0.08);
    }

    drumrollReveal() {
      // Suspense snare roll followed by bright reveal chord
      for (let i = 0; i < 6; i++) {
        this._noise(0.05, 900 + i * 90, 0.09 + i * 0.015, i * 0.075, 1.6);
        this._tone(180 + i * 25, 180 + i * 25, 0.05, "triangle", 0.08, i * 0.075);
      }
      this._tone(523.25, 523.25, 0.4, "triangle", 0.18, 0.48);
      this._tone(659.25, 659.25, 0.4, "sine", 0.16, 0.5);
      this._tone(783.99, 783.99, 0.45, "sine", 0.16, 0.52);
      this._tone(1046.5, 1046.5, 0.55, "triangle", 0.2, 0.55);
    }
  }

  class SpeechReader {
    constructor() {
      this.speaking = false;
    }

    isSupported() {
      return (
        typeof window.speechSynthesis !== "undefined" &&
        typeof window.SpeechSynthesisUtterance !== "undefined"
      );
    }

    stop() {
      this.speaking = false;
      if (!this.isSupported()) return;
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    speak(text) {
      const cleaned = String(text || "").trim();
      if (!cleaned) return { ok: false, reason: "沒有可朗讀的文字內容" };
      if (window.SoundFX && window.SoundFX.isMuted()) {
        return { ok: false, reason: "目前為靜音狀態" };
      }
      if (!this.isSupported()) {
        return { ok: false, reason: "此瀏覽器不支援離線語音朗讀，請直接使用畫面文字與圖片互動" };
      }
      try {
        this.stop();
        const utter = new window.SpeechSynthesisUtterance(cleaned);
        utter.lang = "zh-TW";
        utter.rate = 0.96;
        utter.pitch = 1.05;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const zhVoice =
          voices.find((v) => /^zh[-_]?TW/i.test(v.lang)) ||
          voices.find((v) => /^zh[-_]?Hant/i.test(v.lang)) ||
          voices.find((v) => /^zh/i.test(v.lang));
        if (zhVoice) utter.voice = zhVoice;
        this.speaking = true;
        utter.onend = () => {
          this.speaking = false;
        };
        utter.onerror = () => {
          this.speaking = false;
        };
        window.speechSynthesis.speak(utter);
        return { ok: true };
      } catch (_) {
        this.speaking = false;
        return { ok: false, reason: "語音引擎暫時無法啟動，請稍後再試" };
      }
    }
  }

  class MicBreathDetector {
    constructor() {
      this.stream = null;
      this.ctx = null;
      this.analyser = null;
      this.data = null;
      this.rafId = null;
      this.active = false;
    }

    async start(onLevel) {
      this.stop();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return { ok: false, reason: "此瀏覽器環境不支援麥克風收音，請直接使用下方「按住集氣」按鈕！" };
      }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
        });
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        const src = this.ctx.createMediaStreamSource(this.stream);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        src.connect(this.analyser);
        this.data = new Uint8Array(this.analyser.fftSize);
        this.active = true;

        const loop = () => {
          if (!this.active) return;
          this.analyser.getByteTimeDomainData(this.data);
          let sumSq = 0;
          for (let i = 0; i < this.data.length; i++) {
            const v = (this.data[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / this.data.length);
          const level = Math.min(100, Math.round(rms * 280));
          onLevel(level);
          this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
        return { ok: true };
      } catch (err) {
        this.stop();
        return {
          ok: false,
          reason: "未取得麥克風權限（或離線開啟限制），沒關係！直接用大按鈕集氣一樣超好玩！",
        };
      }
    }

    stop() {
      this.active = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {});
        this.ctx = null;
      }
      this.analyser = null;
      this.data = null;
    }
  }

  window.SoundFX = new SoundEffects();
  window.SpeechReader = new SpeechReader();
  window.MicBreathDetector = new MicBreathDetector();
})();
