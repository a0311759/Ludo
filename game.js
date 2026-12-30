/* ============================================================
   MAIN GAME CONTROLLER (Turns, 3-Step Overlays, Docks,
   sessionStorage Persistence, Chat Bar & Audio Panel Wiring)
   ============================================================ */

var SESSION_STORAGE_KEY = 'ludo_active_session_v1';

var GAME_COLORS = ['yellow', 'red', 'blue', 'green']; // Clockwise turn order

var COLOR_META = {
    yellow: { label: 'Yellow', emoji: '🟡' },
    red:    { label: 'Red',    emoji: '🔴' },
    blue:   { label: 'Blue',   emoji: '🔵' },
    green:  { label: 'Green',  emoji: '🟢' }
};

var BOT_LABELS = {
    anna: 'Anna',
    joe:  'Joe',
    ravi: 'Ravi'
};

var PLAYER_BASE_ID = {
    yellow: 'home-base-yellow',
    blue:   'home-base-blue',
    red:    'home-base-red',
    green:  'home-base-green'
};

window.playerCount = 2;
window.activePlayers = ['yellow', 'blue'];
window.playerRoles = { yellow: 'human', blue: 'human' };
window.botConfig = window.playerRoles;
window.gameMode = 'pvp';

var selectedIsBots = true;
var lastGameConfig = { isBots: false, playerCount: 2, bot2P: 'ravi' };

var currentPlayer = 'yellow';
var consecutiveSixes = 0;
var rollingAllowed = false;
var gameEnded = false;
var lastWinnerColor = null;
var pendingHumanDice = null;

var diceInstances = {
    yellow: createCanvasDice('dice-container-yellow'),
    red:    createCanvasDice('dice-container-red'),
    blue:   createCanvasDice('dice-container-blue'),
    green:  createCanvasDice('dice-container-green')
};

window.addEventListener('resize', function() {
    window.activePlayers.forEach(function(color) {
        if (diceInstances[color]) diceInstances[color].render();
    });
});

function isBotColor(color) {
    var role = window.playerRoles && window.playerRoles[color];
    return !!(role && role !== 'human');
}

function getNextPlayer(color) {
    var seats = window.activePlayers || ['yellow', 'blue'];
    var idx = seats.indexOf(color);
    return idx === -1 ? seats[0] : seats[(idx + 1) % seats.length];
}

function getPlayerDisplayName(color) {
    var role = window.playerRoles && window.playerRoles[color];
    if (role && role !== 'human') return BOT_LABELS[role] || COLOR_META[color].label;
    if (lastGameConfig.isBots && color === 'yellow') return 'You';
    return COLOR_META[color] ? COLOR_META[color].label : color;
}

function getTurnText(color) {
    var name = getPlayerDisplayName(color);
    return name === 'You' ? 'Your Turn' : (name + "'s Turn");
}

function updateStatusText(msg) {
    var pill = document.getElementById('status-pill');
    if (pill) pill.textContent = msg;
}

/* ============================================================
   SESSION STORAGE PERSISTENCE (Survives Accidental Refresh)
   ============================================================ */

