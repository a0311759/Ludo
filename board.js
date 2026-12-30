/* ============================================================
   BOARD TRACK, DOM PAWN MOVEMENT, CAPTURES, MOVE ORCHESTRATOR
   & SESSION STATE SERIALIZATION
   ============================================================ */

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
    blue:   0,
    green:  13,
    yellow: 26,
    red:    39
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
    return window.playerCount === 4 ? ['yellow', 'red', 'blue', 'green'] : ['yellow', 'blue'];
}

function getBotPersonaForColor(color) {
    if (window.playerRoles && window.playerRoles[color]) {
        return window.playerRoles[color] === 'human' ? null : window.playerRoles[color];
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

function getFinishedPawnCount(color) {
    return getPawnsForColor(color).filter(function(p) {
        return pieceStepProgress.get(p) === 56;
    }).length;
}

function hasPlayerWon(color) {
    var pawns = getPawnsForColor(color);
    return pawns.length > 0 && getFinishedPawnCount(color) === pawns.length;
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
        return [];
    }

    var cell = (typeof targetCell === 'string') ? document.querySelector(targetCell) : targetCell;
    if (!cell) return [];

    var landedColor = landedPieceEl.dataset.owner;
    var capturedColors = [];

    Array.from(cell.querySelectorAll(':scope > .piece-slot')).forEach(function(otherPiece) {
        if (otherPiece === landedPieceEl) return;
        if (otherPiece.dataset.owner === landedColor) return;

        var victimColor = otherPiece.dataset.owner;
        returnPawnToHome(otherPiece, victimColor);
        if (capturedColors.indexOf(victimColor) === -1) {
            capturedColors.push(victimColor);
        }
    });

    updateCellStacking(cell);
    return capturedColors;
}

function emptyMoveResult(color) {
    return {
        moved: false,
        deployed: false,
        landedOnSafe: false,
        captured: false,
        capturedColors: [],
        reachedHome: false,
        finishedCount: getFinishedPawnCount(color),
        nearWin: false,
        won: false
    };
}

function deployPawnFromHome(pieceEl, color, onDone) {
    var targetCell = getCellElementForProgress(color, 0);
    if (!targetCell) {
        onDone(emptyMoveResult(color));
        return;
    }

    var homeSlot = pieceEl.parentElement;
    if (homeSlot) homeSlot.removeChild(pieceEl);

    targetCell.appendChild(pieceEl);
    pieceStepProgress.set(pieceEl, 0);
    updateCellStacking(targetCell);

    if (window.LudoAudio) window.LudoAudio.playDeploy();

    onDone({
        moved: true,
        deployed: true,
        landedOnSafe: false,
        captured: false,
        capturedColors: [],
        reachedHome: false,
        finishedCount: getFinishedPawnCount(color),
        nearWin: false,
        won: false
    });
}

function advancePawn(pieceEl, steps, onDone) {
    var color = pieceEl.dataset.owner;
    var startProgress = pieceStepProgress.get(pieceEl);
    if (startProgress === undefined) startProgress = 0;

    var finalProgress = startProgress + steps;
    if (finalProgress > 56) {
        onDone(emptyMoveResult(color));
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

        var capturedColors = [];
        var reachedHome = finalProgress === 56;
        var landedOnSafe = false;

        if (finalProgress < 51) {
            var loopIndex = getLoopIndex(color, finalProgress);
            var finalCell = getCellElementForProgress(color, finalProgress);
            capturedColors = checkForCapture(pieceEl, finalCell, loopIndex);
            if (capturedColors.length > 0) {
                if (window.LudoAudio) window.LudoAudio.playCapture();
            } else if (isSafeTrackIndex(loopIndex)) {
                landedOnSafe = true;
                if (window.LudoAudio) window.LudoAudio.playSafe();
            }
        } else if (reachedHome) {
            if (window.LudoAudio) window.LudoAudio.playHomeGoal();
        }

        var finishedCount = getFinishedPawnCount(color);
        var won = hasPlayerWon(color);
        var nearWin = !won && finishedCount === 3 && finalProgress >= 48;

        onDone({
            moved: true,
            deployed: false,
            landedOnSafe: landedOnSafe,
            captured: capturedColors.length > 0,
            capturedColors: capturedColors,
            reachedHome: reachedHome,
            finishedCount: finishedCount,
            nearWin: nearWin,
            won: won
        });
    }

    hopNext();
}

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
        done(emptyMoveResult(color));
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
        done(emptyMoveResult(color));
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
            }, 340 + Math.floor(Math.random() * 260));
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

        var botThinkMs = (botPersona === 'anna')
            ? (420 + Math.floor(Math.random() * 380))
            : (620 + Math.floor(Math.random() * 480));

        setTimeout(function() {
            if (botSession !== gameSessionId) return;
            var botChoice = (botPersona === 'anna')
                ? chooseMoveAnna(selectableCandidates, color, diceNumber)
                : chooseMoveJoe(selectableCandidates, color, diceNumber);
            executeCandidateMove(botChoice, color, diceNumber, done);
        }, botThinkMs);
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
    if (typeof cancelPendingBotJobs === 'function') cancelPendingBotJobs();
    if (typeof window.setBotThinking === 'function') window.setBotThinking(false);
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

function exportBoardState() {
    initPawnOwnership();
    var state = {};
    ALL_COLORS.forEach(function(color) {
        var pawns = getPawnsForColor(color);
        var homePawns = getHomePawns(color);
        state[color] = pawns.map(function(p) {
            if (homePawns.indexOf(p) !== -1) return -1;
            var prog = pieceStepProgress.get(p);
            return typeof prog === 'number' ? prog : 0;
        });
    });
    return state;
}

function restoreBoardState(savedBoard) {
    resetBoardPieces();
    if (!savedBoard || typeof savedBoard !== 'object') return;

    ALL_COLORS.forEach(function(color) {
        var arr = savedBoard[color];
        if (!Array.isArray(arr)) return;
        var pawns = getPawnsForColor(color);
        pawns.forEach(function(pieceEl, idx) {
            var prog = arr[idx];
            if (typeof prog !== 'number' || prog < 0) return;
            prog = Math.min(56, Math.floor(prog));
            var targetCell = getCellElementForProgress(color, prog);
            if (!targetCell) return;
            if (pieceEl.parentElement) pieceEl.parentElement.removeChild(pieceEl);
            targetCell.appendChild(pieceEl);
            pieceStepProgress.set(pieceEl, prog);
        });
    });

    refreshAllCellStacking();
}

initPawnOwnership();
