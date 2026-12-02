const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");
const TerritoryEngine = require("../territory.js");

const PORT = Number(process.env.PORT) || 8080;

const WORLD_WIDTH = 2000;
const WORLD_HEIGHT = 2000;
const GRID_SIZE = 10;
const PLAYER_SIZE = 14;
const TRAIL_WIDTH = 8;
const BASE_SIZE = 180;
const SELF_COLLISION_IGNORE = 10;

const TICK_RATE = 30;
const TICK_MS = 1000 / TICK_RATE;
const PLAYER_SPEED_PER_SEC = 180;
const STEP_PER_TICK = PLAYER_SPEED_PER_SEC / TICK_RATE; // 6px (< GRID_SIZE 10)

const ROUND_DURATION_MS = Number(process.env.ROUND_DURATION_MS) || 3 * 60 * 1000;
const PODIUM_DURATION_MS = Number(process.env.PODIUM_DURATION_MS) || 8000;
const LEADER_BOUNTY_POINTS = 250;

const MAX_PLAYERS = 8;

const PLAYER_SLOTS = [
    { slot: 1, color: "#3498db" },
    { slot: 2, color: "#e74c3c" },
    { slot: 3, color: "#2ecc71" },
    { slot: 4, color: "#f1c40f" },
    { slot: 5, color: "#9b59b6" },
    { slot: 6, color: "#e67e22" },
    { slot: 7, color: "#1abc9c" },
    { slot: 8, color: "#e84393" }
];

const ALLOWED_COLORS = new Set([
    "#3498db",
    "#e74c3c",
    "#2ecc71",
    "#f1c40f",
    "#9b59b6",
    "#e67e22",
    "#1abc9c",
    "#e84393"
]);

const ALLOWED_PATTERNS = new Set(["solid", "stripes", "dots", "grid", "neon"]);
const ALLOWED_ICONS = new Set(["", "⚡", "🔥", "👑", "🦊", "🐉", "💀", "🚀", "🎯"]);

const DIRECTIONS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
};

const OPPOSITE = {
    up: "down",
    down: "up",
    left: "right",
    right: "left"
};

const PUBLIC_ROOT = path.resolve(__dirname, "..");
const STATIC_FILES = new Map([
    ["/", { file: "index.php", type: "text/html; charset=utf-8" }],
    ["/index.php", { file: "index.php", type: "text/html; charset=utf-8" }],
    ["/index.html", { file: "index.php", type: "text/html; charset=utf-8" }],
    ["/style.css", { file: "style.css", type: "text/css; charset=utf-8" }],
    ["/territory.js", { file: "territory.js", type: "application/javascript; charset=utf-8" }],
    ["/multiplayer.js", { file: "multiplayer.js", type: "application/javascript; charset=utf-8" }],
    ["/game.js", { file: "game.js", type: "application/javascript; charset=utf-8" }]
]);

const server = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];

    if (reqPath === "/health") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
            JSON.stringify({
                ok: true,
                players: players.size,
                maxPlayers: MAX_PLAYERS,
                roundNumber,
                roundPhase
            })
        );
        return;
    }

    const entry = STATIC_FILES.get(reqPath);
    if (!entry) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
    }

    const filePath = path.join(PUBLIC_ROOT, entry.file);
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Failed to load resource");
            return;
        }
        res.writeHead(200, {
            "Content-Type": entry.type,
            "Cache-Control": "no-store"
        });
        res.end(data);
    });
});

const wss = new WebSocket.Server({ server });

const territoryEngine = new TerritoryEngine(WORLD_WIDTH, WORLD_HEIGHT, GRID_SIZE);
const players = new Map(); // id -> player
let tickCounter = 0;

let roundNumber = 1;
let roundPhase = "playing"; // "playing" | "podium"
let roundStarted = false;
let roundEndsAt = Date.now() + ROUND_DURATION_MS;
let podiumEndsAt = 0;

function sanitizeName(rawName, slot) {
    if (typeof rawName !== "string") {
        return `Player ${slot}`;
    }
    const cleaned = rawName.replace(/[\r\n\t<>]/g, "").trim().slice(0, 16);
    return cleaned || `Player ${slot}`;
}

function sanitizeColor(rawColor, fallback) {
    if (typeof rawColor === "string" && ALLOWED_COLORS.has(rawColor.toLowerCase())) {
        return rawColor.toLowerCase();
    }
    return fallback;
}

