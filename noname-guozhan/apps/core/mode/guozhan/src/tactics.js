// SPDX-License-Identifier: GPL-3.0-only
// Pure two-ply decision model. No player, DOM, game RNG or callbacks enter a search.
const round = n => Math.round(n * 1000) / 1000;
const limit = 240;

/** P(at least need hits) for draws without replacement, after known cards have been removed. */
export function atLeast(size, hits, draws, need = 1) {
	if (need <= 0) return 1;
	if (hits < need || draws < need || !size) return 0;
	if (draws > size - hits + need - 1) return 1;
	if (need === 1) {
		let no = 1;
		for (let i = 0; i < draws; i++) no *= (size - hits - i) / (size - i);
		return Math.max(0, Math.min(1, 1 - no));
	}
	return Math.min(1, Math.max(0, drawsByCount(size, hits, draws, need)[need]));
}

// The last bucket combines cases at and above the limit. One distribution
// covers every exchange in a duel, including partial replies to Wushuang.
function drawsByCount(size, hits, draws, need) {
	const d = Array(need + 1).fill(0);
	d[0] = 1;
	for (let i = 0; i < draws; ++i) {
		for (let k = Math.min(need - 1, i); k >= 0; --k) {
			const step = (d[k] * (hits - k)) / (size - i);
			d[k + 1] += step;
			d[k] -= step;
		}
	}
	return d;
}

function canPay(t, card, kind) {
	if (t.sealed) return false;
	if (t.dry && card.kind === "jiu") return kind === "sha" || t.convert || (t.blackDodge && card.black);
	if (card.kind === kind) return true;
	if (t.convert && (card.kind === "sha" || card.kind === "shan")) return true;
	return kind === "shan" && t.blackDodge && card.black;
}

function possibleHits(state, t, kind) {
	const p = state.pool;
	const wine = t.dry ? p.jiu : 0;
	const both = t.convert;
	let hits = both ? p.shan + p.sha + wine : kind === "shan" ? p.shan : p.sha + wine;
	if (kind === "shan" && t.blackDodge) {
		hits += both ? p.blackOther : p.blackNonDodge;
		if (both && t.dry) hits -= p.blackWine;
	}
	return hits;
}

function response(state, t, kind, need) {
	if (need <= 0) return 1;
	if (t.sealed) return 0;
	const visible = t.shown.filter(c => canPay(t, c, kind)).length;
	return atLeast(state.pool.size, possibleHits(state, t, kind), t.hidden, need - visible);
}

function without(t, cost, kind) {
	if (!cost) return t;
	const shown = t.shown.slice();
	let left = cost;
	// A card used to pay for a response cannot also be spent on the next action.
	for (let i = shown.length - 1; i >= 0 && left; --i) {
		if (canPay(t, shown[i], kind)) {
			shown.splice(i, 1);
			left--;
		}
	}
	const hidden = Math.max(0, t.hidden - left);
	return { ...t, hidden, shown, count: shown.length + hidden, peach: shown.filter(c => c.kind === "tao").length, wine: shown.filter(c => c.kind === "jiu").length };
}

// Each required dodge may be paid by a separate judgement. Enumerate at most four judgement patterns.
function dodgeCases(state, t, need) {
	const outcomes = new Map();
	const patterns = t.judgeDodge && !state.pierce ? 1 << need : 1;
	for (let held = 0; held <= need; held++) {
		const weight = (response(state, t, "shan", held) - (held === need ? 0 : response(state, t, "shan", held + 1))) / patterns;
		if (weight <= 0) continue;
		for (let mask = 0; mask < patterns; mask++) {
			let paid = 0,
				answered = 0;
			for (; answered < need; answered++) {
				if (mask & (1 << answered)) continue;
				if (paid === held) break;
				paid++;
			}
			const key = answered * 4 + paid;
			if (!outcomes.has(key)) outcomes.set(key, { p: 0, paid, answered });
			outcomes.get(key).p += weight;
		}
	}
	return [...outcomes.values()];
}