function saveSessionState() {
    try {
        var faces = {};
        GAME_COLORS.forEach(function(c) {
            faces[c] = (diceInstances[c] && typeof diceInstances[c].getFace === 'function')
                ? diceInstances[c].getFace()
                : 6;
        });

        var payload = {
            version: 1,
            savedAt: Date.now(),
            lastGameConfig: lastGameConfig,
            playerCount: window.playerCount,
            activePlayers: window.activePlayers,
            playerRoles: window.playerRoles,
            gameMode: window.gameMode,
            currentPlayer: currentPlayer,
            consecutiveSixes: consecutiveSixes,
            gameEnded: gameEnded,
            winnerColor: lastWinnerColor,
            pendingHumanDice: pendingHumanDice,
            diceFaces: faces,
            board: (typeof exportBoardState === 'function') ? exportBoardState() : null,
            diceFairness: (typeof exportDiceFairnessState === 'function') ? exportDiceFairnessState() : null
        };

        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
}

function clearSessionState() {
    try {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {}
}

function restoreSessionIfAvailable() {
    var raw = null;
    try {
        raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    } catch (e) {
        return false;
    }
    if (!raw) return false;

    var data = null;
    try {
        data = JSON.parse(raw);
    } catch (e) {
        clearSessionState();
        return false;
    }

    if (!data || data.version !== 1 || !data.board || !Array.isArray(data.activePlayers) || data.activePlayers.length < 2) {
        clearSessionState();
        return false;
    }

    var cfg = data.lastGameConfig || {};
    lastGameConfig = {
        isBots: !!cfg.isBots,
        playerCount: data.playerCount === 4 ? 4 : 2,
        bot2P: cfg.bot2P || 'ravi'
    };

    window.playerCount = lastGameConfig.playerCount;
    window.activePlayers = data.activePlayers.slice();
    window.playerRoles = data.playerRoles || { yellow: 'human', blue: 'human' };
    window.botConfig = window.playerRoles;
    window.gameMode = data.gameMode || 'pvp';

    currentPlayer = (window.activePlayers.indexOf(data.currentPlayer) !== -1)
        ? data.currentPlayer
        : window.activePlayers[0];
    consecutiveSixes = (typeof data.consecutiveSixes === 'number' && data.consecutiveSixes >= 0 && data.consecutiveSixes <= 2)
        ? data.consecutiveSixes
        : 0;
    gameEnded = !!data.gameEnded;
    lastWinnerColor = data.winnerColor || null;
    pendingHumanDice = (!gameEnded && !isBotColor(currentPlayer) &&
        typeof data.pendingHumanDice === 'number' &&
        data.pendingHumanDice >= 1 && data.pendingHumanDice <= 6)
        ? data.pendingHumanDice
        : null;

    if (typeof restoreDiceFairnessState === 'function') {
        restoreDiceFairnessState(data.diceFairness);
    }
    if (typeof restoreBoardState === 'function') {
        restoreBoardState(data.board);
    }
    if (window.LudoChat) window.LudoChat.clearAll();
    window.setBotThinking(false);

    showOverlayStep(null);
    var winOverlay = document.getElementById('win-overlay');
    if (winOverlay) winOverlay.classList.add('hidden');

    setupPlayerDocks();

    // Restore visible die faces after docks are shown
    GAME_COLORS.forEach(function(c) {
        var face = (data.diceFaces && typeof data.diceFaces[c] === 'number') ? data.diceFaces[c] : 6;
        if (diceInstances[c]) {
            diceInstances[c].stopAnimation();
            diceInstances[c].render(face, 0, 1);
        }
    });

    if (gameEnded && lastWinnerColor) {
        showWinModal(lastWinnerColor, true);
        return true;
    }

    if (pendingHumanDice) {
        rollingAllowed = false;
        if (diceInstances[currentPlayer]) {
            diceInstances[currentPlayer].render(pendingHumanDice, 0, 1);
        }
        highlightCurrentPlayer(getPlayerDisplayName(currentPlayer) + ': Pick a pawn (' + pendingHumanDice + ')');
        var restoredSession = gameSessionId;
        var diceToPlay = pendingHumanDice;
        movePieceFromHomeBase(diceToPlay, function(result) {
            if (restoredSession !== gameSessionId) return;
            resolveTurnAfterMove(diceToPlay, result);
        });
        return true;
    }

    rollingAllowed = true;
    highlightCurrentPlayer();
    scheduleBotTurnIfNeeded();
    return true;
}

/* --- Thinking Indicator (Ravi on Blue) --- */
window.setBotThinking = function(isThinking, color, durationMs) {
    var targetColor = color || 'blue';
    var badge = document.getElementById('blue-thinking-badge');
    var wrap = document.getElementById('avatar-wrap-blue');

    if (badge) {
        badge.classList.toggle('visible', !!(isThinking && targetColor === 'blue'));
    }
    if (wrap) {
        wrap.classList.remove('is-thinking');
        if (isThinking && targetColor === 'blue') {
            wrap.style.setProperty('--think-ms', (durationMs || 2000) + 'ms');
            void wrap.offsetWidth;
            wrap.classList.add('is-thinking');
        }
    }
    if (isThinking) {
        updateStatusText(getPlayerDisplayName(targetColor) + ' is thinking...');
    }
};

/* --- 3-Step Overlay Navigation --- */
var OVERLAY_STEP_IDS = [
    'overlay-step-mode',
    'overlay-step-count',
    'overlay-step-bot'
];

function showOverlayStep(targetId) {
    OVERLAY_STEP_IDS.forEach(function(id) {
        var el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', id !== targetId);
    });
    if (targetId && typeof drawOverlayIcons === 'function') {
        drawOverlayIcons();
    }
}

/* --- Player Docks & Chat Bar Visibility --- */
function setupPlayerDocks() {
    var is4P = (window.playerCount === 4);
    var docksTop = document.getElementById('docks-top');
    var docksBottom = document.getElementById('docks-bottom');

    [docksTop, docksBottom].forEach(function(row) {
        if (!row) return;
        row.classList.toggle('mode-2p', !is4P);
        row.classList.toggle('mode-4p', is4P);
    });

    var chatBar = document.getElementById('bot-chat-bar');
    if (chatBar) {
        chatBar.classList.toggle('hidden', !lastGameConfig.isBots);
    }

    GAME_COLORS.forEach(function(color) {
        var isActive = (window.activePlayers.indexOf(color) !== -1);
        var dock = document.getElementById('dock-' + color);
        if (dock) dock.classList.toggle('hidden', !isActive);

        var baseEl = document.getElementById(PLAYER_BASE_ID[color]);
        if (baseEl) baseEl.classList.toggle('base-inactive', !isActive);

        if (!isActive) return;

        var role = window.playerRoles[color] || 'human';
        var isBot = (role !== 'human');
        var nameEl = document.getElementById('name-' + color);
        var tagEl = document.getElementById('tag-' + color);
        var avatarEl = document.getElementById('dock-avatar-' + color);
        var badgeEl = document.getElementById('dock-badge-' + color);

        if (nameEl) nameEl.textContent = getPlayerDisplayName(color);
        if (tagEl) {
            var meta = COLOR_META[color];
            if (is4P) {
                if (isBot) tagEl.textContent = meta.emoji + ' Bot';
                else if (lastGameConfig.isBots) tagEl.textContent = meta.emoji + ' You';
                else tagEl.textContent = meta.emoji + ' P' + (window.activePlayers.indexOf(color) + 1);
            } else {
                if (isBot) tagEl.textContent = meta.emoji + ' ' + meta.label + ' • Bot';
                else if (lastGameConfig.isBots) tagEl.textContent = meta.emoji + ' ' + meta.label;
                else tagEl.textContent = meta.emoji + ' P' + (window.activePlayers.indexOf(color) + 1) + ' • ' + meta.label;
            }
        }

        if (isBot && avatarEl) {
            avatarEl.classList.remove('hidden');
            if (badgeEl) badgeEl.classList.add('hidden');
            drawAvatarByPersona(avatarEl, role);
        } else {
            if (avatarEl) avatarEl.classList.add('hidden');
            if (badgeEl) badgeEl.classList.remove('hidden');
        }

        if (diceInstances[color]) diceInstances[color].render();
    });

    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function() {
            window.activePlayers.forEach(function(color) {
                var role = window.playerRoles[color] || 'human';
                if (role !== 'human') {
                    drawAvatarByPersona(document.getElementById('dock-avatar-' + color), role);
                }
                if (diceInstances[color]) diceInstances[color].render();
            });
        });
    }
}

