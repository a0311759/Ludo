/* ============================================================
   GAMEPLAY, DOM PAWN MOVEMENT & BOT AI (2P & 4P SUPPORT)
   - Anna: Random + cuts & saves (multi-opponent aware)
   - Joe: Tactical & strategic (multi-opponent aware)
   - Ravi:
       * 2-Player: 4-Ply Expectiminimax (off-thread Blob Worker)
       * 4-Player: 2-Ply Search (fast conservative multi-opponent)
       * Behind-threat gating & unforced-sacrifice prevention
       * Steep near-home pawn protection (do not risk leaders)
       * Winning-mode zero-risk lockdown
       * Critical-opponent override (when 3 opp pawns are done /
         about to complete, objective shifts to cutting them)
       * 4-Player ultra-conservative start & leader targeting
   ============================================================ */

// 52-cell continuous outer perimeter loop around the board.
// Index 51 is '.y26' so it never collides with Blue's home stretch '.b52'.
var TRACK_CELLS = [
    '.b1',  '.b2',  '.b3',  '.b4',  '.b5',  '.b6',  '.b7',  '.b8',  '.b9',  '.b10',
    '.b11', '.b12', '.b13', '.b14', '.b15', '.b16', '.b17', '.b18', '.b19', '.b20',
    '.b21', '.b22', '.b23', '.b24', '.b25', '.b26', '.b27', '.b28', '.b29', '.b30',
    '.b31', '.b32', '.b33', '.b34', '.b35', '.b36', '.b37', '.b38', '.b39', '.b40',
    '.b41', '.b42', '.b43', '.b44', '.b45', '.b46', '.b47', '.b48', '.b49', '.b50',
    '.b51', '.y26'
];

var SAFE_TRACK_INDICES = [0, 8, 13, 21, 26, 34, 39, 47];

var HOME_STRETCH = {
    blue:   ['.b52', '.b53', '.b54', '.b55', '.b56'],
    green:  ['.g52', '.g53', '.g54', '.g55', '.g56'],
    yellow: ['.y52', '.y53', '.y54', '.y55', '.y56'],
    red:    ['.r52', '.r53', '.r54', '.r55', '.r56']
};

var START_INDEX = {
    blue:   0,  // .b1
    green:  13, // .b14
    yellow: 26, // .b27 (.y1)
    red:    39  // .b40
};

var ALL_COLORS = ['yellow', 'red', 'blue', 'green'];

// Maps DOM pawn element -> steps traveled (0 = start cell, 56 = center goal)
var pieceStepProgress = new Map();

var activeSelectionCleanup = null;
var gameSessionId = 0;

function getActivePlayers() {
    if (Array.isArray(window.activePlayers) && window.activePlayers.length >= 2) {
        return window.activePlayers.slice();
    }
    if (window.playerCount === 4) {
        return ['yellow', 'red', 'blue', 'green'];
    }
    return ['yellow', 'blue'];
}

function getBotPersonaForColor(color) {
    if (window.playerRoles && window.playerRoles[color]) {
        return window.playerRoles[color] === 'human' ? null : window.playerRoles[color];
    }
    if (window.botConfig && window.botConfig[color]) {
        return window.botConfig[color] === 'human' ? null : window.botConfig[color];
    }
    var mode = window.gameMode || 'pvp';
    if (mode === 'pvp') return null;
    if (color === 'blue') return mode;
    return null;
}

function initPawnOwnership() {
    document.querySelectorAll('.piece-slot').forEach(function(el) {
        if (!el.dataset.owner && el.dataset.color) {
            el.dataset.owner = el.dataset.color;
        }
    });
}

function getActiveOpponentColors(myColor) {
    return getActivePlayers().filter(function(c) { return c !== myColor; });
}

function isSafeTrackIndex(loopIndex) {
    return SAFE_TRACK_INDICES.indexOf(loopIndex) !== -1;
}

function getLoopIndex(color, progress) {
    if (progress < 0 || progress >= 51) return null;
    return (START_INDEX[color] + progress) % TRACK_CELLS.length;
}

function getCellSelectorForProgress(color, progress) {
    if (progress >= 56) return '.large-grid-center-3x3';
    if (progress >= 51) return HOME_STRETCH[color][progress - 51];
    return TRACK_CELLS[getLoopIndex(color, progress)];
}

// Works both with explicit .r52-.r56 / .g52-.g56 classes and with the
// unlabeled .cell-red / .cell-green home-stretch divs in index.html.
function getCellElementForProgress(color, progress) {
    if (progress >= 56) {
        return document.querySelector('.large-grid-center-3x3');
    }

    if (progress >= 51) {
        var idx = progress - 51;
        var explicitEl = document.querySelector(HOME_STRETCH[color][idx]);
        if (explicitEl) return explicitEl;

        if (color === 'red') {
            var redCells = document.querySelectorAll('.grid-container-15x3 .cell-red:not(.star-cell)');
            return redCells[idx] || null;
        }
        if (color === 'green') {
            var greenCells = document.querySelectorAll('.grid-container-15x3 .cell-green:not(.star-cell)');
            return greenCells[greenCells.length - 1 - idx] || null;
        }
        return null;
    }

    return document.querySelector(TRACK_CELLS[getLoopIndex(color, progress)]);
}

function updateCellStacking(cellEl) {
    if (!cellEl || !cellEl.classList.contains('grid-item')) return;
    var count = cellEl.querySelectorAll(':scope > .piece-slot').length;
    cellEl.classList.toggle('stacked-2', count === 2);
    cellEl.classList.toggle('stacked-many', count >= 3);
}

function refreshAllCellStacking() {
    document.querySelectorAll('.grid-item').forEach(updateCellStacking);
}

function getPawnsForColor(color) {
    return Array.from(document.querySelectorAll('.piece-slot')).filter(function(p) {
        return (p.dataset.owner || p.dataset.color) === color;
    });
}

function getHomePawns(color) {
    var homeBase = document.getElementById('home-base-' + color);
    if (!homeBase) return [];
    return Array.from(homeBase.querySelectorAll('.home-slot .piece-slot'));
}

function getActiveBoardPawns(color) {
    var homePawns = getHomePawns(color);
    return getPawnsForColor(color).filter(function(p) {
        return homePawns.indexOf(p) === -1;
    });
}

function hasPlayerWon(color) {
    var pawns = getPawnsForColor(color);
    if (pawns.length === 0) return false;
    return pawns.every(function(p) {
        return pieceStepProgress.get(p) === 56;
    });
}

