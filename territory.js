/* =========================================================
   MULTIPLAYER TERRITORY ENGINE
   ========================================================= */

class TerritoryEngine {
    constructor(worldWidth, worldHeight, cellSize = 10) {
        this.worldWidth = worldWidth;
        this.worldHeight = worldHeight;
        this.cellSize = cellSize;

        this.cols = Math.ceil(worldWidth / cellSize);
        this.rows = Math.ceil(worldHeight / cellSize);

        /*
           0  = empty
           >0 = permanent territory belonging to player slot
           <0 = temporary trail belonging to player slot
        */
        this.grid = [];
        this.patternCache = new Map();
        this.createGrid();
    }

    reset() {
        this.createGrid();
    }

    createGrid() {
        this.grid = [];
        for (let y = 0; y < this.rows; y++) {
            this.grid.push(new Int8Array(this.cols));
        }
    }

    worldToGrid(x, y) {
        return {
            x: Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize))),
            y: Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)))
        };
    }

    setCell(x, y, value) {
        if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) {
            return;
        }
        this.grid[y][x] = value;
    }

    getCell(x, y) {
        if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) {
            return 0;
        }
        return this.grid[y][x];
    }

    createInitialBase(playerId, centerX, centerY, baseSize) {
        const start = this.worldToGrid(centerX - baseSize / 2, centerY - baseSize / 2);
        const end = this.worldToGrid(centerX + baseSize / 2, centerY + baseSize / 2);

        for (let y = start.y; y <= end.y; y++) {
            for (let x = start.x; x <= end.x; x++) {
                this.grid[y][x] = playerId;
            }
        }
    }

    addTrailPoint(playerId, x, y) {
        const cell = this.worldToGrid(x, y);
        if (this.grid[cell.y][cell.x] !== playerId) {
            this.grid[cell.y][cell.x] = -playerId;
        }
    }

    markTrail(playerId, trail) {
        if (!Array.isArray(trail) || trail.length === 0) {
            return;
        }

        // Rasterize segments between consecutive trail points so fast turns never skip a cell
        for (let i = 0; i < trail.length; i++) {
            const p = trail[i];
            this.addTrailPoint(playerId, p.x, p.y);

            if (i > 0) {
                const prev = trail[i - 1];
                const dist = Math.hypot(p.x - prev.x, p.y - prev.y);
                const steps = Math.ceil(dist / (this.cellSize * 0.5));
                for (let s = 1; s < steps; s++) {
                    const t = s / steps;
                    this.addTrailPoint(
                        playerId,
                        prev.x + (p.x - prev.x) * t,
                        prev.y + (p.y - prev.y) * t
                    );
                }
            }
        }
    }

    isInsideTerritory(playerId, x, y) {
        const cell = this.worldToGrid(x, y);
        return this.grid[cell.y][cell.x] === playerId;
    }

    getOwnerAt(x, y) {
        const cell = this.worldToGrid(x, y);
        const value = this.grid[cell.y][cell.x];
        return value === 0 ? 0 : Math.abs(value);
    }

    floodFillOutside(playerId) {
        const visited = [];
        for (let y = 0; y < this.rows; y++) {
            visited.push(new Uint8Array(this.cols));
        }

        const queue = [];

        for (let x = 0; x < this.cols; x++) {
            this.addFloodStartForCapture(x, 0, playerId, visited, queue);
            this.addFloodStartForCapture(x, this.rows - 1, playerId, visited, queue);
        }

        for (let y = 0; y < this.rows; y++) {
            this.addFloodStartForCapture(0, y, playerId, visited, queue);
            this.addFloodStartForCapture(this.cols - 1, y, playerId, visited, queue);
        }

        let index = 0;
        while (index < queue.length) {
            const cell = queue[index++];
            const cx = cell.x;
            const cy = cell.y;

            const neighbors = [
                { x: cx + 1, y: cy },
                { x: cx - 1, y: cy },
                { x: cx, y: cy + 1 },
                { x: cx, y: cy - 1 }
            ];

            for (const neighbor of neighbors) {
                if (
                    neighbor.x < 0 ||
                    neighbor.x >= this.cols ||
                    neighbor.y < 0 ||
                    neighbor.y >= this.rows
                ) {
                    continue;
                }

                if (visited[neighbor.y][neighbor.x]) {
                    continue;
                }

                const value = this.grid[neighbor.y][neighbor.x];
                if (value === playerId || value === -playerId) {
                    continue;
                }

                visited[neighbor.y][neighbor.x] = 1;
                queue.push(neighbor);
            }
        }

        return visited;
    }

    addFloodStartForCapture(x, y, playerId, visited, queue) {
        if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) {
            return;
        }
        if (visited[y][x]) {
            return;
        }

        const value = this.grid[y][x];
        if (value === playerId || value === -playerId) {
            return;
        }

        visited[y][x] = 1;
        queue.push({ x, y });
    }

    capture(playerId) {
        const outside = this.floodFillOutside(playerId);
        let captured = 0;
        const changes = [];

        for (let y = 0; y < this.rows; y++) {
            for (let x = 0; x < this.cols; x++) {
                if (outside[y][x] !== 0) {
                    continue;
                }

                const oldValue = this.grid[y][x];
                if (oldValue === playerId) {
                    continue;
                }

                this.grid[y][x] = playerId;
                captured++;
                changes.push(x, y, playerId);
            }
        }

        return {
            captured,
            changes
        };
    }

    applyChanges(changes) {
        if (!Array.isArray(changes) || changes.length === 0) {
            return;
        }

        // Support both flat [x, y, value, ...] and legacy [{x, y, value}, ...]
        if (typeof changes[0] === "number") {
            for (let i = 0; i + 2 < changes.length; i += 3) {
                this.setCell(changes[i], changes[i + 1], changes[i + 2]);
            }
        } else {
            for (const change of changes) {
                if (
                    change &&
                    typeof change.x === "number" &&
                    typeof change.y === "number" &&
                    typeof change.value === "number"
                ) {
                    this.setCell(change.x, change.y, change.value);
                }
            }
        }
    }

    removeTrail(playerId) {
        const trailValue = -playerId;
        for (let y = 0; y < this.rows; y++) {
            const row = this.grid[y];
            for (let x = 0; x < this.cols; x++) {
                if (row[x] === trailValue) {
                    row[x] = 0;
                }
            }
        }
    }

    clearPlayer(playerId) {
        const trailValue = -playerId;
        for (let y = 0; y < this.rows; y++) {
            const row = this.grid[y];
            for (let x = 0; x < this.cols; x++) {
                const v = row[x];
                if (v === playerId || v === trailValue) {
                    row[x] = 0;
                }
            }
        }
    }

    encodeRLE() {
        const rle = [];
        let currentVal = this.grid[0][0];
        let count = 0;

        for (let y = 0; y < this.rows; y++) {
            const row = this.grid[y];
            for (let x = 0; x < this.cols; x++) {
                const v = row[x];
                if (v === currentVal) {
                    count++;
                } else {
                    rle.push(currentVal, count);
                    currentVal = v;
                    count = 1;
                }
            }
        }
        if (count > 0) {
            rle.push(currentVal, count);
        }
        return rle;
    }

    applyRLE(rle) {
        if (!Array.isArray(rle)) {
            return;
        }
        this.createGrid();

        let idx = 0;
        const total = this.rows * this.cols;
        for (let i = 0; i + 1 < rle.length && idx < total; i += 2) {
            const value = rle[i];
            const count = rle[i + 1];
            for (let c = 0; c < count && idx < total; c++) {
                const y = Math.floor(idx / this.cols);
                const x = idx % this.cols;
                this.grid[y][x] = value;
                idx++;
            }
        }
    }

    getArea(playerId) {
        let cells = 0;
        for (let y = 0; y < this.rows; y++) {
            const row = this.grid[y];
            for (let x = 0; x < this.cols; x++) {
                if (row[x] === playerId) {
                    cells++;
                }
            }
        }
        return cells * this.cellSize * this.cellSize;
    }

    getAreaCounts() {
        const counts = new Map();
        for (let y = 0; y < this.rows; y++) {
            const row = this.grid[y];
            for (let x = 0; x < this.cols; x++) {
                const v = row[x];
                if (v > 0) {
                    counts.set(v, (counts.get(v) || 0) + 1);
                }
            }
        }
        return counts;
    }

    getAreaPercent(playerId) {
        const worldArea = this.worldWidth * this.worldHeight;
        return (this.getArea(playerId) / worldArea) * 100;
    }

    getPatternFill(ctx, color, pattern) {
        if (!pattern || pattern === "solid" || typeof document === "undefined") {
            return color;
        }

        const key = `${color}|${pattern}`;
        if (this.patternCache.has(key)) {
            return this.patternCache.get(key);
        }

        const tileSize = 20;
        const tile = document.createElement("canvas");
        tile.width = tileSize;
        tile.height = tileSize;
        const tctx = tile.getContext("2d");

        tctx.fillStyle = color;
        tctx.globalAlpha = 0.22;
        tctx.fillRect(0, 0, tileSize, tileSize);

        tctx.globalAlpha = 0.52;
        tctx.strokeStyle = color;
        tctx.fillStyle = color;

        if (pattern === "stripes") {
            tctx.lineWidth = 4;
            tctx.beginPath();
            tctx.moveTo(-4, tileSize);
            tctx.lineTo(tileSize, -4);
            tctx.moveTo(0, tileSize + 4);
            tctx.lineTo(tileSize + 4, 0);
            tctx.stroke();
        } else if (pattern === "dots") {
            tctx.beginPath();
            tctx.arc(5, 5, 2.5, 0, Math.PI * 2);
            tctx.arc(15, 15, 2.5, 0, Math.PI * 2);
            tctx.fill();
        } else if (pattern === "grid") {
            tctx.lineWidth = 1.5;
            tctx.strokeRect(0.5, 0.5, tileSize - 1, tileSize - 1);
        } else if (pattern === "neon") {
            tctx.globalAlpha = 0.34;
            tctx.fillRect(0, 0, tileSize, tileSize);
            tctx.globalAlpha = 0.68;
            tctx.lineWidth = 1.5;
            tctx.beginPath();
            tctx.moveTo(tileSize / 2, 3);
            tctx.lineTo(tileSize - 3, tileSize / 2);
            tctx.lineTo(tileSize / 2, tileSize - 3);
            tctx.lineTo(3, tileSize / 2);
            tctx.closePath();
            tctx.stroke();
        }

        const created = ctx.createPattern(tile, "repeat") || color;
        this.patternCache.set(key, created);
        return created;
    }

    draw(ctx, players, cameraX = 0, cameraY = 0, viewWidth = this.worldWidth, viewHeight = this.worldHeight) {
        const styleBySlot = new Map();
        for (const p of players) {
            const slot = p.slot ?? p.id;
            styleBySlot.set(slot, {
                color: p.color,
                pattern: p.pattern || "solid"
            });
        }

        const startCol = Math.max(0, Math.floor(cameraX / this.cellSize));
        const endCol = Math.min(this.cols - 1, Math.ceil((cameraX + viewWidth) / this.cellSize));
        const startRow = Math.max(0, Math.floor(cameraY / this.cellSize));
        const endRow = Math.min(this.rows - 1, Math.ceil((cameraY + viewHeight) / this.cellSize));

        for (let y = startRow; y <= endRow; y++) {
            const row = this.grid[y];
            for (let x = startCol; x <= endCol; x++) {
                const value = row[x];
                if (value <= 0) {
                    continue;
                }

                const style = styleBySlot.get(value);
                if (!style) {
                    continue;
                }

                if (style.pattern === "solid") {
                    ctx.globalAlpha = 0.28;
                    ctx.fillStyle = style.color;
                } else {
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = this.getPatternFill(ctx, style.color, style.pattern);
                }

                ctx.fillRect(
                    x * this.cellSize,
                    y * this.cellSize,
                    this.cellSize + 0.5,
                    this.cellSize + 0.5
                );
            }
        }
        ctx.globalAlpha = 1;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TerritoryEngine;
}
