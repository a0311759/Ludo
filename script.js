/* ============================================================
   MINIMAL CANVAS AVATARS, STAR CELLS, PURE CANVAS DICE,
   3-STEP OVERLAY FLOW, 2P/4P TURNS & UNIVERSAL AUDIO
   (100% Local Vanilla JS — Zero External Dependencies)
   ============================================================ */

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

// Shared game state read by script1.js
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

function isBotColor(color) {
    var role = window.playerRoles && window.playerRoles[color];
    return !!(role && role !== 'human');
}

function getNextPlayer(color) {
    var seats = window.activePlayers || ['yellow', 'blue'];
    var idx = seats.indexOf(color);
    if (idx === -1) return seats[0];
    return seats[(idx + 1) % seats.length];
}

/* ============================================================
   FAIR & INTERESTING DICE ENGINE (SYMMETRIC FOR 2P & 4P)
   ============================================================ */

function createFreshFairnessState() {
    return {
        hasRolledSix:    { yellow: false, red: false, blue: false, green: false },
        rollsWithoutSix: { yellow: 0, red: 0, blue: 0, green: 0 },
        lastRoll:        { yellow: null, red: null, blue: null, green: null },
        stuckMisses:     { yellow: 0, red: 0, blue: 0, green: 0 },
        bag: {
            yellow: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 },
            red:    { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 },
            blue:   { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 },
            green:  { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 }
        }
    };
}

var diceFairnessState = createFreshFairnessState();

function getUniformDiceFace() {
    return Math.floor(Math.random() * 6) + 1;
}

function computeDiceWeights(color, consecSixesCount) {
    var bag = diceFairnessState.bag[color] || { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 };
    var f;

    var bagTotal = 0;
    for (f = 1; f <= 6; f++) bagTotal += bag[f];

    var weights = [0, 0, 0, 0, 0, 0, 0];
    for (f = 1; f <= 6; f++) {
        var count = (bagTotal <= 2) ? (bag[f] + 2) : bag[f];
        weights[f] = count + 0.35;
    }

    var prev = diceFairnessState.lastRoll[color];
    if (prev && prev !== 6) {
        weights[prev] *= 0.72;
    }

    // Opening 6 boost until ALL active players have rolled at least one 6
    var seats = window.activePlayers || ['yellow', 'blue'];
    var allHaveSix = seats.every(function(c) { return !!diceFairnessState.hasRolledSix[c]; });
    if (!allHaveSix && consecSixesCount < 2) {
        if (!diceFairnessState.hasRolledSix[color]) {
            weights[6] += 2.2 + Math.min(4.5, diceFairnessState.rollsWithoutSix[color] * 0.9);
        } else {
            weights[6] += (seats.length === 4) ? 0.6 : 1.1;
        }
    }

    // Symmetric recovery if all 4 pieces are back in home base
    if (typeof getHomePawns === 'function' && consecSixesCount < 2) {
        if (getHomePawns(color).length === 4 && diceFairnessState.rollsWithoutSix[color] >= 2) {
            weights[6] += Math.min(3.0, (diceFairnessState.rollsWithoutSix[color] - 1) * 0.85);
        }
    }

    // Symmetric endgame anti-stall for exact final home roll
    if (typeof getActiveBoardPawns === 'function' && typeof getHomePawns === 'function' && typeof pieceStepProgress !== 'undefined') {
        if (getHomePawns(color).length === 0 && diceFairnessState.stuckMisses[color] >= 2) {
            var unfinished = getActiveBoardPawns(color).filter(function(p) {
                return (pieceStepProgress.get(p) || 0) < 56;
            });
            if (unfinished.length === 1) {
                var prog = pieceStepProgress.get(unfinished[0]) || 0;
                var needed = 56 - prog;
                if (needed >= 1 && needed <= 5) {
                    weights[needed] += Math.min(2.4, (diceFairnessState.stuckMisses[color] - 1) * 0.65);
                }
            }
        }
    }

    if (consecSixesCount >= 2) {
        weights[6] = Math.min(weights[6], 1.2);
    }

    return weights;
}

