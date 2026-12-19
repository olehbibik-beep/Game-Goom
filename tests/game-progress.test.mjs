import assert from 'node:assert/strict';
import test from 'node:test';
import {
    advanceGateBatch, availableGateSpinCounts, characterStarterBonus, choosePlayerNames, claimEpochReward, claimEvent, claimGateBatch,
    collectHarvest, createCharacterSave, epochLevelRewards, playerNameChoices,
    commitGateSpins, eventMinigame, gateSpinRarity, markEventCardsSeen, normalizeSave,
    canPlantNextHomeTree, discoverMapPlayer, homeTreeStage, homeTreeStatus, mapExploration, pendingGateMinigame, plantNextHomeTree, unlockPeopleSearch,
    KINGDOM_MEETING_MS, KINGDOM_READING_MS, claimOnlineMineIncome, kingdomHallStatus, mineSand, mineSwing, miningEnergy, miningStatus,
    newPlayerSave, recordMinigameScore, resetMineProgress, resetPlayerLevels, restoreMissingStarterSand,
    settleHomeTree, settleKingdomHall, startKingdomSession,
    upgradeHomeTree, upgradePickaxe, waterGarden
} from '../game-progress.js';

test('mining counts both outcomes and stops at 1200 swings in the Berlin calendar day', () => {
    const now = Date.parse('2026-12-17T22:59:54Z');
    let save = { sandCount: 150, mineDay: '2026-12-17', mineFatigue: 1198, mineSwingsToday: 1198 };
    const miss = mineSwing(save, now, .9);
    assert.deepEqual([miss.mineSwingsToday, miss.mineFatigue, miss.sandCount], [1199, 1199, undefined]);
    save = { ...save, ...miss };
    assert.equal(mineSwing(save, now + 999, .1), null);
    save = { ...save, ...mineSwing(save, now + 1000, .1) };
    assert.deepEqual([save.mineSwingsToday, save.mineFatigue, save.sandCount], [1200, 1200, 151]);
    assert.equal(mineSwing(save, now + 2000, .1), null);
    assert.equal(miningEnergy(save, Date.parse('2026-12-17T23:00:00Z')).dailyRemaining, 1200);
    assert.equal(mineSwing(save, Date.parse('2026-12-17T23:00:00Z'), .1), null);
});

test('Bible reading restores fatigue at 10 minutes without reopening an expired daily allowance', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    const initial = { mineDay: '2026-12-17', mineFatigue: 1200, mineSwingsToday: 1200 };
    const save = { ...initial, ...startKingdomSession(initial, now, 'reading') };
    assert.equal(save.kingdomReadingEndsAt - now, 10 * 60 * 1000);
    assert.equal(startKingdomSession(save, now + 1000, 'reading'), null);
    assert.equal(settleKingdomHall(save, now + KINGDOM_READING_MS - 1), null);
    const end = now + KINGDOM_READING_MS;
    assert.equal(miningEnergy(save, end).energy, 1200);
    const restored = { ...save, ...settleKingdomHall(save, end) };
    assert.deepEqual([restored.mineFatigue, restored.kingdomReadingEndsAt], [0, null]);
    assert.equal(mineSwing(restored, end, .1), null);
    assert.equal(mineSwing(restored, Date.parse('2026-12-17T23:00:00Z'), .1).mineSwingsToday, 1);
});

test('a saved 45-minute reading session uses the original start time and finishes after 10 minutes', () => {
    const start = Date.parse('2026-12-17T10:00:00Z');
    const save = { kingdomReadingEndsAt: start + 45 * 60 * 1000, mineFatigue: 100 };
    const end = start + 10 * 60 * 1000;
    assert.equal(kingdomHallStatus(save, start).readingEndsAt, end);
    assert.equal(miningEnergy(save, end - 1).energy, 1100);
    assert.equal(miningEnergy(save, end).energy, 1200);
    assert.equal(settleKingdomHall(save, end).kingdomReadingEndsAt, null);
});

