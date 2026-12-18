const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const preferences = {
    music: 'musicMuted',
    effects: 'sfxMuted'
};
const chords = [[45, 52, 60, 64, 71], [41, 52, 57, 60, 67], [48, 55, 60, 64, 69], [43, 50, 59, 62, 67]];
let context;
let effects;
let music;
let noiseBuffer;
let resume;
let bar = 0;
let nextBar = 0;
let clockTimer;
let clockBeat = 0;

const isMuted = channel => localStorage.getItem(preferences[channel]) === 'true';
const note = midi => 440 * 2 ** ((midi - 69) / 12);

function syncVolumes() {
    if (!context) return;
    const time = context.currentTime;
    effects.gain.setTargetAtTime(isMuted('effects') || document.hidden ? 0 : .68, time, .025);
    music.gain.setTargetAtTime(isMuted('music') || document.hidden ? 0 : .36, time, .06);
}

function toggle(channel) {
    const muted = !isMuted(channel);
    localStorage.setItem(preferences[channel], String(muted));
    syncVolumes();
    if (!muted && channel === 'effects') playEffect('tap');
    return muted;
}

function unlock() {
    if (!AudioContextClass) return;
    if (context?.state !== 'running' && navigator.userActivation?.isActive === false) return;
    if (!context) {
        context = new AudioContextClass();
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -16;
        limiter.connect(context.destination);
        effects = context.createGain();
        music = context.createGain();
        effects.gain.value = music.gain.value = 0;
        effects.connect(limiter);
        music.connect(limiter);
        syncVolumes();
        setInterval(scheduleMusic, 250);
    }
    if (context.state !== 'running' && !resume) {
        resume = context.resume().then(scheduleMusic).catch(() => {}).finally(() => { resume = null; });
    }
}

function tone(output, time, from, duration, volume, { to = from, type = 'sine', attack = .007 } = {}) {
    const source = context.createOscillator();
    const envelope = context.createGain();
    source.type = type;
    source.frequency.setValueAtTime(from, time);
    source.frequency.exponentialRampToValueAtTime(to, time + duration);
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.exponentialRampToValueAtTime(volume, time + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
    source.connect(envelope).connect(output);
    source.start(time);
    source.stop(time + duration);
}

function noise(time, duration, from, to, volume, attack) {
    if (!noiseBuffer) {
        noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
        const samples = noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = noiseBuffer;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + duration);
    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.exponentialRampToValueAtTime(volume, time + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, time + duration);
    source.connect(filter).connect(envelope).connect(effects);
    source.start(time, Math.random() * (1 - duration), duration);
}

function chime(notes, time, spacing, volume, duration = .32) {
    notes.forEach((value, index) => {
        const start = time + index * spacing;
        tone(effects, start, note(value), duration, volume);
        tone(effects, start, note(value + 12), duration * .5, volume * .11);
    });
}

const sounds = {
    tap: time => tone(effects, time, 490, .055, .065, { to: 270, type: 'triangle' }),
    sand: time => {
        noise(time, .26, 4200, 1300, .13, .02);
        noise(time + .07, .19, 6500, 3100, .08, .02);
    },
    reward: time => chime([72, 76, 81], time, .055, .075),
    clouds: time => noise(time, .74, 330, 1250, .19, .23),
    clock: time => {
        const pitch = clockBeat++ % 2 ? 520 : 370;
        noise(time, .055, 2850, 1300, .075, .005);
        tone(effects, time, pitch, .07, .045, { to: pitch * .65, type: 'triangle' });
    },
    gate: time => {
        tone(effects, time, 145, .43, .12, { to: 90, type: 'triangle' });
        chime([57, 64], time + .035, .07, .052, .5);
    },
    card: time => {
        noise(time, .14, 2280, 990, .14, .025);
        tone(effects, time + .045, 560, .105, .055, { to: 430, type: 'triangle' });
    },
    rare: time => chime([74, 81], time, .045, .067, .28),
    epic: time => {
        noise(time, .76, 560, 3400, .24, .12);
        tone(effects, time, 120, .82, .18, { to: 53, type: 'triangle' });
        chime([62, 69, 74, 78, 81], time + .065, .065, .095, .53);
    },
    legendary: time => {
        noise(time, .82, 410, 4750, .22, .21);
        tone(effects, time, 98, .93, .2, { to: 49, type: 'triangle' });
        chime([57, 64, 69, 76, 81, 88], time + .09, .07, .09, .57);
    },
    drop: time => tone(effects, time, 204, .16, .11, { to: 66, type: 'triangle' })
};

function playEffect(name) {
    if (!context || isMuted('effects') || document.hidden) return;
    const play = () => {
        if (context.state === 'running' && !isMuted('effects') && !document.hidden) {
            sounds[name]?.(context.currentTime + .012);
        }
    };
    if (resume) void resume.then(play);
    else play();
}

function scheduleMusic() {
    if (context.state !== 'running') return;
    const now = context.currentTime;
    if (nextBar < now) nextBar = now + .04;
    if (nextBar > now + .32) return;
    const chord = chords[bar++ % chords.length];
    if (!isMuted('music') && !document.hidden) {
        tone(music, nextBar, note(chord[0]), 3.65, .115, { attack: .38 });
        tone(music, nextBar + .22, note(chord[1]), 3.4, .072, { attack: .65 });
        [2, 3, 4, 3].forEach((degree, step) => {
            const time = nextBar + .38 + step * .8;
            tone(music, time, note(chord[degree]), 1.2, .095, { type: 'triangle', attack: .038 });
        });
    }
    nextBar += 3.8;
}

document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') unlock();
}, { capture: true, passive: true });
document.addEventListener('pointerup', event => {
    if (event.pointerType !== 'mouse') unlock();
}, { capture: true, passive: true });
document.addEventListener('keydown', unlock, { capture: true });
document.addEventListener('click', event => {
    if (!event.isTrusted) return;
    unlock();
    if (event.target.closest('button:not(:disabled), a[href], [role="button"]')) playEffect('tap');
}, { capture: true });
document.addEventListener('visibilitychange', syncVolumes);
window.addEventListener('storage', syncVolumes);

export const gameAudio = {
    play: playEffect,
    isMuted,
    toggle,
    startClock() {
        this.stopClock();
        clockBeat = 0;
        playEffect('clock');
        clockTimer = setInterval(() => playEffect('clock'), 265);
    },
    stopClock() {
        clearInterval(clockTimer);
    }
};