function sanitizePattern(rawPattern) {
    if (typeof rawPattern === "string" && ALLOWED_PATTERNS.has(rawPattern)) {
        return rawPattern;
    }
    return "solid";
}

function sanitizeIcon(rawIcon) {
    if (typeof rawIcon === "string" && ALLOWED_ICONS.has(rawIcon)) {
        return rawIcon;
    }
    return "";
}

function getStreakLabel(streak) {
    if (streak === 2) return "DOUBLE KILL!";
    if (streak === 3) return "TRIPLE KILL!";
    if (streak === 4) return "DOMINATING!";
    if (streak >= 5) return "UNSTOPPABLE!";
    return "";
}

function getRoundTimeLeftMs() {
    if (roundPhase === "podium") {
        return Math.max(0, podiumEndsAt - Date.now());
    }
    if (!roundStarted) {
        return ROUND_DURATION_MS;
    }
    return Math.max(0, roundEndsAt - Date.now());
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointToSegmentDistance(point, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) {
        return distance(point, a);
    }
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function chooseSpawnPoint() {
    const candidates = [
        { x: 500, y: 500 },
        { x: 1500, y: 500 },
        { x: 500, y: 1500 },
        { x: 1500, y: 1500 },
        { x: 1000, y: 400 },
        { x: 1000, y: 1600 },
        { x: 400, y: 1000 },
        { x: 1600, y: 1000 },
        { x: 1000, y: 1000 }
    ];

    const alivePlayers = Array.from(players.values()).filter((p) => p.alive);
    let best = candidates[0];
    let bestScore = -Infinity;

    for (const candidate of candidates) {
        let minDist = 1000;
        for (const other of alivePlayers) {
            const d = distance(candidate, other);
            if (d < minDist) {
                minDist = d;
            }
        }

        const cellOwner = territoryEngine.getOwnerAt(candidate.x, candidate.y);
        const occupiedPenalty = cellOwner > 0 ? 150 : 0;
        const score = minDist - occupiedPenalty + Math.random() * 20;

        if (score > bestScore) {
            bestScore = score;
            best = candidate;
        }
    }

    const dxToCenter = WORLD_WIDTH / 2 - best.x;
    const dyToCenter = WORLD_HEIGHT / 2 - best.y;
    let direction = "right";
    if (Math.abs(dxToCenter) >= Math.abs(dyToCenter)) {
        direction = dxToCenter >= 0 ? "right" : "left";
    } else {
        direction = dyToCenter >= 0 ? "down" : "up";
    }

    return { x: best.x, y: best.y, direction };
}

function computeScore(player) {
    return Math.round(player.areaPercent * 100) + player.kills * 150 + player.bountyPoints;
}

function serializePlayer(player, includeTrail = false) {
    const base = {
        id: player.id,
        slot: player.slot,
        name: player.name,
        color: player.color,
        pattern: player.pattern,
        icon: player.icon,
        x: Math.round(player.x * 100) / 100,
        y: Math.round(player.y * 100) / 100,
        direction: player.direction,
        alive: player.alive,
        insideTerritory: player.insideTerritory,
        kills: player.kills,
        streak: player.streak,
        bountyPoints: player.bountyPoints,
        score: computeScore(player),
        areaPercent: Math.round(player.areaPercent * 100) / 100
    };
    if (includeTrail) {
        base.trail = player.trail;
    }
    return base;
}

function updateAreaPercents() {
    const counts = territoryEngine.getAreaCounts();
    const totalCells = territoryEngine.cols * territoryEngine.rows;
    for (const player of players.values()) {
        const cells = counts.get(player.slot) || 0;
        player.areaPercent = (cells / totalCells) * 100;
    }
}

function getCurrentLeaderSlot() {
    let leader = null;
    for (const p of players.values()) {
        if (!p.alive || p.areaPercent <= 0) {
            continue;
        }
        if (!leader || p.areaPercent > leader.areaPercent) {
            leader = p;
        }
    }
    return leader ? leader.slot : null;
}

function broadcast(data, excludeWs = null) {
    const payload = JSON.stringify(data);
    for (const client of wss.clients) {
        if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    }
}

function spawnPlayerInArena(player) {
    const spawn = chooseSpawnPoint();
    player.x = spawn.x;
    player.y = spawn.y;
    player.previousX = spawn.x;
    player.previousY = spawn.y;
    player.direction = spawn.direction;
    player.inputQueue = [];
    player.alive = true;
    player.insideTerritory = true;
    player.trail = [];
    player.streak = 0;

    if (!roundStarted && roundPhase === "playing") {
        roundStarted = true;
        roundEndsAt = Date.now() + ROUND_DURATION_MS;
    }

    territoryEngine.clearPlayer(player.slot);
    territoryEngine.createInitialBase(player.slot, player.x, player.y, BASE_SIZE);
    updateAreaPercents();

    broadcast({
        type: "playerSpawned",
        player: serializePlayer(player, true),
        base: { x: player.x, y: player.y, size: BASE_SIZE },
        round: {
            number: roundNumber,
            phase: roundPhase,
            timeLeftMs: getRoundTimeLeftMs(),
            durationMs: ROUND_DURATION_MS
        }
    });
}

function killPlayer(player, killer, reason) {
    if (!player.alive) {
        return;
    }

    const victimWasLeader = getCurrentLeaderSlot() === player.slot;
    const deathX = Math.round(player.x * 100) / 100;
    const deathY = Math.round(player.y * 100) / 100;
    const victimColor = player.color;
    const victimTrail = player.trail.slice();

    player.alive = false;
    player.trail = [];
    player.inputQueue = [];
    player.areaPercent = 0;
    player.streak = 0;

    let killerStreak = 0;
    let streakLabel = "";
    let bountyAwarded = 0;

    if (killer && killer.slot !== player.slot && killer.alive) {
        killer.kills += 1;
        killer.streak += 1;
        killerStreak = killer.streak;
        streakLabel = getStreakLabel(killerStreak);
        if (victimWasLeader) {
            bountyAwarded = LEADER_BOUNTY_POINTS;
            killer.bountyPoints += bountyAwarded;
        }
    }

    territoryEngine.clearPlayer(player.slot);

    broadcast({
        type: "playerDied",
        slot: player.slot,
        name: player.name,
        victimColor,
        victimX: deathX,
        victimY: deathY,
        victimTrail,
        victimWasLeader,
        killerSlot: killer ? killer.slot : null,
        killerName: killer ? killer.name : null,
        killerStreak,
        streakLabel,
        bountyAwarded,
        reason
    });
}

function checkTrailCollision(player) {
    const collisionDistance = PLAYER_SIZE / 2 + TRAIL_WIDTH / 2;

    for (const owner of players.values()) {
        if (!owner.alive || owner.trail.length < 2) {
            continue;
        }

        let limit = owner.trail.length - 1;
        if (owner.slot === player.slot) {
            limit = Math.max(0, owner.trail.length - SELF_COLLISION_IGNORE);
        }

        for (let i = 0; i < limit; i++) {
            const d = pointToSegmentDistance(player, owner.trail[i], owner.trail[i + 1]);
            if (d <= collisionDistance) {
                return owner;
            }
        }
    }

    return null;
}

function resolvePlayerCombat() {
    const alivePlayers = Array.from(players.values()).filter((p) => p.alive);
    const pendingKills = [];

    for (let i = 0; i < alivePlayers.length; i++) {
        for (let j = i + 1; j < alivePlayers.length; j++) {
            const a = alivePlayers[i];
            const b = alivePlayers[j];

            if (!a.alive || !b.alive) {
                continue;
            }

            const currentDistance = Math.hypot(a.x - b.x, a.y - b.y);
            if (currentDistance > PLAYER_SIZE) {
                continue;
            }

            const previousDistance = Math.hypot(a.previousX - b.previousX, a.previousY - b.previousY);
            if (currentDistance >= previousDistance) {
                continue;
            }

            const aMoveX = a.x - a.previousX;
            const aMoveY = a.y - a.previousY;
            const bMoveX = b.x - b.previousX;
            const bMoveY = b.y - b.previousY;

            const dx = b.x - a.x;
            const dy = b.y - a.y;

            const aTowardB = aMoveX * dx + aMoveY * dy;
            const bTowardA = bMoveX * -dx + bMoveY * -dy;

            if (aTowardB > 0 && bTowardA > 0) {
                pendingKills.push({ victim: a, killer: b, reason: `${a.name} collided head-on with ${b.name}!` });
                pendingKills.push({ victim: b, killer: a, reason: `${b.name} collided head-on with ${a.name}!` });
            } else if (aTowardB > 0 && bTowardA <= 0) {
                pendingKills.push({ victim: b, killer: a, reason: `${a.name} eliminated ${b.name}!` });
            } else if (bTowardA > 0 && aTowardB <= 0) {
                pendingKills.push({ victim: a, killer: b, reason: `${b.name} eliminated ${a.name}!` });
            } else {
                const aMovement = Math.hypot(aMoveX, aMoveY);
                const bMovement = Math.hypot(bMoveX, bMoveY);
                if (aMovement > bMovement) {
                    pendingKills.push({ victim: b, killer: a, reason: `${a.name} eliminated ${b.name}!` });
                } else if (bMovement > aMovement) {
                    pendingKills.push({ victim: a, killer: b, reason: `${b.name} eliminated ${a.name}!` });
                } else {
                    pendingKills.push({ victim: a, killer: b, reason: `${a.name} collided with ${b.name}!` });
                    pendingKills.push({ victim: b, killer: a, reason: `${b.name} collided with ${a.name}!` });
                }
            }
        }
    }

    for (const item of pendingKills) {
        killPlayer(item.victim, item.killer, item.reason);
    }
}

function finishRound() {
    roundPhase = "podium";
    podiumEndsAt = Date.now() + PODIUM_DURATION_MS;
    updateAreaPercents();

    const standings = Array.from(players.values())
        .filter((p) => p.participatedInRound || p.alive || p.kills > 0)
        .map((p) => ({
            slot: p.slot,
            name: p.name,
            color: p.color,
            pattern: p.pattern,
            icon: p.icon,
            areaPercent: Math.round(p.areaPercent * 100) / 100,
            kills: p.kills,
            bountyPoints: p.bountyPoints,
            score: computeScore(p),
            alive: p.alive
        }))
        .sort((a, b) => {
            if (b.areaPercent !== a.areaPercent) return b.areaPercent - a.areaPercent;
            if (b.kills !== a.kills) return b.kills - a.kills;
            return b.score - a.score;
        });

    broadcast({
        type: "roundEnded",
        roundNumber,
        standings,
        nextRoundInMs: PODIUM_DURATION_MS
    });
}

function startNextRound() {
    roundNumber += 1;
    roundPhase = "playing";
    territoryEngine.reset();

    const toRespawn = [];
    for (const player of players.values()) {
        const shouldAutoSpawn = player.alive || player.autoRespawnNextRound;
        player.alive = false;
        player.trail = [];
        player.inputQueue = [];
        player.kills = 0;
        player.streak = 0;
        player.bountyPoints = 0;
        player.areaPercent = 0;
        player.participatedInRound = false;
        player.autoRespawnNextRound = false;
        if (shouldAutoSpawn) {
            toRespawn.push(player);
        }
    }

    roundStarted = toRespawn.length > 0;
    roundEndsAt = Date.now() + ROUND_DURATION_MS;

    broadcast({
        type: "roundStarted",
        round: {
            number: roundNumber,
            phase: roundPhase,
            timeLeftMs: ROUND_DURATION_MS,
            durationMs: ROUND_DURATION_MS
        },
        players: Array.from(players.values()).map((p) => serializePlayer(p, true))
    });

    for (const player of toRespawn) {
        player.participatedInRound = true;
        spawnPlayerInArena(player);
    }
}

function stepSimulation() {
    tickCounter += 1;

    if (roundPhase === "podium") {
        if (Date.now() >= podiumEndsAt) {
            startNextRound();
        } else if (players.size > 0 && tickCounter % 5 === 0) {
            broadcast({
                type: "roundTimer",
                phase: roundPhase,
                roundNumber,
                timeLeftMs: getRoundTimeLeftMs()
            });
        }
        return;
    }

    if (roundStarted && Date.now() >= roundEndsAt) {
        finishRound();
        return;
    }

    if (players.size === 0) {
        roundStarted = false;
        return;
    }

    const alivePlayers = Array.from(players.values()).filter((p) => p.alive);
    const turnedSlots = new Set();

    // 1. Advance all alive players
    for (const player of alivePlayers) {
        player.previousX = player.x;
        player.previousY = player.y;

        if (player.inputQueue.length > 0) {
            const nextDir = player.inputQueue.shift();
            if (nextDir && OPPOSITE[player.direction] !== nextDir && nextDir !== player.direction) {
                player.direction = nextDir;
                turnedSlots.add(player.slot);
            }
        }

        const vec = DIRECTIONS[player.direction];
        player.x += vec.x * STEP_PER_TICK;
        player.y += vec.y * STEP_PER_TICK;

        if (
            player.x <= PLAYER_SIZE / 2 ||
            player.x >= WORLD_WIDTH - PLAYER_SIZE / 2 ||
            player.y <= PLAYER_SIZE / 2 ||
            player.y >= WORLD_HEIGHT - PLAYER_SIZE / 2
        ) {
            killPlayer(player, null, `${player.name} hit the world border!`);
        }
    }

    // 2. Trail collisions
    const trailKills = [];
    for (const player of alivePlayers) {
        if (!player.alive) {
            continue;
        }
        const hitOwner = checkTrailCollision(player);
        if (hitOwner) {
            if (hitOwner.slot === player.slot) {
                trailKills.push({
                    victim: player,
                    killer: null,
                    reason: `${player.name} crossed their own trail!`
                });
            } else {
                trailKills.push({
                    victim: hitOwner,
                    killer: player,
                    reason: `${player.name} cut ${hitOwner.name}'s trail!`
                });
            }
        }
    }

    for (const item of trailKills) {
        killPlayer(item.victim, item.killer, item.reason);
    }

    // 3. Trail generation & territory capture
    const trailUpdates = [];
    let territoryChanged = false;
    const totalCells = territoryEngine.cols * territoryEngine.rows;

    for (const player of alivePlayers) {
        if (!player.alive) {
            continue;
        }

        const inside = territoryEngine.isInsideTerritory(player.slot, player.x, player.y);

        if (!inside && player.insideTerritory) {
            const startPoint = { x: player.previousX, y: player.previousY };
            const currPoint = { x: player.x, y: player.y };
            player.trail = [startPoint, currPoint];
            territoryEngine.addTrailPoint(player.slot, player.x, player.y);
            player.insideTerritory = false;

            trailUpdates.push({
                slot: player.slot,
                reset: true,
                points: [startPoint, currPoint]
            });
        } else if (!inside && !player.insideTerritory) {
            territoryEngine.addTrailPoint(player.slot, player.x, player.y);
            const last = player.trail[player.trail.length - 1];
            const distFromLast = last ? distance(last, player) : Infinity;

            if (!last || turnedSlots.has(player.slot) || distFromLast >= GRID_SIZE) {
                const pt = { x: player.x, y: player.y };
                player.trail.push(pt);
                trailUpdates.push({
                    slot: player.slot,
                    reset: false,
                    points: [pt]
                });
            }
        } else if (inside && !player.insideTerritory) {
            player.trail.push({ x: player.x, y: player.y });
            territoryEngine.markTrail(player.slot, player.trail);
            const result = territoryEngine.capture(player.slot);

            player.trail = [];
            player.insideTerritory = true;
            territoryChanged = true;

            const gainedPercent = Math.round(((result.captured / totalCells) * 100) * 100) / 100;

            broadcast({
                type: "capture",
                slot: player.slot,
                gainedPercent,
                x: Math.round(player.x * 100) / 100,
                y: Math.round(player.y * 100) / 100,
                changes: result.changes
            });

            for (const other of players.values()) {
                if (!other.alive || other.slot === player.slot) {
                    continue;
                }
                if (territoryEngine.getArea(other.slot) === 0) {
                    killPlayer(
                        other,
                        player,
                        `${player.name} captured all of ${other.name}'s territory!`
                    );
                }
            }
        }
    }

    // 4. Body-to-body combat
    resolvePlayerCombat();

    if (territoryChanged || trailKills.length > 0) {
        updateAreaPercents();
    }

    // 5. Broadcast authoritative tick state + round timer
    broadcast({
        type: "state",
        tick: tickCounter,
        roundNumber,
        roundPhase,
        timeLeftMs: getRoundTimeLeftMs(),
        players: Array.from(players.values()).map((p) => serializePlayer(p, false)),
        trailUpdates
    });
}

wss.on("connection", (ws) => {
    const usedSlots = new Set(Array.from(players.values()).map((p) => p.slot));
    const availableSlot = PLAYER_SLOTS.find((s) => !usedSlots.has(s.slot));

    if (!availableSlot) {
        ws.send(
            JSON.stringify({
                type: "serverFull",
                message: `Arena is full (${MAX_PLAYERS}/${MAX_PLAYERS} players). Please try again shortly.`
            })
        );
        ws.close();
        return;
    }

    const playerId = crypto.randomUUID();
    const player = {
        id: playerId,
        slot: availableSlot.slot,
        name: `Player ${availableSlot.slot}`,
        color: availableSlot.color,
        pattern: "solid",
        icon: "",
        ws,
        isAliveSocket: true,
        x: WORLD_WIDTH / 2,
        y: WORLD_HEIGHT / 2,
        previousX: WORLD_WIDTH / 2,
        previousY: WORLD_HEIGHT / 2,
        direction: "right",
        inputQueue: [],
        alive: false,
        insideTerritory: true,
        trail: [],
        kills: 0,
        streak: 0,
        bountyPoints: 0,
        areaPercent: 0,
        participatedInRound: false,
        autoRespawnNextRound: false
    };

    players.set(playerId, player);
    console.log(`🟢 Connected slot ${player.slot} (${playerId})`);

    updateAreaPercents();

    ws.send(
        JSON.stringify({
            type: "welcome",
            config: {
                worldWidth: WORLD_WIDTH,
                worldHeight: WORLD_HEIGHT,
                gridSize: GRID_SIZE,
                playerSize: PLAYER_SIZE,
                trailWidth: TRAIL_WIDTH,
                baseSize: BASE_SIZE,
                tickRate: TICK_RATE,
                speedPerSec: PLAYER_SPEED_PER_SEC,
                roundDurationMs: ROUND_DURATION_MS
            },
            round: {
                number: roundNumber,
                phase: roundPhase,
                timeLeftMs: getRoundTimeLeftMs(),
                durationMs: ROUND_DURATION_MS
            },
            player: serializePlayer(player, true),
            players: Array.from(players.values()).map((p) => serializePlayer(p, true)),
            gridRLE: territoryEngine.encodeRLE()
        })
    );

    broadcast(
        {
            type: "playerJoined",
            player: serializePlayer(player, false)
        },
        ws
    );

    ws.on("pong", () => {
        player.isAliveSocket = true;
    });

    ws.on("message", (raw) => {
        try {
            const data = JSON.parse(raw.toString());
            if (!data || typeof data.type !== "string") {
                return;
            }

            if (data.type === "join" || data.type === "respawn") {
                player.name = sanitizeName(data.name, player.slot);
                player.color = sanitizeColor(data.color, availableSlot.color);
                player.pattern = sanitizePattern(data.pattern);
                player.icon = sanitizeIcon(data.icon);

                if (roundPhase === "podium") {
                    player.autoRespawnNextRound = true;
                    return;
                }

                if (player.alive) {
                    return;
                }

                player.participatedInRound = true;
                spawnPlayerInArena(player);
                return;
            }

            if (data.type === "input") {
                if (roundPhase !== "playing" || !player.alive || typeof data.direction !== "string") {
                    return;
                }
                const dir = data.direction;
                if (!DIRECTIONS[dir]) {
                    return;
                }
                const lastDir =
                    player.inputQueue.length > 0
                        ? player.inputQueue[player.inputQueue.length - 1]
                        : player.direction;

                if (dir === lastDir || OPPOSITE[lastDir] === dir) {
                    return;
                }
                if (player.inputQueue.length < 2) {
                    player.inputQueue.push(dir);
                }
                return;
            }

            if (data.type === "ping") {
                ws.send(JSON.stringify({ type: "pong", t: data.t }));
            }
        } catch (err) {
            console.error(`Invalid message from slot ${player.slot}:`, err.message);
        }
    });

    ws.on("close", () => {
        players.delete(playerId);
        territoryEngine.clearPlayer(player.slot);
        updateAreaPercents();

        if (players.size === 0) {
            roundStarted = false;
            roundPhase = "playing";
            territoryEngine.reset();
        }

        console.log(`🔴 Disconnected slot ${player.slot} (${player.name})`);

        broadcast({
            type: "playerLeft",
            slot: player.slot,
            id: playerId,
            name: player.name
        });
    });

    ws.on("error", (err) => {
        console.error(`WebSocket error for slot ${player.slot}:`, err.message);
    });
});

setInterval(stepSimulation, TICK_MS);

setInterval(() => {
    for (const player of players.values()) {
        if (!player.isAliveSocket) {
            player.ws.terminate();
            continue;
        }
        player.isAliveSocket = false;
        player.ws.ping();
    }
}, 15000);

server.listen(PORT, () => {
    console.log(`🎮 Paper.io Online Multiplayer Server listening on http://localhost:${PORT}`);
});