function returnPawnToHome(pieceEl, color) {
    var homeBase = document.getElementById('home-base-' + color);
    if (!homeBase) return;

    var prevParent = pieceEl.parentElement;
    var openSlot = Array.from(homeBase.querySelectorAll('.home-slot')).find(function(slot) {
        return slot.children.length === 0;
    });

    if (prevParent) {
        prevParent.removeChild(pieceEl);
        updateCellStacking(prevParent);
    }

    if (openSlot) {
        openSlot.appendChild(pieceEl);
    }

    pieceStepProgress.delete(pieceEl);
}

function checkForCapture(landedPieceEl, targetCell, loopIndex) {
    if (typeof loopIndex === 'number' && isSafeTrackIndex(loopIndex)) {
        return 0;
    }

    var cell = (typeof targetCell === 'string')
        ? document.querySelector(targetCell)
        : targetCell;
    if (!cell) return 0;

    var landedColor = landedPieceEl.dataset.owner;
    var capturedCount = 0;

    Array.from(cell.querySelectorAll(':scope > .piece-slot')).forEach(function(otherPiece) {
        if (otherPiece === landedPieceEl) return;
        if (otherPiece.dataset.owner === landedColor) return;

        returnPawnToHome(otherPiece, otherPiece.dataset.owner);
        capturedCount++;
    });

    updateCellStacking(cell);
    return capturedCount;
}

function deployPawnFromHome(pieceEl, color, onDone) {
    var targetCell = getCellElementForProgress(color, 0);
    if (!targetCell) {
        onDone({ moved: false, captured: false, reachedHome: false, won: false });
        return;
    }

    var homeSlot = pieceEl.parentElement;
    if (homeSlot) {
        homeSlot.removeChild(pieceEl);
    }

    targetCell.appendChild(pieceEl);
    pieceStepProgress.set(pieceEl, 0);
    updateCellStacking(targetCell);

    if (window.LudoAudio) window.LudoAudio.playDeploy();

    onDone({ moved: true, captured: false, reachedHome: false, won: false });
}

function advancePawn(pieceEl, steps, onDone) {
    var color = pieceEl.dataset.owner;
    var startProgress = pieceStepProgress.get(pieceEl);
    if (startProgress === undefined) startProgress = 0;

    var finalProgress = startProgress + steps;
    if (finalProgress > 56) {
        onDone({ moved: false, captured: false, reachedHome: false, won: false });
        return;
    }

    var session = gameSessionId;
    var stepIndex = 1;

    function hopNext() {
        if (session !== gameSessionId) return;

        var nextProgress = startProgress + stepIndex;
        var targetCell = getCellElementForProgress(color, nextProgress);

        if (targetCell) {
            var prevCell = pieceEl.parentElement;
            targetCell.appendChild(pieceEl);
            pieceStepProgress.set(pieceEl, nextProgress);
            if (prevCell) updateCellStacking(prevCell);
            updateCellStacking(targetCell);

            if (window.LudoAudio) window.LudoAudio.playStep();
        }

        if (stepIndex < steps) {
            stepIndex++;
            setTimeout(hopNext, 90);
            return;
        }

        var captured = false;
        var reachedHome = finalProgress === 56;

        if (finalProgress < 51) {
            var loopIndex = getLoopIndex(color, finalProgress);
            var finalCell = getCellElementForProgress(color, finalProgress);
            var capCount = checkForCapture(pieceEl, finalCell, loopIndex);
            if (capCount > 0) {
                captured = true;
                if (window.LudoAudio) window.LudoAudio.playCapture();
            } else if (isSafeTrackIndex(loopIndex)) {
                if (window.LudoAudio) window.LudoAudio.playSafe();
            }
        } else if (reachedHome) {
            if (window.LudoAudio) window.LudoAudio.playHomeGoal();
        }

        var won = hasPlayerWon(color);
        onDone({
            moved: true,
            captured: captured,
            reachedHome: reachedHome,
            won: won
        });
    }

    hopNext();
}

/* ============================================================
   ANNA & JOE BOT HELPERS (2-PLAYER & 4-PLAYER AWARE)
   ============================================================ */

function getOpponentsState(myColor) {
    var oppColors = getActiveOpponentColors(myColor);
    var active = [];
    var homeCount = 0;

    oppColors.forEach(function(oppColor) {
        homeCount += getHomePawns(oppColor).length;
        getActiveBoardPawns(oppColor).forEach(function(p) {
            var prog = pieceStepProgress.get(p);
            if (prog === undefined) prog = 0;
            if (prog < 56) {
                active.push({
                    el: p,
                    color: oppColor,
                    progress: prog,
                    loopIndex: getLoopIndex(oppColor, prog)
                });
            }
        });
    });

    return {
        colors: oppColors,
        homeCount: homeCount,
        active: active
    };
}

function getThreatsAtLoop(targetLoop, oppsState) {
    if (targetLoop === null || isSafeTrackIndex(targetLoop)) return [];
    var threats = [];

    oppsState.active.forEach(function(opp) {
        if (opp.loopIndex === null) return;
        var dist = (targetLoop - opp.loopIndex + 52) % 52;
        if (dist >= 1 && dist <= 6 && opp.progress + dist <= 50) {
            threats.push({ opp: opp, dist: dist });
        }
    });

    return threats;
}

function describeCandidate(candidate, color, diceNumber, oppsState) {
    var curProgress = candidate.type === 'deploy' ? -1 : (pieceStepProgress.get(candidate.el) || 0);
    var newProgress = candidate.type === 'deploy' ? 0 : curProgress + diceNumber;
    var curLoop = curProgress >= 0 ? getLoopIndex(color, curProgress) : null;
    var newLoop = getLoopIndex(color, newProgress);

    var capturedOpps = [];
    if (newLoop !== null && !isSafeTrackIndex(newLoop)) {
        oppsState.active.forEach(function(opp) {
            if (opp.loopIndex === newLoop) {
                capturedOpps.push(opp);
            }
        });
    }

    var curThreats = curLoop !== null ? getThreatsAtLoop(curLoop, oppsState) : [];
    var newThreats = newLoop !== null ? getThreatsAtLoop(newLoop, oppsState) : [];

    var curSafe = curProgress === -1 || curProgress >= 51 || (curLoop !== null && isSafeTrackIndex(curLoop));
    var newSafe = newProgress >= 51 || (newLoop !== null && isSafeTrackIndex(newLoop));

    return {
        candidate: candidate,
        curProgress: curProgress,
        newProgress: newProgress,
        curLoop: curLoop,
        newLoop: newLoop,
        willCapture: capturedOpps.length > 0,
        capturedOpps: capturedOpps,
        reachesGoal: newProgress === 56,
        entersHomeStretch: curProgress < 51 && newProgress >= 51,
        curSafe: curSafe,
        newSafe: newSafe,
        curThreats: curThreats,
        newThreats: newThreats
    };
}

