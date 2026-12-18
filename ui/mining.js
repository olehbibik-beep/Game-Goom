import { activePlayer, readGameSave, showLoadError, updateGameSave } from '../game-save.js?v=veyra-people-1';
import { miningStatus, mineSand, upgradePickaxe } from '../game-progress.js?v=veyra-mine-1';
import { gameAudio } from './game-audio.js?v=gate-reveal-1';
import { renderXpProgress } from './xp-progress.js';

const loading = document.getElementById('loading-screen');
const strikeButton = document.getElementById('mine-strike');
const sparks = document.getElementById('mine-sparks');
const feedback = document.getElementById('mine-feedback');
const upgradeButton = document.getElementById('upgrade-pickaxe');
const upgradeStatus = document.getElementById('mine-upgrade-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const numbers = new Intl.NumberFormat('ru');
let reference;
let testMode;
let save;
let busy = false;
let feedbackTimer;

function render() {
    const { level, hitPercent, nextCost } = miningStatus(save);
    document.getElementById('level-text').textContent = save.epochLevel;
    document.getElementById('mine-sand').textContent = testMode ? '∞' : numbers.format(save.sandCount);
    const levelLabel = document.getElementById('pickaxe-level');
    const label = `Ур. ${level}`;
    if (levelLabel.textContent !== label) levelLabel.textContent = label;
    document.getElementById('mine-chance').textContent = `${hitPercent}% попаданий`;
    renderXpProgress(save);

    strikeButton.disabled = false;
    strikeButton.setAttribute('aria-disabled', String(busy));
    upgradeButton.disabled = busy || nextCost === null || (!testMode && save.sandCount < nextCost);
    let upgradeLabel = 'Улучшить кирку';
    if (nextCost === null) upgradeLabel = 'У кирки максимальный уровень';
    else if (!testMode) upgradeLabel += ` за ${numbers.format(nextCost)} песчинок`;
    upgradeButton.setAttribute('aria-label', upgradeLabel);
    document.getElementById('pickaxe-price').hidden = testMode || nextCost === null;
    document.getElementById('pickaxe-cost').textContent = nextCost === null ? '' : numbers.format(nextCost);
}

function movePickaxe(striking) {
    const from = getComputedStyle(strikeButton).transform;
    strikeButton.getAnimations().forEach(animation => animation.cancel());
    strikeButton.style.transform = striking ? 'rotate(0deg)' : '';
    if (reducedMotion.matches) return;
    const to = getComputedStyle(strikeButton).transform;
    const motion = striking
        ? [{ transform: from }, { transform: 'rotate(41deg)', offset: .24 }, { transform: to }]
        : [{ transform: from }, { transform: to }];
    return strikeButton.animate(motion, {
        duration: striking ? 195 : 170,
        easing: 'cubic-bezier(.24,.62,.48,1)'
    }).finished;
}

function showFeedback(text, hit = false) {
    clearTimeout(feedbackTimer);
    feedback.textContent = text;
    feedback.toggleAttribute('data-hit', hit);
    if (text) feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, 1000);
}

function flashSparks(level) {
    const count = 18 + level * 2;
    const particles = Array.from({ length: count }, (_, index) => {
        const spark = document.createElement('i');
        const angle = -Math.PI * (index + .5) / count;
        const radius = 26 + Math.random() * 47;
        spark.style.setProperty('--spark-x', `${Math.cos(angle) * radius}px`);
        spark.style.setProperty('--spark-y', `${Math.sin(angle) * radius}px`);
        return spark;
    });
    sparks.replaceChildren(...particles);
    setTimeout(() => particles.forEach(particle => particle.remove()), 420);
}

strikeButton.addEventListener('click', async () => {
    if (busy || !save) return;
    busy = true;
    render();
    showFeedback('');
    sparks.replaceChildren();
    upgradeStatus.textContent = '';
    const roll = Math.random();
    try {
        const [result] = await Promise.all([
            updateGameSave(reference, data => mineSand(data, roll)),
            movePickaxe(true)
        ]);
        save = result.data;
        if (result.changed) {
            flashSparks(miningStatus(save).level);
            gameAudio.play('sand');
        }
        showFeedback(result.changed ? '+1' : 'Промах', result.changed);
        render();
    } catch (error) {
        console.error('Ошибка добычи песчинок:', error);
        showFeedback('Удар не сохранён');
    } finally {
        await movePickaxe(false);
        busy = false;
        render();
    }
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
        } else if (miningStatus(save).level === level) {
            upgradeStatus.textContent = 'Недостаточно песчинок';
        }
    } catch (error) {
        console.error('Ошибка улучшения кирки:', error);
        upgradeStatus.textContent = 'Не удалось улучшить кирку';
    } finally {
        busy = false;
        render();
    }
});

async function loadMine() {
    try {
        const player = await activePlayer();
        if (!player) return;
        reference = player.reference;
        testMode = player.testMode;
        save = await readGameSave(reference);
        if (!save) return;
        render();
        loading.hidden = true;
    } catch (error) {
        console.error('Ошибка загрузки шахты:', error);
        showLoadError(loading, loadMine);
    }
}

void loadMine();
