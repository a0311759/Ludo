/* ============================================================
   PURE HTML5 CANVAS DICE & SYMMETRIC FAIR DICE ENGINE (2P & 4P)
   Includes sessionStorage export/restore helpers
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

function resetDiceFairness() {
    diceFairnessState = createFreshFairnessState();
}

function exportDiceFairnessState() {
    try {
        return JSON.parse(JSON.stringify(diceFairnessState));
    } catch (e) {
        return createFreshFairnessState();
    }
}

function restoreDiceFairnessState(saved) {
    var fresh = createFreshFairnessState();
    if (!saved || typeof saved !== 'object') {
        diceFairnessState = fresh;
        return;
    }

    ['yellow', 'red', 'blue', 'green'].forEach(function(c) {
        if (saved.hasRolledSix && typeof saved.hasRolledSix[c] === 'boolean') {
            fresh.hasRolledSix[c] = saved.hasRolledSix[c];
        }
        if (saved.rollsWithoutSix && typeof saved.rollsWithoutSix[c] === 'number') {
            fresh.rollsWithoutSix[c] = saved.rollsWithoutSix[c];
        }
        if (saved.lastRoll && (saved.lastRoll[c] === null || typeof saved.lastRoll[c] === 'number')) {
            fresh.lastRoll[c] = saved.lastRoll[c];
        }
        if (saved.stuckMisses && typeof saved.stuckMisses[c] === 'number') {
            fresh.stuckMisses[c] = saved.stuckMisses[c];
        }
        if (saved.bag && saved.bag[c] && typeof saved.bag[c] === 'object') {
            for (var f = 1; f <= 6; f++) {
                if (typeof saved.bag[c][f] === 'number' && saved.bag[c][f] >= 0) {
                    fresh.bag[c][f] = saved.bag[c][f];
                }
            }
        }
    });

    diceFairnessState = fresh;
}

function recordDiceMoveOutcome(color, movedPawn) {
    if (!diceFairnessState.stuckMisses.hasOwnProperty(color)) return;
    if (movedPawn) {
        diceFairnessState.stuckMisses[color] = 0;
    } else {
        diceFairnessState.stuckMisses[color] += 1;
    }
}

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

    var seats = window.activePlayers || ['yellow', 'blue'];
    var allHaveSix = seats.every(function(c) { return !!diceFairnessState.hasRolledSix[c]; });
    if (!allHaveSix && consecSixesCount < 2) {
        if (!diceFairnessState.hasRolledSix[color]) {
            weights[6] += 2.2 + Math.min(4.5, diceFairnessState.rollsWithoutSix[color] * 0.9);
        } else {
            weights[6] += (seats.length === 4) ? 0.6 : 1.1;
        }
    }

    if (typeof getHomePawns === 'function' && consecSixesCount < 2) {
        if (getHomePawns(color).length === 4 && diceFairnessState.rollsWithoutSix[color] >= 2) {
            weights[6] += Math.min(3.0, (diceFairnessState.rollsWithoutSix[color] - 1) * 0.85);
        }
    }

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
    var consec = (typeof consecSixesOverride === 'number')
        ? consecSixesOverride
        : (typeof consecutiveSixes === 'number' ? consecutiveSixes : 0);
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

function getNextDiceNumber(color, consecSixesOverride) {
    var consec = (typeof consecSixesOverride === 'number')
        ? consecSixesOverride
        : (typeof consecutiveSixes === 'number' ? consecutiveSixes : 0);
    var bag = diceFairnessState.bag[color];
    var f;

    var bagTotal = 0;
    for (f = 1; f <= 6; f++) bagTotal += bag[f];
    if (bagTotal <= 2) {
        for (f = 1; f <= 6; f++) bag[f] += 2;
    }

    var weights = computeDiceWeights(color, consec);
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
   PURE CANVAS 2D VECTOR DICE RENDERER (1-6 PIP SYMBOLS)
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
            getFace: function() { return 6; },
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
        getFace: function() { return state.face; },
        animateRoll: animateRoll,
        stopAnimation: stopAnimation
    };
}
