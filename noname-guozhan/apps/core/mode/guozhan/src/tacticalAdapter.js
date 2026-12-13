// SPDX-License-Identifier: GPL-3.0-only
import { chooseLine } from "./tactics.js";

const supported = new Set(["sha", "juedou", "shunshou", "guohe", "jiu"]);
const clock = () => performance.now();
const validSeat = n => Number.isInteger(n) && n > 0 && n <= 16;
const blackSuit = suit => suit === "spade" || suit === "club";
const basicNames = new Set(["sha", "shan", "tao", "jiu"]);

function countCard(counts, name, suit, step) {
	counts.size += step;
	if (basicNames.has(name)) counts[name] += step;
	if (!blackSuit(suit) || name === "shan") return;
	counts.blackNonDodge += step;
	if (name !== "sha") counts.blackOther += step;
	if (name === "jiu") counts.blackWine += step;
}

/** Count the published deck list, never the live pile, its order or concealed cards. */
export function deckCounts(list) {
	const counts = { size: 0, shan: 0, sha: 0, tao: 0, jiu: 0, blackNonDodge: 0, blackOther: 0, blackWine: 0 };
	for (const row of list) countCard(counts, row[2], row[0], 1);
	return counts;
}

function subtract(pool, cards) {
	for (const c of cards) countCard(pool, c.name, c.suit, -1);
}

// Convert only public, active effects. Hidden or unavailable skills never enter the descriptor.
function describe(q, actor, source, shownCards) {
	const count = q.countCards("h");
	const skills = q.getSkills();
	const armor = q.getEquip(2)?.name;
	const otherZones = q.countCards("ej");
	const stripArmor = !count && otherZones === 1 && ["renwang", "bagua", "baiyin", "tengjia", "minguangkai"].includes(armor) && !skills.some(s => ["gzxiaoji", "decadexuanfeng", "tuntian"].includes(s));
	const dry = skills.includes("rejinjiu");
	const sealed = skills.includes("new_yijue_seal");
	const shown = shownCards.map(c => ({ kind: basicNames.has(c.name) ? c.name : "other", black: blackSuit(c.suit) }));
	shown.sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : Number(a.black) - Number(b.black)));
	return {
		seat: q.getSeatNum(),
		hp: q.hp,
		count,
		hidden: count - shown.length,
		shown,
		linked: q.isLinked(),
		peach: shown.filter(c => c.kind === "tao").length,
		wine: shown.filter(c => c.kind === "jiu").length,
		otherZones: !!otherZones,
		stripArmor,
		...(stripArmor && { innateDodge: skills.includes("bazhen"), limit: q.maxHp }),
		dry,
		noWine: dry || source.includes("rejinjiu"),
		sealed,
		heartBonus: sealed && q.getStorage("new_yijue_seal").includes(actor),
		tax: skills.includes("xiangle"),
		pureLoss: skills.includes("gangzhi"),
		renown: skills.includes("gzmingshi"),
		guard: skills.includes("gz_kongcheng"),
		convert: skills.includes("new_longdan"),
		blackDodge: skills.includes("reqingguo"),
		double: skills.includes("gzwushuang"),
		benefits: ["gzyiji", "gzjieming", "gz_jianxiong", "refankui", "reganglie"].some(k => skills.includes(k)),
		loseBenefit: skills.includes("tuntian"),
		retaliate: skills.includes("releiji"),
		judgeDodge: armor === "bagua" || (!armor && skills.includes("bazhen")),
		vine: armor === "tengjia",
		cancelFire: armor === "minguangkai",
		preventElement: armor === "taipingyaoshu",
		blackGuard: armor === "renwang",
		cap: armor === "baiyin",
	};
}

// Only accept a conversion whose single material and resulting card are both unambiguous.
// The engine still owns skill activation, payment and subsequent draws.
function describeChoice(entry, actor, hand, get, lib) {
	if (entry === "new_longdan_sha") {
		const cards = hand.filter(c => get.name(c, actor) === "shan");
		const skill = lib.skill[entry];
		if (cards.length !== 1 || skill?.viewAs?.name !== "sha" || skill.filterCard?.name !== "shan" || !actor.getSkills().includes("new_longdan")) return null;
		return { card: get.autoViewAs(skill.viewAs, cards), physical: cards[0], skill: entry };
	}
	if (!supported.has(entry?.name) || get.itemtype(entry) !== "card" || !hand.includes(entry) || entry.name !== get.name(entry, actor) || entry.isVirtual || entry.viewAs || entry.storage?.nowuxie) return null;
	return { card: get.autoViewAs(entry, [entry]), physical: entry };
}

