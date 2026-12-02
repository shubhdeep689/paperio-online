/* =========================================================
   PAPER.IO ONLINE MULTIPLAYER CLIENT
   ========================================================= */

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const roundLabelEl = document.getElementById("roundLabel");
const roundTimerEl = document.getElementById("roundTimer");
const roundTimerBox = roundTimerEl.closest(".hud-timer");
const areaDisplay = document.getElementById("area");
const killsDisplay = document.getElementById("kills");
const scoreDisplay = document.getElementById("score");
const playersLeftDisplay = document.getElementById("playersLeft");
const connectionStatusDisplay = document.getElementById("connectionStatus");
const muteToggleBtn = document.getElementById("muteToggleBtn");
const spectateJoinBtn = document.getElementById("spectateJoinBtn");

const announcementBanner = document.getElementById("announcementBanner");
const leaderboardList = document.getElementById("leaderboardList");
const killFeedEl = document.getElementById("killFeed");

const joinDialog = document.getElementById("joinDialog");
const joinForm = document.getElementById("joinForm");
const playerNameInput = document.getElementById("playerNameInput");
const colorPickerEl = document.getElementById("colorPicker");
const patternPickerEl = document.getElementById("patternPicker");
const iconPickerEl = document.getElementById("iconPicker");
const joinStatusText = document.getElementById("joinStatusText");
const joinButton = document.getElementById("joinButton");
const spectateButton = document.getElementById("spectateButton");

const gameOverDialog = document.getElementById("gameOverDialog");
const gameOverForm = document.getElementById("gameOverForm");
const messageText = document.getElementById("messageText");
const finalAreaDisplay = document.getElementById("finalArea");
const finalKillsDisplay = document.getElementById("finalKills");
const finalScoreDisplay = document.getElementById("finalScore");
const spectateAfterDeathButton = document.getElementById("spectateAfterDeathButton");

const podiumDialog = document.getElementById("podiumDialog");
const podiumTitle = document.getElementById("podiumTitle");
const podiumSubtitle = document.getElementById("podiumSubtitle");
const podiumPlacesEl = document.getElementById("podiumPlaces");
const podiumRestEl = document.getElementById("podiumRest");
const podiumCountdownEl = document.getElementById("podiumCountdown");
const podiumReadyBtn = document.getElementById("podiumReadyBtn");

const serverFullDialog = document.getElementById("serverFullDialog");
const serverFullText = document.getElementById("serverFullText");
const retryConnectButton = document.getElementById("retryConnectButton");

/* =========================================================
   WEB AUDIO SYNTH SOUND EFFECTS
   ========================================================= */

class SoundFX {
    constructor() {
        this.ctx = null;
        this.muted = false;
        try {
            this.muted = localStorage.getItem("paperio_muted") === "1";
        } catch (err) {
            this.muted = false;
        }
    }