test('a kingdom meeting is offered once per Thursday and Saturday and attendance settles once', () => {
    const thursday = Date.parse('2026-12-16T23:30:00Z');
    const friday = Date.parse('2026-12-17T23:30:00Z');
    const saturday = Date.parse('2026-12-18T23:30:00Z');
    assert.equal(kingdomHallStatus({}, thursday).meetingAvailable, true);
    assert.equal(startKingdomSession({}, friday, 'meeting'), null);
    const save = startKingdomSession({}, thursday, 'meeting');
    assert.equal(save.kingdomMeetingEndsAt - thursday, KINGDOM_MEETING_MS);
    assert.equal(startKingdomSession(save, thursday + 1000, 'meeting'), null);
    const completed = settleKingdomHall(save, thursday + KINGDOM_MEETING_MS);
    assert.deepEqual(completed, { kingdomMeetingEndsAt: null, kingdomMeetingsAttended: 1 });
    const merged = { ...save, ...completed };
    assert.equal(settleKingdomHall(merged, saturday), null);
    assert.equal(kingdomHallStatus(merged, thursday + KINGDOM_MEETING_MS).meetingAvailable, false);
    assert.equal(kingdomHallStatus(merged, saturday).meetingAvailable, true);
});

test('starter mining awards one sand on a hit and leaves a miss unpaid', () => {
    const save = normalizeSave({ sandCount: 0 });
    assert.equal(newPlayerSave().miningLevel, 1);
    assert.equal(normalizeSave({ miningLevel: 0 }).miningLevel, 1);
    assert.equal(resetMineProgress().miningLevel, 1);
    assert.deepEqual(miningStatus(save), { level: 1, hitPercent: 85, doubleHitPercent: 5, automaticSand: 0, nextCost: 75, swingInterval: 1000 });
    assert.deepEqual(mineSand(save, .849), { sandCount: 1 });
    assert.deepEqual(mineSand(save, .849, .049), { sandCount: 2 });
    assert.deepEqual(mineSand(save, .849, .05), { sandCount: 1 });
    assert.equal(mineSand(save, .85), null);
    assert.equal(mineSand(save, NaN), null);
});

test('each reached level unlocks its own reward and previous range claims stay received', () => {
    const initial = { epochLevel: 1, sandCount: 150 };
    assert.deepEqual(claimEpochReward(initial, 1), { sandCount: 200, claimedEpochRewards: [1] });
    assert.equal(claimEpochReward(initial, 2), null);
    const progressed = { ...initial, epochLevel: 29, claimedEpochRewards: [9, 19] };
    const rewards = epochLevelRewards(progressed);
    assert.equal(rewards.length, 200);
    assert.deepEqual([1, 9, 10, 19, 20, 29, 30].map(level => {
        const { sand, claimed, available } = rewards[level - 1];
        return [sand, claimed, available];
    }), [
        [50, false, true], [50, true, false], [100, false, true], [100, true, false],
        [200, false, true], [200, false, true], [300, false, false]
    ]);
    assert.equal(claimEpochReward(progressed, 19), null);
    const after = { ...progressed, ...claimEpochReward(progressed, 20) };
    assert.equal(claimEpochReward(after, 20), null);
    assert.deepEqual(claimEpochReward(after, 29), { sandCount: 550, claimedEpochRewards: [9, 19, 20, 29] });
    assert.equal(claimEpochReward({ ...after, epochLevel: 199 }, 200), null);
    assert.deepEqual(claimEpochReward({ ...after, epochLevel: 200 }, 200), { sandCount: 2350, claimedEpochRewards: [9, 19, 20, 200] });
    assert.equal(claimEpochReward({ ...after, epochLevel: 201 }, 201), null);
});

test('each avatar pair starts with its selected bonus and the chosen name is locked', () => {
    for (const prefix of ['boy', 'girl']) {
        const starters = [1, 2, 3, 4].map(number => createCharacterSave(prefix + number + '.png', ' Мира '));
        assert.deepEqual(starters.map(save => [save.sandCount, save.miningLevel, save.homeTree?.level]), [
            [250, 1, undefined], [150, 2, undefined], [150, 1, 2], [150, 1, undefined]
        ]);
        assert.ok(starters.every(save => save.userName === 'Мира' && save.userNameChosen && save.starterSandGranted));
        assert.equal(characterStarterBonus(prefix + '3.png'), 'Дерево 2-го уровня');
        const planted = { ...starters[2], homeSlotId: 7 };
        assert.deepEqual(settleHomeTree(planted, 1000).homeTree, { level: 2, paidThrough: 1000, payoutLevel: 2 });
    }
    assert.equal(createCharacterSave('boy1.png', ' '), null);
    assert.equal(createCharacterSave('other.png', 'Мира'), null);
});

