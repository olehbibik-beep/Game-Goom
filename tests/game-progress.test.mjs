import assert from 'node:assert/strict';
import test from 'node:test';
import {
    claimEvent, collectHarvest, commitSpin, eventMinigame, markEventCardsSeen, normalizeSave, recordMinigameScore, waterGarden
} from '../game-progress.js';

test('the seventh watering starts harvesting and a second tab cannot spend an extra drop', () => {
    const data = normalizeSave({ epochLevel: 7, gardenWaterUsed: 6 });
    const patch = waterGarden(data, 1000);
    assert.deepEqual(patch, { gardenWaterUsed: 7, lastHarvestTime: 1000 });
    assert.equal(waterGarden({ ...data, ...patch }, 1500), null);
});

test('harvesting advances the timer and the same sand cannot be collected again', () => {
    const data = normalizeSave({ epochLevel: 7, gardenWaterUsed: 7, lastHarvestTime: 1000, sandCount: 150 });
    const now = 1000 + 2 * (86400000 / 60) + 1;
    const patch = collectHarvest(data, now);
    assert.deepEqual(patch, { sandCount: 152, lastHarvestTime: now - 1 });
    assert.equal(collectHarvest({ ...data, ...patch }, now), null);
});

test('a Gate spin commits the cost and its pending event together', () => {
    const data = normalizeSave({ sandCount: 20 });
    const event = { id: 'spin-1', minigame: 'tower' };
    const patch = commitSpin(data, event, 100, 30, 15);
    assert.deepEqual(patch, { sandCount: 35, pendingEventObj: event, pendingPoints: 100 });
    assert.throws(() => commitSpin({ ...data, ...patch }, event, 100, 30, 15), /текущее событие/);
    assert.throws(() => commitSpin({ ...data, sandCount: 14 }, event, 100, 30, 15), /Недостаточно/);
});

test('a minigame submits and grants experience once for the matching event', () => {
    const data = normalizeSave({
        sandCount: 35,
        pendingEventObj: { id: 'spin-1', minigame: 'tower', minigameCompleted: false },
        pendingPoints: 100
    });
    assert.equal(claimEvent(data, 'spin-1'), null);
    assert.equal(recordMinigameScore(data, 'old-spin', 'tower', 20), null);
    assert.equal(recordMinigameScore(data, 'spin-1', 'crown', 20), null);
    const scored = { ...data, ...recordMinigameScore(data, 'spin-1', 'tower', 20) };
    assert.equal(scored.pendingPoints, 120);
    assert.equal(recordMinigameScore(scored, 'spin-1', 'tower', 20), null);
    const reward = claimEvent(scored, 'spin-1');
    assert.deepEqual(reward, {
        epochLevel: 2, currentXP: 70, targetXP: 100, sandCount: 85,
        pendingPoints: 0, pendingEventObj: null
    });
    assert.equal(claimEvent({ ...scored, ...reward }, 'spin-1'), null);
});

test('a rare event adds its card once across repeated visits', () => {
    const data = normalizeSave({
        pendingEventObj: {
            id: 'spin-1', cardId: '-1913', title: '1913 год до н.э.', desc: 'Событие',
            img: '1913do.png', rarity: 'rare', minigame: null
        },
        pendingPoints: 30
    });
    const reward = claimEvent(data, 'spin-1');
    assert.equal(reward.eventCollection[0].year, -1913);
    assert.deepEqual(reward.unreadEventCardIds, ['-1913']);
    assert.equal(claimEvent({ ...data, eventCollection: reward.eventCollection }, 'spin-1').eventCollection, undefined);
});

test('new cards accumulate and opening the archive does not clear a later reward', () => {
    const data = normalizeSave({
        eventCollection: [{ id: '-1913' }],
        lastCollectedCard: '-1913',
        pendingEventObj: {
            id: 'spin-2', cardId: '1942', title: '1942 год н.э.', desc: 'Событие',
            img: 'gear.png', rarity: 'rare', minigame: null
        },
        pendingPoints: 30
    });
    assert.deepEqual(data.unreadEventCardIds, ['-1913']);
    const reward = claimEvent(data, 'spin-2');
    assert.deepEqual(reward.unreadEventCardIds, ['-1913', '1942']);
    assert.equal(reward.lastCollectedCard, null);
    const afterReward = normalizeSave({ ...data, ...reward });
    const opened = markEventCardsSeen(afterReward, ['-1913']);
    assert.deepEqual(opened, { unreadEventCardIds: ['1942'] });
    assert.deepEqual(markEventCardsSeen(data, ['-1913']), { unreadEventCardIds: [], lastCollectedCard: null });
});

test('legacy saves infer the minigame and fill missing gameplay data', () => {
    assert.equal(eventMinigame({ rarity: 'epic', desc: 'Начало строительства' }), 'tower');
    assert.equal(eventMinigame({ rarity: 'epic', desc: 'Воцарение' }), 'crown');
    assert.equal(eventMinigame({ rarity: 'rare', desc: 'Воцарение' }), null);
    assert.equal(normalizeSave({ epochLevel: 6 }).targetXP, 300);
    assert.equal(normalizeSave({}).gardenWaterUsed, 0);
});