function highlightCurrentPlayer(statusOverride) {
    Object.keys(PLAYER_BASE_ID).forEach(function(color) {
        var el = document.getElementById(PLAYER_BASE_ID[color]);
        if (el) el.classList.remove('active-turn');
    });

    var activeEl = document.getElementById(PLAYER_BASE_ID[currentPlayer]);
    if (activeEl) activeEl.classList.add('active-turn');

    GAME_COLORS.forEach(function(color) {
        var dock = document.getElementById('dock-' + color);
        var btn = document.getElementById('playButton-' + color);
        var isActiveSeat = (window.activePlayers.indexOf(color) !== -1);
        var isTurn = isActiveSeat && (color === currentPlayer);

        if (dock) {
            GAME_COLORS.forEach(function(c) { dock.classList.remove('active-dock-' + c); });
            if (isActiveSeat) {
                dock.classList.toggle('active-dock-' + color, isTurn);
                dock.classList.toggle('inactive-dock', !isTurn);
            }
        }

        if (btn) {
            btn.disabled = !rollingAllowed || !isTurn || isBotColor(color) || gameEnded;
        }
    });

    if (!gameEnded) {
        updateStatusText(statusOverride || getTurnText(currentPlayer));
    }
}

function showWinModal(winnerColor, silentRestore) {
    gameEnded = true;
    lastWinnerColor = winnerColor;
    pendingHumanDice = null;
    rollingAllowed = false;
    window.setBotThinking(false);
    highlightCurrentPlayer();
    saveSessionState();

    if (!silentRestore) {
        if (window.LudoAudio) window.LudoAudio.playWin();
        if (window.LudoChat) window.LudoChat.onEvent('win', { color: winnerColor });
    }

    var overlay = document.getElementById('win-overlay');
    var title = document.getElementById('win-title');
    var subtitle = document.getElementById('win-subtitle');
    var winnerName = getPlayerDisplayName(winnerColor);
    var meta = COLOR_META[winnerColor] || { emoji: '🏆', label: winnerColor };

    if (title) title.textContent = (winnerName === 'You') ? 'You Win!' : (winnerName + ' Wins!');
    if (subtitle) {
        subtitle.textContent = meta.emoji + ' ' + meta.label + ' brought all 4 pieces home.';
    }
    if (overlay) overlay.classList.remove('hidden');
}

