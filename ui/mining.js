import { activePlayer, readGameSave, showLoadError, updateGameSave } from '../game-save.js?v=veyra-time-tower-1';
import {
    miningStatus, mineReward, upgradePickaxe, resetMineProgress, mineSwing, miningEnergy, MAX_DAILY_MINE_SWINGS
} from '../game-progress.js?v=veyra-time-tower-1';
import { gameAudio } from './game-audio.js?v=veyra-impact-1';
import { renderXpProgress } from './xp-progress.js';

const loading = document.getElementById('loading-screen');
const strikeButton = document.getElementById('mine-strike');
const pickaxe = document.querySelector('.mine-pickaxe');
const sparks = document.getElementById('mine-sparks');
const feedback = document.getElementById('mine-feedback');
const upgradeButton = document.getElementById('upgrade-pickaxe');
const resetButton = document.getElementById('mine-dev-reset');
const toolKit = upgradeButton.closest('.mine-tool-kit');
const upgradeStatus = document.getElementById('mine-upgrade-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const numbers = new Intl.NumberFormat('ru');
let reference;
let testMode;
let save;
let busy = false;
let feedbackTimer;
let heldInput = null;
let repeatTimer;

function render() {
    const { level, hitPercent, doubleHitPercent, automaticSand, nextCost } = miningStatus(save);
    document.getElementById('level-text').textContent = save.epochLevel;
    document.getElementById('mine-sand').textContent = testMode ? '∞' : numbers.format(save.sandCount);
    const levelLabel = document.getElementById('pickaxe-level');
    const label = `Ур. ${level}`;
    if (levelLabel.textContent !== label) levelLabel.textContent = label;
    if (Number(pickaxe.dataset.sprite) !== level) {
        pickaxe.dataset.sprite = level;
        pickaxe.src = `kirka${level}.png${level === 10 ? '?v=veyra-hall-1' : ''}`;
    }
    renderXpProgress(save);

    const state = miningEnergy(save, Date.now());
    resetButton.hidden = !testMode;
    resetButton.disabled = busy || (level === 1 && !state.fatigue && !state.used);
    const stamina = document.getElementById('mine-stamina');
    stamina.max = MAX_DAILY_MINE_SWINGS;
    stamina.value = state.energy;
    stamina.parentElement.hidden = Boolean(automaticSand);
    stamina.parentElement.toggleAttribute('data-empty', !state.energy || !state.dailyRemaining);
    const staminaHint = [`Силы: ${numbers.format(state.energy)} / ${numbers.format(MAX_DAILY_MINE_SWINGS)}`];
    if (!state.energy) staminaHint.push('Восстанови силы чтением в Зале Царства');
    if (!state.dailyRemaining) staminaHint.push('Суточный лимит исчерпан до полуночи');
    else if (state.dailyRemaining < state.energy) staminaHint.push(`Сегодня осталось ${numbers.format(state.dailyRemaining)} взмахов`);
    document.getElementById('mine-stamina-hint').textContent = staminaHint.join('. ');
    strikeButton.hidden = Boolean(automaticSand);
    strikeButton.disabled = Boolean(automaticSand) || !state.energy || !state.dailyRemaining;
    if (automaticSand) strikeButton.removeAttribute('aria-describedby');
    else strikeButton.setAttribute('aria-describedby', 'mine-stamina-hint');
    if (strikeButton.disabled) stopHolding();
    const insufficient = nextCost !== null && !testMode && save.sandCount < nextCost;
    upgradeButton.disabled = busy || nextCost === null || insufficient;
    toolKit.tabIndex = insufficient || nextCost === null ? 0 : -1;
    let upgradeLabel = 'Улучшить кирку';
    if (nextCost === null) upgradeLabel = 'У кирки максимальный уровень';
    else if (!testMode) upgradeLabel += ` за ${numbers.format(nextCost)} песчинок`;
    upgradeButton.setAttribute('aria-label', upgradeLabel);
    const toolHint = [upgradeLabel, `${hitPercent}% попаданий`, `${doubleHitPercent}% на две песчинки при попадании`];
    if (automaticSand) toolHint.push(`Автодобыча: ${automaticSand} песчинки при успехе, шанс ${hitPercent}% каждую секунду`);
    if (insufficient) toolHint.push('Недостаточно песчинок');
    document.getElementById('mine-chance').textContent = toolHint.join('. ');
    document.getElementById('pickaxe-price').hidden = testMode || nextCost === null;
    document.getElementById('pickaxe-cost').textContent = nextCost === null ? '' : numbers.format(nextCost);
}

function movePickaxe(striking, interval) {
    const from = getComputedStyle(pickaxe).transform;
    pickaxe.getAnimations().forEach(animation => animation.cancel());
    pickaxe.style.transform = striking ? 'rotate(0deg)' : '';
    if (reducedMotion.matches) return;
    const to = getComputedStyle(pickaxe).transform;
    const motion = striking
        ? [
            { transform: from, easing: 'cubic-bezier(.22,.58,.42,1)' },
            { transform: 'rotate(52deg)', offset: .42, easing: 'cubic-bezier(.58,.04,.96,.58)' },
            { transform: to }
        ]
        : [{ transform: from, easing: 'cubic-bezier(.24,.62,.48,1)' }, { transform: to }];
    return pickaxe.animate(motion, { duration: interval * (striking ? .27 : .17) }).finished;
}

function showFeedback(text, hit = false) {
    clearTimeout(feedbackTimer);
    feedback.textContent = text;
    feedback.toggleAttribute('data-hit', hit);
    if (text) feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, 1000);
}