// 1. ANNA: Plays at random, but knows how to cut and save
function chooseMoveAnna(candidates, color, diceNumber) {
    var oppsState = getOpponentsState(color);
    var analyzed = candidates.map(function(c) {
        return describeCandidate(c, color, diceNumber, oppsState);
    });

    var cutMoves = analyzed.filter(function(a) { return a.willCapture; });
    if (cutMoves.length > 0) {
        return cutMoves[Math.floor(Math.random() * cutMoves.length)].candidate;
    }

    var saveMoves = analyzed.filter(function(a) {
        var escapesDanger = a.curThreats.length > 0 && a.newThreats.length === 0;
        var landsSafeFromOpen = !a.curSafe && a.newSafe;
        return escapesDanger || landsSafeFromOpen || a.reachesGoal;
    });
    if (saveMoves.length > 0) {
        return saveMoves[Math.floor(Math.random() * saveMoves.length)].candidate;
    }

    return candidates[Math.floor(Math.random() * candidates.length)];
}

// 2. JOE: Tactical & Strategic moves
function chooseMoveJoe(candidates, color, diceNumber) {
    var oppsState = getOpponentsState(color);
    var activeCount = getActiveBoardPawns(color).filter(function(p) {
        return (pieceStepProgress.get(p) || 0) < 56;
    }).length;

    var bestMove = candidates[0];
    var bestScore = -Infinity;

    candidates.forEach(function(c) {
        var a = describeCandidate(c, color, diceNumber, oppsState);
        var score = 0;

        if (a.willCapture) {
            var maxOppProg = a.capturedOpps.reduce(function(m, o) {
                return Math.max(m, o.progress);
            }, 0);
            score += 95 + maxOppProg * 1.4;
        }

        if (a.reachesGoal) score += 88;
        if (a.entersHomeStretch) score += 55 + a.curProgress * 0.4;

        if (a.curThreats.length > 0 && a.newThreats.length === 0) {
            score += 42 + a.curProgress * 0.9;
        }

        if (!a.curSafe && a.newSafe && !a.entersHomeStretch) {
            score += 34 + a.curProgress * 0.25;
        }

        if (c.type === 'deploy') {
            score += activeCount === 0 ? 75 : (activeCount === 1 ? 52 : (activeCount === 2 ? 32 : 16));
        }

        if (a.newThreats.length > 0) {
            score -= (30 + a.newProgress * 0.75) * a.newThreats.length;
            if (a.curSafe) score -= 18;
        }

        if (a.curSafe && !a.newSafe && a.curProgress > 0) {
            score -= 8;
        }

        if (a.newLoop !== null) {
            oppsState.active.forEach(function(opp) {
                if (opp.loopIndex === null || isSafeTrackIndex(opp.loopIndex)) return;
                var chaseDist = (opp.loopIndex - a.newLoop + 52) % 52;
                if (chaseDist >= 1 && chaseDist <= 6 && a.newProgress + chaseDist <= 50) {
                    score += 12 + opp.progress * 0.2;
                }
            });
        }

        score += a.newProgress * 0.35 + (Math.random() * 0.5);

        if (score > bestScore) {
            bestScore = score;
            bestMove = c;
        }
    });

    return bestMove;
}

/* ============================================================
   3. RAVI: ALLOCATION-FREE EXPECTIMINIMAX SOLVER
      - 2-Player mode: 4-Ply Expectiminimax
      - 4-Player mode: 2-Ply Search (fast, conservative)
      - Protects pawns near home above small x+1 progress gains
      - Winning mode: locks down and avoids taking risks
      - Critical-opponent override: if an opponent has 3 pawns done
        or about to complete, Ravi's objective shifts to cutting them
      - 4-Player start: ultra conservative, safe-star focused
      - 4-Player mid/late: actively targets the winning leader
      - Behind-threat gating: no unforced sacrifices
      - Off-thread Blob Web Worker + safe main-thread fallback
   ============================================================ */