function scheduleBotTurnIfNeeded() {
    if (gameEnded) return;
    if (!isBotColor(currentPlayer)) return;

    var botColor = currentPlayer;
    var role = window.playerRoles[botColor];
    var session = gameSessionId;

    var rollDelay = (role === 'anna')
        ? (480 + Math.floor(Math.random() * 380))
        : (620 + Math.floor(Math.random() * 520));

    setTimeout(function() {
        if (session !== gameSessionId || gameEnded) return;
        if (currentPlayer === botColor && rollingAllowed && isBotColor(botColor)) {
            rollDiceFor(botColor);
        }
    }, rollDelay);
}

function resolveTurnAfterMove(diceNumber, result) {
    if (gameEnded) return;

    var actorColor = currentPlayer;
    pendingHumanDice = null;

    if (result && result.won) {
        showWinModal(actorColor, false);
        return;
    }

    if (window.LudoChat && result) {
        if (result.captured) {
            window.LudoChat.onEvent('cut', { color: actorColor, capturedColors: result.capturedColors });
        } else if (result.reachedHome) {
            window.LudoChat.onEvent('home_goal', { color: actorColor, finishedCount: result.finishedCount });
        } else if (result.nearWin) {
            window.LudoChat.onEvent('near_win', { color: actorColor, finishedCount: result.finishedCount });
        } else {
            window.LudoChat.onEvent('move_made', {
                color: actorColor,
                dice: diceNumber,
                moved: !!result.moved,
                deployed: !!result.deployed,
                landedOnSafe: !!result.landedOnSafe
            });
        }
    }

    var movedPawn = !!(result && result.moved);
    if (typeof recordDiceMoveOutcome === 'function') {
        recordDiceMoveOutcome(actorColor, movedPawn);
    }

    var statusMsg = null;

    if (diceNumber === 6 && movedPawn) {
        consecutiveSixes++;
        if (consecutiveSixes >= 3) {
            consecutiveSixes = 0;
            if (window.LudoAudio) window.LudoAudio.playTurnForfeit();
            if (window.LudoChat) window.LudoChat.onEvent('three_sixes', { color: actorColor });
            currentPlayer = getNextPlayer(actorColor);
            statusMsg = '3 Sixes! ' + getTurnText(currentPlayer);
        } else {
            statusMsg = (getPlayerDisplayName(actorColor) === 'You' ? 'You get' : getPlayerDisplayName(actorColor) + ' gets') + ' a bonus roll!';
        }
    } else if (result && (result.captured || result.reachedHome)) {
        consecutiveSixes = 0;
        var label = getPlayerDisplayName(actorColor);
        statusMsg = result.captured
            ? label + ' cut! Bonus roll'
            : label + ' reached home! Bonus roll';
    } else {
        consecutiveSixes = 0;
        currentPlayer = getNextPlayer(actorColor);
    }

    rollingAllowed = true;
    highlightCurrentPlayer(statusMsg);
    saveSessionState();
    scheduleBotTurnIfNeeded();
}

