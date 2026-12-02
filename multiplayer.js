/* =========================================================
   ONLINE MULTIPLAYER CLIENT
   ========================================================= */

function resolveMultiplayerUrl() {
    const params = new URLSearchParams(window.location.search);
    const override = params.get("ws");
    if (override) {
        return override;
    }

    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.hostname || "localhost";
    const port = window.location.port;

    // When served directly by the Node server (e.g. http://localhost:8080/), reuse location.host
    const path = window.location.pathname;
    if (port === "8080" || path === "/" || path === "/index.html") {
        return `${wsProtocol}//${window.location.host}`;
    }

    // When served via Apache/XAMPP (e.g. http://localhost/gameio/), connect to Node WS on 8080
    return `${wsProtocol}//${host}:8080`;
}

const multiplayer = {
    socket: null,
    connected: false,
    myId: null,
    mySlot: null,
    myColor: null,
    myName: null,
    latencyMs: null,
    reconnectAttempts: 0,
    reconnectTimer: null,
    pingTimer: null,
    handlers: {},

    on(event, fn) {
        this.handlers[event] = fn;
    },

    emit(event, payload) {
        if (typeof this.handlers[event] === "function") {
            this.handlers[event](payload);
        }
    },

    connect() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }

        if (
            this.socket &&
            (this.socket.readyState === WebSocket.OPEN ||
                this.socket.readyState === WebSocket.CONNECTING)
        ) {
            return;
        }

        const url = resolveMultiplayerUrl();
        this.emit("status", {
            state: "connecting",
            text: "Connecting to arena..."
        });

        const ws = new WebSocket(url);
        this.socket = ws;

        ws.addEventListener("open", () => {
            this.connected = true;
            this.reconnectAttempts = 0;
            this.emit("status", {
                state: "connected",
                text: "Online"
            });

            if (this.pingTimer) {
                clearInterval(this.pingTimer);
            }
            this.sendPing();
            this.pingTimer = setInterval(() => this.sendPing(), 3000);
        });

        ws.addEventListener("message", (event) => {
            let data;
            try {
                data = JSON.parse(event.data);
            } catch (err) {
                console.error("Invalid server message:", err);
                return;
            }

            if (!data || typeof data.type !== "string") {
                return;
            }

            if (data.type === "welcome") {
                this.myId = data.player.id;
                this.mySlot = data.player.slot;
                this.myColor = data.player.color;
                this.myName = data.player.name;
            } else if (data.type === "pong" && typeof data.t === "number") {
                this.latencyMs = Math.max(0, Math.round(performance.now() - data.t));
                this.emit("pong", this.latencyMs);
                return;
            }

            this.emit(data.type, data);
        });

        ws.addEventListener("close", () => {
            this.connected = false;
            if (this.pingTimer) {
                clearInterval(this.pingTimer);
                this.pingTimer = null;
            }

            this.emit("status", {
                state: "disconnected",
                text: "Disconnected. Reconnecting..."
            });
            this.emit("disconnected", {});

            this.scheduleReconnect();
        });

        ws.addEventListener("error", () => {
            // 'close' event handles reconnect
        });
    },

    scheduleReconnect() {
        if (this.reconnectTimer) {
            return;
        }
        const delay = Math.min(5000, 800 * Math.pow(1.5, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
        }, delay);
    },

    send(payload) {
        if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
            return false;
        }
        this.socket.send(JSON.stringify(payload));
        return true;
    },

    sendJoin(options) {
        if (typeof options === "string") {
            return this.send({
                type: "join",
                name: options
            });
        }
        return this.send({
            type: "join",
            name: options.name,
            color: options.color,
            pattern: options.pattern,
            icon: options.icon
        });
    },

    sendInput(direction) {
        return this.send({
            type: "input",
            direction
        });
    },

    sendPing() {
        this.send({
            type: "ping",
            t: performance.now()
        });
    }
};