test('the starter balance is restored once for a recent character or an untouched affected save', () => {
    const affected = normalizeSave({ epochLevel: 1, sandCount: 0, avatar: 'girl4.png', userNameChosen: true });
    const credit = restoreMissingStarterSand(affected, '2026-12-01T10:00:00Z');
    assert.deepEqual(credit, { sandCount: 150, starterSandGranted: true });
    assert.equal(restoreMissingStarterSand({ ...affected, ...credit }, '2026-12-19T17:00:00Z'), null);
    const progressed = { ...affected, epochLevel: 5, sandCount: 34 };
    assert.deepEqual(restoreMissingStarterSand(progressed, '2026-12-19T17:00:00Z'), { sandCount: 184, starterSandGranted: true });
    assert.equal(restoreMissingStarterSand(progressed, '2026-12-01T10:00:00Z'), null);
    assert.equal(restoreMissingStarterSand({ ...affected, sandCount: 150 }, '2026-12-01T10:00:00Z'), null);
    assert.equal(restoreMissingStarterSand({ ...affected, userNameChosen: false }, '2026-12-19T17:00:00Z'), null);
});

test('a player can name an unfilled legacy profile and city once without changing avatar', () => {
    const initial = { userName: 'Игрок_1234', avatar: 'girl2.png' };
    assert.deepEqual(playerNameChoices(initial), { name: true, city: true });
    const patch = choosePlayerNames(initial, { userName: ' Мира ', cityName: ' Устье ', avatar: 'boy1.png' });
    assert.deepEqual(patch, { userName: 'Мира', userNameChosen: true, cityName: 'Устье' });
    const named = { ...initial, ...patch };
    assert.equal(choosePlayerNames(named, { userName: 'Другое', cityName: 'Другой' }), null);
    const created = createCharacterSave('boy4.png', 'Игрок_1234');
    assert.deepEqual(choosePlayerNames(created, { userName: 'Другое', cityName: 'Устье' }), { cityName: 'Устье' });
    assert.equal(playerNameChoices({ userName: 'Мира' }).name, false);
});

test('pickaxe prices double, each upgrade improves accuracy, and the next level can only be purchased once', () => {
    const save = normalizeSave({ sandCount: 74, miningLevel: 0 });
    assert.equal(upgradePickaxe(save, 1), null);
    const first = upgradePickaxe({ ...save, sandCount: 225 }, 1);
    assert.deepEqual(first, { miningLevel: 2, sandCount: 150 });
    const upgraded = { ...save, ...first };
    assert.deepEqual(miningStatus(upgraded), { level: 2, hitPercent: 87, doubleHitPercent: 10, automaticSand: 0, nextCost: 150, swingInterval: 930 });
    assert.equal(upgradePickaxe(upgraded, 1), null);
    assert.deepEqual(upgradePickaxe(upgraded, 2), { miningLevel: 3, sandCount: 0 });
    assert.deepEqual(mineSand(upgraded, .47), { sandCount: 151 });
    assert.deepEqual(miningStatus({ miningLevel: 9 }), { level: 9, hitPercent: 98, doubleHitPercent: 45, automaticSand: 3, nextCost: 19200, swingInterval: 1000 });
    assert.deepEqual(upgradePickaxe({ miningLevel: 9 }, 9, { free: true }), { miningLevel: 10 });
    assert.deepEqual(miningStatus({ miningLevel: 10 }), { level: 10, hitPercent: 100, doubleHitPercent: 50, automaticSand: 3, nextCost: null, swingInterval: 1000 });
    assert.equal(upgradePickaxe({ miningLevel: 10 }, 10, { free: true }), null);
});

test('only claimed gold and legendary cards update the clock tower, including repeat drops', () => {
    const epic = { id: 'gold', cardId: '10', title: '10 год н.э.', rarity: 'epic' };
    const legendary = { id: 'legend', cardId: '20', title: 'Эпоха Хранителя', rarity: 'legendary' };
    const common = { id: 'date', cardId: '25', title: '25 год н.э.', rarity: 'common' };
    const save = normalizeSave({
        eventCollection: [{ id: '20', title: legendary.title, rarity: legendary.rarity }],
        pendingEventObj: epic, pendingPoints: 100,
        pendingGateBatch: { total: 3, remaining: [{ event: legendary, points: 400 }, { event: common, points: 10 }] }
    });
    assert.deepEqual(claimEvent(save, epic.id, 1000).gateDrop, { title: epic.title, rarity: 'epic', at: 1000 });
    const batch = claimGateBatch(save, epic.id, 2000);
    assert.deepEqual(batch.gateDrop, { title: legendary.title, rarity: 'legendary', at: 2000 });
    assert.deepEqual(batch.eventCollection.map(card => card.id), ['20', '10']);
    assert.equal(claimEvent({ ...save, pendingEventObj: common }, common.id, 3000).gateDrop, undefined);
});

