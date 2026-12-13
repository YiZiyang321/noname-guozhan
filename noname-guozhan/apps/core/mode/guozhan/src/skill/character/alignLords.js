import { _status, game, get, lib, ui } from "noname";
import base from "./index.js";

export const labels = {
	baka_yingzi_info: "①摸牌阶段，若摸牌数未固定，你可以额外摸一张牌。②你的手牌上限基数等于你的体力上限。",
	gzboyan_block: "驳言",
	gzweimeng_zongheng_info: "出牌阶段限一次，你可以获得一名其他角色的一张手牌，然后交给其一张手牌或装备区里的牌。",
};

export default {
	tianfu: {
		init: base.tianfu.init,
		mainSkill: true,
		inherit: "kanpo",
		position: "hes",
		prompt: "将一张黑色牌当【无懈可击】使用",
		viewAsFilter(player) {
			return !!_status.currentPhase?.isFriendOf?.(player) && player.hasCards("hes", { color: "black" });
		},
	},
	baka_hunshang: {
		...base.baka_hunshang,
		filter(event, player) {
			return player.hp <= 2;
		},
		async content(event, trigger, player) {
			await player.addTempSkills(player.hp <= 1 ? ["baka_yingzi", "baka_yinghun"] : ["baka_yingzi"]);
		},
	},
	wendao: {
		...base.wendao,
		async content(event, trigger, player) {
			const cards = game.filterPlayer().flatMap(current => current.getCards("ej", "taipingyaoshu"));
			if (cards.length) {
				const card = cards.randomGet();
				const owner = get.owner(card);
				player.line(owner, "green");
				await owner.discard({ cards: [card] });
				return;
			}
			const card = Array.from(ui.discardPile.childNodes)
				.filter(card => card.name === "taipingyaoshu")
				.randomGet();
			if (card) await player.gain({ cards: [card], animate: "gain2" });
		},
		ai: {
			order: 8.5,
			result: {
				player(player) {
					const holders = game.filterPlayer(current => current.hasCards("ej", "taipingyaoshu"));
					if (!holders.length) return 1;
					return holders.reduce((value, current) => value - get.attitude(player, current), 0) / holders.length;
				},
			},
		},
	},
	gzjili: {
		audio: 2,
		frequent: true,
		preHidden: true,
		locked: false,
		trigger: { player: "useCard" },
		filter(event, player) {
			return player.getHistory("useCard").length === player.getAttackRange();
		},
		async content(event, trigger, player) {
			if (_status.currentPhase !== player) player.tempBanSkill("gzjili", { player: "phaseBegin" });
			await player.draw(player.getHistory("useCard").length);
		},
		mod: {
			aiOrder(player, card, num) {
				if (!player.isPhaseUsing() || get.subtype(card) !== "equip1" || get.cardtag(card, "gifts")) return;
				// 换装备后再使用一张牌有机会再次触发，不把打出牌算进去。
				const range = player.getAttackRange() - player.getEquipRange() + player.getEquipRange([card]);
				if (range === player.getHistory("useCard").length + 2 && player.hasCard(other => get.subtype(other) !== "equip1" && player.getUseValue(other) > 0, "h")) return num + 10;
			},
		},
		ai: {
			threaten: 1.8,
			effect: {
				target_use(card, player, target, current) {
					if (current < 0 && get.tag(card, "respondShan") && target.getHistory("useCard").length + 1 === target.getAttackRange() && target.mayHaveShan(player)) {
						return [1, target.getAttackRange() / 2];
					}
				},
			},
		},
	},
	yusui: {
		audio: 2,
		preHidden: true,
		trigger: { target: "useCardToTargeted" },
		filter(event, player) {
			return event.player !== player && event.player.isIn() && get.color(event.card) === "black";
		},
		logTarget: "player",
		check(event, player) {
			const target = event.player;
			if (player.hp <= 1 || get.attitude(player, target) >= 0) return false;
			const extra = Math.max(0, target.countCards("h") - player.countCards("h")) + Math.max(0, target.countCards("e") - player.countCards("e"));
			return target.hp > player.hp || extra >= (player.hp > 2 ? 3 : 4);
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			await player.loseHp();
			if (!target.isIn() || !player.isIn()) return;
			// 两个区域都按失去体力后的同一时点计算，弃手牌引起的后续变化不重算装备差。
			const hand = Math.max(0, target.countCards("h") - player.countCards("h"));
			const equip = Math.max(0, target.countCards("e") - player.countCards("e"));
			const hp = target.hp - player.hp;
			let lose = hp > 0;
			if (lose && hand + equip > 0) {
				const cards = [hand && get.cnNumber(hand) + "张手牌", equip && get.cnNumber(equip) + "张装备区里的牌"].filter(Boolean).join("和");
				const result = await player
					.chooseControl({
						prompt: "玉碎，令" + get.translation(target) + "执行一项",
						controls: ["弃置" + cards, "失去" + hp + "点体力"],
						choice: hp * 2 > hand + equip ? 1 : 0,
					})
					.forResult();
				lose = result.index === 1;
			}
			if (lose) {
				await target.loseHp(hp);
				return;
			}
			if (hand) await target.chooseToDiscard({ position: "h", forced: true, selectCard: hand });
			if (equip && target.isIn()) await target.chooseToDiscard({ position: "e", forced: true, selectCard: equip });
		},
	},
	gzboyan: {
		audio: "boyan",
		enable: "phaseUse",
		usable: 1,
		filterTarget: lib.filter.notMe,
		async content(event, trigger, player) {
			const { target } = event;
			const num = Math.min(4, target.hp - target.countCards("h"));
			if (num > 0) await target.draw(num);
			if (target.isIn()) target.addTempSkill("gzboyan_block");
		},
		subSkill: { block: base.gzboyan.subSkill.block },
		ai: {
			order: 9,
			result: {
				target(player, target) {
					const num = Math.max(0, Math.min(4, target.hp - target.countCards("h")));
					if (get.attitude(player, target) >= 0) return num;
					return num - (target.hasCards("h") ? 1.5 : 0);
				},
			},
		},
	},
	gzfenglve: {
		audio: "refenglve",
		enable: "phaseUse",
		usable: 1,
		ai: base.gzfenglve.ai,
		filter(event, player) {
			return game.hasPlayer(target => player.canCompare(target));
		},
		filterTarget(card, player, target) {
			return player.canCompare(target);
		},
		async content(event, trigger, player) {
			const { target } = event;
			const result = await player.chooseToCompare(target).forResult();
			if (result.cancelled || result.tie || !player.isIn() || !target.isIn()) return;
			const from = result.bool ? target : player;
			const to = result.bool ? player : target;
			const position = result.bool ? "hej" : "he";
			const num = result.bool ? 2 : 1;
			let cards = from.getCards(position);
			if (cards.length > num) {
				const choice = await from.choosePlayerCard({ target: from, position, forced: true, selectButton: num, prompt: "交给" + get.translation(to) + get.cnNumber(num) + "张牌" }).forResult();
				cards = choice.cards;
			}
			if (cards?.length) await from.give(cards, to);
		},
	},
	gzanyong: {
		...base.gzanyong,
		usable: undefined,
		round: 1,
	},
};