    ensureContext() {
        if (this.muted) {
            return null;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) {
            return null;
        }
        if (!this.ctx) {
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
        try {
            localStorage.setItem("paperio_muted", this.muted ? "1" : "0");
        } catch (err) {
            // Ignore
        }
    }

    tone(freq, duration, type = "sine", volume = 0.1, delay = 0, slideTo = null) {
        const audio = this.ensureContext();
        if (!audio) {
            return;
        }
        const start = audio.currentTime + delay;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        if (slideTo) {
            osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
        }

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
    }

    playTurn() {
        this.tone(420, 0.035, "triangle", 0.035, 0, 510);
    }

    playCapture(gainedPercent) {
        this.tone(523.25, 0.1, "triangle", 0.09, 0);
        this.tone(659.25, 0.12, "triangle", 0.09, 0.055);
        if (gainedPercent >= 1.5) {
            this.tone(783.99, 0.14, "triangle", 0.1, 0.11);
        }
        if (gainedPercent >= 4) {
            this.tone(1046.5, 0.22, "sine", 0.11, 0.16);
        }
    }

    playKill(bonus = false) {
        this.tone(180, 0.14, "sawtooth", 0.11, 0, 70);
        this.tone(587.33, 0.12, "triangle", 0.1, 0.04);
        this.tone(880, 0.18, "triangle", 0.1, 0.1);
        if (bonus) {
            this.tone(1174.66, 0.24, "sine", 0.11, 0.17);
        }
    }

    playDeath() {
        this.tone(300, 0.16, "sawtooth", 0.12, 0, 110);
        this.tone(180, 0.26, "sawtooth", 0.12, 0.12, 65);
    }

    playTick(urgent = false) {
        this.tone(urgent ? 880 : 660, 0.05, "sine", urgent ? 0.07 : 0.04, 0);
    }

    playRoundEnd() {
        this.tone(523.25, 0.14, "triangle", 0.1, 0);
        this.tone(659.25, 0.14, "triangle", 0.1, 0.11);
        this.tone(783.99, 0.16, "triangle", 0.1, 0.22);
        this.tone(1046.5, 0.34, "sine", 0.12, 0.34);
    }
}

const soundFX = new SoundFX();

function syncMuteButton() {
    muteToggleBtn.setAttribute("aria-pressed", soundFX.muted ? "true" : "false");
    muteToggleBtn.textContent = soundFX.muted ? "🔇 Muted" : "🔊 SFX";
}

muteToggleBtn.addEventListener("click", () => {
    soundFX.setMuted(!soundFX.muted);
    syncMuteButton();
    if (!soundFX.muted) {
        soundFX.playTurn();
    }
});
syncMuteButton();

/* =========================================================
   SKIN CUSTOMIZER OPTIONS
   ========================================================= */

const COLOR_OPTIONS = [
    "#3498db",
    "#e74c3c",
    "#2ecc71",
    "#f1c40f",
    "#9b59b6",
    "#e67e22",
    "#1abc9c",
    "#e84393"
];

const PATTERN_OPTIONS = [
    { id: "solid", label: "Solid" },
    { id: "stripes", label: "Stripes" },
    { id: "dots", label: "Dots" },
    { id: "grid", label: "Grid" },
    { id: "neon", label: "Neon" }
];

const ICON_OPTIONS = [
    { id: "", label: "Plain" },
    { id: "⚡", label: "⚡" },
    { id: "🔥", label: "🔥" },
    { id: "👑", label: "👑" },
    { id: "🦊", label: "🦊" },
    { id: "🐉", label: "🐉" },
    { id: "💀", label: "💀" },
    { id: "🚀", label: "🚀" },
    { id: "🎯", label: "🎯" }
];

const selectedSkin = {
    color: COLOR_OPTIONS[0],
    pattern: "solid",
    icon: ""
};

try {
    const savedName = localStorage.getItem("paperio_nickname");
    if (savedName) {
        playerNameInput.value = savedName;
    }
    const savedColor = localStorage.getItem("paperio_color");
    if (savedColor && COLOR_OPTIONS.includes(savedColor)) {
        selectedSkin.color = savedColor;
    }
    const savedPattern = localStorage.getItem("paperio_pattern");
    if (savedPattern && PATTERN_OPTIONS.some((p) => p.id === savedPattern)) {
        selectedSkin.pattern = savedPattern;
    }
    const savedIcon = localStorage.getItem("paperio_icon");
    if (savedIcon !== null && ICON_OPTIONS.some((i) => i.id === savedIcon)) {
        selectedSkin.icon = savedIcon;
    }
} catch (err) {
    // Ignore storage errors
}

function renderSkinPickers() {
    colorPickerEl.textContent = "";
    for (const hex of COLOR_OPTIONS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "color-swatch";
        btn.style.backgroundColor = hex;
        btn.setAttribute("aria-label", `Select color ${hex}`);
        btn.setAttribute("aria-pressed", selectedSkin.color === hex ? "true" : "false");
        btn.addEventListener("click", () => {
            selectedSkin.color = hex;
            try {
                localStorage.setItem("paperio_color", hex);
            } catch (err) {}
            renderSkinPickers();
        });
        colorPickerEl.appendChild(btn);
    }

    patternPickerEl.textContent = "";
    for (const pat of PATTERN_OPTIONS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "skin-chip";
        btn.textContent = pat.label;
        btn.setAttribute("aria-pressed", selectedSkin.pattern === pat.id ? "true" : "false");
        btn.addEventListener("click", () => {
            selectedSkin.pattern = pat.id;
            try {
                localStorage.setItem("paperio_pattern", pat.id);
            } catch (err) {}
            renderSkinPickers();
        });
        patternPickerEl.appendChild(btn);
    }

    iconPickerEl.textContent = "";
    for (const ic of ICON_OPTIONS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "skin-chip";
        btn.textContent = ic.label;
        btn.setAttribute("aria-pressed", selectedSkin.icon === ic.id ? "true" : "false");
        btn.addEventListener("click", () => {
            selectedSkin.icon = ic.id;
            try {
                localStorage.setItem("paperio_icon", ic.id);
            } catch (err) {}
            renderSkinPickers();
        });
        iconPickerEl.appendChild(btn);
    }
}

renderSkinPickers();

/* =========================================================
   CONFIG & STATE
   ========================================================= */

const config = {
    worldWidth: 2000,
    worldHeight: 2000,
    gridSize: 10,
    playerSize: 14,
    trailWidth: 8,
    baseSize: 180,
    speedPerSec: 180,
    roundDurationMs: 180000
};

const DIRECTIONS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
};

let territoryEngine = new TerritoryEngine(
    config.worldWidth,
    config.worldHeight,
    config.gridSize
);

const playersBySlot = new Map();
const particles = [];
const floatingTexts = [];

let mySlot = null;
let peakAreaPercent = 0;
let lastKnownKills = 0;
let lastKnownScore = 0;
let pendingJoinPayload = null;

let roundNumber = 1;
let roundPhase = "playing";
let roundTimeLeftMs = config.roundDurationMs;
let lastUrgentSecond = null;
let announcementTimer = null;

let cameraX = 0;
let cameraY = 0;
let screenWidth = 0;
let screenHeight = 0;
let lastFrameTime = performance.now();
let lastHudUpdateTime = 0;

function getJoinPayload() {
    const rawName = (playerNameInput.value || "").trim().slice(0, 16);
    if (rawName) {
        try {
            localStorage.setItem("paperio_nickname", rawName);
        } catch (err) {}
    }
    return {
        name: rawName,
        color: selectedSkin.color,
        pattern: selectedSkin.pattern,
        icon: selectedSkin.icon
    };
}

/* =========================================================
   PARTICLES & FLOATING POPUPS
   ========================================================= */

function spawnBurst(x, y, color, count = 20, maxSpeed = 200) {
    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * maxSpeed;
        const life = 0.45 + Math.random() * 0.45;
        particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 3 + Math.random() * 4,
            color,
            life,
            maxLife: life
        });
    }
}

function spawnFloatingText(x, y, text, color = "#0f172a", scale = 1) {
    floatingTexts.push({
        x,
        y,
        text,
        color,
        scale,
        life: 1.2,
        maxLife: 1.2
    });
}

function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
            floatingTexts.splice(i, 1);
            continue;
        }
        ft.y -= 38 * dt;
    }
}

function showAnnouncement(text) {
    if (!text) {
        return;
    }
    announcementBanner.textContent = text;
    announcementBanner.classList.remove("hidden");
    // Restart entrance animation
    announcementBanner.style.animation = "none";
    void announcementBanner.offsetWidth;
    announcementBanner.style.animation = "";

    if (announcementTimer) {
        clearTimeout(announcementTimer);
    }
    announcementTimer = setTimeout(() => {
        announcementBanner.classList.add("hidden");
        announcementTimer = null;
    }, 2600);
}