function createRaviSolver() {
    var SAFE_MAP = new Uint8Array(52);
    SAFE_MAP[0] = 1;  SAFE_MAP[8] = 1;  SAFE_MAP[13] = 1; SAFE_MAP[21] = 1;
    SAFE_MAP[26] = 1; SAFE_MAP[34] = 1; SAFE_MAP[39] = 1; SAFE_MAP[47] = 1;

    var POPCOUNT_6 = new Uint8Array(64);
    for (var m = 0; m < 64; m++) {
        var c = 0, x = m;
        while (x) { c += x & 1; x >>= 1; }
        POPCOUNT_6[m] = c;
    }

    var UNIFORM_PROBS = [0, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];

    // Pre-allocated flat state & undo buffers (max 4 seats x 4 pawns = 16 pawns)
    var MAX_DEPTH = 6;
    var MAX_CAPS_PER_PLY = 12; // Up to 3 opponents x 4 stacked pawns

    var positions = new Int8Array(16);
    var seatStarts = new Int8Array(4);
    var undoCapCount = new Int8Array(MAX_DEPTH);
    var undoCapSeat = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);
    var undoCapPawn = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);
    var undoCapPrev = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);

    // Scratch arrays reused across evaluations (zero GC allocations)
    var critMask = new Uint8Array(4);
    var numPlayers = 2;
    var mySeat = 0;
    var leaderSeat = -1;
    var anyCriticalOpp = false;
    var isWinningMode = false;
    var is4PStarting = false;
    var rootSearchDepth = 4;
    var seatProbs = [UNIFORM_PROBS, UNIFORM_PROBS, UNIFORM_PROBS, UNIFORM_PROBS];

    var deadlineMs = 0;
    var nodeCounter = 0;
    var timedOut = false;

    // Steep convex value for outer-track pawns (0..50):
    // Pawns near home carry dramatically higher priority than early pawns.
    function outerPawnValue(p) {
        var v = 14 + p * 1.15 + (p * p) * 0.018;
        if (p >= 30) v += (p - 30) * 1.1;
        if (p >= 40) v += (p - 40) * 1.6;
        return v;
    }

    // Exact 6-bit mask of unique single-roll faces (1..6) where `oppSeat` sits behind `myLoop`
    function getBehindMaskFromSeat(myLoop, oppSeat) {
        if (SAFE_MAP[myLoop]) return 0;
        var base = oppSeat * 4;
        var oppStart = seatStarts[oppSeat];
        var mask = 0;
        for (var j = 0; j < 4; j++) {
            var op = positions[base + j];
            if (op < 0 || op >= 51) continue;
            var oppLoop = (oppStart + op) % 52;
            var dist = myLoop - oppLoop;
            if (dist < 0) dist += 52;
            if (dist >= 1 && dist <= 6 && op + dist <= 50) {
                mask |= (1 << (dist - 1));
            }
        }
        return mask;
    }

    // Combined exact 1-roll capture probability across ALL opponent seats (independent rolls)
    function getUnionCaptureProb1(seat, myLoop) {
        if (SAFE_MAP[myLoop]) return 0;
        var probSafe = 1.0;
        for (var o = 0; o < numPlayers; o++) {
            if (o === seat) continue;
            var mask = getBehindMaskFromSeat(myLoop, o);
            if (mask) {
                probSafe *= (1.0 - POPCOUNT_6[mask] / 6.0);
            }
        }
        return 1.0 - probSafe;
    }

    // Secondary 2-roll threat (rolling 6 + follow-up, or deploying from base on 6 + hitting)
    function getTwoRollCaptureProb(seat, myLoop) {
        if (SAFE_MAP[myLoop]) return 0;
        var probSafe = 1.0;
        for (var o = 0; o < numPlayers; o++) {
            if (o === seat) continue;
            var base = o * 4;
            var oppStart = seatStarts[o];
            var m2 = 0;
            var oppInBase = false;

            for (var j = 0; j < 4; j++) {
                var op = positions[base + j];
                if (op === -1) {
                    oppInBase = true;
                    continue;
                }
                if (op >= 51) continue;
                var oppLoop = (oppStart + op) % 52;
                var dist = myLoop - oppLoop;
                if (dist < 0) dist += 52;
                if (dist >= 7 && dist <= 12 && op + dist <= 50) {
                    m2 |= (1 << (dist - 7));
                }
            }

            if (oppInBase) {
                var distFromStart = myLoop - oppStart;
                if (distFromStart < 0) distFromStart += 52;
                if (distFromStart >= 1 && distFromStart <= 6) {
                    m2 |= (1 << (distFromStart - 1));
                }
            }

            if (m2) {
                probSafe *= (1.0 - POPCOUNT_6[m2] / 36.0);
            }
        }
        return 1.0 - probSafe;
    }

    function countBehindThreatsForSeat(seat) {
        var base = seat * 4;
        var myStart = seatStarts[seat];
        var count = 0;
        for (var i = 0; i < 4; i++) {
            var p = positions[base + i];
            if (p < 0 || p >= 51) continue;
            var myLoop = (myStart + p) % 52;
            if (SAFE_MAP[myLoop]) continue;
            for (var o = 0; o < numPlayers; o++) {
                if (o === seat) continue;
                if (getBehindMaskFromSeat(myLoop, o) !== 0) {
                    count++;
                    break;
                }
            }
        }
        return count;
    }

    // Recomputes strategic flags (winning mode, critical opponents, leader, 4P start)
    function analyzeRootStrategy() {
        var maxOppRace = -1;
        var bestOppSeat = -1;
        var bestCritRace = -1;
        var bestCritSeat = -1;
        var myRace = 0;
        var myFin = 0;
        var mySumProg = 0;

        anyCriticalOpp = false;
        leaderSeat = -1;

        for (var s = 0; s < numPlayers; s++) {
            critMask[s] = 0;
            var base = s * 4;
            var sumProg = 0;
            var fin = 0;
            var inStretch = 0;
            var nearHome = 0;
            var active = 0;

            for (var i = 0; i < 4; i++) {
                var p = positions[base + i];
                if (p < 0) continue;
                sumProg += p;
                if (p === 56) {
                    fin++;
                } else {
                    active++;
                    if (p >= 51) inStretch++;
                    if (p >= 44) nearHome++;
                }
            }

            var raceScore = sumProg + fin * 18 + inStretch * 7;

            if (s === mySeat) {
                myRace = raceScore;
                myFin = fin;
                mySumProg = sumProg;
            } else {
                // Opponent is critical when 3 of their pawns are done or about to complete
                var isCrit = (fin >= 3) ||
                    (fin + inStretch >= 3 && active >= 1) ||
                    (fin + nearHome >= 3 && sumProg >= 150);

                if (isCrit) {
                    critMask[s] = 1;
                    anyCriticalOpp = true;
                    if (raceScore > bestCritRace) {
                        bestCritRace = raceScore;
                        bestCritSeat = s;
                    }
                }

                if (raceScore > maxOppRace) {
                    maxOppRace = raceScore;
                    bestOppSeat = s;
                }
            }
        }

        if (anyCriticalOpp && bestCritSeat >= 0) {
            leaderSeat = bestCritSeat;
        } else if (bestOppSeat >= 0 && maxOppRace >= 12) {
            leaderSeat = bestOppSeat;
        }

        // Winning mode: never take risks — UNLESS an opponent has 3 pawns about to complete
        if (anyCriticalOpp) {
            isWinningMode = false;
        } else {
            isWinningMode = (myFin >= 3) ||
                (myFin >= 2 && myRace >= maxOppRace + 16) ||
                (myRace >= maxOppRace + (numPlayers === 4 ? 36 : 42));
        }

        // 4-player ultra-conservative opening phase
        is4PStarting = (numPlayers === 4) &&
            (myFin === 0) &&
            (mySumProg < 85) &&
            !anyCriticalOpp;
    }

    function evalSide(seat) {
        var base = seat * 4;
        var myStart = seatStarts[seat];
        var isRavi = (seat === mySeat);
        var score = 0;
        var finished = 0;
        var activeCount = 0;
        var totalProg = 0;
        var i, p, pVal, myLoop, prob1, prob2, riskMult;

        for (i = 0; i < 4; i++) {
            p = positions[base + i];
            if (p === -1) continue;
            totalProg += p;
            if (p === 56) finished++;
            else activeCount++;
        }

        for (i = 0; i < 4; i++) {
            p = positions[base + i];
            if (p === -1) continue;

            if (p === 56) {
                score += 240;
            } else if (p >= 51) {
                score += 172 + (p - 50) * 6.0;
            } else {
                pVal = outerPawnValue(p);
                score += pVal;
                myLoop = (myStart + p) % 52;

                if (SAFE_MAP[myLoop]) {
                    score += 12 + p * 0.16;
                    if (isRavi) {
                        if (is4PStarting) score += 12;
                        if (isWinningMode) score += 16;
                    }
                } else {
                    prob1 = getUnionCaptureProb1(seat, myLoop);
                    prob2 = getTwoRollCaptureProb(seat, myLoop);

                    if (isRavi) {
                        // Risk weighting tailored to phase and pawn proximity to home
                        if (anyCriticalOpp && p < 32) {
                            riskMult = 0.65; // Rear pawns may hunt the critical opponent
                        } else {
                            riskMult = (numPlayers === 4) ? 1.55 : 1.25;
                            if (is4PStarting) riskMult *= 1.65;
                            if (isWinningMode) riskMult *= 2.1;
                        }

                        // Saving pawns near home has much higher priority
                        if (p >= 40) riskMult *= 1.9;
                        else if (p >= 30) riskMult *= 1.45;
                    } else {
                        riskMult = 1.05;
                    }

                    if (prob1 > 0) {
                        score -= prob1 * (pVal + 22) * riskMult;
                        if (activeCount === 1 && finished < 3) {
                            score -= prob1 * 32 * (isRavi ? 1.2 : 0.8);
                        }
                    }

                    if (prob2 > 0) {
                        score -= prob2 * (pVal + 18) * (isRavi && (isWinningMode || is4PStarting || p >= 35) ? 1.15 : 0.65);
                    }
                }
            }
        }

        // Opening development & early safe-star control
        if (finished === 0 && totalProg < 80) {
            if (activeCount >= 2) score += (isRavi && is4PStarting) ? 12 : 15;
            if (activeCount >= 3) score += (isRavi && is4PStarting) ? 6 : 8;
            for (i = 0; i < 4; i++) {
                p = positions[base + i];
                if (p === 0 && isRavi && is4PStarting) score += 10;
                if (p === 8 || p === 13) score += (isRavi && is4PStarting) ? 15 : 9;
            }
        }

        // Endgame sprint urgency when 3 pawns are already home
        if (finished === 3) {
            for (i = 0; i < 4; i++) {
                p = positions[base + i];
                if (p >= 0 && p < 56) {
                    score += p * 0.85;
                }
            }
        }

        return score;
    }

    function evaluate() {
        var myScore = evalSide(mySeat);

        if (numPlayers === 2) {
            return myScore - evalSide(1 - mySeat);
        }

        // 4-Player evaluation: weigh the winning/critical leader heavily
        var targetSeat = (leaderSeat >= 0 && leaderSeat !== mySeat) ? leaderSeat : -1;
        var leaderScore = 0;
        var otherSum = 0;
        var otherCount = 0;

        for (var s = 0; s < numPlayers; s++) {
            if (s === mySeat) continue;
            var sScore = evalSide(s);
            if (s === targetSeat) {
                leaderScore = sScore;
            } else {
                otherSum += sScore;
                otherCount++;
            }
        }

        if (targetSeat >= 0 && otherCount > 0) {
            return myScore - (0.65 * leaderScore + 0.35 * (otherSum / otherCount));
        }
        return myScore - (otherSum / Math.max(1, otherCount));
    }

    function applyMove(player, pawnIdx, dice, depth) {
        var myBase = player * 4;
        var myStart = seatStarts[player];

        var oldProg = positions[myBase + pawnIdx];
        var newProg = oldProg === -1 ? 0 : oldProg + dice;
        positions[myBase + pawnIdx] = newProg;

        var capBase = depth * MAX_CAPS_PER_PLY;
        var capCount = 0;

        if (newProg < 51) {
            var myLoop = (myStart + newProg) % 52;
            if (!SAFE_MAP[myLoop]) {
                for (var s = 0; s < numPlayers; s++) {
                    if (s === player) continue;
                    var oppBase = s * 4;
                    var oppStart = seatStarts[s];
                    for (var j = 0; j < 4; j++) {
                        var op = positions[oppBase + j];
                        if (op >= 0 && op < 51 && ((oppStart + op) % 52) === myLoop) {
                            undoCapSeat[capBase + capCount] = s;
                            undoCapPawn[capBase + capCount] = j;
                            undoCapPrev[capBase + capCount] = op;
                            positions[oppBase + j] = -1;
                            capCount++;
                        }
                    }
                }
            }
        }

        undoCapCount[depth] = capCount;
        return newProg;
    }

    function undoMove(player, pawnIdx, oldProg, depth) {
        positions[player * 4 + pawnIdx] = oldProg;

        var capBase = depth * MAX_CAPS_PER_PLY;
        var capCount = undoCapCount[depth];
        for (var k = 0; k < capCount; k++) {
            var s = undoCapSeat[capBase + k];
            var p = undoCapPawn[capBase + k];
            positions[s * 4 + p] = undoCapPrev[capBase + k];
        }
    }

    function isAllHome(seat) {
        var base = seat * 4;
        return positions[base] === 56 &&
            positions[base + 1] === 56 &&
            positions[base + 2] === 56 &&
            positions[base + 3] === 56;
    }

    function decisionNode(depth, player, dice, consecSixes) {
        if ((++nodeCounter & 255) === 0 && Date.now() >= deadlineMs) {
            timedOut = true;
            return evaluate();
        }

        var base = player * 4;
        var isMax = (player === mySeat);
        var best = isMax ? -1e9 : 1e9;
        var hasLegal = false;

        var seenLo = 0;
        var seenHi = 0;

        for (var i = 0; i < 4; i++) {
            var oldProg = positions[base + i];
            if (oldProg === 56) continue;
            if (oldProg === -1 && dice !== 6) continue;
            if (oldProg >= 0 && oldProg + dice > 56) continue;

            var bitIdx = oldProg + 1;
            if (bitIdx < 30) {
                var bLo = 1 << bitIdx;
                if (seenLo & bLo) continue;
                seenLo |= bLo;
            } else {
                var bHi = 1 << (bitIdx - 30);
                if (seenHi & bHi) continue;
                seenHi |= bHi;
            }

            hasLegal = true;
            var newProg = applyMove(player, i, dice, depth);
            var captured = undoCapCount[depth] > 0;
            var val;

            if (newProg === 56 && isAllHome(player)) {
                val = isMax ? (100000 + depth * 100) : (-100000 - depth * 100);
            } else if (depth <= 1 || timedOut) {
                val = evaluate();
                if (captured) val += isMax ? 20 : -20;
                if (newProg === 56) val += isMax ? 22 : -22;
            } else {
                var bonus = (dice === 6 || captured || newProg === 56);
                var nextPlayer = bonus ? player : ((player + 1) % numPlayers);
                var nextConsec = bonus ? ((dice === 6) ? (consecSixes + 1) : 0) : 0;
                val = chanceNode(depth - 1, nextPlayer, nextConsec);
            }

            undoMove(player, i, oldProg, depth);

            if (isMax) {
                if (val > best) best = val;
            } else {
                if (val < best) best = val;
            }
        }

        if (!hasLegal) {
            if (depth <= 1 || timedOut) return evaluate();
            return chanceNode(depth - 1, (player + 1) % numPlayers, 0);
        }

        return best;
    }

    function chanceNode(depth, player, consecSixes) {
        if ((++nodeCounter & 255) === 0 && Date.now() >= deadlineMs) {
            timedOut = true;
            return evaluate();
        }

        // Use live dice engine probabilities on the immediate next ply
        var probs = (depth === rootSearchDepth - 1) ? (seatProbs[player] || UNIFORM_PROBS) : UNIFORM_PROBS;
        var expected = 0;

        for (var d = 1; d <= 6; d++) {
            var p = probs[d];
            if (p <= 0) continue;

            var outcome;
            if (d === 6 && consecSixes >= 2) {
                outcome = (depth <= 1 || timedOut)
                    ? evaluate()
                    : chanceNode(depth - 1, (player + 1) % numPlayers, 0);
            } else {
                outcome = decisionNode(depth, player, d, consecSixes);
            }
            expected += p * outcome;
        }

        return expected;
    }

    // Returns the highest-progress exposed pawn of `targetSeat` within 1..6 steps ahead of `myLoop`
    function maxChasableTargetProg(myLoop, myNewProg, targetSeat) {
        var base = targetSeat * 4;
        var tStart = seatStarts[targetSeat];
        var best = -1;
        for (var j = 0; j < 4; j++) {
            var op = positions[base + j];
            if (op < 0 || op >= 51) continue;
            var tLoop = (tStart + op) % 52;
            if (SAFE_MAP[tLoop]) continue;
            var dist = tLoop - myLoop;
            if (dist < 0) dist += 52;
            if (dist >= 1 && dist <= 6 && myNewProg + dist <= 50) {
                if (op > best) best = op;
            }
        }
        return best;
    }

    function searchRoot(payload) {
        numPlayers = payload.numPlayers;
        mySeat = payload.mySeat;
        rootSearchDepth = (numPlayers === 4) ? 2 : 4; // 4-ply in 2P, 2-ply in 4P

        for (var s = 0; s < numPlayers; s++) {
            seatStarts[s] = payload.seatStarts[s];
            seatProbs[s] = payload.seatProbs[s] || UNIFORM_PROBS;
            for (var p = 0; p < 4; p++) {
                positions[s * 4 + p] = payload.positions[s * 4 + p];
            }
        }

        nodeCounter = 0;
        timedOut = false;
        deadlineMs = Date.now() + (payload.budgetMs || (numPlayers === 4 ? 900 : 1650));

        analyzeRootStrategy();

        var myBase = mySeat * 4;
        var myStart = seatStarts[mySeat];
        var threatsBefore = countBehindThreatsForSeat(mySeat);
        var anyThreatenedBefore = threatsBefore > 0;

        var bestIdx = -1;
        var bestVal = -1e9;
        var seenLo = 0;
        var seenHi = 0;
        var rootDice = payload.dice;
        var consecSixes = payload.consecSixes || 0;

        for (var i = 0; i < 4; i++) {
            var oldProg = positions[myBase + i];
            if (oldProg === 56) continue;
            if (oldProg === -1 && rootDice !== 6) continue;
            if (oldProg >= 0 && oldProg + rootDice > 56) continue;

            var bitIdx = oldProg + 1;
            if (bitIdx < 30) {
                var bLo = 1 << bitIdx;
                if (seenLo & bLo) continue;
                seenLo |= bLo;
            } else {
                var bHi = 1 << (bitIdx - 30);
                if (seenHi & bHi) continue;
                seenHi |= bHi;
            }

            // Pawn state BEFORE moving
            var oldLoop = (oldProg >= 0 && oldProg < 51) ? ((myStart + oldProg) % 52) : -1;
            var wasSafe = (oldProg === -1) || (oldProg >= 51) || (SAFE_MAP[oldLoop] === 1);
            var wasThreatProb1 = (oldLoop >= 0) ? getUnionCaptureProb1(mySeat, oldLoop) : 0;
            var wasThreatened = wasThreatProb1 > 0;
            var wasNearHome = (oldProg >= 30 && oldProg < 51);
            var wasVeryNearHome = (oldProg >= 38 && oldProg < 51);

            // Apply root move at slot `rootSearchDepth`
            var newProg = applyMove(mySeat, i, rootDice, rootSearchDepth);
            var capBase = rootSearchDepth * MAX_CAPS_PER_PLY;
            var capCount = undoCapCount[rootSearchDepth];
            var captured = capCount > 0;

            var maxCapturedOppProg = -1;
            var capturedLeaderOpp = false;
            var capturedCriticalOpp = false;
            var capturedCriticalMaxProg = -1;

            for (var cIdx = 0; cIdx < capCount; cIdx++) {
                var cSeat = undoCapSeat[capBase + cIdx];
                var cProg = undoCapPrev[capBase + cIdx];
                if (cProg > maxCapturedOppProg) maxCapturedOppProg = cProg;
                if (cSeat === leaderSeat) capturedLeaderOpp = true;
                if (critMask[cSeat]) {
                    capturedCriticalOpp = true;
                    if (cProg > capturedCriticalMaxProg) capturedCriticalMaxProg = cProg;
                }
            }

            var newLoop = (newProg >= 0 && newProg < 51) ? ((myStart + newProg) % 52) : -1;
            var newThreatProb1 = (newLoop >= 0) ? getUnionCaptureProb1(mySeat, newLoop) : 0;
            var threatsAfter = countBehindThreatsForSeat(mySeat);

            var val;
            if (newProg === 56 && isAllHome(mySeat)) {
                val = 1000000;
            } else {
                var bonus = (rootDice === 6 || captured || newProg === 56);
                var nextPlayer = bonus ? mySeat : ((mySeat + 1) % numPlayers);
                var nextConsec = bonus ? ((rootDice === 6) ? (consecSixes + 1) : 0) : 0;
                val = chanceNode(rootSearchDepth - 1, nextPlayer, nextConsec);
            }

            // ---- STRATEGIC ROOT ADJUSTMENTS ----

            // 1. Critical-Opponent Cut Override (3 opponent pawns done / about to complete)
            if (capturedCriticalOpp) {
                val += 550 + capturedCriticalMaxProg * 8;
            } else if (anyCriticalOpp && newLoop >= 0) {
                // Chase critical opponent's exposed outer pawn to set up next-turn cut
                var bestCritChase = -1;
                for (var cs = 0; cs < numPlayers; cs++) {
                    if (cs === mySeat || !critMask[cs]) continue;
                    var cp = maxChasableTargetProg(newLoop, newProg, cs);
                    if (cp > bestCritChase) bestCritChase = cp;
                }
                if (bestCritChase >= 0 && !(oldProg >= 44 && newThreatProb1 > 0)) {
                    val += 65 + bestCritChase * 1.4;
                }
            }

            // 2. 4-Player Leader Targeting (past ultra-conservative opening)
            if (numPlayers === 4 && !is4PStarting && leaderSeat >= 0) {
                if (capturedLeaderOpp && !capturedCriticalOpp) {
                    val += 55 + maxCapturedOppProg * 1.2;
                } else if (!capturedCriticalOpp && !isWinningMode && !wasNearHome && newLoop >= 0) {
                    var leadChase = maxChasableTargetProg(newLoop, newProg, leaderSeat);
                    if (leadChase >= 0 && newThreatProb1 <= 0.25) {
                        val += 22 + leadChase * 0.45;
                    }
                }
            }

            // 3. Winning Mode Zero-Risk Lockdown (when no opponent is about to finish)
            if (isWinningMode && !anyCriticalOpp) {
                if (newProg === 56) val += 65;
                else if (oldProg < 51 && newProg >= 51) val += 50;
                else if (newProg >= 51) val += 25;

                if (newThreatProb1 > 0) {
                    val -= (140 + newThreatProb1 * 220 + (wasSafe ? 70 : 0) + (wasNearHome ? 90 : 0));
                }
            }

            // 4. Saving Pawns Near Home (higher priority than small x+1 gains)
            if (oldProg < 51 && newProg >= 51) {
                val += 55; // Entering permanently safe home stretch
            } else if (newProg === 56) {
                val += 75;
            }

            if (wasNearHome && !capturedCriticalOpp) {
                if (newThreatProb1 > 0) {
                    // Reject risking a near-home pawn (especially stepping off a safe star like 47)
                    val -= (wasVeryNearHome ? 95 : 55) +
                        newThreatProb1 * (wasVeryNearHome ? 180 : 120) +
                        (wasSafe ? 55 : 0);
                } else if (wasThreatened && newThreatProb1 === 0) {
                    // Big reward for rescuing a threatened near-home pawn
                    val += (wasVeryNearHome ? 70 : 40) + oldProg * 0.8;
                }
            }

            // 5. 4-Player Ultra-Conservative Starting Strategy
            if (is4PStarting && !capturedCriticalOpp) {
                if (oldProg === -1 && newProg === 0) {
                    val += 30; // Safe start deployment
                } else if (newProg === 8 || newProg === 13 || newProg === 21) {
                    val += 38; // Claim safe stars early
                }
                if (newThreatProb1 > 0 && !(captured && maxCapturedOppProg >= 20)) {
                    val -= (85 + newThreatProb1 * 160 + (wasSafe ? 50 : 0));
                }
            }

            // 6. Behind-Threat Discipline (no unforced walk-ins / sacrifices)
            var isProfitableTrade = capturedCriticalOpp || (
                captured && (
                    maxCapturedOppProg >= newProg + 10 ||
                    maxCapturedOppProg >= 22 ||
                    (numPlayers === 4 && capturedLeaderOpp && maxCapturedOppProg >= newProg)
                )
            );

            if (newThreatProb1 > 0 && !isProfitableTrade) {
                if (!anyThreatenedBefore) {
                    val -= (34 + newThreatProb1 * 90 + (wasSafe ? 16 : 0));
                } else if (!wasThreatened && threatsAfter >= threatsBefore) {
                    val -= (24 + newThreatProb1 * 65 + (wasSafe ? 10 : 0));
                }
            }

            undoMove(mySeat, i, oldProg, rootSearchDepth);

            // Tie-breaker still prefers x+1 over x when safety/strategy match
            val += (newProg * 0.001);

            if (val > bestVal) {
                bestVal = val;
                bestIdx = i;
            }
        }

        return {
            bestPawnIdx: bestIdx,
            nodes: nodeCounter,
            depth: rootSearchDepth,
            score: bestVal
        };
    }

    return { searchRoot: searchRoot };
}

