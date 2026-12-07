(() => {
  const cfg = window.BIRTHDAY_CONFIG || {};

  // Screen elements
  const screens = {
    welcome: document.getElementById("screen-welcome"),
    dare: document.getElementById("screen-dare"),
    envClosed: document.getElementById("screen-envelope-closed"),
    envOpen: document.getElementById("screen-envelope-open"),
    letter: document.getElementById("screen-letter"),
    memories: document.getElementById("screen-memories")
  };

  function showScreen(targetKey) {
    Object.entries(screens).forEach(([key, el]) => {
      if (!el) return;
      if (key === targetKey) {
        el.hidden = false;
        el.classList.add("active");
      } else {
        el.hidden = true;
        el.classList.remove("active");
      }
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ==================== PERSONALIZATION ====================
  function applyConfig() {
    const nameEl = document.getElementById("welcome-name");
    const dateEl = document.getElementById("welcome-date");
    const greetingEl = document.getElementById("letter-heading");
    const bodyEl = document.getElementById("letter-body");
    const closingEl = document.getElementById("letter-closing");
    const senderEl = document.getElementById("letter-sender");
    const stampEl = document.getElementById("letter-stamp");

    if (nameEl && cfg.recipientName) nameEl.textContent = cfg.recipientName.toUpperCase();
    if (dateEl && cfg.birthDateDisplay) dateEl.textContent = cfg.birthDateDisplay;
    if (greetingEl && cfg.letterGreeting) greetingEl.textContent = cfg.letterGreeting;

    if (bodyEl && Array.isArray(cfg.letterParagraphs)) {
      bodyEl.innerHTML = "";
      cfg.letterParagraphs.forEach((text) => {
        const p = document.createElement("p");
        p.textContent = text;
        bodyEl.appendChild(p);
      });
    }

    if (closingEl && cfg.letterClosing) closingEl.textContent = cfg.letterClosing;
    if (senderEl && cfg.senderName) senderEl.textContent = cfg.senderName;
    if (stampEl && cfg.letterStamp) stampEl.textContent = cfg.letterStamp;

    renderMemories();
  }

  // ==================== MEMORIES GALLERY ====================
  function renderMemories() {
    const grid = document.getElementById("memories-grid");
    if (!grid || !Array.isArray(cfg.photos)) return;

    grid.innerHTML = "";
    cfg.photos.forEach((photo) => {
      const card = document.createElement("div");
      card.className = "polaroid-card";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `Lihat foto ${photo.title}`);

      const tape = document.createElement("div");
      tape.className = "polaroid-tape";

      const frame = document.createElement("div");
      frame.className = "polaroid-frame";

      const img = document.createElement("img");
      img.className = "polaroid-img";
      img.src = photo.src;
      img.alt = photo.title;

      const placeholder = document.createElement("div");
      placeholder.className = "polaroid-placeholder hidden";
      placeholder.innerHTML = `
        <div class="ph-icon">📷💕</div>
        <p class="ph-title">${photo.placeholderHint || photo.title}</p>
        <p class="ph-sub">Siap dipasang fotonya (${photo.src})</p>
      `;

      let hasImage = true;
      img.addEventListener("error", () => {
        hasImage = false;
        img.classList.add("hidden");
        placeholder.classList.remove("hidden");
      });

      frame.appendChild(img);
      frame.appendChild(placeholder);

      const meta = document.createElement("div");
      meta.className = "polaroid-meta";
      meta.innerHTML = `
        <span class="polaroid-badge">${photo.badge || ""}</span>
        <h3 class="polaroid-title">${photo.title || ""}</h3>
        <p class="polaroid-caption">${photo.caption || ""}</p>
      `;

      card.appendChild(tape);
      card.appendChild(frame);
      card.appendChild(meta);

      const openHandler = () => {
        if (!hasImage) return;
        openLightbox(photo);
      };

      card.addEventListener("click", openHandler);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openHandler();
        }
      });

      grid.appendChild(card);
    });
  }

  // Lightbox
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxTitle = document.getElementById("lightbox-title");
  const lightboxCaption = document.getElementById("lightbox-caption");
  const lightboxClose = document.getElementById("lightbox-close");

  function openLightbox(photo) {
    if (!lightbox) return;
    lightboxImg.src = photo.src;
    lightboxImg.alt = photo.title;
    lightboxTitle.textContent = photo.title;
    lightboxCaption.textContent = photo.caption;
    lightbox.classList.remove("hidden");
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.add("hidden");
  }

  lightboxClose?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  // ==================== MUSIC ENGINE (Spotify + MP3 + Built-in Music Box) ====================
  const musicBtn = document.getElementById("music-toggle");
  const musicLabel = document.getElementById("music-label");
  const spotifyDock = document.getElementById("spotify-dock");
  const spotifyClose = document.getElementById("spotify-close");
  const spotifyIframe = document.getElementById("spotify-iframe");
  const spotifyExtLink = document.getElementById("spotify-ext-link");

  if (spotifyIframe && cfg.spotifyEmbedUrl) spotifyIframe.src = cfg.spotifyEmbedUrl;
  if (spotifyExtLink && cfg.spotifyTrackUrl) spotifyExtLink.href = cfg.spotifyTrackUrl;

  let isPlaying = false;
  let audioEl = null;
  let useCustomAudio = false;
  let audioCtx = null;
  let melodyTimer = null;
  let noteIndex = 0;

  function openSpotifyDock() {
    if (!spotifyDock) return;
    spotifyDock.classList.remove("hidden");
    document.body.classList.add("has-spotify-dock");
  }

  function closeSpotifyDock() {
    if (!spotifyDock) return;
    spotifyDock.classList.add("hidden");
    document.body.classList.remove("has-spotify-dock");
  }

  spotifyClose?.addEventListener("click", closeSpotifyDock);

  // If Pikoo taps inside the Spotify iframe to play "About You", stop built-in chime so songs don't clash
  window.addEventListener("blur", () => {
    if (document.activeElement === spotifyIframe) {
      stopMusic();
    }
  });

  // Gentle romantic Happy Birthday + warm chord progression frequencies (Hz)
  const MUSIC_BOX_MELODY = [
    // "Happy birthday to you"
    { f: 392.0, d: 0.35 }, { f: 392.0, d: 0.2 }, { f: 440.0, d: 0.55 },
    { f: 392.0, d: 0.55 }, { f: 523.25, d: 0.55 }, { f: 493.88, d: 1.0 },
    // "Happy birthday to you"
    { f: 392.0, d: 0.35 }, { f: 392.0, d: 0.2 }, { f: 440.0, d: 0.55 },
    { f: 392.0, d: 0.55 }, { f: 587.33, d: 0.55 }, { f: 523.25, d: 1.0 },
    // "Happy birthday dear Pikoo"
    { f: 392.0, d: 0.35 }, { f: 392.0, d: 0.2 }, { f: 783.99, d: 0.55 },
    { f: 659.25, d: 0.55 }, { f: 523.25, d: 0.55 }, { f: 493.88, d: 0.55 }, { f: 440.0, d: 0.9 },
    // "Happy birthday to you"
    { f: 698.46, d: 0.35 }, { f: 698.46, d: 0.2 }, { f: 659.25, d: 0.55 },
    { f: 523.25, d: 0.55 }, { f: 587.33, d: 0.55 }, { f: 523.25, d: 1.25 }
  ];

  function playMusicBoxNote(freq, dur) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const oscOver = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    oscOver.type = "triangle";
    oscOver.frequency.setValueAtTime(freq * 2, now);

    const overGain = audioCtx.createGain();
    overGain.gain.setValueAtTime(0.03, now);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.9);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur * 1.15);

    osc.connect(gain);
    oscOver.connect(overGain);
    overGain.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    oscOver.start(now);
    osc.stop(now + dur * 1.2);
    oscOver.stop(now + dur * 1.2);
  }

  function scheduleNextNote() {
    if (!isPlaying || useCustomAudio) return;
    const item = MUSIC_BOX_MELODY[noteIndex % MUSIC_BOX_MELODY.length];
    playMusicBoxNote(item.f, item.d);
    noteIndex += 1;
    melodyTimer = window.setTimeout(scheduleNextNote, item.d * 920);
  }

  function initCustomAudioCheck() {
    if (!cfg.musicFile) return;
    const testAudio = new Audio();
    testAudio.src = cfg.musicFile;
    testAudio.loop = true;
    testAudio.volume = 0.65;
    testAudio.addEventListener("canplaythrough", () => {
      audioEl = testAudio;
      useCustomAudio = true;
    }, { once: true });
    testAudio.addEventListener("error", () => {
      useCustomAudio = false;
    }, { once: true });
  }

  function startMusic() {
    musicBtn?.classList.remove("hidden");

    // Jika pakai Spotify embed (Kasih Putih) dan tidak ada file MP3 lokal,
    // jangan putar melodi Happy Birthday bawaan agar tidak mengganggu lagu Kasih Putih.
    if (cfg.spotifyEmbedUrl && !useCustomAudio) {
      if (musicLabel) musicLabel.textContent = cfg.musicTitle || "Kasih Putih ♪";
      return;
    }

    if (isPlaying) return;
    isPlaying = true;
    musicBtn?.classList.add("playing");
    if (musicLabel) musicLabel.textContent = cfg.musicTitle || "Playing ♪";

    if (useCustomAudio && audioEl) {
      audioEl.play().catch(() => {
        useCustomAudio = false;
      });
    }
  }

  function startWebAudioMelody() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") audioCtx.resume();
    scheduleNextNote();
  }

  function stopMusic() {
    isPlaying = false;
    musicBtn?.classList.remove("playing");
    if (musicLabel) musicLabel.textContent = "Music Paused";
    if (audioEl) audioEl.pause();
    if (melodyTimer) {
      clearTimeout(melodyTimer);
      melodyTimer = null;
    }
  }

  musicBtn?.addEventListener("click", () => {
    if (cfg.spotifyEmbedUrl && !useCustomAudio) {
      if (spotifyDock && spotifyDock.classList.contains("hidden")) {
        openSpotifyDock();
      } else {
        closeSpotifyDock();
      }
      return;
    }
    if (spotifyDock && spotifyDock.classList.contains("hidden")) {
      openSpotifyDock();
      return;
    }
    if (isPlaying) stopMusic();
    else startMusic();
  });

  // ==================== CONFETTI & FLOATING HEARTS ====================
  const confettiCanvas = document.getElementById("confetti-canvas");
  const ctx = confettiCanvas ? confettiCanvas.getContext("2d") : null;
  let confettiPieces = [];
  let confettiRunning = false;

  function resizeCanvas() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function launchConfetti(count = 70) {
    if (!ctx || !confettiCanvas) return;
    const colors = ["#8C1219", "#D62839", "#F4A3B1", "#E9B949", "#FFF3E6"];
    for (let i = 0; i < count; i += 1) {
      confettiPieces.push({
        x: confettiCanvas.width * (0.15 + Math.random() * 0.7),
        y: confettiCanvas.height * (0.2 + Math.random() * 0.25),
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 7 - 2,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        color: colors[i % colors.length],
        life: 1
      });
    }
    if (!confettiRunning) {
      confettiRunning = true;
      requestAnimationFrame(tickConfetti);
    }
  }

  function tickConfetti() {
    if (!ctx || !confettiCanvas) return;
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    confettiPieces.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22;
      p.rot += p.vrot;
      p.life -= 0.008;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    confettiPieces = confettiPieces.filter((p) => p.life > 0 && p.y < confettiCanvas.height + 20);
    if (confettiPieces.length > 0) {
      requestAnimationFrame(tickConfetti);
    } else {
      confettiRunning = false;
    }
  }

  function spawnFloatingHearts() {
    const layer = document.getElementById("particles-layer");
    if (!layer) return;
    const symbols = ["♥", "♡", "✿", "✦"];
    window.setInterval(() => {
      if (document.hidden) return;
      const el = document.createElement("span");
      el.className = "floating-heart";
      el.textContent = symbols[Math.floor(Math.random() * symbols.length)];
      el.style.left = `${Math.random() * 96}%`;
      el.style.fontSize = `${12 + Math.random() * 14}px`;
      const dur = 7 + Math.random() * 6;
      el.style.animationDuration = `${dur}s`;
      layer.appendChild(el);
      window.setTimeout(() => el.remove(), dur * 1000 + 200);
    }, 1100);
  }

  // ==================== CAKE BLOW INTERACTION ====================
  const cakeBtn = document.getElementById("cake-btn");
  const flames = document.getElementById("candle-flames");
  const cakeInst = document.getElementById("cake-instruction");
  let candlesBlown = false;

  cakeBtn?.addEventListener("click", () => {
    candlesBlown = !candlesBlown;
    if (candlesBlown) {
      flames?.classList.add("blown-out");
      if (cakeInst) {
        cakeInst.textContent = "Yeay! Happy 20th Birthday Pikoo Ndutt! Semoga semua wish-nya terkabul! 🎉💖";
      }
      launchConfetti(95);
    } else {
      flames?.classList.remove("blown-out");
      if (cakeInst) {
        cakeInst.textContent = "Tap lilinnya untuk tiup lilin ulang tahun ke-20!";
      }
    }
  });

  // ==================== NAVIGATION WIRING ====================
  document.getElementById("btn-yes")?.addEventListener("click", () => {
    startMusic();
    openSpotifyDock();
    launchConfetti(55);
    showScreen("envClosed");
  });

  document.getElementById("btn-no")?.addEventListener("click", () => {
    showScreen("dare");
  });

  document.getElementById("btn-back")?.addEventListener("click", () => {
    showScreen("welcome");
  });

  const openEnvelope = () => showScreen("envOpen");
  document.getElementById("btn-open-envelope")?.addEventListener("click", openEnvelope);
  document.getElementById("envelope-closed-trigger")?.addEventListener("click", openEnvelope);

  const openLetter = () => {
    launchConfetti(75);
    showScreen("letter");
  };
  document.getElementById("btn-tap-letter")?.addEventListener("click", openLetter);
  document.getElementById("envelope-open-trigger")?.addEventListener("click", openLetter);

  document.getElementById("btn-to-memories")?.addEventListener("click", () => {
    showScreen("memories");
  });

  document.getElementById("btn-back-env")?.addEventListener("click", () => {
    showScreen("envOpen");
  });

  document.getElementById("btn-back-letter")?.addEventListener("click", () => {
    showScreen("letter");
  });

  document.getElementById("btn-replay")?.addEventListener("click", () => {
    showScreen("welcome");
  });

  // Boot
  applyConfig();
  initCustomAudioCheck();
  spawnFloatingHearts();
})();