test('pickaxe accuracy increases strictly from 85 to 100 percent', () => {
    assert.deepEqual(Array.from({ length: 10 }, (_, index) => miningStatus({ miningLevel: index + 1 }).hitPercent),
        [85, 87, 88, 90, 92, 93, 95, 97, 98, 100]);
    assert.deepEqual(mineSand({ miningLevel: 10, sandCount: 0 }, .999999), { sandCount: 1 });
});

test('pickaxe swings speed up through level seven and powered tools use the starting tempo', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    let previousInterval = Infinity;
    for (let level = 1; level <= 10; level++) {
        const save = { miningLevel: level, mineLastSwingAt: now };
        const { swingInterval } = miningStatus(save);
        if (level === 1 || level >= 8) assert.equal(swingInterval, 1000);
        else assert.ok(swingInterval < previousInterval);
        assert.equal(miningEnergy(save, now + swingInterval - 1).cooldown, 1);
        assert.equal(mineSwing(save, now + swingInterval - 1, .1), null);
        if (level < 8) assert.ok(mineSwing(save, now + swingInterval, .1));
        previousInterval = swingInterval;
    }
});

test('powered pickaxes reject manual swings even with a full stamina bar', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    const save = { miningLevel: 8, sandCount: 12, mineDay: '2026-12-17', mineSwingsToday: 1200, mineFatigue: 1200 };
    assert.equal(mineSwing({ ...save, miningLevel: 7 }, now, .1, .1), null);
    for (const miningLevel of [8, 9, 10]) {
        assert.equal(mineSwing({ ...save, miningLevel }, now, .1, .1), null);
        assert.equal(mineSwing({ ...save, miningLevel, mineFatigue: 0, mineSwingsToday: 0 }, now, .1, .1), null);
    }
});

test('online mining gives three sand on a successful second and deduplicates overlapping saves', () => {
    const attempts = [
        { second: 7890, roll: .96 }, { second: 7891, roll: .97 }, { second: 7892, roll: .99 }
    ];
    const source = { sandCount: 100, mineFatigue: 1200, mineSwingsToday: 1200 };
    const now = 7893000;
    assert.equal(claimOnlineMineIncome({ ...source, miningLevel: 7 }, now, attempts), null);
    const first = claimOnlineMineIncome({ ...source, miningLevel: 8 }, now, attempts);
    assert.deepEqual(first, { mineIncomeThrough: 7892, sandCount: 103 });
    assert.deepEqual(claimOnlineMineIncome({ ...source, miningLevel: 9 }, now, attempts), { mineIncomeThrough: 7892, sandCount: 106 });
    assert.deepEqual(claimOnlineMineIncome({ ...source, miningLevel: 10 }, now, attempts), { mineIncomeThrough: 7892, sandCount: 109 });
    assert.equal(claimOnlineMineIncome({ ...source, ...first, miningLevel: 8 }, now, attempts), null);
    assert.equal(claimOnlineMineIncome({ ...source, miningLevel: 8 }, now, [{ second: 7894, roll: 0 }]), null);
});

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

const hour = 3600000;

test('a tree starts with the home and earns only once per completed hour', () => {
    const now = 1000;
    const data = normalizeSave({ homeSlotId: 7, sandCount: 150 });
    assert.equal(settleHomeTree({ ...data, homeSlotId: 0 }, now), null);
    const planted = { ...data, ...settleHomeTree(data, now) };
    assert.deepEqual(planted.homeTree, { level: 1, paidThrough: now, payoutLevel: 1 });
    assert.equal(planted.sandCount, 150);
    assert.equal(settleHomeTree(planted, now + hour - 1), null);
    const returned = now + 4 * hour + 60_000;
    const payout = settleHomeTree(planted, returned);
    assert.equal(payout.sandCount, 190);
    assert.equal(payout.homeTree.paidThrough, now + 4 * hour);
    assert.equal(settleHomeTree({ ...planted, ...payout }, returned), null);
});