var raviWorker = null;
var raviWorkerSupported = true;
var raviJobCounter = 0;
var raviPendingCallback = null;

function getRaviWorker() {
    if (!raviWorkerSupported) return null;
    if (raviWorker) return raviWorker;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
        raviWorkerSupported = false;
        return null;
    }

    try {
        var workerSource = [
            createRaviSolver.toString(),
            'var solver = createRaviSolver();',
            'self.onmessage = function(e) {',
            '  var d = e.data;',
            '  var res = solver.searchRoot(d);',
            '  self.postMessage({ jobId: d.jobId, bestPawnIdx: res.bestPawnIdx, nodes: res.nodes, depth: res.depth, score: res.score });',
            '};'
        ].join('\n');

        var blob = new Blob([workerSource], { type: 'application/javascript' });
        var workerUrl = URL.createObjectURL(blob);
        raviWorker = new Worker(workerUrl);

        raviWorker.onmessage = function(e) {
            if (raviPendingCallback && e.data && e.data.jobId === raviJobCounter) {
                var cb = raviPendingCallback;
                raviPendingCallback = null;
                cb(e.data);
            }
        };

        raviWorker.onerror = function() {
            raviWorkerSupported = false;
            try { raviWorker.terminate(); } catch (err) {}
            raviWorker = null;
            if (raviPendingCallback) {
                var cb = raviPendingCallback;
                raviPendingCallback = null;
                cb(null);
            }
        };

        return raviWorker;
    } catch (err) {
        raviWorkerSupported = false;
        return null;
    }
}

