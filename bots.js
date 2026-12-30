// bots.js
/* ============================================================
   BOT AI MODULE (Anna, Joe & Expectiminimax Ravi)
   - 2-Player Ravi: 4-Ply Expectiminimax (Blob Web Worker)
   - 4-Player Ravi: 2-Ply Conservative Search + Leader Targeting
   - Multi-opponent (2-3 behind) compounded capture probability
   - Zero-risk follow/advance fix (threat-aware safe stars)
   - Near-home protection, winning lockdown & critical-opp cut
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

// 1. ANNA: Random play, knows how to cut and save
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
            // Compound penalty if multiple distinct opponents threaten the landing square
            var oppSet = {};
            a.newThreats.forEach(function(t) { oppSet[t.opp.color] = true; });
            var distinctOpps = Object.keys(oppSet).length;
            var crowdMult = distinctOpps >= 3 ? 1.65 : (distinctOpps === 2 ? 1.35 : 1.0);
            score -= (30 + a.newProgress * 0.75) * a.newThreats.length * crowdMult;
            if (a.curSafe) score -= 18;
        }

        if (a.curSafe && !a.newSafe && a.curProgress > 0 && a.newThreats.length > 0) {
            score -= 10;
        }

        if (a.newLoop !== null) {
            oppsState.active.forEach(function(opp) {
                if (opp.loopIndex === null || isSafeTrackIndex(opp.loopIndex)) return;
                var chaseDist = (opp.loopIndex - a.newLoop + 52) % 52;
                if (chaseDist >= 1 && chaseDist <= 6 && a.newProgress + chaseDist <= 50) {
                    score += 14 + opp.progress * 0.22;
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

    var MAX_DEPTH = 6;
    var MAX_CAPS_PER_PLY = 12;

    var positions = new Int8Array(16);
    var seatStarts = new Int8Array(4);
    var undoCapCount = new Int8Array(MAX_DEPTH);
    var undoCapSeat = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);
    var undoCapPawn = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);
    var undoCapPrev = new Int8Array(MAX_DEPTH * MAX_CAPS_PER_PLY);

    var critMask = new Uint8Array(4);
    var numPlayers = 2;
    var mySeat = 0;
    var leaderSeat = -1;
    var anyCriticalOpp = false;
    var isWinningMode = false;
    var is4PStarting = false;
    var rootSearchDepth = 4;
    var seatProbs = [UNIFORM_PROBS, UNIFORM_PROBS, UNIFORM_PROBS, UNIFORM_PROBS];

    // Reusable scratch outputs for zero-allocation threat metrics
    var tProb1 = 0;
    var tProb2 = 0;
    var tBehindSeats1 = 0;
    var tBehindSeatsPack = 0;

    var deadlineMs = 0;
    var nodeCounter = 0;
    var timedOut = false;

    function outerPawnValue(p) {
        var v = 14 + p * 1.18 + (p * p) * 0.018;
        if (p >= 30) v += (p - 30) * 1.15;
        if (p >= 40) v += (p - 40) * 1.65;
        return v;
    }

    // Raw 1..6 behind mask for a single opponent seat (ignores SAFE_MAP so callers can inspect behind pressure)
    function getRawBehindMaskFromSeat(myLoop, oppSeat) {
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

    // Computes exact multi-player capture probabilities + how many distinct opponents trail behind
    // Writes results into scratch vars: tProb1, tProb2, tBehindSeats1, tBehindSeatsPack
    function computeBehindThreatMetrics(seat, myLoop, ignoreSafeSquare) {
        tProb1 = 0;
        tProb2 = 0;
        tBehindSeats1 = 0;
        tBehindSeatsPack = 0;

        if (!ignoreSafeSquare && SAFE_MAP[myLoop]) return;

        var safe1 = 1.0;
        var safe2 = 1.0;

        for (var o = 0; o < numPlayers; o++) {
            if (o === seat) continue;
            var base = o * 4;
            var oppStart = seatStarts[o];
            var m1 = 0;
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
                if (dist >= 1 && dist <= 6 && op + dist <= 50) {
                    m1 |= (1 << (dist - 1));
                } else if (dist >= 7 && dist <= 12 && op + dist <= 50) {
                    m2 |= (1 << (dist - 7));
                }
            }

            if (oppInBase) {
                var dStart = myLoop - oppStart;
                if (dStart < 0) dStart += 52;
                if (dStart >= 1 && dStart <= 6) {
                    m2 |= (1 << (dStart - 1));
                }
            }

            if (m1) {
                tBehindSeats1++;
                tBehindSeatsPack++;
                safe1 *= (1.0 - POPCOUNT_6[m1] / 6.0);
            } else if (m2) {
                tBehindSeatsPack++;
            }

            if (m2) {
                safe2 *= (1.0 - POPCOUNT_6[m2] / 36.0);
            }
        }

        tProb1 = 1.0 - safe1;
        tProb2 = 1.0 - safe2;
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
                if (getRawBehindMaskFromSeat(myLoop, o) !== 0) {
                    count++;
                    break;
                }
            }
        }
        return count;
    }

    // Returns highest-progress exposed pawn ahead of `myLoop` within 1..6 steps
    // If targetSeat === -1, checks ALL opponent seats
    function maxChasableAheadProg(seat, myLoop, myNewProg, targetSeat) {
        var best = -1;
        for (var s = 0; s < numPlayers; s++) {
            if (s === seat) continue;
            if (targetSeat >= 0 && s !== targetSeat) continue;
            var base = s * 4;
            var tStart = seatStarts[s];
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
        }
        return best;
    }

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
                if (p === 56) fin++;
                else {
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

        if (anyCriticalOpp) {
            isWinningMode = false;
        } else {
            isWinningMode = (myFin >= 3) ||
                (myFin >= 2 && myRace >= maxOppRace + 16) ||
                (myRace >= maxOppRace + (numPlayers === 4 ? 36 : 42));
        }

        is4PStarting = (numPlayers === 4) &&
            (myFin === 0) &&
            (mySumProg < 80) &&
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
        var i, p, pVal, myLoop, riskMult, crowdMult, chaseProg;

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
                score += 174 + (p - 50) * 6.0;
            } else {
                pVal = outerPawnValue(p);
                score += pVal;
                myLoop = (myStart + p) % 52;

                if (SAFE_MAP[myLoop]) {
                    // Threat-aware safe-star value:
                    // Big bonus when enemies are actually trailing behind, small bonus when road is empty
                    computeBehindThreatMetrics(seat, myLoop, true);
                    if (tBehindSeats1 > 0) {
                        score += 12 + tBehindSeats1 * 6 + p * 0.14;
                        if (isRavi && (is4PStarting || isWinningMode)) score += 10;
                    } else if (tBehindSeatsPack > 0) {
                        score += 7 + tBehindSeatsPack * 2.5 + p * 0.08;
                        if (isRavi && is4PStarting) score += 5;
                    } else {
                        // Nobody behind: do NOT camp here over advancing or following!
                        score += 3;
                    }
                } else {
                    computeBehindThreatMetrics(seat, myLoop, false);

                    if (isRavi) {
                        if (anyCriticalOpp && p < 32) {
                            riskMult = 0.68;
                        } else {
                            riskMult = (numPlayers === 4) ? 1.50 : 1.25;
                            if (is4PStarting) riskMult *= 1.55;
                            if (isWinningMode) riskMult *= 2.05;
                        }

                        // Saving pawns near home has higher priority
                        if (p >= 40) riskMult *= 1.9;
                        else if (p >= 30) riskMult *= 1.45;
                    } else {
                        riskMult = 1.05;
                    }

                    // Compounded danger when 2 or 3 distinct players are behind you!
                    crowdMult = (tBehindSeats1 >= 3) ? 1.72 : (tBehindSeats1 === 2 ? 1.38 : 1.0);

                    if (tProb1 > 0) {
                        score -= tProb1 * (pVal + 24) * riskMult * crowdMult;
                        if (activeCount === 1 && finished < 3) {
                            score -= tProb1 * 34 * crowdMult * (isRavi ? 1.2 : 0.8);
                        }
                    }

                    if (tProb2 > 0) {
                        var packMult = (tBehindSeatsPack >= 3) ? 1.55 : (tBehindSeatsPack === 2 ? 1.28 : 1.0);
                        var base2 = (isRavi && (isWinningMode || is4PStarting || p >= 35)) ? 1.20 : 0.72;
                        score -= tProb2 * (pVal + 18) * base2 * packMult;
                    }

                    // Zero-risk follow/chase reward: if nobody is behind this square, reward hunting ahead!
                    if (isRavi && tProb1 === 0 && !isWinningMode) {
                        chaseProg = maxChasableAheadProg(seat, myLoop, p, -1);
                        if (chaseProg >= 0) {
                            score += (tBehindSeatsPack === 0 ? 14 : 7) + chaseProg * 0.25;
                        }
                    }
                }
            }
        }

        // Opening development
        if (finished === 0 && totalProg < 75) {
            if (activeCount >= 2) score += 14;
            if (activeCount >= 3) score += 7;
        }

        // Endgame sprint urgency
        if (finished === 3) {
            for (i = 0; i < 4; i++) {
                p = positions[base + i];
                if (p >= 0 && p < 56) score += p * 0.85;
            }
        }

        return score;
    }

    function evaluate() {
        var myScore = evalSide(mySeat);
        if (numPlayers === 2) {
            return myScore - evalSide(1 - mySeat);
        }

        var targetSeat = (leaderSeat >= 0 && leaderSeat !== mySeat) ? leaderSeat : -1;
        var leaderScore = 0;
        var otherSum = 0;
        var otherCount = 0;

        for (var s = 0; s < numPlayers; s++) {
            if (s === mySeat) continue;
            var sScore = evalSide(s);
            if (s === targetSeat) leaderScore = sScore;
            else {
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

    function searchRoot(payload) {
        numPlayers = payload.numPlayers;
        mySeat = payload.mySeat;
        rootSearchDepth = (numPlayers === 4) ? 2 : 4;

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

            var oldLoop = (oldProg >= 0 && oldProg < 51) ? ((myStart + oldProg) % 52) : -1;
            var wasSafe = (oldProg === -1) || (oldProg >= 51) || (SAFE_MAP[oldLoop] === 1);
            var wasThreatProb1 = 0;
            var wasBehindSeats1 = 0;
            if (oldLoop >= 0) {
                computeBehindThreatMetrics(mySeat, oldLoop, false);
                wasThreatProb1 = tProb1;
                wasBehindSeats1 = tBehindSeats1;
            }
            var wasThreatened = wasThreatProb1 > 0;
            var wasNearHome = (oldProg >= 30 && oldProg < 51);
            var wasVeryNearHome = (oldProg >= 38 && oldProg < 51);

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
            var newThreatProb1 = 0;
            var newBehindSeats1 = 0;
            var newBehindPack = 0;
            if (newLoop >= 0) {
                computeBehindThreatMetrics(mySeat, newLoop, false);
                newThreatProb1 = tProb1;
                newBehindSeats1 = tBehindSeats1;
                newBehindPack = tBehindSeatsPack;
            }
            var threatsAfter = countBehindThreatsForSeat(mySeat);
            var crowdMult = (newBehindSeats1 >= 3) ? 1.72 : (newBehindSeats1 === 2 ? 1.38 : 1.0);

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
                var bestCritChase = -1;
                for (var cs = 0; cs < numPlayers; cs++) {
                    if (cs === mySeat || !critMask[cs]) continue;
                    var cp = maxChasableAheadProg(mySeat, newLoop, newProg, cs);
                    if (cp > bestCritChase) bestCritChase = cp;
                }
                if (bestCritChase >= 0 && !(oldProg >= 44 && newThreatProb1 > 0)) {
                    val += 72 + bestCritChase * 1.45;
                }
            }

            // 2. Zero-Risk Follow / Chase (fixes Ravi hesitating when 0 risk behind him!)
            if (newLoop >= 0 && newThreatProb1 === 0 && !capturedCriticalOpp && !isWinningMode) {
                var leaderChase = (leaderSeat >= 0) ? maxChasableAheadProg(mySeat, newLoop, newProg, leaderSeat) : -1;
                var anyChase = maxChasableAheadProg(mySeat, newLoop, newProg, -1);

                if (leaderChase >= 0 && !wasVeryNearHome) {
                    val += (newBehindPack === 0 ? 34 : 20) + leaderChase * 0.6;
                } else if (anyChase >= 0 && !wasNearHome) {
                    val += (newBehindPack === 0 ? 24 : 12) + anyChase * 0.45;
                }
            }

            // 3. Multi-Player Behind Escape Reward (big bonus for escaping 2 or 3 trailing rivals)
            if (wasBehindSeats1 >= 2 && newThreatProb1 === 0) {
                val += 36 * wasBehindSeats1 + oldProg * 0.7;
            }

            // 4. 4-Player Leader Targeting Cut
            if (numPlayers === 4 && !is4PStarting && leaderSeat >= 0 && capturedLeaderOpp && !capturedCriticalOpp) {
                val += 58 + maxCapturedOppProg * 1.25;
            }

            // 5. Winning Mode Zero-Risk Lockdown
            if (isWinningMode && !anyCriticalOpp) {
                if (newProg === 56) val += 65;
                else if (oldProg < 51 && newProg >= 51) val += 50;
                else if (newProg >= 51) val += 25;

                if (newThreatProb1 > 0) {
                    val -= (145 + newThreatProb1 * 230 * crowdMult + (wasSafe ? 70 : 0) + (wasNearHome ? 90 : 0));
                }
            }

            // 6. Saving Pawns Near Home (higher priority than small x+1 progress gains)
            if (oldProg < 51 && newProg >= 51) val += 58;
            else if (newProg === 56) val += 78;

            if (wasNearHome && !capturedCriticalOpp) {
                if (newThreatProb1 > 0) {
                    val -= ((wasVeryNearHome ? 95 : 55) +
                        newThreatProb1 * (wasVeryNearHome ? 185 : 125) * crowdMult +
                        (wasSafe ? 55 : 0));
                } else if (wasThreatened && newThreatProb1 === 0) {
                    val += (wasVeryNearHome ? 72 : 42) + oldProg * 0.8;
                }
            }

            // 7. 4-Player Ultra-Conservative Start (strictly avoids risk, never blocks zero-risk moves)
            if (is4PStarting && !capturedCriticalOpp) {
                if (oldProg === -1 && newProg === 0) {
                    val += 28;
                } else if ((newProg === 8 || newProg === 13 || newProg === 21) && newBehindPack > 0) {
                    val += 30;
                }
                if (newThreatProb1 > 0 && !(captured && maxCapturedOppProg >= 20)) {
                    val -= (85 + newThreatProb1 * 165 * crowdMult + (wasSafe ? 48 : 0));
                }
            }

            // 8. Behind-Threat Discipline (no unforced walk-ins / sacrifices)
            var isProfitableTrade = capturedCriticalOpp || (
                captured && (
                    maxCapturedOppProg >= newProg + 10 ||
                    maxCapturedOppProg >= 22 ||
                    (numPlayers === 4 && capturedLeaderOpp && maxCapturedOppProg >= newProg)
                )
            );

            if (newThreatProb1 > 0 && !isProfitableTrade) {
                if (!anyThreatenedBefore) {
                    val -= (36 + newThreatProb1 * 95 * crowdMult + (wasSafe ? 16 : 0));
                } else if (!wasThreatened && threatsAfter >= threatsBefore) {
                    val -= (26 + newThreatProb1 * 70 * crowdMult + (wasSafe ? 10 : 0));
                }
            }

            undoMove(mySeat, i, oldProg, rootSearchDepth);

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

function cancelPendingBotJobs() {
    raviPendingCallback = null;
}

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
    // Human-like thinking duration (around 1.45s to 2.15s depending on candidate count)
    var thinkTargetMs = Math.round(1350 + Math.min(3, candidates.length) * 140 + Math.random() * 420);
    var startedAt = Date.now();

    if (typeof window.setBotThinking === 'function') {
        window.setBotThinking(true, myColor, thinkTargetMs);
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
        var remaining = Math.max(0, thinkTargetMs - elapsed);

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
