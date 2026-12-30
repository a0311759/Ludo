/* ============================================================
   UNIVERSAL OSCILLATOR BACKGROUND MUSIC & GAME SOUND ENGINE
   Shared uniformly across all players and bots, with separate
   Background Music and Game Sounds volume controls.
   ============================================================ */
(function(global) {
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    var ctx = null;
    var musicGain = null;
    var sfxGain = null;

    var STORAGE_KEY = 'ludo_audio_prefs_v1';

    var musicVolume = 0.45;
    var sfxVolume = 0.75;
    var musicMuted = false;
    var sfxMuted = false;
    var lastMusicVol = 0.45;
    var lastSfxVol = 0.75;

    var bgTimer = null;
    var noteStep = 0;

    try {
        var saved = JSON.parse(global.localStorage.getItem(STORAGE_KEY) || 'null');
        if (saved && typeof saved === 'object') {
            if (typeof saved.musicVolume === 'number') musicVolume = clamp01(saved.musicVolume);
            if (typeof saved.sfxVolume === 'number') sfxVolume = clamp01(saved.sfxVolume);
            if (typeof saved.musicMuted === 'boolean') musicMuted = saved.musicMuted;
            if (typeof saved.sfxMuted === 'boolean') sfxMuted = saved.sfxMuted;
            if (musicVolume > 0) lastMusicVol = musicVolume;
            if (sfxVolume > 0) lastSfxVol = sfxVolume;
        }
    } catch (e) {}

    function clamp01(v) {
        return Math.max(0, Math.min(1, Number(v) || 0));
    }

    function savePrefs() {
        try {
            global.localStorage.setItem(STORAGE_KEY, JSON.stringify({
                musicVolume: musicVolume,
                sfxVolume: sfxVolume,
                musicMuted: musicMuted,
                sfxMuted: sfxMuted
            }));
        } catch (e) {}
    }

    // 32-step board-game melody loop (Hz, 0 = rest)
    var MELODY_SEQ = [
        523.25, 0,      659.25, 587.33, 783.99, 0,      659.25, 0,
        587.33, 523.25, 440.00, 0,      587.33, 0,      523.25, 0,
        523.25, 659.25, 783.99, 0,      880.00, 783.99, 659.25, 0,
        587.33, 659.25, 523.25, 0,      440.00, 523.25, 392.00, 0
    ];

    // Warm chord tones on off-beats
    var CHORD_SEQ = [
        [261.63, 329.63],
        [293.66, 349.23],
        [329.63, 392.00],
        [293.66, 392.00],
        [261.63, 329.63],
        [220.00, 261.63],
        [293.66, 349.23],
        [246.94, 392.00]
    ];

    // Bass notes per 4-step bar
    var BASS_SEQ = [
        130.81, 146.83, 164.81, 196.00,
        130.81, 110.00, 146.83, 196.00
    ];

    function effectiveMusicGain() {
        return musicMuted ? 0 : musicVolume;
    }

    function effectiveSfxGain() {
        return sfxMuted ? 0 : sfxVolume;
    }

    function applyChannelGains() {
        if (!ctx) return;
        var now = ctx.currentTime;
        if (musicGain) {
            musicGain.gain.cancelScheduledValues(now);
            musicGain.gain.setTargetAtTime(effectiveMusicGain(), now, 0.03);
        }
        if (sfxGain) {
            sfxGain.gain.cancelScheduledValues(now);
            sfxGain.gain.setTargetAtTime(effectiveSfxGain(), now, 0.02);
        }
    }

    function ensureContext() {
        if (!AudioCtx) return null;
        if (!ctx) {
            ctx = new AudioCtx();
            musicGain = ctx.createGain();
            sfxGain = ctx.createGain();

            musicGain.gain.setValueAtTime(effectiveMusicGain(), ctx.currentTime);
            sfxGain.gain.setValueAtTime(effectiveSfxGain(), ctx.currentTime);

            musicGain.connect(ctx.destination);
            sfxGain.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') {
            ctx.resume().catch(function() {});
        }
        return ctx;
    }

    function playOscTone(channel, freq, duration, type, peakVol, delay, endFreq, attack) {
        var audio = ensureContext();
        if (!audio) return;

        var dest = (channel === 'music') ? musicGain : sfxGain;
        if (!dest) return;
        if (channel === 'music' && effectiveMusicGain() <= 0.001) return;
        if (channel === 'sfx' && effectiveSfxGain() <= 0.001) return;

        var startTime = audio.currentTime + (delay || 0);
        var atk = (typeof attack === 'number') ? attack : 0.012;
        var osc = audio.createOscillator();
        var env = audio.createGain();

        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, freq), startTime);
        if (typeof endFreq === 'number') {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
        }

        var vol = Math.max(0.0002, peakVol || 0.1);
        env.gain.setValueAtTime(0.0001, startTime);
        env.gain.linearRampToValueAtTime(vol, startTime + Math.min(atk, duration * 0.4));
        env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(env);
        env.connect(dest);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.03);
    }

    function scheduleBgStep() {
        if (!ctx || ctx.state !== 'running') return;
        if (effectiveMusicGain() <= 0.001) return;

        var step = noteStep % MELODY_SEQ.length;
        var bar = Math.floor(step / 4) % CHORD_SEQ.length;

        var melFreq = MELODY_SEQ[step];
        if (melFreq > 0) {
            playOscTone('music', melFreq, 0.28, 'triangle', 0.075, 0, null, 0.015);
        }

        if (step % 4 === 0) {
            playOscTone('music', BASS_SEQ[bar], 0.72, 'sine', 0.085, 0, null, 0.025);
        }

        if (step % 2 === 1) {
            var chord = CHORD_SEQ[bar];
            playOscTone('music', chord[0], 0.24, 'sine', 0.032, 0, null, 0.015);
            playOscTone('music', chord[1], 0.24, 'sine', 0.028, 0.01, null, 0.015);
        }

        noteStep++;
    }

    function startMusicLoop() {
        if (bgTimer) return;
        ensureContext();
        bgTimer = setInterval(scheduleBgStep, 260);
    }

    global.LudoAudio = {
        init: function() {
            ensureContext();
            applyChannelGains();
            if (!musicMuted && musicVolume > 0) {
                startMusicLoop();
            }
        },

        setMusicVolume: function(val) {
            musicVolume = clamp01(val);
            if (musicVolume > 0) {
                lastMusicVol = musicVolume;
                musicMuted = false;
                ensureContext();
                startMusicLoop();
            } else {
                musicMuted = true;
            }
            applyChannelGains();
            savePrefs();
        },

        setSfxVolume: function(val) {
            sfxVolume = clamp01(val);
            if (sfxVolume > 0) {
                lastSfxVol = sfxVolume;
                sfxMuted = false;
                ensureContext();
            } else {
                sfxMuted = true;
            }
            applyChannelGains();
            savePrefs();
        },

        getMusicVolume: function() { return musicMuted ? 0 : musicVolume; },
        getSfxVolume: function() { return sfxMuted ? 0 : sfxVolume; },
        isMusicMuted: function() { return musicMuted || musicVolume === 0; },
        isSfxMuted: function() { return sfxMuted || sfxVolume === 0; },

        toggleMusicMute: function() {
            ensureContext();
            if (musicMuted || musicVolume === 0) {
                musicMuted = false;
                if (musicVolume === 0) musicVolume = lastMusicVol || 0.45;
                startMusicLoop();
            } else {
                musicMuted = true;
            }
            applyChannelGains();
            savePrefs();
            return !musicMuted;
        },

        toggleSfxMute: function() {
            ensureContext();
            if (sfxMuted || sfxVolume === 0) {
                sfxMuted = false;
                if (sfxVolume === 0) sfxVolume = lastSfxVol || 0.75;
            } else {
                sfxMuted = true;
            }
            applyChannelGains();
            savePrefs();
            return !sfxMuted;
        },

        // --- Universal Game Sound Effects ---

        playClick: function() {
            playOscTone('sfx', 680, 0.045, 'sine', 0.09, 0, 520, 0.004);
        },

        playDiceRoll: function(durationSec) {
            var dur = durationSec || 0.85;
            var ticks = Math.max(5, Math.floor(dur * 10));
            for (var i = 0; i < ticks; i++) {
                var t = (i / ticks) * dur * 0.88;
                var baseFreq = 240 + ((i * 67) % 210);
                playOscTone('sfx', baseFreq, 0.042, 'triangle', 0.085, t, baseFreq * 1.25, 0.003);
                playOscTone('sfx', baseFreq * 1.9, 0.025, 'square', 0.025, t, baseFreq * 1.4, 0.002);
            }
        },

        playStep: function() {
            playOscTone('sfx', 440, 0.06, 'sine', 0.13, 0, 620, 0.005);
        },

        playDeploy: function() {
            playOscTone('sfx', 330, 0.08, 'triangle', 0.14, 0, 523.25, 0.006);
            playOscTone('sfx', 523.25, 0.10, 'triangle', 0.15, 0.07, 659.25, 0.006);
            playOscTone('sfx', 783.99, 0.22, 'sine', 0.16, 0.14, 830.61, 0.008);
        },

        playSafe: function() {
            playOscTone('sfx', 587.33, 0.12, 'triangle', 0.13, 0, null, 0.008);
            playOscTone('sfx', 880.00, 0.24, 'sine', 0.14, 0.09, null, 0.008);
        },

        playCapture: function() {
            playOscTone('sfx', 220, 0.16, 'sawtooth', 0.15, 0, 68, 0.004);
            playOscTone('sfx', 580, 0.18, 'square', 0.09, 0.02, 165, 0.005);
            playOscTone('sfx', 659.25, 0.11, 'triangle', 0.14, 0.16, 880, 0.006);
            playOscTone('sfx', 987.77, 0.18, 'triangle', 0.13, 0.24, null, 0.008);
        },

        playHomeGoal: function() {
            var notes = [523.25, 659.25, 783.99, 1046.50];
            for (var i = 0; i < notes.length; i++) {
                playOscTone('sfx', notes[i], 0.18, 'triangle', 0.15, i * 0.085, null, 0.008);
            }
            playOscTone('sfx', 783.99, 0.34, 'sine', 0.10, 0.26, null, 0.015);
            playOscTone('sfx', 1318.51, 0.36, 'sine', 0.11, 0.27, null, 0.015);
        },

        playTurnForfeit: function() {
            playOscTone('sfx', 310, 0.14, 'sawtooth', 0.10, 0, 230, 0.008);
            playOscTone('sfx', 220, 0.22, 'sawtooth', 0.11, 0.15, 130, 0.008);
        },

        playWin: function() {
            var fanfare = [
                { f: 523.25, t: 0.00, d: 0.13 },
                { f: 659.25, t: 0.12, d: 0.13 },
                { f: 783.99, t: 0.24, d: 0.13 },
                { f: 1046.50, t: 0.38, d: 0.26 },
                { f: 783.99, t: 0.66, d: 0.13 },
                { f: 1046.50, t: 0.80, d: 0.55 }
            ];

            for (var i = 0; i < fanfare.length; i++) {
                playOscTone('sfx', fanfare[i].f, fanfare[i].d, 'triangle', 0.17, fanfare[i].t, null, 0.01);
            }

            playOscTone('sfx', 261.63, 0.35, 'sine', 0.13, 0.00, null, 0.02);
            playOscTone('sfx', 196.00, 0.35, 'sine', 0.13, 0.38, null, 0.02);
            playOscTone('sfx', 261.63, 0.62, 'sine', 0.15, 0.80, null, 0.02);
            playOscTone('sfx', 523.25, 0.58, 'sine', 0.11, 0.80, null, 0.02);
            playOscTone('sfx', 659.25, 0.58, 'sine', 0.10, 0.80, null, 0.02);
            playOscTone('sfx', 783.99, 0.58, 'sine', 0.10, 0.80, null, 0.02);
        }
    };
})(window);