function flashSparks(level) {
    const count = 30 + level * 3;
    const particles = Array.from({ length: count }, (_, index) => {
        const spark = document.createElement('i');
        const angle = -Math.PI * (index + .5) / count;
        const radius = 27 + Math.random() * 67;
        spark.style.setProperty('--spark-x', `${Math.cos(angle) * radius}px`);
        spark.style.setProperty('--spark-y', `${Math.sin(angle) * radius}px`);
        return spark;
    });
    sparks.replaceChildren(...particles);
    setTimeout(() => particles.forEach(particle => particle.remove()), 420);
}

async function animateAutomaticStrike(roll) {
    if (!save || !loading.hidden || document.hidden || busy) return;
    const { level, automaticSand, swingInterval } = miningStatus(save);
    if (!automaticSand) return;
    try {
        await movePickaxe(true, swingInterval);
        if (!document.hidden && miningStatus(save).level === level && mineReward(save, roll)) {
            flashSparks(level);
            gameAudio.play('pickaxe');
        }
        await movePickaxe(false, swingInterval);
    } catch (error) {
        if (error.name !== 'AbortError') console.error('Ошибка анимации автодобычи:', error);
    }
}

function scheduleRepeat(delay = 0) {
    clearTimeout(repeatTimer);
    if (heldInput === null || document.hidden) return;
    repeatTimer = setTimeout(() => {
        if (heldInput !== null && !document.hidden) void strikeRock();
    }, delay);
}

function startHolding(input) {
    if (heldInput !== null || !save || strikeButton.disabled || document.hidden) return false;
    heldInput = input;
    strikeButton.setAttribute('data-holding', '');
    void strikeRock();
    return true;
}

function stopHolding(input = heldInput) {
    if (heldInput === null || input !== heldInput) return;
    heldInput = null;
    clearTimeout(repeatTimer);
    strikeButton.removeAttribute('data-holding');
    if (typeof input === 'number' && strikeButton.hasPointerCapture(input)) {
        strikeButton.releasePointerCapture(input);
    }
}