/* =========================================================
   CANVAS RESIZE
   ========================================================= */

function resizeCanvas() {
    screenWidth = window.innerWidth;
    screenHeight = window.innerHeight;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(screenWidth * dpr);
    canvas.height = Math.floor(screenHeight * dpr);
    canvas.style.width = `${screenWidth}px`;
    canvas.style.height = `${screenHeight}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* =========================================================
   PLAYER HELPERS
   ========================================================= */

function upsertPlayer(serverPlayer) {
    const existing = playersBySlot.get(serverPlayer.slot);
    if (existing) {
        existing.id = serverPlayer.id;
        existing.name = serverPlayer.name;
        existing.color = serverPlayer.color;
        existing.pattern = serverPlayer.pattern || existing.pattern || "solid";
        existing.icon = typeof serverPlayer.icon === "string" ? serverPlayer.icon : existing.icon || "";
        existing.direction = serverPlayer.direction;
        existing.alive = serverPlayer.alive;
        existing.insideTerritory = serverPlayer.insideTerritory;
        existing.kills = serverPlayer.kills ?? existing.kills;
        existing.streak = serverPlayer.streak ?? existing.streak ?? 0;
        existing.score = serverPlayer.score ?? existing.score ?? 0;
        existing.areaPercent = serverPlayer.areaPercent ?? existing.areaPercent;

        if (Array.isArray(serverPlayer.trail)) {
            existing.trail = serverPlayer.trail.slice();
        } else if (existing.insideTerritory) {
            existing.trail = [];
        }

        const jumpDist = Math.hypot(
            serverPlayer.x - existing.displayX,
            serverPlayer.y - existing.displayY
        );
        existing.targetX = serverPlayer.x;
        existing.targetY = serverPlayer.y;

        if (!existing.alive || jumpDist > 85) {
            existing.displayX = serverPlayer.x;
            existing.displayY = serverPlayer.y;
        }
        return existing;
    }

    const created = {
        id: serverPlayer.id,
        slot: serverPlayer.slot,
        name: serverPlayer.name,
        color: serverPlayer.color,
        pattern: serverPlayer.pattern || "solid",
        icon: serverPlayer.icon || "",
        targetX: serverPlayer.x,
        targetY: serverPlayer.y,
        displayX: serverPlayer.x,
        displayY: serverPlayer.y,
        direction: serverPlayer.direction,
        alive: serverPlayer.alive,
        insideTerritory: serverPlayer.insideTerritory,
        trail: Array.isArray(serverPlayer.trail) ? serverPlayer.trail.slice() : [],
        kills: serverPlayer.kills ?? 0,
        streak: serverPlayer.streak ?? 0,
        score: serverPlayer.score ?? 0,
        areaPercent: serverPlayer.areaPercent ?? 0
    };
    playersBySlot.set(serverPlayer.slot, created);
    return created;
}

function getLocalPlayer() {
    if (mySlot === null) {
        return null;
    }
    return playersBySlot.get(mySlot) || null;
}

function getLeaderSlot() {
    let leader = null;
    for (const p of playersBySlot.values()) {
        if (!p.alive) {
            continue;
        }
        if (!leader || p.areaPercent > leader.areaPercent) {
            leader = p;
        }
    }
    return leader && leader.areaPercent > 0 ? leader.slot : null;
}

/* =========================================================
   KILL FEED, TIMER & HUD
   ========================================================= */

function pushKillFeed(text) {
    if (!text) {
        return;
    }
    const toast = document.createElement("div");
    toast.className = "kill-toast";
    toast.textContent = text;
    killFeedEl.appendChild(toast);

    while (killFeedEl.children.length > 4) {
        killFeedEl.removeChild(killFeedEl.firstElementChild);
    }

    setTimeout(() => {
        toast.remove();
    }, 4500);
}

function formatTimer(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function updateRoundTimerHUD() {
    roundLabelEl.textContent = `ROUND ${roundNumber}`;
    roundTimerEl.textContent = formatTimer(roundTimeLeftMs);

    const secsLeft = Math.ceil(roundTimeLeftMs / 1000);
    const isUrgent = roundPhase === "playing" && secsLeft > 0 && secsLeft <= 10;
    roundTimerBox.classList.toggle("urgent", isUrgent);

    if (isUrgent && secsLeft !== lastUrgentSecond) {
        lastUrgentSecond = secsLeft;
        soundFX.playTick(secsLeft <= 3);
        if (secsLeft === 10) {
            showAnnouncement("FINAL 10 SECONDS!");
        }
    } else if (!isUrgent) {
        lastUrgentSecond = null;
    }

    if (podiumDialog.open && roundPhase === "podium") {
        podiumCountdownEl.textContent = `Next round starting in ${Math.max(1, secsLeft)}s...`;
    }
}

function updateHUD() {
    const allPlayers = Array.from(playersBySlot.values());
    const alivePlayers = allPlayers.filter((p) => p.alive);
    const localPlayer = getLocalPlayer();

    updateRoundTimerHUD();
    playersLeftDisplay.textContent = `${alivePlayers.length}/${allPlayers.length}`;

    if (localPlayer && localPlayer.alive) {
        if (localPlayer.areaPercent > peakAreaPercent) {
            peakAreaPercent = localPlayer.areaPercent;
        }
        lastKnownKills = localPlayer.kills;
        lastKnownScore = localPlayer.score;
        areaDisplay.textContent = `${localPlayer.areaPercent.toFixed(1)}%`;
        killsDisplay.textContent = String(localPlayer.kills);
        scoreDisplay.textContent = String(localPlayer.score);
        spectateJoinBtn.classList.add("hidden");
    } else {
        areaDisplay.textContent = "0.0%";
        killsDisplay.textContent = String(lastKnownKills);
        scoreDisplay.textContent = String(lastKnownScore);
        const anyModalOpen =
            joinDialog.open || gameOverDialog.open || podiumDialog.open || serverFullDialog.open;
        if (!anyModalOpen && multiplayer.connected) {
            spectateJoinBtn.classList.remove("hidden");
        } else {
            spectateJoinBtn.classList.add("hidden");
        }
    }

    const sorted = alivePlayers.slice().sort((a, b) => {
        if (b.areaPercent !== a.areaPercent) {
            return b.areaPercent - a.areaPercent;
        }
        return b.kills - a.kills;
    });

    leaderboardList.textContent = "";
    if (sorted.length === 0) {
        const empty = document.createElement("li");
        empty.className = "lb-empty";
        empty.textContent = "Waiting for players...";
        leaderboardList.appendChild(empty);
        return;
    }

    for (const p of sorted.slice(0, 8)) {
        const li = document.createElement("li");
        li.className = p.slot === mySlot ? "lb-row is-me" : "lb-row";

        const swatch = document.createElement("span");
        swatch.className = "lb-swatch";
        swatch.style.backgroundColor = p.color;

        const nameSpan = document.createElement("span");
        nameSpan.className = "lb-name";
        const iconPrefix = p.icon ? `${p.icon} ` : "";
        nameSpan.textContent =
            p.slot === mySlot ? `${iconPrefix}${p.name} (You)` : `${iconPrefix}${p.name}`;

        const scoreSpan = document.createElement("span");
        scoreSpan.className = "lb-score";
        scoreSpan.textContent = `${p.areaPercent.toFixed(1)}%`;

        li.append(swatch, nameSpan, scoreSpan);
        leaderboardList.appendChild(li);
    }
}

/* =========================================================
   PODIUM RENDERING
   ========================================================= */

function showPodium(data) {
    if (joinDialog.open) {
        joinDialog.close("roundEnd");
    }
    if (gameOverDialog.open) {
        gameOverDialog.close("roundEnd");
    }

    podiumTitle.textContent = `ROUND ${data.roundNumber} COMPLETE`;
    const standings = Array.isArray(data.standings) ? data.standings : [];
    const winner = standings[0];
    podiumSubtitle.textContent = winner
        ? `${winner.name} wins Round ${data.roundNumber} with ${winner.areaPercent.toFixed(1)}% territory!`
        : "No scores recorded this round.";

    podiumPlacesEl.textContent = "";
    podiumRestEl.textContent = "";

    const medals = ["🥇", "🥈", "🥉"];
    const top3 = standings.slice(0, 3);
    // Display podium in classic 2nd - 1st - 3rd visual order on desktop if >= 2 players
    const displayOrder =
        top3.length >= 2 ? [top3[1], top3[0], top3[2]].filter(Boolean) : top3;

    for (const entry of displayOrder) {
        const rank = standings.indexOf(entry) + 1;
        const card = document.createElement("div");
        card.className = `podium-slot rank-${rank}`;

        const medal = document.createElement("div");
        medal.className = "podium-medal";
        medal.textContent = medals[rank - 1] || `#${rank}`;

        const badge = document.createElement("div");
        badge.className = "podium-player-badge";
        badge.style.backgroundColor = entry.color;
        badge.textContent = entry.icon || "";

        const name = document.createElement("div");
        name.className = "podium-name";
        name.textContent = entry.slot === mySlot ? `${entry.name} (You)` : entry.name;

        const metrics = document.createElement("div");
        metrics.className = "podium-metrics";
        metrics.textContent = `${entry.areaPercent.toFixed(1)}% · ${entry.kills} kills · ${entry.score} pts`;

        card.append(medal, badge, name, metrics);
        podiumPlacesEl.appendChild(card);
    }

    for (let i = 3; i < standings.length; i++) {
        const entry = standings[i];
        const li = document.createElement("li");
        const left = document.createElement("span");
        left.textContent = `#${i + 1} ${entry.icon ? entry.icon + " " : ""}${entry.name}`;
        const right = document.createElement("span");
        right.textContent = `${entry.areaPercent.toFixed(1)}% · ${entry.kills}K`;
        li.append(left, right);
        podiumRestEl.appendChild(li);
    }

    const localPlayer = getLocalPlayer();
    const alreadyPlaying = localPlayer && localPlayer.alive;
    podiumReadyBtn.disabled = Boolean(alreadyPlaying);
    podiumReadyBtn.textContent = alreadyPlaying ? "AUTO-JOINING NEXT ROUND..." : "PLAY NEXT ROUND";

    if (!podiumDialog.open) {
        podiumDialog.showModal();
    }
}

