const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const preferences = {
    music: 'musicMuted',
    effects: 'sfxMuted'
};
const musicBars = [
    { chord: [48, 55, 64], melody: [[0, 72], [1.65, 76], [3.25, 74], [4.85, 67]] },
    { chord: [45, 52, 60], melody: [[0, 69], [2.4, 72], [4, 76]] },
    { chord: [41, 48, 57], melody: [[0, 72], [1.7, 69], [3.3, 67], [4.9, 65]] },
    { chord: [43, 50, 62], melody: [[0, 67], [2.35, 71], [4.35, 74]] }
];
const musicBarTime = 6.4;
let context;
let effects;
let music;
let noiseBuffer;
let resume;
let bar = 0;
let nextBar = 0;
let clock;

const isMuted = channel => localStorage.getItem(preferences[channel]) === 'true';
const note = midi => 440 * 2 ** ((midi - 69) / 12);

function syncVolumes() {
    if (!context) return;
    const time = context.currentTime;
    effects.gain.setTargetAtTime(isMuted('effects') || document.hidden ? 0 : .68, time, .025);
    music.gain.setTargetAtTime(isMuted('music') || document.hidden ? 0 : .24, time, .08);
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

function noise(time, duration, from, to, volume, attack, output = effects) {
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
    source.connect(filter).connect(envelope).connect(output);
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
    pickaxe: time => {
        noise(time, .028, 4200, 2200, .36, .001);
        noise(time, .10, 1250, 520, .24, .002);
        tone(effects, time, 238, .072, .16, { to: 169, attack: .0015 });
        const ring = 1 + (Math.random() - .5) * .10;
        tone(effects, time, 1820 * ring, .11, .13, { attack: .001 });
        tone(effects, time, 2910 * ring, .076, .075, { attack: .001 });
        tone(effects, time, 4330 * ring, .045, .045, { attack: .001 });
        noise(time + .026, .082, 1820, 700, .07, .005);
    },
    reward: time => chime([72, 76, 81], time, .055, .075),
    clouds: time => noise(time, .74, 330, 1250, .19, .23),
    clock: time => clockTick(time, effects, true),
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
    const { chord, melody } = musicBars[bar++ % musicBars.length];
    if (!isMuted('music') && !document.hidden) {
        chord.forEach((value, index) => {
            tone(music, nextBar + index * .14, note(value), 6.25, index === 0 ? .045 : .022, { attack: 1.15 });
        });
        melody.forEach(([offset, value], index) => {
            const time = nextBar + .22 + offset;
            const frequency = note(value);
            tone(music, time, frequency, 1.95, index === 0 ? .075 : .055, { attack: .045 });
            tone(music, time, frequency * 2, .72, .011, { attack: .05 });
        });
    }
    nextBar += musicBarTime;
}

function clockTick(time, output, accent) {
    const pitch = accent ? 190 : 155;
    noise(time, .038, accent ? 1550 : 2100, 880, accent ? .16 : .10, .002, output);
    tone(output, time, pitch, .048, accent ? .09 : .055, { to: pitch * .78, attack: .003, type: 'triangle' });
}

function clockInterval(progress) {
    if (progress < .28) return .32 - .23 * (progress / .28);
    const slowdown = Math.max(0, (progress - .55) / .45);
    return .09 + .43 * slowdown ** 1.7;
}

function scheduleClock() {
    if (!clock || context.state !== 'running') return;
    const now = context.currentTime;
    clock.next = Math.max(clock.next, now + .01);
    while (clock.next < Math.min(clock.end, now + .13)) {
        const progress = (clock.next - clock.start) / (clock.end - clock.start);
        if (!isMuted('effects') && !document.hidden) clockTick(clock.next, clock.output, clock.beat % 4 === 0);
        clock.beat++;
        clock.next += clockInterval(progress);
    }
}

function stopClock() {
    if (!clock) return;
    const { timer, output } = clock;
    clearInterval(timer);
    clock = null;
    output.gain.setTargetAtTime(0, context.currentTime, .012);
    setTimeout(() => output.disconnect(), 90);
}

document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 0) unlock();
}, { capture: true, passive: true });
document.addEventListener('pointerup', event => {
    if (event.pointerType !== 'mouse') unlock();
}, { capture: true, passive: true });
document.addEventListener('keydown', unlock, { capture: true });
document.addEventListener('click', event => {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return;
    unlock();
    if (event.target.closest('button:not(:disabled):not([data-silent-tap]), a[href], [role="button"]')) playEffect('tap');
}, { capture: true });
document.addEventListener('contextmenu', event => {
    if (event.target.closest('.ui-shell') && !event.target.closest('input, textarea, select, [contenteditable]')) {
        event.preventDefault();
    }
});
document.addEventListener('visibilitychange', syncVolumes);
window.addEventListener('storage', syncVolumes);
window.addEventListener('pagehide', stopClock);

export const gameAudio = {
    play: playEffect,
    isMuted,
    toggle,
    startClock(duration = 10500) {
        stopClock();
        if (!context) return;
        const output = context.createGain();
        output.connect(effects);
        const start = context.currentTime + .015;
        clock = { start, next: start, end: start + duration / 1000, beat: 0, output, timer: setInterval(scheduleClock, 40) };
        scheduleClock();
    },
    stopClock
};