function rollDiceFor(color) {
    if (!rollingAllowed || gameEnded) return;
    if (color !== currentPlayer) return;
    if (window.activePlayers.indexOf(color) === -1) return;

    if (window.LudoAudio) window.LudoAudio.init();

    rollingAllowed = false;
    highlightCurrentPlayer();

    var diceObj = diceInstances[color];
    var diceNumber = getNextDiceNumber(color, consecutiveSixes);
    var session = gameSessionId;
    var duration = 0.65 + Math.random() * 0.65;

    if (window.LudoAudio) window.LudoAudio.playDiceRoll(duration);

    diceObj.animateRoll(diceNumber, duration, function() {
        if (session !== gameSessionId) return;

        if (diceNumber === 6 && consecutiveSixes === 2) {
            consecutiveSixes = 0;
            pendingHumanDice = null;
            if (window.LudoAudio) window.LudoAudio.playTurnForfeit();
            if (window.LudoChat) window.LudoChat.onEvent('three_sixes', { color: color });
            updateStatusText('Three 6s! Turn forfeited');
            setTimeout(function() {
                if (session !== gameSessionId) return;
                currentPlayer = getNextPlayer(color);
                rollingAllowed = true;
                highlightCurrentPlayer();
                saveSessionState();
                scheduleBotTurnIfNeeded();
            }, 700);
            return;
        }

        if (diceNumber === 6 && window.LudoChat) {
            window.LudoChat.onEvent('rolled_six', { color: color });
        }

        // Persist human's roll immediately so refreshing while choosing a pawn resumes the exact roll
        if (!isBotColor(color)) {
            pendingHumanDice = diceNumber;
            saveSessionState();
        }

        movePieceFromHomeBase(diceNumber, function(result) {
            if (session !== gameSessionId) return;
            resolveTurnAfterMove(diceNumber, result);
        });
    });
}

