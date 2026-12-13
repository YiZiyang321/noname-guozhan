// SPDX-License-Identifier: GPL-3.0-only
// No rules, costs or actions are committed here. Only the caller can resolve a card.
import { decideRescue } from "./rescuePolicy.js";
import { createTactics } from "./tacticalAdapter.js";
import { draftRecords } from "./pairDraft.js";
const tracked = new Set(["tao", "jiu", "guohe", "shunshou", "juedou", "sha"]);
const count = n => Number.isSafeInteger(n) && n >= 0;
function seat(p) {
	const n = p.getSeatNum();
	if (!count(n) || n === 0 || n > 1024) throw Error("unassigned seat");
	return n;
}
function ally(a, b) {
	if (a === b) return true;
	if (a.identityShown !== true || b.identityShown !== true) return false;
	if (!a.identity || !b.identity || a.identity === "unknown" || b.identity === "unknown") return false;
	return a.isVictoryFriendOf(b) === true;
}

// Do not ask for other players' legal actions or inspect concealed cards.

export function remaining(actor, target, acted, players, includeKnown = false) {
	if (!acted.has(actor) || !players.includes(actor) || !players.includes(target)) return null;
	const result = [], visited = new Set(), ids = new Set([seat(actor)]);
	let q = actor.next;
	while (!acted.has(q)) {
		if (!q || visited.has(q) || !players.includes(q) || visited.size >= 15) return null;
		visited.add(q);
		if (!q.isOut() && q.isIn()) {
			const id = seat(q);
			if (ids.has(id)) return null;
			ids.add(id);
			// An eligible seat is still in the queue. It need not hold a playable card.
			if (q === target || ally(q, target)) {
				const slots = q.countCards("h");
				if (!count(slots) || slots > 60) return null;
				const visible = (includeKnown && q.getKnownCards ? q.getKnownCards(actor) : q.getShownCards?.()) ?? [];
				if (!Array.isArray(visible) || visible.length > slots || new Set(visible).size !== visible.length) return null;
				const known = visible.filter(c => c.name === "tao" || (q === target && c.name === "jiu")).length;
				const entry = { id: String(id), eligible: true, relation: q === target ? "self" : "ally", unknownSlots: slots - visible.length };
				if (known) entry.knownUnits = known;
				result.push(entry);
			}
		}
		q = q.next;
	}
	return result;
}

function download(payload) {
	const link = document.createElement("a");
	const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
	try {
		link.href = url;
		link.download = "guozhan-review.json";
		link.click();
	} finally {
		setTimeout(() => URL.revokeObjectURL(url), 30000);
	}
}