window.getDiceProbabilities = function(color, consecSixesOverride) {
    var consec = (typeof consecSixesOverride === 'number') ? consecSixesOverride : consecutiveSixes;
    var weights = computeDiceWeights(color, consec);
    var total = 0;
    var f;
    for (f = 1; f <= 6; f++) total += weights[f];

    var probs = [0, 0, 0, 0, 0, 0, 0];
    for (f = 1; f <= 6; f++) {
        probs[f] = total > 0 ? (weights[f] / total) : (1 / 6);
    }
    return probs;
};

function getNextDiceNumber(color) {
    var bag = diceFairnessState.bag[color];
    var f;

    var bagTotal = 0;
    for (f = 1; f <= 6; f++) bagTotal += bag[f];
    if (bagTotal <= 2) {
        for (f = 1; f <= 6; f++) bag[f] += 2;
    }

    var weights = computeDiceWeights(color, consecutiveSixes);
    var totalWeight = 0;
    for (f = 1; f <= 6; f++) totalWeight += weights[f];

    var r = Math.random() * totalWeight;
    var picked = 6;
    for (f = 1; f <= 6; f++) {
        r -= weights[f];
        if (r <= 0) {
            picked = f;
            break;
        }
    }

    if (bag[picked] > 0) bag[picked] -= 1;
    diceFairnessState.lastRoll[color] = picked;

    if (picked === 6) {
        diceFairnessState.hasRolledSix[color] = true;
        diceFairnessState.rollsWithoutSix[color] = 0;
    } else {
        diceFairnessState.rollsWithoutSix[color] += 1;
    }

    return picked;
}

/* ============================================================
   2-SECOND THINKING ICON INDICATOR (RAVI ON BLUE)
   ============================================================ */

window.setBotThinking = function(isThinking, color) {
    var targetColor = color || 'blue';
    var badge = document.getElementById('blue-thinking-badge');
    var wrap = document.getElementById('avatar-wrap-blue');

    if (badge) {
        badge.classList.toggle('visible', !!(isThinking && targetColor === 'blue'));
    }
    if (wrap) {
        wrap.classList.remove('is-thinking');
        if (isThinking && targetColor === 'blue') {
            void wrap.offsetWidth;
            wrap.classList.add('is-thinking');
        }
    }
    if (isThinking) {
        updateStatusText(getPlayerDisplayName(targetColor) + ' is thinking...');
    }
};

/* ============================================================
   MINIMAL HTML CANVAS ICONS (Modes, Counts, Anna, Joe, Ravi)
   ============================================================ */

function prepHiDPICanvas(canvas) {
    var dpr = window.devicePixelRatio || 1;
    var cssSize = (canvas.clientWidth > 0)
        ? canvas.clientWidth
        : (parseInt(canvas.getAttribute('width'), 10) || 64);
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, s: cssSize };
}

function drawBotModeIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e8eefc';
    ctx.fill();

    // Antenna
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = Math.max(1.8, s * 0.032);
    ctx.beginPath();
    ctx.moveTo(c, s * 0.28);
    ctx.lineTo(c, s * 0.17);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, s * 0.15, s * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = '#ef6c00';
    ctx.fill();

    // Robot head
    var rw = s * 0.54, rh = s * 0.42;
    var rx = c - rw / 2, ry = s * 0.30;
    traceRoundedRect(ctx, rx, ry, rw, rh, s * 0.10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = Math.max(1.6, s * 0.03);
    ctx.strokeStyle = '#1f2933';
    ctx.stroke();

    // Side ears
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(rx - s * 0.06, ry + rh * 0.28, s * 0.06, rh * 0.44);
    ctx.fillRect(rx + rw, ry + rh * 0.28, s * 0.06, rh * 0.44);

    // Eyes
    ctx.fillStyle = '#1e88e5';
    ctx.beginPath();
    ctx.arc(c - s * 0.11, ry + rh * 0.44, s * 0.048, 0, Math.PI * 2);
    ctx.arc(c + s * 0.11, ry + rh * 0.44, s * 0.048, 0, Math.PI * 2);
    ctx.fill();

    // Mouth line
    ctx.strokeStyle = '#1f2933';
    ctx.lineWidth = Math.max(1.5, s * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c - s * 0.11, ry + rh * 0.74);
    ctx.lineTo(c + s * 0.11, ry + rh * 0.74);
    ctx.stroke();
}