test('manual upgrades preserve the current hour and reject stale levels or an insufficient balance', () => {
    const now = 1000;
    const data = normalizeSave({
        homeSlotId: 7, sandCount: 400, homeTree: { level: 1, paidThrough: now, payoutLevel: 1 }
    });
    const upgraded = { ...data, ...upgradeHomeTree(data, 1, now + 500) };
    assert.equal(upgraded.sandCount, 300);
    assert.deepEqual(homeTreeStatus(upgraded), { level: 2, income: 20, nextIncome: 30, upgradeCost: 200 });
    assert.equal(upgradeHomeTree(upgraded, 1, now + 600), null);
    assert.equal(upgradeHomeTree({ ...upgraded, sandCount: 199 }, 2, now + 600), null);
    const next = { ...upgraded, ...upgradeHomeTree(upgraded, 2, now + 700) };
    const payout = settleHomeTree(next, now + 3 * hour);
    assert.equal(payout.sandCount, 170);
    assert.equal(payout.homeTree.payoutLevel, 3);
});

test('a mature tree starts 1b by planting and preserves the sand balance and hourly income', () => {
    const now = 1000;
    const data = normalizeSave({
        homeSlotId: 7, sandCount: 2800, homeTree: { level: 10, paidThrough: now, payoutLevel: 10 }
    });
    assert.equal(canPlantNextHomeTree(data), true);
    assert.equal(homeTreeStatus(data).nextIncome, 100);
    assert.equal(upgradeHomeTree(data, 10, now, { free: true }), null);
    const planting = plantNextHomeTree(data, now + 500);
    assert.deepEqual(planting, { homeTree: { level: 10, replanted: true, paidThrough: now, payoutLevel: 10 } });
    const planted = { ...data, ...planting };
    assert.equal(homeTreeStage(10, true), '1b');
    assert.equal(plantNextHomeTree(planted, now + 600), null);
    assert.deepEqual(homeTreeStatus(planted), { level: 10, income: 100, nextIncome: 110, upgradeCost: 1000 });
    assert.deepEqual(settleHomeTree(planted, now + hour), {
        sandCount: 2900, homeTree: { ...planting.homeTree, paidThrough: now + hour }
    });
    const upgraded = { ...planted, ...upgradeHomeTree(planted, 10, now) };
    assert.equal(homeTreeStage(upgraded.homeTree.level), '2b');
    assert.deepEqual(homeTreeStatus(upgraded), { level: 11, income: 110, nextIncome: 120, upgradeCost: 1100 });
    assert.equal(settleHomeTree(upgraded, now + hour).sandCount, 1910);
    const at18 = { ...upgraded, homeTree: { level: 18, paidThrough: now, payoutLevel: 18 } };
    const at19 = { ...at18, ...upgradeHomeTree(at18, 18, now) };
    assert.deepEqual(homeTreeStatus(at19), { level: 19, income: 190, nextIncome: 0, upgradeCost: 0 });
    assert.equal(upgradeHomeTree(at19, 19, now), null);
    assert.equal(settleHomeTree(at19, now + hour).sandCount, 190);
    assert.equal(homeTreeStage(at19.homeTree.level), '10b');
});

test('a Gate spin charges the full price before any event bonus is awarded', () => {
    const data = normalizeSave({ sandCount: 20 });
    const event = { id: 'spin-1', minigame: 'tower' };
    const outcomes = [{ event, points: 100, bonus: 30 }];
    const patch = commitGateSpins(data, outcomes);
    assert.deepEqual(patch, { sandCount: 5, pendingEventObj: { ...event, sandBonus: 30 }, pendingPoints: 100 });
    assert.throws(() => commitGateSpins({ ...data, ...patch }, outcomes), /текущие события/);
    assert.throws(() => commitGateSpins({ ...data, sandCount: 14 }, outcomes), /Недостаточно/);
    const earned = claimEvent({ ...data, ...patch, pendingEventObj: { ...patch.pendingEventObj, minigameCompleted: true } }, 'spin-1');
    assert.equal(earned.sandCount, 160);
});

test('test spins and tree upgrades run without debiting a save', () => {
    const now = 1000;
    const save = normalizeSave({
        sandCount: 0, homeSlotId: 7, homeTree: { level: 1, paidThrough: now, payoutLevel: 1 }
    });
    const rolls = Array.from({ length: 20 }, (_, id) => ({ event: { id }, points: 10, bonus: 0 }));
    assert.throws(() => commitGateSpins(save, rolls), /Недостаточно/);
    const spin = commitGateSpins(save, rolls, { free: true });
    assert.equal(spin.sandCount, undefined);
    assert.equal(spin.pendingGateBatch.total, 20);
    assert.equal(upgradeHomeTree(save, 1, now), null);
    const upgraded = upgradeHomeTree(save, 1, now, { free: true });
    assert.equal(upgraded.sandCount, undefined);
    assert.equal(upgraded.homeTree.level, 2);
});