/* =========================================================
   CAMERA & INTERPOLATION
   ========================================================= */

function updateCamera(dt) {
    let focus = getLocalPlayer();
    if (!focus || !focus.alive) {
        const leaderSlot = getLeaderSlot();
        focus = leaderSlot !== null ? playersBySlot.get(leaderSlot) : null;
    }

    let targetCamX = (config.worldWidth - screenWidth) / 2;
    let targetCamY = (config.worldHeight - screenHeight) / 2;

    if (focus) {
        targetCamX = focus.displayX - screenWidth / 2;
        targetCamY = focus.displayY - screenHeight / 2;
    }

    const overscan = 64;
    if (config.worldWidth + overscan * 2 > screenWidth) {
        targetCamX = Math.max(
            -overscan,
            Math.min(targetCamX, config.worldWidth - screenWidth + overscan)
        );
    } else {
        targetCamX = (config.worldWidth - screenWidth) / 2;
    }

    if (config.worldHeight + overscan * 2 > screenHeight) {
        targetCamY = Math.max(
            -overscan,
            Math.min(targetCamY, config.worldHeight - screenHeight + overscan)
        );
    } else {
        targetCamY = (config.worldHeight - screenHeight) / 2;
    }

    const alpha = Math.min(1, 1 - Math.exp(-12 * dt));
    cameraX += (targetCamX - cameraX) * alpha;
    cameraY += (targetCamY - cameraY) * alpha;
}