function snapshot(actor, event, choices, deck, game, get, lib, expired) {
	const hand = actor.getCards("h");
	const own = actor.getSkills();
	const pool = { ...deck };
	subtract(pool, hand);
	const targets = [],
		linked = [],
		enemies = new Map(),
		seen = new Set(),
		materials = new Map(),
		sizes = new Map();
	const players = game.players.filter(q => q.isIn());
	const known = q => q === actor || (q.identityShown === true && q.identity && !["unknown", "ye"].includes(q.identity) && !q.isMad());
	for (const q of players) if (known(q)) sizes.set(q.identity, (sizes.get(q.identity) || 0) + 1);
	const max = Math.max(...sizes.values()),
		ourSize = sizes.get(actor.identity);
	let uncertainChain = false,
		alliedZone = false,
		canStop = true;
	for (const q of players) {
		if (expired()) return null;
		const seat = q.getSeatNum();
		if (!validSeat(seat) || seen.has(seat)) return null;
		seen.add(seat);
		// Query the engine's viewer-scoped knowledge, including actual inspections.
		// Neither the opposing hand nor its filters enter the policy.
		const shown = q === actor ? hand : q.getKnownCards(actor);
		if (q !== actor) subtract(pool, shown);
		subtract(pool, q.getCards("ej"));
		// Unidentified opponents contribute known cards only, never their concealed identities or skills.
		if (!known(q)) {
			canStop = false;
			if (q.isLinked()) uncertainChain = true;
			continue;
		}
		const foe = q !== actor && !actor.isVictoryFriendOf(q);
		// Keep a weaker faction in play when another publicly holds at least half the table.
		const neutral = foe && max * 2 >= players.length && max > ourSize && sizes.get(q.identity) < max;
		if (neutral) canStop = false;
		if (q !== actor && !foe && q.countCards("ej")) alliedZone = true;
		if (!foe && !q.isLinked()) continue;
		const info = describe(q, actor, own, shown);
		if (!Number.isFinite(info.hp) || info.hp < 1 || info.count > 36 || info.hidden < 0 || info.shown.length > 10) return null;
		if (foe && max > ourSize && sizes.get(q.identity) === max) info.priority = 1.15;
		if (info.linked) linked.push({ ...info, side: neutral ? -0.4 : foe ? 1 : -1 });
		if (!foe || neutral) continue;
		info.next = q === actor.next;
		targets.push(info);
		enemies.set(info.seat, q);
	}
	if (pool.size < 1 || Object.values(pool).some(n => n < 0 || n > pool.size) || pool.size < pool.sha + pool.shan + pool.tao + pool.jiu) return null;
	if (!targets.length || targets.some(t => t.hidden > pool.size)) return null;
	const moves = [],
		viewed = new Set();
	// Order and grouping are functions of our own menu and public effects, never of a stock AI score.
	for (const [id, entry] of choices.entries()) {
		if (expired()) return null;
		const desc = describeChoice(entry, actor, hand, get, lib);
		if (!desc) {
			canStop = false;
			continue;
		}
		const { card, skill } = desc;
		const name = card.name,
			element = card.nature || "";
		const black = get.color(card, actor) === "black";
		const heart = get.suit(card, actor) === "heart";
		const self = name === "jiu";
		// An omitted friendly target can still benefit from losing a delayed trick or equipment.
		if (alliedZone && (name === "guohe" || name === "shunshou")) canStop = false;
		const range = event.selectTarget(card, actor);
		const exact = self ? range?.[0] === -1 && range[1] === -1 : range?.[0] === 1 && range[1] === 1;
		if (!exact || !["", "fire", "thunder"].includes(element) || (uncertainChain && (element || own.includes("gz_jiedu_fire"))) || (skill && !lib.filter.filterCard(card, actor, event))) {
			canStop = false;
			continue;
		}
		const sensitive = name === "sha";
		const key = [name, element, !!skill, sensitive && black && targets.some(t => t.blackGuard), sensitive && heart && [...targets, ...linked].some(t => t.heartBonus)].join("/");
		if (viewed.has(key)) continue;
		if (viewed.size >= 4) {
			canStop = false;
			continue;
		}
		viewed.add(key);
		materials.set(id, desc);
		if (self) {
			if (event.filterTarget(card, actor, actor)) moves.push({ id, name, to: actor.getSeatNum() });
			continue;
		}
		const options = targets.filter(t => {
			if ((name === "guohe" || name === "shunshou") && !t.stripArmor && (t.otherZones || !t.count)) {
				if (t.otherZones) canStop = false;
				return false;
			}
			const q = enemies.get(t.seat);
			return lib.filter.cardAiIncluded(q) && event.filterTarget(card, actor, q);
		});
		if (options.length > 3) canStop = false;
		options.sort((a, b) => a.hp - b.hp || Number(b.guard && b.count === 1) - Number(a.guard && a.count === 1) || a.count - b.count || a.seat - b.seat);
		for (const t of options.slice(0, 3)) moves.push({ id, name, to: t.seat, element, black, heart, ...(skill && { material: "shan" }) });
	}
	if (!moves.length) return null;
	const n = name => hand.reduce((k, c) => k + Number(get.name(c, actor) === name), 0);
	const plainSlashes = n("sha"),
		dodges = n("shan"),
		convert = own.includes("new_longdan");
	const view = { actor: actor.getSeatNum(), hp: actor.hp, hand: hand.length, pool, targets, linked, moves, plainSlashes, slashes: plainSlashes + (convert ? dodges : 0), basics: hand.filter(c => get.type(c, undefined, actor) === "basic").length, wines: n("jiu"), peaches: n("tao"), dodges, convert, dry: own.includes("rejinjiu"), boost: own.includes("jiu"), pierce: actor.getEquip(1)?.name === "qinggang", double: own.includes("gzwushuang"), archer: own.includes("xinliegong"), fireNext: own.includes("gz_jiedu_fire"), directNext: own.includes("gz_jiedu_direct"), pureLoss: own.includes("gangzhi"), partial: actor.isUnseen(2), canStop: canStop && hand.length <= actor.hp };
	return { view, enemies, materials };
}