async function strikeRock() {
    if (busy || !save) return;
    const state = miningEnergy(save, Date.now());
    if (miningStatus(save).automaticSand || !state.energy || !state.dailyRemaining) {
        render();
        return;
    }
    if (state.cooldown) {
        scheduleRepeat(state.cooldown);
        return;
    }
    const started = performance.now();
    busy = true;
    render();
    showFeedback('');
    sparks.replaceChildren();
    upgradeStatus.textContent = '';
    const roll = Math.random();
    const doubleRoll = Math.random();
    try {
        const [result] = await Promise.all([
            updateGameSave(reference, (data, now) => mineSwing(data, now, roll, doubleRoll)),
            movePickaxe(true, state.swingInterval)
        ]);
        save = result.data;
        if (result.changed) {
            const reward = mineReward(save, roll, doubleRoll);
            if (reward) {
                flashSparks(miningStatus(save).level);
                gameAudio.play('pickaxe');
            }
            showFeedback(reward ? `+${reward}` : 'Промах', Boolean(reward));
        }
    } catch (error) {
        stopHolding();
        console.error('Ошибка добычи песчинок:', error);
        showFeedback('Удар не сохранён');
    } finally {
        await movePickaxe(false, state.swingInterval);
        busy = false;
        render();
        scheduleRepeat(Math.max(0, state.swingInterval - (performance.now() - started)));
    }
}

strikeButton.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary && startHolding(event.pointerId)) {
        strikeButton.setPointerCapture(event.pointerId);
    }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    strikeButton.addEventListener(type, event => stopHolding(event.pointerId));
}
strikeButton.addEventListener('contextmenu', event => event.preventDefault());
strikeButton.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) startHolding(event.key);
});
strikeButton.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    stopHolding(event.key);
});
strikeButton.addEventListener('click', event => {
    // Assistive activation can emit a click without a pointer or a key event.
    if (event.detail === 0 && heldInput === null) void strikeRock();
});
strikeButton.addEventListener('blur', () => stopHolding());
window.addEventListener('blur', () => stopHolding());
window.addEventListener('pagehide', () => stopHolding());
document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopHolding();
    else void refreshMine();
});

upgradeButton.addEventListener('click', async () => {
    if (busy || upgradeButton.disabled || !save) return;
    const { level } = miningStatus(save);
    busy = true;
    render();
    upgradeStatus.textContent = '';
    try {
        const result = await updateGameSave(reference, data => upgradePickaxe(data, level, { free: testMode }));
        save = result.data;
        if (result.changed) {
            gameAudio.play('reward');
        }
    } catch (error) {
        console.error('Ошибка улучшения кирки:', error);
        upgradeStatus.textContent = 'Не удалось улучшить кирку';
    } finally {
        busy = false;
        render();
        scheduleRepeat();
    }
});

resetButton.addEventListener('click', async () => {
    if (!testMode || busy || resetButton.disabled || !save) return;
    stopHolding();
    busy = true;
    upgradeStatus.textContent = '';
    render();
    try {
        const result = await updateGameSave(reference, resetMineProgress);
        save = result.data;
        showFeedback('');
        sparks.replaceChildren();
    } catch (error) {
        console.error('Ошибка сброса шахты:', error);
        upgradeStatus.textContent = 'Не удалось сбросить шахту';
    } finally {
        busy = false;
        render();
    }
});

async function loadMine() {
    try {
        const player = await activePlayer({ onMineAttempt: animateAutomaticStrike });
        if (!player) return;
        reference = player.reference;
        testMode = player.testMode;
        save = await readGameSave(reference);
        if (!save) return;
        render();
        await pickaxe.decode().catch(() => {});
        loading.hidden = true;
    } catch (error) {
        console.error('Ошибка загрузки шахты:', error);
        showLoadError(loading, loadMine);
    }
}

async function refreshMine() {
    if (!save || busy || !reference) return;
    const preceding = save;
    try {
        const data = await readGameSave(reference);
        if (data && !busy && save === preceding) {
            save = data;
            render();
        }
    } catch (error) {
        console.error('Ошибка обновления шахты:', error);
    }
}

setInterval(() => { if (save && !busy && !document.hidden) render(); }, 5000);
document.addEventListener('veyra:mine-balance', event => {
    if (!save) return;
    save.sandCount = event.detail;
    if (!busy) render();
});
void loadMine();