function benefit(t, amount, loss = false) {
	if (amount <= 0) return 0;
	// Entering dying creates an opportunity. It does not prove an elimination.
	const dying = amount >= t.hp;
	const rescue = !t.sealed && (t.peach > 0 || (t.wine > 0 && !t.noWine));
	const exposure = Math.min(t.hp, amount) * 2;
	const finish = dying ? (rescue ? 1.1 : 2.8) : t.hp - amount === 1 ? 0.45 : 0;
	const backlash = !loss && !dying && t.benefits ? 1.25 : 0;
	return (exposure + finish - backlash) * (t.priority ?? 1);
}

// Keep cancellation, card responses, damage modifiers and chained damage in engine order.
function hit(state, t, action, bonus) {
	const slash = action.name === "sha";
	const armor = !slash || !state.pierce;
	const wine = Number(slash && state.boost);
	const loss = state.pureLoss || t.pureLoss;
	const element = state.fireNext && !loss ? "fire" : action.element;
	let amount = 1 + wine + bonus;
	if (!loss) {
		if (state.fireNext) amount++;
		if (slash && action.heart && t.heartBonus) amount++;
		if (armor && t.vine && element === "fire") amount++;
		if (t.dry) amount -= wine;
		if (t.renown && state.partial) amount--;
		if (armor && t.cap) amount = Math.min(1, amount);
		if (armor && t.preventElement && element) amount = 0;
		if (t.guard && !t.count) amount--;
	}
	amount = Math.max(0, amount);
	const chained = !!(!loss && amount && element && t.linked);
	let swing = benefit(t, amount, loss),
		stop = false;
	if (chained) {
		for (const q of state.linked) {
			if (q.seat === t.seat) continue;
			let ripple = amount;
			if (!q.pureLoss) {
				if (q.vine && element === "fire") ripple++;
				if (slash && action.heart && q.heartBonus) ripple++;
				if (q.renown && state.partial) ripple--;
				if (q.cap) ripple = Math.min(1, ripple);
				if (q.preventElement) ripple = 0;
				if (q.guard && !q.count) ripple--;
			}
			if (q.seat === state.actor && ripple >= q.hp) stop = true;
			swing += q.side * benefit(q, ripple, q.pureLoss);
		}
	}
	return { target: { ...t, hp: t.hp - amount }, swing, hit: amount, chained, stop, fireUsed: !loss && state.fireNext };
}

function control(t, name) {
	// Only model a guaranteed removal. With multiple zones or on-loss abilities
	// the engine must still choose which card is actually lost.
	if (t.stripArmor && t.otherZones && !t.count) {
		const healing = Number(t.cap && t.hp < t.limit);
		const target = { ...t, hp: t.hp + healing, otherZones: false, stripArmor: false, cap: false, blackGuard: false, vine: false, judgeDodge: t.innateDodge, cancelFire: false };
		return [{ p: 1, value: 0.65 + (name === "shunshou" ? 0.82 : 0) - 2 * healing, target }];
	}
	if (t.otherZones || !t.count) return [];
	const options = [];
	// A mixed hand is integrated over its possible losses, never over the true list of concealed cards.
	const outcome = (probability, kind, target) => {
		const rare = kind === "tao" || (kind === "jiu" && t.hp <= 1 && !t.noWine);
		const gain = name === "shunshou" ? (rare ? 1.3 : 0.82) : 0;
		const value = 0.35 + gain + (rare ? 0.65 : 0) + (t.next ? 0.12 : 0) - (t.loseBenefit ? 0.45 : 0);
		options.push({ p: probability, value, target, gain: name === "shunshou" ? kind : undefined });
	};
	if (t.hidden) outcome(t.hidden / t.count, "unknown", { ...t, hidden: t.hidden - 1, count: t.count - 1 });
	for (const [i, c] of t.shown.entries()) {
		const shown = t.shown.filter((_, j) => j !== i);
		outcome(1 / t.count, c.kind, { ...t, shown, count: t.count - 1, peach: t.peach - Number(c.kind === "tao"), wine: t.wine - Number(c.kind === "jiu") });
	}
	return options;
}