/** Bind a bounded, synchronous policy to the current phase. Selection and resolution remain engine operations. */
export function createTactics(status, lib, game, get, ui, enabled, record, trial) {
	const deck = deckCounts(lib.guozhanPile);
	const pending = new WeakMap();
	const metrics = { considered: 0, modeled: 0, planned: 0, changed: 0, targetChanged: 0, matched: 0, stopped: 0, expired: 0, confirmed: 0, vetoes: 0, interventions: 0, adopted: 0, rescored: 0, donated: 0 };
	const intervene = turn => {
		if (!turn.intervened) metrics.interventions++;
		turn.intervened = true;
	};
	const actions = (event, choices, scores, index) => {
		metrics.considered++;
		if ((!supported.has(choices[index]?.name) && choices[index] !== "new_longdan_sha") || scores.some(n => !Number.isFinite(n)) || pending.has(event)) return index;
		metrics.modeled++;
		const started = clock();
		const actor = event.player;
		const expired = () => clock() - started > 30;
		const state = snapshot(actor, event, choices, deck, game, get, lib, expired);
		const ready = clock();
		if (!state || expired()) {
			if (expired()) metrics.expired++;
			return index;
		}
		const { view, enemies, materials } = state;
		const plan = chooseLine(view);
		const computed = clock();
		const late = computed - ready > 8 || expired();
		if (late) metrics.expired++;
		if (!plan) return index;
		metrics.planned++;
		const move = view.moves.find(m => m.id === plan.id);
		const desc = materials.get(plan.id);
		const card = desc?.physical;
		const target = move?.name === "jiu" ? actor : enemies.get(plan.to);
		const row = record({ kind: "tactics", trial, view, initialCard: index, plan, changed: false, state: "observed", captureMs: Math.round((ready - started) * 1000) / 1000, computeMs: Math.round((computed - ready) * 1000) / 1000 });
		const turn = { actor, target, card, skill: desc?.skill, name: move?.name, row };
		pending.set(event, turn);
		const duration = () => (row.ms = Math.round((clock() - started) * 1000) / 1000);
		const valid = () => status.event === event && enabled() && actor === status.currentPhase && !event.finished && !event.skill && !ui.selected.cards.length && !ui.selected.targets.length;
		if (!trial || !valid()) {
			duration();
			return index;
		}
		const pass = plan.id === -1;
		const current = plan.lines.find(m => m.id === index);
		const wine = move?.name === "jiu" && plan.lines[0]?.follow && plan.lines[0].value >= 0.25;
		// Do not interrupt a stock action outside the comparable public set. Recheck actual ownership before changing the index.
		if (!current || (!pass && (!card || !target?.isIn() || !actor.getCards("h").includes(card) || (scores[plan.id] <= 0 && !(scores[plan.id] === 0 && wine))))) {
			row.state = "invalid";
			duration();
			return index;
		}
		const elapsed = duration();
		if (!valid() || late || elapsed > 30) {
			if (!late && elapsed > 30) metrics.expired++;
			row.state = "fallback";
			return index;
		}
		if (!pass && plan.id !== index && plan.lines[0].value - current.value < 0.15) {
			row.state = "close";
			return index;
		}
		turn.active = true;
		row.changed = plan.id !== index;
		if (row.changed) {
			metrics.changed++;
			intervene(turn);
		}
		if (pass) metrics.stopped++;
		row.state = pass ? "stop" : "proposed";
		return plan.id;
	};
	return {
		metrics,
		actions,
		rescue(input, target, actor) {
			const peachRate = deck.tao / deck.size;
			const dry = q => q?.identityShown === true && q.getSkills().includes("rejinjiu");
			const wineAllowed = !dry(target) && !dry(status.currentPhase);
			const later = input.later.map(s => {
				const q = s.relation === "self" ? target : game.players.find(p => p.getSeatNum() === Number(s.id));
				if (q?.identityShown === true && q.getSkills().includes("new_yijue_seal")) return { ...s, rate: 0, unknownSlots: 0, knownUnits: 0 };
				if (s.relation !== "self") return { ...s, rate: peachRate };
				if (wineAllowed) return { ...s, rate: (deck.tao + deck.jiu) / deck.size };
				// A publicly active wine ban also invalidates a shown wine. Only count real, visible peaches.
				const next = { ...s, rate: peachRate };
				if (s.knownUnits) next.knownUnits = target.getKnownCards(actor).filter(c => c.name === "tao").length;
				return next;
			});
			return { ...input, later, peachRate };
		},
		acceptSelf(event) {
			const turn = pending.get(event);
			if (!turn?.active || !enabled() || status.event !== event || event.finished || event.skill || event.player !== status.currentPhase || event.player !== turn.actor || turn.card?.name !== "jiu" || ui.selected.cards.length !== 1 || ui.selected.cards[0] !== turn.card || ui.selected.targets.length !== 1 || ui.selected.targets[0] !== turn.actor) return false;
			const { plan, view } = turn.row;
			const line = plan.lines.find(l => l.id === plan.id);
			if (!line?.follow || line.value < 0.25 || !view.moves.some(m => m.id === line.follow.id && m.name === "sha")) return false;
			turn.row.selfConfirmed = true;
			intervene(turn);
			metrics.confirmed++;
			return true;
		},
		target(event, candidates, scores, index) {
			const turn = pending.get(event);
			if (!turn) return index;
			const { actor, target, card, row } = turn;
			const id = candidates.indexOf(target);
			row.initialTarget = candidates[index]?.getSeatNum();
			if (!turn.active || id === index) return index;
			// Only select an already checked target. No extra search runs after the engine has selected a card.
			if (id < 0 || !enabled() || status.event !== event || (event.skill || undefined) !== turn.skill || event.finished || event.player !== actor || actor !== status.currentPhase || ui.selected.cards.length !== 1 || ui.selected.cards[0] !== card || ui.selected.targets.length || !target?.isIn() || !(scores[id] > 0) || !Number.isFinite(scores[id])) {
				row.targetState = "veto";
				metrics.vetoes++;
				return index;
			}
			const { plan, view } = row;
			const before = plan.lines.find(l => l.id === plan.id && l.to === row.initialTarget);
			const original = view.targets.find(q => q.seat === row.initialTarget);
			if (!original || !before) {
				row.targetState = "outside";
				return index;
			}
			if (plan.lines[0].value - before.value < 0.15) {
				row.targetState = "close";
				return index;
			}
			row.targetChanged = true;
			intervene(turn);
			row.targetState = "proposed";
			metrics.targetChanged++;
			return id;
		},
		selected(event, result) {
			const turn = pending.get(event);
			if (!turn || turn.row.accepted !== undefined) return;
			const { row, target, card } = turn;
			row.accepted = result?.bool === true;
			row.matched = row.plan.id === -1 ? result?.bool === false : row.accepted && (result.skill || undefined) === turn.skill && !result.cancel && result.cards?.length === 1 && result.cards[0] === card && result.targets?.length === 1 && result.targets[0] === target;
			if (row.accepted) row.actual = { name: result.card?.name, seats: result.targets?.map(q => q.getSeatNum()) };
			if (row.matched) metrics.matched++;
			if (row.matched && turn.intervened) metrics.adopted++;
		},
		finish(event, result) {
			const turn = pending.get(event);
			if (!turn) return;
			if (turn.row.accepted === undefined) this.selected(event, result);
			turn.row.finalTargets = result?.targets?.map(q => q.getSeatNum());
			pending.delete(event);
		},
	};
}