function startGame(config) {
    var cfg = config || { isBots: false, playerCount: 2, bot2P: 'ravi' };
    lastGameConfig = {
        isBots: !!cfg.isBots,
        playerCount: cfg.playerCount === 4 ? 4 : 2,
        bot2P: cfg.bot2P || 'ravi'
    };

    window.playerCount = lastGameConfig.playerCount;
    window.activePlayers = (window.playerCount === 4)
        ? ['yellow', 'red', 'blue', 'green']
        : ['yellow', 'blue'];

    if (!lastGameConfig.isBots) {
        window.playerRoles = (window.playerCount === 4)
            ? { yellow: 'human', red: 'human', blue: 'human', green: 'human' }
            : { yellow: 'human', blue: 'human' };
        window.gameMode = 'pvp';
    } else if (window.playerCount === 4) {
        window.playerRoles = { yellow: 'human', red: 'anna', blue: 'ravi', green: 'joe' };
        window.gameMode = 'bots4';
    } else {
        window.playerRoles = { yellow: 'human', blue: lastGameConfig.bot2P };
        window.gameMode = lastGameConfig.bot2P;
    }
    window.botConfig = window.playerRoles;

    gameEnded = false;
    lastWinnerColor = null;
    pendingHumanDice = null;
    consecutiveSixes = 0;
    currentPlayer = 'yellow';
    rollingAllowed = true;

    if (typeof resetDiceFairness === 'function') resetDiceFairness();
    if (window.LudoChat) window.LudoChat.clearAll();
    window.setBotThinking(false);

    GAME_COLORS.forEach(function(color) {
        if (diceInstances[color]) {
            diceInstances[color].stopAnimation();
            diceInstances[color].render(6, 0, 1);
        }
    });

    resetBoardPieces();
    showOverlayStep(null);

    var winOverlay = document.getElementById('win-overlay');
    if (winOverlay) winOverlay.classList.add('hidden');

    setupPlayerDocks();

    if (window.LudoAudio) {
        window.LudoAudio.init();
        window.LudoAudio.playClick();
    }

    highlightCurrentPlayer();
    saveSessionState();
    if (window.LudoChat) window.LudoChat.onEvent('game_start', {});
    scheduleBotTurnIfNeeded();
}

/* --- Audio Panel UI --- */
function syncAudioControlsUI() {
    if (!window.LudoAudio) return;

    var musicPct = Math.round(window.LudoAudio.getMusicVolume() * 100);
    var sfxPct = Math.round(window.LudoAudio.getSfxVolume() * 100);
    var mMuted = window.LudoAudio.isMusicMuted();
    var sMuted = window.LudoAudio.isSfxMuted();

    var musicSlider = document.getElementById('music-vol-slider');
    var sfxSlider = document.getElementById('sfx-vol-slider');
    var musicPctEl = document.getElementById('music-vol-pct');
    var sfxPctEl = document.getElementById('sfx-vol-pct');
    var musicMuteBtn = document.getElementById('music-mute-btn');
    var sfxMuteBtn = document.getElementById('sfx-mute-btn');
    var audioBtn = document.getElementById('audioBtn');

    if (musicSlider) musicSlider.value = musicPct;
    if (sfxSlider) sfxSlider.value = sfxPct;
    if (musicPctEl) musicPctEl.textContent = musicPct + '%';
    if (sfxPctEl) sfxPctEl.textContent = sfxPct + '%';

    if (musicMuteBtn) {
        musicMuteBtn.textContent = mMuted ? '🔇' : '🎵';
        musicMuteBtn.classList.toggle('muted', mMuted);
        musicMuteBtn.setAttribute('aria-checked', mMuted ? 'false' : 'true');
    }
    if (sfxMuteBtn) {
        sfxMuteBtn.textContent = sMuted ? '🔇' : '🔊';
        sfxMuteBtn.classList.toggle('muted', sMuted);
        sfxMuteBtn.setAttribute('aria-checked', sMuted ? 'false' : 'true');
    }
    if (audioBtn) {
        audioBtn.textContent = (mMuted && sMuted) ? '🔇 Sound' : '♪ Sound';
    }
}

