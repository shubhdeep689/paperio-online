<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Paper.io Online Multiplayer</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <div id="game-wrapper">
        <canvas id="gameCanvas"></canvas>

        <header id="hud" aria-label="Game status">
            <div class="hud-item hud-timer">
                <span id="roundLabel">ROUND 1</span>
                <strong id="roundTimer">03:00</strong>
            </div>
            <div class="hud-item">
                <span>ONLINE</span>
                <strong id="playersLeft">0</strong>
            </div>
            <div class="hud-item">
                <span>AREA</span>
                <strong id="area">0.0%</strong>
            </div>
            <div class="hud-item">
                <span>KILLS</span>
                <strong id="kills">0</strong>
            </div>
            <div class="hud-item">
                <span>SCORE</span>
                <strong id="score">0</strong>
            </div>
            <div class="hud-item hud-connection">
                <span>STATUS</span>
                <strong id="connectionStatus" data-state="connecting">Connecting...</strong>
            </div>
            <button
                id="muteToggleBtn"
                type="button"
                class="hud-icon-btn"
                aria-pressed="false"
                aria-label="Toggle sound effects"
            >
                🔊 SFX
            </button>
            <button id="spectateJoinBtn" type="button" class="hud-join-btn hidden">
                Join Arena
            </button>
        </header>

        <div id="announcementBanner" class="announcement-banner hidden" aria-live="polite"></div>

        <aside id="leaderboard" aria-label="Leaderboard">
            <h2>LEADERBOARD</h2>
            <ol id="leaderboardList"></ol>
        </aside>

        <div id="killFeed" aria-live="polite" aria-label="Eliminations"></div>

        <dialog id="joinDialog" aria-labelledby="joinTitle">
            <form id="joinForm" method="dialog" class="modal-card">
                <h1 id="joinTitle">PAPER.IO ONLINE</h1>
                <p class="modal-subtitle">
                    Claim territory, cut opponent trails, and top the podium in 3-minute rounds.
                </p>

                <label for="playerNameInput" class="field-label">Nickname</label>
                <input
                    id="playerNameInput"
                    name="playerName"
                    type="text"
                    maxlength="16"
                    placeholder="Enter your name"
                    autocomplete="nickname"
                    autofocus
                >

                <fieldset class="customizer-group">
                    <legend class="field-label">Color</legend>
                    <div id="colorPicker" class="swatch-grid"></div>
                </fieldset>

                <fieldset class="customizer-group">
                    <legend class="field-label">Territory Pattern</legend>
                    <div id="patternPicker" class="chip-grid"></div>
                </fieldset>

                <fieldset class="customizer-group">
                    <legend class="field-label">Cube Icon</legend>
                    <div id="iconPicker" class="chip-grid"></div>
                </fieldset>

                <p id="joinStatusText" class="modal-status">Connecting to server...</p>

                <div class="modal-actions">
                    <button id="joinButton" type="submit" class="btn-primary">
                        PLAY ONLINE
                    </button>
                    <button id="spectateButton" type="button" class="btn-secondary">
                        Spectate
                    </button>
                </div>

                <p class="controls-hint">
                    Controls: WASD / Arrow Keys, or swipe on touch devices
                </p>
            </form>
        </dialog>

        <dialog id="gameOverDialog" aria-labelledby="gameOverTitle">
            <form id="gameOverForm" method="dialog" class="modal-card">
                <h1 id="gameOverTitle">ELIMINATED</h1>
                <p id="messageText" class="modal-subtitle">You crashed!</p>

                <div class="stats-row three-col">
                    <div class="stat-box">
                        <span>PEAK AREA</span>
                        <strong id="finalArea">0.0%</strong>
                    </div>
                    <div class="stat-box">
                        <span>KILLS</span>
                        <strong id="finalKills">0</strong>
                    </div>
                    <div class="stat-box">
                        <span>SCORE</span>
                        <strong id="finalScore">0</strong>
                    </div>
                </div>

                <div class="modal-actions">
                    <button id="restartButton" type="submit" class="btn-primary" autofocus>
                        PLAY AGAIN
                    </button>
                    <button id="spectateAfterDeathButton" type="button" class="btn-secondary">
                        Spectate
                    </button>
                </div>
            </form>
        </dialog>

        <dialog id="podiumDialog" aria-labelledby="podiumTitle">
            <div class="modal-card podium-card">
                <h1 id="podiumTitle">ROUND COMPLETE</h1>
                <p id="podiumSubtitle" class="modal-subtitle">Final Standings</p>

                <div id="podiumPlaces" class="podium-places"></div>
                <ol id="podiumRest" class="podium-rest"></ol>

                <p id="podiumCountdown" class="modal-status">Next round starting soon...</p>
                <div class="modal-actions">
                    <button id="podiumReadyBtn" type="button" class="btn-primary" autofocus>
                        PLAY NEXT ROUND
                    </button>
                </div>
            </div>
        </dialog>

        <dialog id="serverFullDialog" aria-labelledby="serverFullTitle">
            <div class="modal-card">
                <h1 id="serverFullTitle">ARENA FULL</h1>
                <p id="serverFullText" class="modal-subtitle">
                    The arena is currently at full capacity.
                </p>
                <div class="modal-actions">
                    <button id="retryConnectButton" type="button" class="btn-primary" autofocus>
                        RETRY CONNECTION
                    </button>
                </div>
            </div>
        </dialog>
    </div>

    <script src="territory.js"></script>
    <script src="multiplayer.js"></script>
    <script src="game.js"></script>
</body>
</html>