function duel(state, t, action) {
	const need = state.double ? 2 : 1,
		reply = t.double ? 2 : 1;
	const blocked = state.directNext || t.sealed;
	const ceiling = need * (Math.floor(state.slashes / reply) + 1);
	const known = blocked ? 0 : Math.min(ceiling, t.shown.filter(c => canPay(t, c, "sha")).length);
	const cap = blocked ? 0 : Math.min(ceiling - known, t.hidden);
	const weights = cap ? drawsByCount(state.pool.size, possibleHits(state, t, "sha"), t.hidden, cap) : [1];
	const branches = [];
	for (const [extra, p] of weights.entries()) {
		if (p <= 0) continue;
		const paid = known + extra;
		const after = without(t, paid, "sha");
		const spent = Math.min(state.slashes, Math.floor(paid / need) * reply);
		const price = 0.68 + (spent - paid) * 0.62;
		if (paid === ceiling) {
			branches.push({ p, value: -price - (state.hp <= 1 ? 4.8 : 2.1), stop: true, target: after });
		} else {
			const result = hit(state, after, action, 0);
			branches.push({ ...result, p, spent, value: result.swing - price });
		}
	}
	return branches;
}

function slash(state, t, action) {
	if (state.usedSlash || !state.slashes) return [];
	const converted = !!action.material;
	if (converted ? !state.dodges : !state.plainSlashes) return [];
	const scarce = state.convert && state.slashes === 1 && state.hp <= 2;
	let price = scarce ? 1.4 : converted ? 0.22 : 0.68;
	// An active armor can cancel the card before any dodge is requested.
	const blocked = (t.cancelFire && action.element === "fire") || (!state.pierce && ((t.vine && !action.element) || (t.blackGuard && action.black)));
	const noTaxCard = t.tax && state.basics < 2;
	if (blocked || noTaxCard) return [{ p: 1, value: -price, target: t, spent: 1, cancelled: true }];
	if (t.tax) price += state.plainSlashes > 1 ? 0.65 : state.dodges > 1 ? 0.8 : state.hp <= 2 ? 1.8 : 1.05;
	const low = state.archer && t.count <= state.hand - 1 + Number(converted);
	const high = state.archer && t.hp >= state.hp;
	const bonus = Number(high && (!low || t.hp <= 1 || !t.count));
	const direct = state.directNext || (low && !bonus);
	const need = state.double ? 2 : 1;
	const cases = direct ? [{ p: 1, paid: 0, answered: 0 }] : dodgeCases(state, t, need);
	return cases.map(({ p, paid, answered }) => {
		const after = without(t, paid, "shan");
		const expense = price - 0.76 * paid + Number(t.retaliate && answered > 0);
		const extra = t.tax && (state.plainSlashes > Number(!converted) || (state.convert && state.dodges > Number(converted)));
		const spent = 1 + Number(extra);
		if (answered === need) return { p, value: -expense, target: after, spent };
		const result = hit(state, after, action, bonus);
		return { ...result, p, value: result.swing - expense, spent };
	});
}

function transition(state, t, action) {
	if (action.name === "jiu") {
		if (state.boost || !state.slashes || !state.wines) return [];
		const reserve = state.hp <= 1 && state.wines === 1 && !state.peaches;
		return [{ p: 1, value: reserve ? -2.25 : -0.74, boost: true }];
	}
	if (!t || t.hp < 1) return [];
	if (action.name === "guohe" || action.name === "shunshou") return control(t, action.name);
	return action.name === "sha" ? slash(state, t, action) : duel(state, t, action);
}