(function bindAudioControls() {
    var audioBtn = document.getElementById('audioBtn');
    var audioPanel = document.getElementById('audio-panel');
    var audioWrap = document.getElementById('audio-control-wrap');
    var musicSlider = document.getElementById('music-vol-slider');
    var sfxSlider = document.getElementById('sfx-vol-slider');
    var musicMuteBtn = document.getElementById('music-mute-btn');
    var sfxMuteBtn = document.getElementById('sfx-mute-btn');

    if (audioBtn && audioPanel) {
        audioBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            if (window.LudoAudio) {
                window.LudoAudio.init();
                window.LudoAudio.playClick();
            }
            var willOpen = audioPanel.classList.contains('hidden');
            audioPanel.classList.toggle('hidden', !willOpen);
            audioBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            syncAudioControlsUI();
        });

        document.addEventListener('click', function(e) {
            if (audioWrap && !audioWrap.contains(e.target)) {
                audioPanel.classList.add('hidden');
                audioBtn.setAttribute('aria-expanded', 'false');
            }
        });
    }

    if (musicSlider) {
        musicSlider.addEventListener('input', function() {
            if (!window.LudoAudio) return;
            window.LudoAudio.setMusicVolume(parseInt(this.value, 10) / 100);
            syncAudioControlsUI();
        });
    }

    if (sfxSlider) {
        sfxSlider.addEventListener('input', function() {
            if (!window.LudoAudio) return;
            window.LudoAudio.setSfxVolume(parseInt(this.value, 10) / 100);
            syncAudioControlsUI();
        });
        sfxSlider.addEventListener('change', function() {
            if (window.LudoAudio) window.LudoAudio.playSafe();
        });
    }

    if (musicMuteBtn) {
        musicMuteBtn.addEventListener('click', function() {
            if (!window.LudoAudio) return;
            window.LudoAudio.toggleMusicMute();
            syncAudioControlsUI();
        });
    }

    if (sfxMuteBtn) {
        sfxMuteBtn.addEventListener('click', function() {
            if (!window.LudoAudio) return;
            window.LudoAudio.toggleSfxMute();
            syncAudioControlsUI();
            if (!window.LudoAudio.isSfxMuted()) window.LudoAudio.playClick();
        });
    }

    // Resume Web Audio cleanly on first interaction after a restored page refresh
    function unlockAudioOnce() {
        if (window.LudoAudio) window.LudoAudio.init();
        document.removeEventListener('pointerdown', unlockAudioOnce);
        document.removeEventListener('keydown', unlockAudioOnce);
    }
    document.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
    document.addEventListener('keydown', unlockAudioOnce, { passive: true });

    syncAudioControlsUI();
})();

/* --- Overlay Flow Controls --- */
(function bindOverlayControls() {
    var btnModeBot = document.getElementById('btn-mode-bot');
    var btnModePvp = document.getElementById('btn-mode-pvp');
    var btnCount2 = document.getElementById('btn-count-2');
    var btnCount4 = document.getElementById('btn-count-4');
    var btnBackMode = document.getElementById('btn-back-to-mode');
    var btnBackCount = document.getElementById('btn-back-to-count');

    var countSub = document.getElementById('count-subtitle');
    var count2Desc = document.getElementById('count-2-desc');
    var count4Desc = document.getElementById('count-4-desc');

    function clickTone() {
        if (window.LudoAudio) {
            window.LudoAudio.init();
            window.LudoAudio.playClick();
        }
    }

    if (btnModeBot) {
        btnModeBot.addEventListener('click', function() {
            clickTone();
            selectedIsBots = true;
            if (countSub) countSub.textContent = 'Play vs Bots — choose player count';
            if (count2Desc) count2Desc.textContent = 'Pick Anna, Joe or Ravi';
            if (count4Desc) count4Desc.textContent = 'You vs Anna, Ravi & Joe';
            showOverlayStep('overlay-step-count');
        });
    }

    if (btnModePvp) {
        btnModePvp.addEventListener('click', function() {
            clickTone();
            selectedIsBots = false;
            if (countSub) countSub.textContent = 'Pass & Play — choose player count';
            if (count2Desc) count2Desc.textContent = 'Yellow vs Blue';
            if (count4Desc) count4Desc.textContent = 'Yellow, Red, Blue & Green';
            showOverlayStep('overlay-step-count');
        });
    }

    if (btnCount2) {
        btnCount2.addEventListener('click', function() {
            clickTone();
            if (selectedIsBots) showOverlayStep('overlay-step-bot');
            else startGame({ isBots: false, playerCount: 2 });
        });
    }

    if (btnCount4) {
        btnCount4.addEventListener('click', function() {
            clickTone();
            startGame({ isBots: selectedIsBots, playerCount: 4 });
        });
    }

    if (btnBackMode) {
        btnBackMode.addEventListener('click', function() {
            clickTone();
            showOverlayStep('overlay-step-mode');
        });
    }

    if (btnBackCount) {
        btnBackCount.addEventListener('click', function() {
            clickTone();
            showOverlayStep('overlay-step-count');
        });
    }

    document.querySelectorAll('.bot-pick-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            startGame({ isBots: true, playerCount: 2, bot2P: btn.getAttribute('data-bot') || 'ravi' });
        });
    });
})();