var localFallbackSolver = null;
function runRaviFallbackChunked(payload, onDone) {
    if (!localFallbackSolver) localFallbackSolver = createRaviSolver();
    setTimeout(function() {
        var fallbackPayload = Object.assign({}, payload, {
            budgetMs: payload.numPlayers === 4 ? 350 : 450
        });
        var res = localFallbackSolver.searchRoot(fallbackPayload);
        onDone(res);
    }, 60);
}

function chooseMoveRaviAsync(candidates, myColor, diceNumber, session, onSelected) {
    var THINK_MIN_MS = 2000;
    var startedAt = Date.now();

    if (typeof window.setBotThinking === 'function') {
        window.setBotThinking(true, myColor);
    }

    var activeSeats = getActivePlayers();
    var numPlayers = activeSeats.length;
    var mySeat = activeSeats.indexOf(myColor);
    if (mySeat < 0) mySeat = 0;

    var myPawns = getPawnsForColor(myColor);
    var flatPositions = [];
    var seatStarts = [];
    var seatProbs = [];
    var consec = (typeof consecutiveSixes === 'number') ? consecutiveSixes : 0;

    activeSeats.forEach(function(seatColor) {
        seatStarts.push(START_INDEX[seatColor]);
        var seatPawns = getPawnsForColor(seatColor);
        var seatHome = getHomePawns(seatColor);
        seatPawns.forEach(function(p) {
            flatPositions.push(seatHome.indexOf(p) !== -1 ? -1 : (pieceStepProgress.get(p) || 0));
        });
        var sConsec = (seatColor === myColor) ? consec : 0;
        var probs = (typeof window.getDiceProbabilities === 'function')
            ? window.getDiceProbabilities(seatColor, sConsec)
            : null;
        seatProbs.push(probs);
    });

    var jobId = ++raviJobCounter;
    var payload = {
        jobId: jobId,
        numPlayers: numPlayers,
        mySeat: mySeat,
        seatStarts: seatStarts,
        positions: flatPositions,
        seatProbs: seatProbs,
        dice: diceNumber,
        consecSixes: consec,
        budgetMs: numPlayers === 4 ? 900 : 1650
    };

    function finishWithResult(res) {
        if (session !== gameSessionId) {
            if (typeof window.setBotThinking === 'function') window.setBotThinking(false, myColor);
            return;
        }

        var chosen = candidates[0];
        if (res && typeof res.bestPawnIdx === 'number' && res.bestPawnIdx >= 0) {
            var targetEl = myPawns[res.bestPawnIdx];
            var matched = candidates.find(function(item) { return item.el === targetEl; });
            if (matched) chosen = matched;
        }

        var elapsed = Date.now() - startedAt;
        var remaining = Math.max(0, THINK_MIN_MS - elapsed);

        setTimeout(function() {
            if (typeof window.setBotThinking === 'function') window.setBotThinking(false, myColor);
            if (session !== gameSessionId) return;
            onSelected(chosen);
        }, remaining);
    }

    var worker = getRaviWorker();
    if (worker) {
        raviPendingCallback = function(data) {
            if (!data) {
                runRaviFallbackChunked(payload, finishWithResult);
            } else {
                finishWithResult(data);
            }
        };
        worker.postMessage(payload);
    } else {
        runRaviFallbackChunked(payload, finishWithResult);
    }
}