test('people search unlocks permanently for one payment of 250 sand', () => {
    const data = normalizeSave({ epochLevel: 5, homeSlotId: 7, sandCount: 250 });
    assert.equal(unlockPeopleSearch({ ...data, epochLevel: 4 }), null);
    assert.equal(unlockPeopleSearch({ ...data, sandCount: 249 }), null);
    assert.equal(unlockPeopleSearch({ ...data, homeSlotId: 0 }), null);
    const unlocked = unlockPeopleSearch(data);
    assert.deepEqual(unlocked, { peopleSearchUnlocked: true, sandCount: 0 });
    const reloaded = normalizeSave({ ...data, ...unlocked, sandCount: 250 });
    assert.equal(unlockPeopleSearch(reloaded), null);
    assert.deepEqual(unlockPeopleSearch({ ...data, sandCount: 0 }, { free: true }), { peopleSearchUnlocked: true });
    assert.equal(normalizeSave({ ...reloaded, ...resetPlayerLevels(reloaded, 1000) }).peopleSearchUnlocked, true);
    assert.ok(mapExploration(5).radiusX > mapExploration(5).radiusY * 1.5);
    assert.ok(mapExploration(20).radiusX > mapExploration(5).radiusX);
});

test('previous balloon purchases unlock people search without charging again', () => {
    const data = normalizeSave({ epochLevel: 5, homeSlotId: 7, sandCount: 500, discoveredPlayerIds: ['neighbor'] });
    assert.equal(data.peopleSearchUnlocked, true);
    assert.equal(unlockPeopleSearch(data), null);
    assert.equal(discoverMapPlayer(data, 'another'), null);
    const unused = normalizeSave({ ...data, peopleSearchUnlocked: false, discoveredPlayerIds: ['nested/path'] });
    assert.equal(unused.peopleSearchUnlocked, false);
    assert.equal(discoverMapPlayer(unused, 'nested/path'), null);
    assert.deepEqual(discoverMapPlayer(unused, 'neighbor'), {
        peopleSearchUnlocked: true, discoveredPlayerIds: ['neighbor'], sandCount: 250
    });
});

test('level reset keeps the rest of the save and starts the tree at the first level', () => {
    const now = 1000;
    const save = normalizeSave({
        epochLevel: 7, currentXP: 41, targetXP: 350, sandCount: 180, homeSlotId: 7,
        homeTree: { level: 3, paidThrough: 500, payoutLevel: 3 }, eventCollection: [{ id: '-1913' }]
    });
    const reset = { ...save, ...resetPlayerLevels(save, now) };
    assert.deepEqual([reset.epochLevel, reset.currentXP, reset.targetXP, reset.sandCount], [1, 0, 50, 180]);
    assert.deepEqual(reset.homeTree, { level: 1, paidThrough: now, payoutLevel: 1 });
    assert.deepEqual(reset.eventCollection, save.eventCollection);
});

test('Gate thresholds allocate 85%, 10%, 4.5% and 0.5% to the four rarities', () => {
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (let index = 0; index < 200; index++) counts[gateSpinRarity(index / 200)]++;
    assert.deepEqual(counts, { common: 170, rare: 20, epic: 9, legendary: 1 });
});

test('five spins are paid together and each saved result is claimed once in order', () => {
    const outcomes = [
        { event: { id: 'first' }, points: 10, bonus: 0 },
        { event: { id: 'second', minigame: 'tower' }, points: 100, bonus: 30 },
        ...['third', 'fourth', 'fifth'].map(id => ({ event: { id }, points: 10, bonus: 0 }))
    ];
    const initial = normalizeSave({ sandCount: 75, epochLevel: 10 });
    assert.throws(() => commitGateSpins({ ...initial, sandCount: 74 }, outcomes), /Недостаточно/);
    assert.throws(() => commitGateSpins(initial, [...outcomes, outcomes[0]]), /количество вращений недоступно/);
    let data = normalizeSave({ ...initial, ...commitGateSpins(initial, outcomes) });
    assert.equal(data.sandCount, 0);
    assert.equal(data.pendingGateBatch.total, 5);
    assert.equal(data.pendingGateBatch.remaining.length, 4);
    assert.equal(advanceGateBatch(data.pendingGateBatch).pendingEventObj.id, 'second');
    data = normalizeSave({ ...data, ...claimEvent(data, 'first') });
    assert.equal(claimEvent(data, 'first'), null);
    assert.equal(data.pendingEventObj.id, 'second');
    assert.equal(claimEvent(data, 'second'), null);
    data = normalizeSave({ ...data, ...recordMinigameScore(data, 'second', 'tower', 5) });
    for (const id of ['second', 'third', 'fourth', 'fifth']) {
        assert.equal(data.pendingEventObj.id, id);
        data = normalizeSave({ ...data, ...claimEvent(data, id) });
    }
    assert.equal(data.pendingGateBatch, null);
    assert.equal(data.pendingEventObj, null);
    assert.equal(data.currentXP, 145);
    assert.equal(data.sandCount, 30);
});