function updatePlayersInterpolation(dt) {
    if (roundPhase !== "playing") {
        return;
    }

    const blend = Math.min(1, 1 - Math.exp(-18 * dt));

    for (const player of playersBySlot.values()) {
        if (!player.alive) {
            continue;
        }

        const vec = DIRECTIONS[player.direction];
        if (vec) {
            player.targetX += vec.x * config.speedPerSec * dt;
            player.targetY += vec.y * config.speedPerSec * dt;
        }

        player.displayX += (player.targetX - player.displayX) * blend;
        player.displayY += (player.targetY - player.displayY) * blend;
    }
}

/* =========================================================
   RENDERING
   ========================================================= */

function drawBackground() {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, screenWidth, screenHeight);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-cameraX, -cameraY, config.worldWidth, config.worldHeight);

    const step = 50;
    const startX = Math.max(0, Math.floor(cameraX / step) * step);
    const endX = Math.min(config.worldWidth, cameraX + screenWidth);
    const startY = Math.max(0, Math.floor(cameraY / step) * step);
    const endY = Math.min(config.worldHeight, cameraY + screenHeight);

    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
        ctx.moveTo(x - cameraX, startY - cameraY);
        ctx.lineTo(x - cameraX, endY - cameraY);
    }
    for (let y = startY; y <= endY; y += step) {
        ctx.moveTo(startX - cameraX, y - cameraY);
        ctx.lineTo(endX - cameraX, y - cameraY);
    }
    ctx.stroke();
}

function drawWorldBorder() {
    const w = config.worldWidth;
    const h = config.worldHeight;
    const postSpacing = 50;

    ctx.save();

    ctx.strokeStyle = "rgba(239, 68, 68, 0.22)";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 6;
    ctx.strokeRect(-2, -2, w + 4, h + 4);

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(-2, -2, w + 4, h + 4);
    ctx.setLineDash([]);

    const minVisX = Math.max(0, Math.floor(cameraX / postSpacing) * postSpacing);
    const maxVisX = Math.min(w, Math.ceil((cameraX + screenWidth) / postSpacing) * postSpacing);
    const minVisY = Math.max(0, Math.floor(cameraY / postSpacing) * postSpacing);
    const maxVisY = Math.min(h, Math.ceil((cameraY + screenHeight) / postSpacing) * postSpacing);

    const drawPost = (px, py, size) => {
        const half = size / 2;
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(px - half, py - half, size, size);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(px - half, py - half, size, size);
    };

    if (cameraY <= 20) {
        for (let x = minVisX; x <= maxVisX; x += postSpacing) {
            drawPost(x, -2, x === 0 || x === w ? 14 : 10);
        }
    }
    if (cameraY + screenHeight >= h - 20) {
        for (let x = minVisX; x <= maxVisX; x += postSpacing) {
            drawPost(x, h + 2, x === 0 || x === w ? 14 : 10);
        }
    }
    if (cameraX <= 20) {
        for (let y = minVisY; y <= maxVisY; y += postSpacing) {
            drawPost(-2, y, y === 0 || y === h ? 14 : 10);
        }
    }
    if (cameraX + screenWidth >= w - 20) {
        for (let y = minVisY; y <= maxVisY; y += postSpacing) {
            drawPost(w + 2, y, y === 0 || y === h ? 14 : 10);
        }
    }

    ctx.restore();
}

function drawTrails() {
    for (const player of playersBySlot.values()) {
        if (!player.alive || player.insideTerritory) {
            continue;
        }

        ctx.save();
        ctx.strokeStyle = player.color;
        ctx.globalAlpha = 0.68;
        ctx.lineWidth = config.trailWidth + 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        ctx.beginPath();
        if (player.trail.length > 0) {
            ctx.moveTo(player.trail[0].x, player.trail[0].y);
            for (let i = 1; i < player.trail.length; i++) {
                ctx.lineTo(player.trail[i].x, player.trail[i].y);
            }
            ctx.lineTo(player.displayX, player.displayY);
        } else {
            ctx.moveTo(player.displayX, player.displayY);
            ctx.lineTo(player.displayX, player.displayY);
        }
        ctx.stroke();
        ctx.restore();
    }
}