/* ============================================================
   MAIN MOVE ORCHESTRATOR
   ============================================================ */

function cancelPendingSelection() {
    if (typeof activeSelectionCleanup === 'function') {
        activeSelectionCleanup();
        activeSelectionCleanup = null;
    }
}

function executeCandidateMove(chosen, color, diceNumber, done) {
    if (chosen.type === 'deploy') {
        deployPawnFromHome(chosen.el, color, done);
    } else {
        advancePawn(chosen.el, diceNumber, done);
    }
}

function movePieceFromHomeBase(diceNumber, onMoveComplete) {
    var done = typeof onMoveComplete === 'function' ? onMoveComplete : function() {};
    var color = currentPlayer;
    var botPersona = getBotPersonaForColor(color);
    var isBotTurn = !!botPersona;

    initPawnOwnership();

    var homePawns = getHomePawns(color);
    var activePawns = getActiveBoardPawns(color);

    if (homePawns.length === 4 && diceNumber !== 6) {
        done({ moved: false, captured: false, reachedHome: false, won: false });
        return;
    }

    var selectableCandidates = [];

    if (diceNumber === 6 && homePawns.length > 0) {
        homePawns.forEach(function(pawn) {
            selectableCandidates.push({ el: pawn, type: 'deploy' });
        });
    }

    activePawns.forEach(function(pawn) {
        var progress = pieceStepProgress.get(pawn);
        if (progress === undefined) progress = 0;
        if (progress + diceNumber <= 56) {
            selectableCandidates.push({ el: pawn, type: 'advance' });
        }
    });

    if (selectableCandidates.length === 0) {
        done({ moved: false, captured: false, reachedHome: false, won: false });
        return;
    }

    var allDeploys = selectableCandidates.every(function(c) { return c.type === 'deploy'; });
    if (selectableCandidates.length === 1 || allDeploys) {
        var autoChoice = selectableCandidates[0];
        if (isBotTurn) {
            var session = gameSessionId;
            setTimeout(function() {
                if (session !== gameSessionId) return;
                executeCandidateMove(autoChoice, color, diceNumber, done);
            }, 280);
        } else {
            executeCandidateMove(autoChoice, color, diceNumber, done);
        }
        return;
    }

    if (isBotTurn) {
        var botSession = gameSessionId;

        if (botPersona === 'ravi') {
            chooseMoveRaviAsync(selectableCandidates, color, diceNumber, botSession, function(chosen) {
                if (botSession !== gameSessionId) return;
                executeCandidateMove(chosen, color, diceNumber, done);
            });
            return;
        }

        setTimeout(function() {
            if (botSession !== gameSessionId) return;
            var botChoice = (botPersona === 'anna')
                ? chooseMoveAnna(selectableCandidates, color, diceNumber)
                : chooseMoveJoe(selectableCandidates, color, diceNumber);
            executeCandidateMove(botChoice, color, diceNumber, done);
        }, 360);
        return;
    }

    function onPawnSelected(e) {
        var clickedEl = e.currentTarget;
        var chosen = selectableCandidates.find(function(item) { return item.el === clickedEl; });
        cancelPendingSelection();
        if (!chosen) return;
        executeCandidateMove(chosen, color, diceNumber, done);
    }

    selectableCandidates.forEach(function(item) {
        item.el.classList.add('movable');
        item.el.addEventListener('click', onPawnSelected);
    });

    activeSelectionCleanup = function() {
        selectableCandidates.forEach(function(item) {
            item.el.classList.remove('movable');
            item.el.removeEventListener('click', onPawnSelected);
        });
    };
}

function resetBoardPieces() {
    gameSessionId++;
    raviPendingCallback = null;
    if (typeof window.setBotThinking === 'function') {
        window.setBotThinking(false);
    }
    cancelPendingSelection();
    initPawnOwnership();

    ALL_COLORS.forEach(function(color) {
        var pawns = getPawnsForColor(color);
        var homeBase = document.getElementById('home-base-' + color);
        if (!homeBase) return;
        var slots = Array.from(homeBase.querySelectorAll('.home-slot'));
        pawns.forEach(function(p, idx) {
            if (p.parentElement) p.parentElement.removeChild(p);
            if (slots[idx]) slots[idx].appendChild(p);
            pieceStepProgress.delete(p);
        });
    });

    refreshAllCellStacking();
}

initPawnOwnership();