test('the selector offers ×10 at 150 sand and ×20 at 300, skipping unavailable counts', () => {
    assert.deepEqual(availableGateSpinCounts(14), []);
    assert.deepEqual(availableGateSpinCounts(149), [1, 2, 3, 4, 5]);
    assert.deepEqual(availableGateSpinCounts(150), [1, 2, 3, 4, 5, 10]);
    assert.deepEqual(availableGateSpinCounts(299), [1, 2, 3, 4, 5, 10]);
    assert.deepEqual(availableGateSpinCounts(300), [1, 2, 3, 4, 5, 10, 20]);

    const outcomes = Array.from({ length: 20 }, (_, index) => ({
        event: { id: String(index) }, points: 10, bonus: 0
    }));
    const data = normalizeSave({ epochLevel: 20, sandCount: 300 });
    assert.throws(() => commitGateSpins({ ...data, sandCount: 299 }, outcomes), /Недостаточно/);
    const paid = commitGateSpins(data, outcomes);
    assert.equal(paid.sandCount, 0);
    const reward = claimGateBatch({ ...data, ...paid }, '0');
    assert.equal(reward.currentXP, 200);
    assert.equal(reward.pendingGateBatch, null);
    assert.equal(reward.pendingPoints, 0);
});

test('one claim processes the entire batch after the minigames finish', () => {
    const outcomes = [
        { event: { id: 'a', rarity: 'rare', cardId: '1942' }, points: 30, bonus: 0 },
        { event: { id: 'b' }, points: 100, bonus: 30 },
        { event: { id: 'c' }, points: 10, bonus: 0 }
    ];
    const initial = normalizeSave({ epochLevel: 20, sandCount: 45 });
    const prepaid = { ...initial, ...commitGateSpins(initial, outcomes) };
    const claimed = claimGateBatch(prepaid, 'a');
    assert.equal(claimed.currentXP, 140);
    assert.equal(claimed.sandCount, 30);
    assert.deepEqual(claimed.unreadEventCardIds, ['1942']);
    assert.equal(claimed.pendingGateBatch, null);
    assert.equal(claimGateBatch({ ...prepaid, ...claimed }, 'a'), null);

    outcomes[1] = { ...outcomes[1], event: { id: 'b', minigame: 'tower' } };
    outcomes[2] = { ...outcomes[2], event: { id: 'c', minigame: 'crown' } };
    const withMinigame = { ...initial, ...commitGateSpins(initial, outcomes) };
    assert.equal(pendingGateMinigame(withMinigame).id, 'b');
    assert.equal(claimGateBatch(withMinigame, 'a'), null);
    assert.equal(recordMinigameScore(withMinigame, 'c', 'crown', 10), null);
    const firstCompleted = { ...withMinigame, ...recordMinigameScore(withMinigame, 'b', 'tower', 5) };
    assert.equal(firstCompleted.currentXP, 0);
    assert.equal(firstCompleted.pendingEventObj.id, 'a');
    assert.equal(firstCompleted.pendingGateBatch.remaining[0].points, 105);
    assert.equal(recordMinigameScore(firstCompleted, 'b', 'tower', 5), null);
    assert.equal(pendingGateMinigame(firstCompleted).id, 'c');
    assert.equal(claimGateBatch(firstCompleted, 'a'), null);
    const completed = { ...firstCompleted, ...recordMinigameScore(firstCompleted, 'c', 'crown', 10) };
    assert.equal(pendingGateMinigame(completed), null);
    const combined = claimGateBatch(completed, 'a');
    assert.equal(combined.currentXP, 155);
    assert.equal(combined.sandCount, 30);
    assert.equal(combined.pendingGateBatch, null);
    assert.deepEqual(combined.unreadEventCardIds, ['1942']);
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
        epochLevel: 2, currentXP: 70, targetXP: 100, sandCount: 160,
        pendingPoints: 0, pendingEventObj: null
    });
    assert.equal(claimEvent({ ...scored, ...reward }, 'spin-1'), null);
});