export function startReview(status, lib, game, get, ui) {
	const mode = get.config("gz_decision_review", "guozhan");
	if (!["shadow", "assist", "order", "analyze", "tactics"].includes(mode) || status.gzDecisionReview || status.connectMode ||
		status.video || status.playback || status.brawl || game.online || status.mode !== "normal" || get.mode() !== "guozhan") return;
	const windows = new WeakMap(), turns = new WeakMap(), chains = new WeakMap(), records = [];
	let nextChain = 0;
	let total = 0, stopped = false, failures = 0;
	const enabled = () => !stopped && !status.connectMode && !status.video && !status.playback && !game.online &&
		!status._aozhan && status.mode === "normal" && get.mode() === "guozhan" && !status.over;
	function record(data) {
		const row = { serial: ++total, ...data };
		if (records.length >= 256) {
			// Keep the decision inputs ahead of generic menu observations.
			const i = records.findIndex(r => r.kind === "card" || r.kind === "target");
			if (i < 0 && (row.kind === "card" || row.kind === "target")) return row;
			records.splice(Math.max(0, i), 1);
		}
		records.push(row);
		return row;
	}
	const tactics = mode === "analyze" || mode === "tactics" ? createTactics(status, lib, game, get, ui, enabled, record, mode === "tactics") : null;
	const draft = tactics ? draftRecords(game.players) : [];
	const adapter = {
		acceptSelf: tactics ? event => {
			try { return tactics.acceptSelf(event); } catch { failures++; return false; }
		} : undefined,
		selected: tactics ? (event, result) => {
			try { tactics.selected(event, result); } catch { failures++; }
		} : undefined,
		target: tactics ? (event, choices, scores, index) => {
			try {
				return tactics.target(event, choices, scores, index);
			} catch { failures++; return index; }
		} : undefined,
		bind(event, actor, target, acted) {
			try {
				if (enabled() && event?.type === "dying" && event.player === actor && event.dying === target && acted.has(actor))
					windows.set(event, { actor, target, group: acted, acted: new Set(acted) });
			} catch { failures++; }
		},
		endChain(group, target) {
			const chain = chains.get(group);
			if (!chain) return;
			chains.delete(group);
			try {
				const hp = target.hp;
				if (Number.isFinite(hp)) for (const row of records) {
					if (row.kind === "rescue" && row.chain === chain) row.endHp = hp;
				}
			} catch { failures++; }
		},
		unbind(event, result) {
			const w = windows.get(event);
			windows.delete(event);
			if (!w?.row) return;
			try {
				w.row.requestAccepted = result?.bool === true;
				// This proves the selection only. Damage/recovery events decide the outcome.
				w.row.selectedPeach = !w.row.requestAccepted || result.skill || result.cancel ? false :
					!result.cards || !result.targets || !result.card ? null :
					result.card.name === "tao" && result.cards.length === 1 && result.cards[0] === w.selected &&
					result.targets.length === 1 && result.targets[0] === w.target;
				w.row.resolvedHp = w.target.hp;
				if (tactics && w.row.score !== w.row.baseline) {
					tactics.metrics.rescored++;
					if (w.row.selectedPeach) tactics.metrics.donated++;
				}
			} catch { failures++; }
		},
		evaluate(event, target, first, second) {
			const w = windows.get(event);
			if (!w || w.target !== target || w.evaluating) {
				const value = first();
				return value <= 0 ? value : second();
			}
			let value;
			w.evaluating = true;
			try {
				value = first();
			} finally {
				w.evaluating = false;
			}
			const other = value <= 0 ? null : second();
			if (w.row) {
				w.row.effectUse = Number.isFinite(value) ? value : null;
				w.row.effect = Number.isFinite(other) ? other : null;
			}
			return value <= 0 ? value : other;
		},
		shortfall(actor, target, card, peaches) {
			try {
				if (!enabled()) return 0;
				const event = status.event, w = windows.get(event);
				if (!w?.evaluating || event._get_card || w.actor !== actor || w.target !== target || event.player !== actor || event.dying !== target ||
					event.name !== "chooseToUse" || event.type !== "dying" || event.skill || event.finished || event.forced ||
					actor === target || !actor.isIn() || !target.isIn() || actor.hp < 1 || target.hp >= 0 ||
					!ally(actor, target) || actor.isMad() || target.isMad() || target.hasSkillTag("revertsave") ||
					actor._trueMe || actor.isUnderControl?.(true)) return 0;
				const chosen = ui.selected.cards;
				if (ui.selected.targets.length !== 1 || ui.selected.targets[0] !== target ||
					!card || (card !== chosen[0] && (card.cards?.length !== 1 || card.cards[0] !== chosen[0])) ||
					card.name !== "tao" || chosen.length !== 1 || chosen[0].name !== "tao" ||
					!peaches.includes(chosen[0]) || peaches.length !== 1 || !actor.getCards("h").includes(chosen[0])) return 0;
				let later = remaining(actor, target, w.acted, game.players, !!tactics);
				if (!later) return 0;
				// Wansha during the actor's own turn blocks third-party peaches.
				if (status.currentPhase === actor && actor.hasSkill?.("wansha")) later = later.filter(q => q.relation === "self");
				w.selected = chosen[0];
				const context = { rulesKnown: true, orderKnown: true, actorId: String(seat(actor)),
					actorHp: actor.hp, targetHp: target.hp, relationship: "ally", ownPeaches: 1, later };
				const input = tactics ? tactics.rescue(context, target, actor) : context;
				const proposal = decideRescue(input);
				if (proposal.action === "fallback") return 0;
				const score = (mode === "assist" || mode === "tactics") && proposal.action === "save" ? 2 : 0;
				if (!chains.has(w.group)) chains.set(w.group, ++nextChain);
				if (!w.row) w.row = record({ kind: "rescue", chain: chains.get(w.group), target: seat(target), input, proposal, baseline: 0, score });
				else Object.assign(w.row, { input, proposal, score });
				return score;
			} catch { failures++; return 0; }
		},
		// Reuse existing order scores. Legacy trial modes keep their original narrow guards.
		order(event, choices, scores, ix, winner, check) {
			try {
				if (!enabled() || mode === "assist" || status.event !== event || event.result !== "ai" ||
					event.name !== "chooseToUse" || event.type !== "phase" || event.skill || event._backup || event._get_card ||
					event.forced || event.complexSelect || event.complexCard || event.complexTarget || event.filterOk ||
					event.nouse || event.chooseonly || event.finished || event._aiexclude?.length || event.isMine?.() || event.isOnline?.() ||
					game.notMe || game.chess || status.brawl || check !== get.cacheOrder || event.ai1 !== check || event.ai2 !== get.cacheEffectUse ||
					event.filterCard !== lib.filter.filterCard || event.filterTarget !== lib.filter.filterTarget ||
					event.selectTarget !== lib.filter.selectTarget || event.position !== "hs" ||
					event.selectCard?.[0] !== 1 || event.selectCard[1] !== 1 || ui.selected.cards.length || ui.selected.targets.length ||
					!(winner > 0) || scores[ix] !== winner || choices.length > 10 || (!tactics && choices.length < 2) || turns.has(event)) return ix;
				const actor = event.player, parent = event.getParent();
				if (actor !== status.currentPhase || actor === game.me || actor._trueMe || actor.isUnderControl(true) || actor.isMad() ||
					!actor.isIn() || parent?.name !== "phaseUse" || parent.player !== actor || actor.identityShown !== true ||
					!actor.identity || ["unknown", "ye"].includes(actor.identity)) return ix;
				if (tactics) return tactics.actions(event, choices, scores, ix, winner, check);
				const first = choices[ix], base = first?.name;
				if ((base !== "guohe" || winner !== 9) && (base !== "shunshou" || winner !== 7.5)) return ix;
				if (scores.some((n, j) => !Number.isFinite(n) || (j !== ix && n >= winner))) return ix;
				const enemies = game.players.filter(q => q !== actor && q.isIn() && !ally(actor, q));
				if (enemies.length !== 1) return ix;
				const target = enemies[0];
				if (!target.identityShown || !target.identity || ["unknown", "ye"].includes(target.identity) ||
					target.isUnseen(2) || target.isMad() || target.hp < 1 || target.countCards("h") !== 1 || target.countCards("ej")) return ix;
				const shown = target.getShownCards();
				if (shown.length > 1) return ix;
				const skills = target.getSkills();
				const emptyGuard = ["gz_kongcheng", "gzkongcheng", "new_kongcheng"].some(s => skills.includes(s));
				let want, reason, expected;
				if (emptyGuard) {
					if (shown.length && ["shan", "hufu"].includes(shown[0].name)) return ix;
					want = "sha"; reason = "before-kongcheng"; expected = 3.2;
				} else {
					if (base !== "guohe" || !shown.length || !["sha", "shan", "tao", "jiu", "wuzhong", "wuxie"].includes(shown[0].name)) return ix;
					want = "shunshou"; reason = "gain-visible"; expected = 7.5;
				}
				const alt = choices.findIndex(c => c?.name === want);
				if (alt < 0 || scores[alt] !== expected || scores.some((n, j) => j !== ix && j !== alt && n >= expected)) return ix;
				const second = choices[alt], hand = actor.getCards("h");
				if (![first, second].every(c => get.itemtype(c) === "card" && hand.includes(c) && c.name === get.name(c, actor) &&
					!c.nature && !c.viewAs && !c.isVirtual && !c.storage?.nowuxie)) return ix;
				const row = record({ kind: "order", actor: seat(actor), target: seat(target), original: base, proposed: want,
					reason, trial: mode === "order", changed: false, state: "candidate" });
				turns.set(event, { row, second, target });
				// Observation must not call target mods or run a second scoring pass.
				if (mode !== "order") return ix;
				row.state = "held";
				if (!(get.attitude(actor, target) < 0)) return ix;
				for (const card of [first, second]) {
					const virtual = get.autoViewAs(card, [card]);
					if (virtual.name !== card.name || virtual.nature || virtual.cards?.length !== 1 || virtual.cards[0] !== card) return ix;
					const range = event.selectTarget(virtual, actor);
					if (range?.[0] !== 1 || range[1] !== 1) return ix;
					const legal = game.players.filter(q => q.isIn() && lib.filter.cardAiIncluded(q) && event.filterTarget(virtual, actor, q));
					if (legal.length !== 1 || legal[0] !== target) return ix;
				}
				if (check(second) !== expected || status.event !== event || !enabled()) return ix;
				row.changed = true;
				row.state = "prioritized";
				return alt;
			} catch { failures++; return ix; }
		},
		endOrder(event, result) {
			if (tactics) {
				try { tactics.finish(event, result); } catch { failures++; }
				return;
			}
			const turn = turns.get(event);
			turns.delete(event);
			if (!turn) return;
			try {
				const { row, target, second } = turn;
				row.matched = result?.bool !== true || result.skill || result.cancel ? false :
					!result.card || !result.cards || !result.targets ? null :
					result.card.name === second.name && result.cards.length === 1 && result.cards[0] === second &&
					result.targets.length === 1 && result.targets[0] === target;
			} catch { failures++; }
		},
		// Observe positive evaluations only. Never rerun check() or assert commitment.
		observe(event, type, candidates, ix, accepted) {
			try {
				if (!enabled() || status.event !== event || event.name !== "chooseToUse" || event.type !== "phase" ||
					event.skill || event.forced || event.player !== status.currentPhase || !accepted) return;
				const p = event.player;
				if (!p.isIn() || p.isMad() || p._trueMe || p.isUnderControl?.(true)) return;
				const card = type === "card" ? candidates[ix] : ui.selected.cards.length === 1 ? ui.selected.cards[0] : null;
				if (!card || typeof card === "string" || !tracked.has(card.name) || !p.getCards("h").includes(card)) return;
				const facts = { kind: type, actor: seat(p), hp: p.hp, name: card.name, choices: candidates.length };
				if (type === "card") {
					if (ui.selected.cards.length || event.ai1 !== get.cacheOrder) return;
					facts.canSelectAttack = candidates.some(c => c && c.name === "sha");
					facts.allyAtOne = game.players.some(q => q !== p && q.isIn() && q.hp === 1 && ally(p, q));
				} else {
					if (ui.selected.targets.length || event.ai2 !== get.cacheEffectUse) return;
					facts.target = seat(candidates[ix]);
					facts.publicCandidates = candidates.map(q => ({ id: seat(q), hp: q.hp, count: q.countCards("h"),
						equipment: q.countCards("e"), ally: ally(p, q) ? true : null }));
				}
				record(facts);
			} catch { failures++; }
		}
	};
	function finish() {
		if (stopped) return;
		stopped = true;
		if (status.gzDecisionReview === adapter) Reflect.deleteProperty(status, "gzDecisionReview");
		if (status.connectMode || game.online || status.video || status.playback) return;
		const payload = { version: tactics ? 3 : 1, mode, total, dropped: total - records.length, failures, records, ...(tactics && { metrics: tactics.metrics, draft }) };
		try { ui.create.system("导出国战复盘", () => download(payload), true); } catch { /* Headless host. */ }
		return payload;
	}
	Object.defineProperty(status, "gzDecisionReview", { value: adapter, configurable: true });
	lib.onover.push(finish);
}