/* --- Player Chat & Reaction Bar --- */
(function bindChatControls() {
    var input = document.getElementById('player-chat-input');
    var sendBtn = document.getElementById('player-chat-send');

    function submitPlayerChat() {
        if (!input || !window.LudoChat) return;
        var val = input.value.trim();
        if (!val) return;
        input.value = '';
        window.LudoChat.handlePlayerMessage(val);
    }

    if (sendBtn) sendBtn.addEventListener('click', submitPlayerChat);
    if (input) {
        input.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitPlayerChat();
            }
        });
    }

    document.querySelectorAll('.quick-react-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            if (window.LudoChat) window.LudoChat.handlePlayerReaction(btn.getAttribute('data-emoji'));
        });
    });

    document.querySelectorAll('.quick-chat-chip').forEach(function(btn) {
        btn.addEventListener('click', function() {
            if (window.LudoChat) window.LudoChat.handlePlayerMessage(btn.getAttribute('data-msg'));
        });
    });
})();

/* --- Dice & Button Listeners --- */
GAME_COLORS.forEach(function(color) {
    var playBtn = document.getElementById('playButton-' + color);
    var diceEl = document.getElementById('dice-container-' + color);

    function handleHumanRoll() {
        if (isBotColor(color)) return;
        rollDiceFor(color);
    }

    if (playBtn) playBtn.addEventListener('click', handleHumanRoll);
    if (diceEl) diceEl.addEventListener('click', handleHumanRoll);
});

var menuBtn = document.getElementById('menuBtn');
if (menuBtn) {
    menuBtn.addEventListener('click', function() {
        if (window.LudoAudio) {
            window.LudoAudio.init();
            window.LudoAudio.playClick();
        }
        showOverlayStep('overlay-step-mode');
    });
}

var playAgainBtn = document.getElementById('playAgainBtn');
if (playAgainBtn) {
    playAgainBtn.addEventListener('click', function() {
        startGame(lastGameConfig);
    });
}

var changeModeBtn = document.getElementById('changeModeBtn');
if (changeModeBtn) {
    changeModeBtn.addEventListener('click', function() {
        if (window.LudoAudio) window.LudoAudio.playClick();
        clearSessionState();
        var winOverlay = document.getElementById('win-overlay');
        if (winOverlay) winOverlay.classList.add('hidden');
        showOverlayStep('overlay-step-mode');
    });
}

// Initial render: auto-resume active session on accidental refresh, otherwise show Mode menu
if (typeof initStarCells === 'function') initStarCells();
if (!restoreSessionIfAvailable()) {
    showOverlayStep('overlay-step-mode');
    highlightCurrentPlayer();
}