test('the 50% and 90% marks each pay 25 once within the same level', () => {
    const data = normalizeSave({ epochLevel: 3, currentXP: 74, sandCount: 100 });
    const award = (save, id, points) => claimEvent({
        ...save, pendingPoints: points, pendingEventObj: { id }
    }, id);
    const halfway = award(data, 'half', 1);
    assert.equal(halfway.currentXP, 75);
    assert.equal(halfway.sandCount, 125);
    const nearEnd = award({ ...data, ...halfway }, 'near-end', 60);
    assert.equal(nearEnd.currentXP, 135);
    assert.equal(nearEnd.sandCount, 150);
    const nextLevel = award({ ...data, ...nearEnd }, 'level-up', 15);
    assert.equal(nextLevel.sandCount, 200);
    assert.equal(nextLevel.epochLevel, 4);
    assert.equal(nextLevel.currentXP, 0);
});

test('legacy pending events do not pay out an already credited bonus or an earlier checkpoint', () => {
    const data = normalizeSave({
        currentXP: 30, sandCount: 165, pendingPoints: 15,
        pendingEventObj: { id: 'legacy', rarity: 'epic' }
    });
    const result = claimEvent(data, 'legacy');
    assert.equal(result.currentXP, 45);
    assert.equal(result.sandCount, 190);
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

test('epic and miraculous cards join the archive after the whole Gate reward is claimed', () => {
    const outcome = (id, rarity, extra = {}) => ({
        event: { id, cardId: id, title: id, rarity, minigame: null, ...extra }, points: 10, bonus: 0
    });
    const data = normalizeSave({ sandCount: 60 });
    const batch = commitGateSpins(data, [
        outcome('42', 'common'), outcome('-1034', 'epic', { minigame: 'tower' }),
        outcome('7777', 'legendary'), outcome('-1034', 'epic')
    ]);
    const pending = { ...data, ...batch };
    assert.equal(claimGateBatch(pending, '42'), null);
    const completed = recordMinigameScore(pending, '-1034', 'tower', 5);
    const reward = claimGateBatch({ ...pending, ...completed }, '42');
    assert.deepEqual(reward.eventCollection.map(({ id, rarity }) => [id, rarity]), [['-1034', 'epic'], ['7777', 'legendary']]);
    assert.deepEqual(reward.unreadEventCardIds, ['-1034', '7777']);
});

test('a random date awards XP and leaves the archive and unread events alone', () => {
    const data = normalizeSave({
        eventCollection: [{ id: '-1913', rarity: 'rare' }, { id: '601', rarity: 'common' }],
        commonEventYears: [-1913, 601], unreadEventCardIds: ['-1913', 'common:-1913', '601'],
        pendingEventObj: { id: 'plain-date', rarity: 'common', cardId: '-1913' }, pendingPoints: 10
    });
    assert.deepEqual(data.eventCollection, [{ id: '-1913', rarity: 'rare' }]);
    assert.deepEqual(data.unreadEventCardIds, ['-1913']);
    assert.deepEqual(data.commonEventYears, []);
    const result = claimEvent(data, 'plain-date');
    assert.equal(result.currentXP, 10);
    assert.equal(result.pendingEventObj, null);
    assert.equal(result.eventCollection, undefined);
    assert.equal(result.commonEventYears, undefined);
    assert.equal(result.unreadEventCardIds, undefined);
});

test('legacy saves infer the minigame and fill missing gameplay data', () => {
    assert.equal(eventMinigame({ rarity: 'epic', desc: 'Начало строительства' }), 'tower');
    assert.equal(eventMinigame({ rarity: 'epic', desc: 'Воцарение' }), 'crown');
    assert.equal(eventMinigame({ rarity: 'epic', desc: 'Начало правления Соломона' }), 'crown');
    assert.equal(eventMinigame({ rarity: 'rare', desc: 'Воцарение' }), null);
    assert.equal(normalizeSave({ epochLevel: 6 }).targetXP, 300);
    assert.equal(normalizeSave({}).gardenWaterUsed, 0);
});