function drawCountIcon(canvas, count) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = count === 4 ? '#f3e5f5' : '#fff8e1';
    ctx.fill();

    var dots = count === 4
        ? [
            { x: c - s * 0.18, y: c - s * 0.18, col: '#e53935' },
            { x: c + s * 0.18, y: c - s * 0.18, col: '#1e88e5' },
            { x: c - s * 0.18, y: c + s * 0.18, col: '#fdd835' },
            { x: c + s * 0.18, y: c + s * 0.18, col: '#43a047' }
        ]
        : [
            { x: c - s * 0.19, y: c + s * 0.06, col: '#fdd835' },
            { x: c + s * 0.19, y: c - s * 0.06, col: '#1e88e5' }
        ];

    var r = count === 4 ? s * 0.13 : s * 0.16;
    dots.forEach(function(d) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
        ctx.fillStyle = d.col;
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, s * 0.025);
        ctx.strokeStyle = '#1a1a1a';
        ctx.stroke();
    });
}

function drawAnnaIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#fde8ef';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.92, s * 0.29, 0, Math.PI * 2);
    ctx.fillStyle = '#3d2820';
    ctx.fill();
    ctx.fillRect(c - s * 0.28, c * 0.92, s * 0.56, s * 0.24);

    ctx.beginPath();
    ctx.arc(c, s * 0.96, s * 0.30, Math.PI, 0);
    ctx.fillStyle = '#e56b8c';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.95, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#fbdcc4';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.87, s * 0.22, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fillStyle = '#3d2820';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c + s * 0.14, c * 0.72, s * 0.04, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6f91';
    ctx.fill();

    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.95, s * 0.024, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.95, s * 0.024, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 1.01, s * 0.065, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = Math.max(1.3, s * 0.025);
    ctx.lineCap = 'round';
    ctx.stroke();
}

function drawJoeIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e3f2fd';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, s * 0.96, s * 0.31, Math.PI, 0);
    ctx.fillStyle = '#1e88e5';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.96, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#f6d2b3';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.88, s * 0.22, Math.PI * 0.98, Math.PI * 2.02);
    ctx.lineTo(c + s * 0.18, c * 0.72);
    ctx.lineTo(c - s * 0.05, c * 0.64);
    ctx.lineTo(c - s * 0.22, c * 0.84);
    ctx.closePath();
    ctx.fillStyle = '#263238';
    ctx.fill();

    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.96, s * 0.025, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.96, s * 0.025, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.06, c * 1.07);
    ctx.quadraticCurveTo(c, c * 1.13, c + s * 0.07, c * 1.05);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = Math.max(1.3, s * 0.025);
    ctx.lineCap = 'round';
    ctx.stroke();
}

function drawRaviIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3e0';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, s * 0.97, s * 0.32, Math.PI, 0);
    ctx.fillStyle = '#ef6c00';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.06, s * 0.72);
    ctx.lineTo(c, s * 0.85);
    ctx.lineTo(c + s * 0.06, s * 0.72);
    ctx.strokeStyle = '#ffe0b2';
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, c * 0.95, s * 0.21, 0, Math.PI * 2);
    ctx.fillStyle = '#c68652';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.88, s * 0.22, Math.PI * 0.98, Math.PI * 2.02);
    ctx.fillStyle = '#181818';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(c, c * 0.86, s * 0.018, 0, Math.PI * 2);
    ctx.fillStyle = '#d84315';
    ctx.fill();

    ctx.fillStyle = '#181818';
    ctx.beginPath();
    ctx.arc(c - s * 0.075, c * 0.94, s * 0.024, 0, Math.PI * 2);
    ctx.arc(c + s * 0.075, c * 0.94, s * 0.024, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(c - s * 0.085, c * 1.05);
    ctx.quadraticCurveTo(c - s * 0.03, c * 1.00, c, c * 1.04);
    ctx.quadraticCurveTo(c + s * 0.03, c * 1.00, c + s * 0.085, c * 1.05);
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = Math.max(1.8, s * 0.034);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(c, c * 1.07, s * 0.045, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.strokeStyle = '#3e2723';
    ctx.lineWidth = Math.max(1.1, s * 0.02);
    ctx.stroke();
}

function drawFriendsIcon(canvas) {
    if (!canvas) return;
    var prep = prepHiDPICanvas(canvas);
    var ctx = prep.ctx, s = prep.s, c = s / 2;

    ctx.clearRect(0, 0, s, s);
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fillStyle = '#e8f5e9';
    ctx.fill();

    ctx.fillStyle = '#f9a825';
    ctx.beginPath();
    ctx.arc(c - s * 0.14, s * 0.82, s * 0.19, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c - s * 0.14, s * 0.44, s * 0.125, 0, Math.PI * 2);
    ctx.fillStyle = '#fdd835';
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = Math.max(1.2, s * 0.022);
    ctx.stroke();

    ctx.fillStyle = '#1565c0';
    ctx.beginPath();
    ctx.arc(c + s * 0.14, s * 0.82, s * 0.19, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c + s * 0.14, s * 0.44, s * 0.125, 0, Math.PI * 2);
    ctx.fillStyle = '#1e88e5';
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = Math.max(1.2, s * 0.022);
    ctx.stroke();
}

function drawAvatarByPersona(canvas, persona) {
    if (!canvas) return;
    if (persona === 'anna') drawAnnaIcon(canvas);
    else if (persona === 'joe') drawJoeIcon(canvas);
    else if (persona === 'ravi') drawRaviIcon(canvas);
    else drawFriendsIcon(canvas);
}

function drawOverlayIcons() {
    drawBotModeIcon(document.getElementById('icon-mode-bot'));
    drawFriendsIcon(document.getElementById('icon-mode-pvp'));
    drawCountIcon(document.getElementById('icon-count-2'), 2);
    drawCountIcon(document.getElementById('icon-count-4'), 4);
    drawAnnaIcon(document.getElementById('icon-anna'));
    drawJoeIcon(document.getElementById('icon-joe'));
    drawRaviIcon(document.getElementById('icon-ravi'));
}

/* ============================================================
   3-STEP OVERLAY NAVIGATION
   ============================================================ */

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

    if (targetId) {
        drawOverlayIcons();
    }
}

/* ============================================================
   STAR CELLS ON THE BOARD
   ============================================================ */

function drawStarShape(ctx, cx, cy, spikes, outerRadius, innerRadius) {
    var rot = (Math.PI / 2) * 3;
    var step = Math.PI / spikes;
    var x, y;

    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    for (var i = 0; i < spikes; i++) {
        x = cx + Math.cos(rot) * outerRadius;
        y = cy + Math.sin(rot) * outerRadius;
        ctx.lineTo(x, y);
        rot += step;

        x = cx + Math.cos(rot) * innerRadius;
        y = cy + Math.sin(rot) * innerRadius;
        ctx.lineTo(x, y);
        rot += step;
    }
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
}

function drawStarCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    var cx = w / 2;
    var cy = h / 2;
    var outerRadius = (Math.min(w, h) / 2) - 2;
    var innerRadius = outerRadius * 0.45;

    ctx.clearRect(0, 0, w, h);
    drawStarShape(ctx, cx, cy, 5, outerRadius, innerRadius);
    ctx.fillStyle = '#FFD700';
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#7a5f00';
    ctx.fill();
    ctx.stroke();
}

function initStarCells() {
    document.querySelectorAll('.star-canvas').forEach(drawStarCanvas);
}

/* ============================================================
   PURE HTML5 CANVAS DICE (ALL 4 DOCKS, VECTOR 1–6 PIPS)
   ============================================================ */

var DICE_PIP_COORDS = {
    1: [[0, 0]],
    2: [[-0.52, -0.52], [0.52, 0.52]],
    3: [[-0.52, -0.52], [0, 0], [0.52, 0.52]],
    4: [[-0.52, -0.52], [0.52, -0.52], [-0.52, 0.52], [0.52, 0.52]],
    5: [[-0.52, -0.52], [0.52, -0.52], [0, 0], [-0.52, 0.52], [0.52, 0.52]],
    6: [[-0.52, -0.54], [0.52, -0.54], [-0.52, 0], [0.52, 0], [-0.52, 0.54], [0.52, 0.54]]
};

function traceRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function createCanvasDice(containerId) {
    var container = document.getElementById(containerId);
    if (!container) {
        return {
            render: function() {},
            animateRoll: function(_, __, cb) { if (cb) cb(); },
            stopAnimation: function() {}
        };
    }

    var canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(canvas);

    var state = {
        face: 6,
        angle: 0,
        scale: 1,
        rafId: null
    };

    function getSize() {
        return (container.clientWidth > 0) ? container.clientWidth : 64;
    }

    function render(face, angleRad, scale) {
        if (typeof face === 'number') state.face = face;
        if (typeof angleRad === 'number') state.angle = angleRad;
        if (typeof scale === 'number') state.scale = scale;

        var dpr = window.devicePixelRatio || 1;
        var size = getSize();
        var targetW = Math.round(size * dpr);
        var targetH = Math.round(size * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }

        var ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        var boxSize = Math.round(size * 0.66);
        var half = boxSize / 2;
        var cornerRadius = Math.round(boxSize * 0.19);
        var basePipRadius = Math.max(2, boxSize * 0.088);

        ctx.save();
        ctx.translate(size / 2, size / 2);
        ctx.rotate(state.angle);
        ctx.scale(state.scale, state.scale);

        ctx.shadowColor = 'rgba(0, 0, 0, 0.20)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 2;

        traceRoundedRect(ctx, -half, -half, boxSize, boxSize, cornerRadius);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        ctx.lineWidth = Math.max(1.8, boxSize * 0.06);
        ctx.strokeStyle = '#111111';
        ctx.stroke();

        var coords = DICE_PIP_COORDS[state.face] || DICE_PIP_COORDS[1];
        var pipRadius = state.face === 1 ? basePipRadius * 1.24 : basePipRadius;
        var innerSpan = half * 0.96;

        ctx.fillStyle = '#111111';
        for (var i = 0; i < coords.length; i++) {
            var px = coords[i][0] * innerSpan;
            var py = coords[i][1] * innerSpan;

            ctx.beginPath();
            ctx.arc(px, py, pipRadius, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    function stopAnimation() {
        if (state.rafId !== null) {
            cancelAnimationFrame(state.rafId);
            state.rafId = null;
        }
    }

    function animateRoll(finalFace, durationSec, onFinish) {
        stopAnimation();

        var startTime = null;
        var lastTime = null;
        var flickerAcc = 0;
        var angle = state.angle;
        var durationMs = durationSec * 1000;

        var direction = Math.random() < 0.5 ? 1 : -1;
        var baseAngularSpeed = (2.8 + Math.random() * 2.8) * Math.PI * 2 * direction;

        function step(timestamp) {
            if (startTime === null) {
                startTime = timestamp;
                lastTime = timestamp;
            }

            var elapsed = timestamp - startTime;
            var dt = (timestamp - lastTime) / 1000;
            lastTime = timestamp;

            var progress = Math.min(1, elapsed / durationMs);
            var speedFactor = 1 - 0.55 * progress * progress;
            angle += baseAngularSpeed * speedFactor * dt;

            flickerAcc += dt;
            if (flickerAcc >= 0.08) {
                flickerAcc = 0;
                state.face = getUniformDiceFace();
            }

            render(state.face, angle, 1);

            if (progress < 1) {
                state.rafId = requestAnimationFrame(step);
            } else {
                var settleStart = null;
                var settleMs = 110;

                function settle(ts) {
                    if (settleStart === null) settleStart = ts;
                    var p = Math.min(1, (ts - settleStart) / settleMs);
                    var popScale = 1 + Math.sin(p * Math.PI) * 0.11;
                    render(finalFace, 0, popScale);

                    if (p < 1) {
                        state.rafId = requestAnimationFrame(settle);
                    } else {
                        state.rafId = null;
                        render(finalFace, 0, 1);
                        if (typeof onFinish === 'function') onFinish();
                    }
                }

                state.rafId = requestAnimationFrame(settle);
            }
        }

        state.rafId = requestAnimationFrame(step);
    }

    render(6, 0, 1);

    return {
        render: render,
        animateRoll: animateRoll,
        stopAnimation: stopAnimation
    };
}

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

/* ============================================================
   PLAYER DOCKS, TURN MANAGEMENT & WIN OVERLAY
   ============================================================ */

function getPlayerDisplayName(color) {
    var role = window.playerRoles && window.playerRoles[color];
    if (role && role !== 'human') {
        return BOT_LABELS[role] || COLOR_META[color].label;
    }
    if (lastGameConfig.isBots && color === 'yellow') {
        return 'You';
    }
    return COLOR_META[color] ? COLOR_META[color].label : color;
}

function updateStatusText(msg) {
    var pill = document.getElementById('status-pill');
    if (pill) pill.textContent = msg;
}

function setupPlayerDocks() {
    var is4P = (window.playerCount === 4);
    var docksTop = document.getElementById('docks-top');
    var docksBottom = document.getElementById('docks-bottom');

    [docksTop, docksBottom].forEach(function(row) {
        if (!row) return;
        row.classList.toggle('mode-2p', !is4P);
        row.classList.toggle('mode-4p', is4P);
    });

    GAME_COLORS.forEach(function(color) {
        var isActive = (window.activePlayers.indexOf(color) !== -1);
        var dock = document.getElementById('dock-' + color);
        if (dock) dock.classList.toggle('hidden', !isActive);

        // Dim inactive corner bases cleanly in 2P mode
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
                if (isBot) {
                    tagEl.textContent = meta.emoji + ' Bot';
                } else if (lastGameConfig.isBots) {
                    tagEl.textContent = meta.emoji + ' You';
                } else {
                    var seatNum = window.activePlayers.indexOf(color) + 1;
                    tagEl.textContent = meta.emoji + ' P' + seatNum;
                }
            } else {
                if (isBot) {
                    tagEl.textContent = meta.emoji + ' ' + meta.label + ' • Bot';
                } else if (lastGameConfig.isBots) {
                    tagEl.textContent = meta.emoji + ' ' + meta.label;
                } else {
                    var pNum = window.activePlayers.indexOf(color) + 1;
                    tagEl.textContent = meta.emoji + ' P' + pNum + ' • ' + meta.label;
                }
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

        if (diceInstances[color]) {
            diceInstances[color].render(6, 0, 1);
        }
    });

    // Re-measure after layout settles so newly unhidden 4P docks render crisply
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function() {
            window.activePlayers.forEach(function(color) {
                var role = window.playerRoles[color] || 'human';
                if (role !== 'human') {
                    drawAvatarByPersona(document.getElementById('dock-avatar-' + color), role);
                }
                if (diceInstances[color]) {
                    diceInstances[color].render();
                }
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
            GAME_COLORS.forEach(function(c) {
                dock.classList.remove('active-dock-' + c);
            });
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
        updateStatusText(statusOverride || (getPlayerDisplayName(currentPlayer) + "'s Turn"));
    }
}

function showWinModal(winnerColor) {
    gameEnded = true;
    rollingAllowed = false;
    window.setBotThinking(false);
    highlightCurrentPlayer();

    if (window.LudoAudio) window.LudoAudio.playWin();

    var overlay = document.getElementById('win-overlay');
    var title = document.getElementById('win-title');
    var subtitle = document.getElementById('win-subtitle');
    var winnerName = getPlayerDisplayName(winnerColor);
    var meta = COLOR_META[winnerColor] || { emoji: '🏆', label: winnerColor };

    if (title) title.textContent = winnerName + ' Wins!';
    if (subtitle) {
        subtitle.textContent = meta.emoji + ' ' + meta.label + ' brought all 4 pieces home.';
    }
    if (overlay) overlay.classList.remove('hidden');
}

function scheduleBotTurnIfNeeded() {
    if (gameEnded) return;
    if (!isBotColor(currentPlayer)) return;

    var botColor = currentPlayer;
    var session = gameSessionId;
    setTimeout(function() {
        if (session !== gameSessionId || gameEnded) return;
        if (currentPlayer === botColor && rollingAllowed && isBotColor(botColor)) {
            rollDiceFor(botColor);
        }
    }, 450);
}

function resolveTurnAfterMove(diceNumber, result) {
    if (gameEnded) return;

    if (result && result.won) {
        showWinModal(currentPlayer);
        return;
    }

    var movedPawn = !!(result && result.moved);
    if (movedPawn) {
        diceFairnessState.stuckMisses[currentPlayer] = 0;
    } else {
        diceFairnessState.stuckMisses[currentPlayer] += 1;
    }

    var statusMsg = null;

    if (diceNumber === 6 && movedPawn) {
        consecutiveSixes++;
        if (consecutiveSixes >= 3) {
            consecutiveSixes = 0;
            if (window.LudoAudio) window.LudoAudio.playTurnForfeit();
            statusMsg = '3 Sixes! ' + getPlayerDisplayName(getNextPlayer(currentPlayer)) + "'s Turn";
            currentPlayer = getNextPlayer(currentPlayer);
        } else {
            statusMsg = getPlayerDisplayName(currentPlayer) + ' — Bonus roll!';
        }
    } else if (result && (result.captured || result.reachedHome)) {
        consecutiveSixes = 0;
        statusMsg = result.captured
            ? getPlayerDisplayName(currentPlayer) + ' cut! Bonus roll'
            : getPlayerDisplayName(currentPlayer) + ' reached home! Bonus roll';
    } else {
        consecutiveSixes = 0;
        currentPlayer = getNextPlayer(currentPlayer);
    }

    rollingAllowed = true;
    highlightCurrentPlayer(statusMsg);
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
    var diceNumber = getNextDiceNumber(color);
    var session = gameSessionId;

    var duration = 0.65 + Math.random() * 0.65;

    if (window.LudoAudio) window.LudoAudio.playDiceRoll(duration);

    diceObj.animateRoll(diceNumber, duration, function() {
        if (session !== gameSessionId) return;

        if (diceNumber === 6 && consecutiveSixes === 2) {
            consecutiveSixes = 0;
            if (window.LudoAudio) window.LudoAudio.playTurnForfeit();
            updateStatusText('Three 6s! Turn forfeited');
            setTimeout(function() {
                if (session !== gameSessionId) return;
                currentPlayer = getNextPlayer(currentPlayer);
                rollingAllowed = true;
                highlightCurrentPlayer();
                scheduleBotTurnIfNeeded();
            }, 650);
            return;
        }

        movePieceFromHomeBase(diceNumber, function(result) {
            if (session !== gameSessionId) return;
            resolveTurnAfterMove(diceNumber, result);
        });
    });
}

/* ============================================================
   GAME START & EVENT WIRING
   ============================================================ */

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
        // Matches "You vs Anna, Ravi & Joe" with Ravi on Blue (thinking badge)
        window.playerRoles = { yellow: 'human', red: 'anna', blue: 'ravi', green: 'joe' };
        window.gameMode = 'bots4';
    } else {
        window.playerRoles = { yellow: 'human', blue: lastGameConfig.bot2P };
        window.gameMode = lastGameConfig.bot2P;
    }
    window.botConfig = window.playerRoles;

    gameEnded = false;
    consecutiveSixes = 0;
    currentPlayer = 'yellow';
    rollingAllowed = true;
    diceFairnessState = createFreshFairnessState();
    window.setBotThinking(false);

    GAME_COLORS.forEach(function(color) {
        if (diceInstances[color]) {
            diceInstances[color].stopAnimation();
            diceInstances[color].render(6, 0, 1);
        }
    });

    if (typeof resetBoardPieces === 'function') {
        resetBoardPieces();
    }

    showOverlayStep(null);
    var winOverlay = document.getElementById('win-overlay');
    if (winOverlay) winOverlay.classList.add('hidden');

    setupPlayerDocks();

    if (window.LudoAudio) {
        window.LudoAudio.init();
        window.LudoAudio.playClick();
    }

    highlightCurrentPlayer();
    scheduleBotTurnIfNeeded();
}

/* --- Audio Panel Controls --- */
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

    syncAudioControlsUI();
})();

/* --- 3-Step Overlay Listeners --- */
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
            if (selectedIsBots) {
                showOverlayStep('overlay-step-bot');
            } else {
                startGame({ isBots: false, playerCount: 2 });
            }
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
            var chosenBot = btn.getAttribute('data-bot') || 'ravi';
            startGame({ isBots: true, playerCount: 2, bot2P: chosenBot });
        });
    });
})();

/* --- Dice & Button Listeners for All 4 Colors --- */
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

/* --- Top Menu & Win Modal Listeners --- */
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
        var winOverlay = document.getElementById('win-overlay');
        if (winOverlay) winOverlay.classList.add('hidden');
        showOverlayStep('overlay-step-mode');
    });
}

// Initial render
initStarCells();
showOverlayStep('overlay-step-mode');
highlightCurrentPlayer();