function drawPlayers(leaderSlot) {
    const size = config.playerSize;

    for (const player of playersBySlot.values()) {
        if (!player.alive) {
            continue;
        }

        const x = player.displayX;
        const y = player.displayY;
        const half = size / 2;

        ctx.save();
        ctx.fillStyle = player.color;
        ctx.fillRect(x - half, y - half, size, size);

        ctx.strokeStyle = player.slot === mySlot ? "#0f172a" : "rgba(15, 23, 42, 0.5)";
        ctx.lineWidth = player.slot === mySlot ? 2.2 : 1.5;
        ctx.strokeRect(x - half, y - half, size, size);

        if (player.icon) {
            ctx.font = "11px Apple Color Emoji, Segoe UI Emoji, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(player.icon, x, y + 0.5);
        } else {
            const vec = DIRECTIONS[player.direction];
            if (vec) {
                ctx.fillStyle = "#ffffff";
                ctx.beginPath();
                ctx.arc(x + vec.x * (half * 0.45), y + vec.y * (half * 0.45), 2.2, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();

        const streakTag = player.streak >= 2 ? ` 🔥${player.streak}` : "";
        const label =
            player.slot === leaderSlot
                ? `👑 ${player.name}${streakTag}`
                : `${player.name}${streakTag}`;
        ctx.font = "700 12px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.94)";
        ctx.strokeText(label, x, y - half - 8);
        ctx.fillStyle = "#0f172a";
        ctx.fillText(label, x, y - half - 8);
    }
}

function drawEffects() {
    ctx.save();
    for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }

    for (const ft of floatingTexts) {
        const alpha = Math.max(0, ft.life / ft.maxLife);
        ctx.globalAlpha = alpha;
        const pxSize = Math.round(14 * ft.scale);
        ctx.font = `800 ${pxSize}px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
}

function drawMinimap() {
    if (screenWidth < 360) {
        return;
    }

    const mapSize = screenWidth <= 640 ? 96 : 136;
    const margin = 14;
    const mapX = screenWidth - mapSize - margin;
    const mapY = screenWidth <= 640 ? margin : screenHeight - mapSize - margin;

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(mapX, mapY, mapSize, mapSize);
    ctx.strokeRect(mapX, mapY, mapSize, mapSize);

    const colorBySlot = new Map();
    for (const p of playersBySlot.values()) {
        colorBySlot.set(p.slot, p.color);
    }

    const sampleStep = 4;
    const scaleX = mapSize / territoryEngine.cols;
    const scaleY = mapSize / territoryEngine.rows;
    ctx.globalAlpha = 0.45;
    for (let gy = 0; gy < territoryEngine.rows; gy += sampleStep) {
        const row = territoryEngine.grid[gy];
        for (let gx = 0; gx < territoryEngine.cols; gx += sampleStep) {
            const val = row[gx];
            if (val <= 0) {
                continue;
            }
            const color = colorBySlot.get(val);
            if (!color) {
                continue;
            }
            ctx.fillStyle = color;
            ctx.fillRect(
                mapX + gx * scaleX,
                mapY + gy * scaleY,
                Math.max(2, sampleStep * scaleX),
                Math.max(2, sampleStep * scaleY)
            );
        }
    }

    ctx.globalAlpha = 1;
    for (const p of playersBySlot.values()) {
        if (!p.alive) {
            continue;
        }
        const px = mapX + (p.displayX / config.worldWidth) * mapSize;
        const py = mapY + (p.displayY / config.worldHeight) * mapSize;

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, p.slot === mySlot ? 4 : 3, 0, Math.PI * 2);
        ctx.fill();

        if (p.slot === mySlot) {
            ctx.strokeStyle = "#0f172a";
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
    }

    ctx.restore();
}

function draw() {
    drawBackground();

    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    territoryEngine.draw(
        ctx,
        Array.from(playersBySlot.values()),
        cameraX,
        cameraY,
        screenWidth,
        screenHeight
    );
    drawWorldBorder();
    drawTrails();
    drawPlayers(getLeaderSlot());
    drawEffects();

    ctx.restore();

    drawMinimap();
}

/* =========================================================
   GAME LOOP
   ========================================================= */

function gameLoop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (roundPhase === "podium") {
        roundTimeLeftMs = Math.max(0, roundTimeLeftMs - dt * 1000);
    }

    updatePlayersInterpolation(dt);
    updateEffects(dt);
    updateCamera(dt);
    draw();

    if (now - lastHudUpdateTime >= 120) {
        lastHudUpdateTime = now;
        updateHUD();
    }

    requestAnimationFrame(gameLoop);
}

/* =========================================================
   MULTIPLAYER EVENT WIRING
   ========================================================= */

multiplayer.on("status", ({ state, text }) => {
    connectionStatusDisplay.dataset.state = state;
    connectionStatusDisplay.textContent = text;
    joinStatusText.textContent =
        state === "connected" ? "Connected to server. Ready to play!" : text;
    joinButton.disabled = state !== "connected";
});

multiplayer.on("pong", (latencyMs) => {
    if (multiplayer.connected) {
        connectionStatusDisplay.dataset.state = "connected";
        connectionStatusDisplay.textContent = `Online · ${latencyMs}ms`;
    }
});

multiplayer.on("welcome", (data) => {
    if (data.config) {
        Object.assign(config, data.config);
        territoryEngine = new TerritoryEngine(
            config.worldWidth,
            config.worldHeight,
            config.gridSize
        );
    }

    if (data.round) {
        roundNumber = data.round.number;
        roundPhase = data.round.phase;
        roundTimeLeftMs = data.round.timeLeftMs;
    }

    if (Array.isArray(data.gridRLE)) {
        territoryEngine.applyRLE(data.gridRLE);
    }

    playersBySlot.clear();
    if (Array.isArray(data.players)) {
        for (const p of data.players) {
            upsertPlayer(p);
        }
    }

    mySlot = data.player.slot;

    if (pendingJoinPayload !== null) {
        const payload = pendingJoinPayload;
        pendingJoinPayload = null;
        multiplayer.sendJoin(payload);
    }

    updateHUD();
});

multiplayer.on("playerJoined", (data) => {
    if (data && data.player) {
        upsertPlayer(data.player);
        updateHUD();
    }
});

multiplayer.on("playerSpawned", (data) => {
    if (!data || !data.player) {
        return;
    }

    if (data.round) {
        roundNumber = data.round.number;
        roundPhase = data.round.phase;
        roundTimeLeftMs = data.round.timeLeftMs;
    }

    territoryEngine.clearPlayer(data.player.slot);
    if (data.base) {
        territoryEngine.createInitialBase(
            data.player.slot,
            data.base.x,
            data.base.y,
            data.base.size
        );
    }

    const player = upsertPlayer(data.player);
    player.displayX = player.targetX;
    player.displayY = player.targetY;
    player.trail = [];

    if (player.slot === mySlot) {
        peakAreaPercent = player.areaPercent;
        lastKnownKills = player.kills;
        lastKnownScore = player.score;
        if (joinDialog.open) joinDialog.close("joined");
        if (gameOverDialog.open) gameOverDialog.close("respawned");
        if (podiumDialog.open) podiumDialog.close("respawned");
        spectateJoinBtn.classList.add("hidden");
    }

    updateHUD();
});

multiplayer.on("state", (data) => {
    if (!data || !Array.isArray(data.players)) {
        return;
    }

    if (typeof data.roundNumber === "number") {
        roundNumber = data.roundNumber;
    }
    if (typeof data.roundPhase === "string") {
        roundPhase = data.roundPhase;
    }
    if (typeof data.timeLeftMs === "number") {
        roundTimeLeftMs = data.timeLeftMs;
    }

    const activeSlots = new Set();
    for (const sp of data.players) {
        activeSlots.add(sp.slot);
        upsertPlayer(sp);
    }

    for (const slot of Array.from(playersBySlot.keys())) {
        if (!activeSlots.has(slot)) {
            territoryEngine.clearPlayer(slot);
            playersBySlot.delete(slot);
        }
    }

    if (Array.isArray(data.trailUpdates)) {
        for (const update of data.trailUpdates) {
            const player = playersBySlot.get(update.slot);
            if (!player || !Array.isArray(update.points)) {
                continue;
            }
            if (update.reset) {
                player.trail = [];
            }
            for (const pt of update.points) {
                player.trail.push({ x: pt.x, y: pt.y });
                territoryEngine.addTrailPoint(player.slot, pt.x, pt.y);
            }
        }
    }
});

multiplayer.on("roundTimer", (data) => {
    if (typeof data.timeLeftMs === "number") {
        roundTimeLeftMs = data.timeLeftMs;
    }
    if (typeof data.phase === "string") {
        roundPhase = data.phase;
    }
    updateRoundTimerHUD();
});

multiplayer.on("roundEnded", (data) => {
    roundPhase = "podium";
    roundNumber = data.roundNumber || roundNumber;
    roundTimeLeftMs = data.nextRoundInMs || 8000;
    soundFX.playRoundEnd();
    showPodium(data);
    updateHUD();
});

multiplayer.on("roundStarted", (data) => {
    territoryEngine.reset();
    particles.length = 0;
    floatingTexts.length = 0;

    if (data.round) {
        roundNumber = data.round.number;
        roundPhase = data.round.phase;
        roundTimeLeftMs = data.round.timeLeftMs;
    }

    if (Array.isArray(data.players)) {
        for (const p of data.players) {
            upsertPlayer(p);
        }
    }

    if (podiumDialog.open) {
        podiumDialog.close("nextRound");
    }
    if (gameOverDialog.open) {
        gameOverDialog.close("nextRound");
    }

    peakAreaPercent = 0;
    lastKnownKills = 0;
    lastKnownScore = 0;
    showAnnouncement(`ROUND ${roundNumber} START!`);
    updateHUD();
});

multiplayer.on("capture", (data) => {
    if (!data || typeof data.slot !== "number") {
        return;
    }
    if (Array.isArray(data.changes)) {
        territoryEngine.applyChanges(data.changes);
    }
    const player = playersBySlot.get(data.slot);
    if (player) {
        player.trail = [];
        player.insideTerritory = true;

        const gained = data.gainedPercent || 0;
        const cx = typeof data.x === "number" ? data.x : player.displayX;
        const cy = typeof data.y === "number" ? data.y : player.displayY;
        spawnBurst(cx, cy, player.color, gained >= 2 ? 18 : 9, 130);

        if (player.slot === mySlot && gained > 0) {
            soundFX.playCapture(gained);
            spawnFloatingText(cx, cy - 16, `+${gained.toFixed(1)}%`, player.color, 1.05);
            if (gained >= 5) {
                spawnFloatingText(cx, cy - 38, "MEGA CAPTURE!", "#eab308", 1.25);
            } else if (gained >= 2) {
                spawnFloatingText(cx, cy - 38, "NICE CAPTURE!", "#0f172a", 1.1);
            }
        }
    }
});

multiplayer.on("playerDied", (data) => {
    if (!data || typeof data.slot !== "number") {
        return;
    }

    territoryEngine.clearPlayer(data.slot);
    const deadPlayer = playersBySlot.get(data.slot);
    const burstColor = data.victimColor || (deadPlayer ? deadPlayer.color : "#ef4444");
    const burstX = typeof data.victimX === "number" ? data.victimX : deadPlayer?.displayX;
    const burstY = typeof data.victimY === "number" ? data.victimY : deadPlayer?.displayY;

    if (typeof burstX === "number" && typeof burstY === "number") {
        spawnBurst(burstX, burstY, burstColor, 28, 220);
    }
    if (Array.isArray(data.victimTrail)) {
        for (let i = 0; i < data.victimTrail.length; i += 3) {
            const pt = data.victimTrail[i];
            spawnBurst(pt.x, pt.y, burstColor, 4, 90);
        }
    }

    if (deadPlayer) {
        deadPlayer.alive = false;
        deadPlayer.trail = [];
        deadPlayer.areaPercent = 0;
        deadPlayer.streak = 0;
    }

    if (typeof data.killerSlot === "number") {
        const killer = playersBySlot.get(data.killerSlot);
        if (killer) {
            killer.kills += 1;
            killer.streak = data.killerStreak || killer.streak + 1;
        }
        if (data.killerSlot === mySlot) {
            soundFX.playKill(Boolean(data.bountyAwarded || data.streakLabel));
            if (typeof burstX === "number" && typeof burstY === "number" && data.bountyAwarded > 0) {
                spawnFloatingText(burstX, burstY - 24, `+${data.bountyAwarded} BOUNTY!`, "#eab308", 1.2);
            }
        }
    }

    if (data.bountyAwarded > 0 && data.killerName) {
        showAnnouncement(`👑 ${data.killerName} CLAIMED LEADER BOUNTY! (+${data.bountyAwarded})`);
    } else if (data.streakLabel && data.killerName) {
        showAnnouncement(`${data.killerName}: ${data.streakLabel}`);
    }

    pushKillFeed(data.reason);

    if (data.slot === mySlot) {
        soundFX.playDeath();
        messageText.textContent = data.reason || "You were eliminated!";
        finalAreaDisplay.textContent = `${peakAreaPercent.toFixed(1)}%`;
        finalKillsDisplay.textContent = String(lastKnownKills);
        finalScoreDisplay.textContent = String(lastKnownScore);
        if (!gameOverDialog.open && !podiumDialog.open) {
            gameOverDialog.showModal();
        }
    }

    updateHUD();
});

multiplayer.on("playerLeft", (data) => {
    if (!data || typeof data.slot !== "number") {
        return;
    }
    territoryEngine.clearPlayer(data.slot);
    playersBySlot.delete(data.slot);
    updateHUD();
});

multiplayer.on("serverFull", (data) => {
    serverFullText.textContent =
        (data && data.message) || "Arena is full. Please try again shortly.";
    if (joinDialog.open) joinDialog.close();
    if (gameOverDialog.open) gameOverDialog.close();
    if (podiumDialog.open) podiumDialog.close();
    if (!serverFullDialog.open) {
        serverFullDialog.showModal();
    }
});

multiplayer.on("disconnected", () => {
    const localPlayer = getLocalPlayer();
    if (localPlayer) {
        localPlayer.alive = false;
    }
    updateHUD();
});

/* =========================================================
   UI & DIALOG HANDLERS
   ========================================================= */

joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    soundFX.ensureContext();
    const payload = getJoinPayload();
    if (!multiplayer.connected) {
        pendingJoinPayload = payload;
        return;
    }
    multiplayer.sendJoin(payload);
});

spectateButton.addEventListener("click", () => {
    joinDialog.close("spectate");
    updateHUD();
});

joinDialog.addEventListener("close", () => {
    joinDialog.returnValue = "";
    updateHUD();
});

gameOverForm.addEventListener("submit", (event) => {
    event.preventDefault();
    soundFX.ensureContext();
    const payload = getJoinPayload();
    if (!multiplayer.connected) {
        pendingJoinPayload = payload;
        return;
    }
    multiplayer.sendJoin(payload);
});

spectateAfterDeathButton.addEventListener("click", () => {
    gameOverDialog.close("spectate");
    updateHUD();
});

gameOverDialog.addEventListener("close", () => {
    gameOverDialog.returnValue = "";
    updateHUD();
});

podiumReadyBtn.addEventListener("click", () => {
    soundFX.ensureContext();
    podiumReadyBtn.disabled = true;
    podiumReadyBtn.textContent = "READY FOR NEXT ROUND!";
    multiplayer.sendJoin(getJoinPayload());
});

podiumDialog.addEventListener("close", () => {
    podiumDialog.returnValue = "";
    updateHUD();
});

spectateJoinBtn.addEventListener("click", () => {
    if (!joinDialog.open) {
        joinDialog.showModal();
    }
});

retryConnectButton.addEventListener("click", () => {
    serverFullDialog.close();
    if (!joinDialog.open) {
        joinDialog.showModal();
    }
    multiplayer.connect();
});

/* =========================================================
   KEYBOARD & TOUCH INPUT
   ========================================================= */

window.addEventListener("keydown", (event) => {
    if (joinDialog.open || gameOverDialog.open || podiumDialog.open || serverFullDialog.open) {
        return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
        return;
    }

    const localPlayer = getLocalPlayer();
    if (!localPlayer || !localPlayer.alive || roundPhase !== "playing") {
        return;
    }

    const key = event.key.toLowerCase();
    let dir = null;

    if (key === "w" || key === "arrowup") {
        dir = "up";
    } else if (key === "s" || key === "arrowdown") {
        dir = "down";
    } else if (key === "a" || key === "arrowleft") {
        dir = "left";
    } else if (key === "d" || key === "arrowright") {
        dir = "right";
    }

    if (dir) {
        event.preventDefault();
        if (!event.repeat) {
            soundFX.playTurn();
            multiplayer.sendInput(dir);
        }
    }
});

let touching = false;
let touchStartX = 0;
let touchStartY = 0;

canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") {
        return;
    }
    soundFX.ensureContext();
    touching = true;
    touchStartX = event.clientX;
    touchStartY = event.clientY;
    try {
        canvas.setPointerCapture(event.pointerId);
    } catch (err) {
        // Ignore
    }
});

canvas.addEventListener("pointermove", (event) => {
    if (!touching) {
        return;
    }
    if (event.pointerType !== "touch" && event.pointerType !== "pen") {
        return;
    }

    const localPlayer = getLocalPlayer();
    if (!localPlayer || !localPlayer.alive || roundPhase !== "playing") {
        return;
    }

    const dx = event.clientX - touchStartX;
    const dy = event.clientY - touchStartY;
    if (Math.hypot(dx, dy) < 20) {
        return;
    }

    const dir =
        Math.abs(dx) > Math.abs(dy)
            ? dx > 0
                ? "right"
                : "left"
            : dy > 0
              ? "down"
              : "up";

    soundFX.playTurn();
    multiplayer.sendInput(dir);
    touchStartX = event.clientX;
    touchStartY = event.clientY;
});

function endTouch(event) {
    if (event.pointerType === "touch" || event.pointerType === "pen") {
        touching = false;
        try {
            canvas.releasePointerCapture(event.pointerId);
        } catch (err) {
            // Ignore
        }
    }
}

canvas.addEventListener("pointerup", endTouch);
canvas.addEventListener("pointercancel", () => {
    touching = false;
});

window.addEventListener("resize", resizeCanvas);

/* =========================================================
   BOOT
   ========================================================= */

resizeCanvas();
cameraX = (config.worldWidth - screenWidth) / 2;
cameraY = (config.worldHeight - screenHeight) / 2;
joinDialog.showModal();
multiplayer.connect();
requestAnimationFrame(gameLoop);