function advance(view, move, b) {
	const slash = move.name === "sha",
		wine = move.name === "jiu";
	const linked = b.chained ? [] : b.target?.linked ? view.linked.map(q => (q.seat === move.to ? { ...b.target, side: q.side } : q)) : view.linked;
	// A duel consumes responses, never an active slash use. A known stolen
	// card can pay a subsequent response. Unknown draws add hand size only.
	const stolen = move.name === "shunshou";
	const gain = b.gain === "jiu" && view.dry ? "sha" : b.gain;
	const spent = b.spent || 0;
	const plainPaid = Math.min(view.plainSlashes, spent - Number(!!move.material));
	const convertedPaid = spent - plainPaid;
	const plainSlashes = view.plainSlashes - plainPaid + Number(gain === "sha");
	const dodges = view.dodges - convertedPaid + Number(gain === "shan");
	const responses = move.name === "juedou" ? spent : 0;
	const draws = responses ? convertedPaid : Number(!!move.material);
	const tax = Number(slash && b.target?.tax && !b.cancelled);
	return {
		...view,
		linked,
		hand: view.hand - 1 - responses - tax + Number(stolen) + draws,
		wines: view.wines - Number(wine) + Number(gain === "jiu"),
		peaches: view.peaches + Number(gain === "tao"),
		basics: view.basics - Number(wine) - Number(slash) - responses - tax + Number(["sha", "shan", "jiu", "tao"].includes(gain)),
		slashes: plainSlashes + (view.convert ? dodges : 0),
		plainSlashes,
		dodges,
		usedSlash: slash,
		boost: wine || (view.boost && !slash),
		directNext: false,
		fireNext: view.fireNext && !b.fireUsed,
	};
}

/**
 * Compare first moves with the best continuation after each observable response.
 * Only fixed numeric counters, public flags and opaque move indices enter the search.
 * Stock scores and the stock winner are deliberately absent. They can only decide a fallback outside this module.
 * @param {object} view One seat's restricted observation.
 */
export function chooseLine(view) {
	const { moves, targets } = view;
	if (!moves.length || moves.length > 12 || targets.length > 8) return null;
	let work = 0;
	const lines = [];
	for (const move of moves) {
		const t = targets.find(x => x.seat === move.to);
		const branches = transition(view, t, move);
		if (!branches.length) continue;
		let value = 0,
			immediate = 0,
			probability = 0,
			next = null,
			weight = 0;
		for (const b of branches) {
			let best = 0,
				continuation = null;
			if (!b.stop) {
				const after = advance(view, move, b);
				for (const other of moves) {
					if (other.id === move.id || other.name === "jiu" || (other.name === "sha" && after.usedSlash)) continue;
					if (++work > limit) return null;
					const q = other.to === move.to ? b.target : targets.find(x => x.seat === other.to);
					if (b.chained && q?.linked && q.seat !== move.to) continue;
					const trial = transition(after, q, other);
					const sum = trial.reduce((score, row) => score + row.p * row.value, 0);
					if (sum > best) {
						best = sum;
						continuation = other;
					}
				}
			}
			if (b.p > weight) {
				weight = b.p;
				next = continuation;
			}
			if (b.hit > 0) probability += b.p;
			immediate += b.p * b.value;
			value += b.p * (b.value + 0.91 * best);
		}
		if (!Number.isFinite(value)) return null;
		lines.push({ id: move.id, to: move.to, value: round(value), immediate: round(immediate), pHit: round(probability), follow: next && { id: next.id, to: next.to } });
	}
	if (!lines.length) return null;
	lines.sort((a, b) => b.value - a.value || a.id - b.id || a.to - b.to);
	const first = lines[0];
	const stop = first.value < -0.28 && view.canStop;
	return { id: stop ? -1 : first.id, to: stop ? 0 : first.to, work, lines };
}
