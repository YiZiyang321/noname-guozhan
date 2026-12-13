import { game, get, lib, ui, _status } from "noname";
import rest from "./rest.js";
import legacyWei from "./legacyWei.js";

export const labels = {
	new_yijue_seal: "义绝",
	fangquan_pass: "放权",
};

// 「鬼才」沿用原国战改判流程，由司马懿选牌。只与「缓释」共用打出和替换判定牌的步骤。
const guicai = { ...rest.gzhuanshi, ...legacyWei.gzguicai };
delete guicai.inherit;

export default {
	new_yijue: {
		audio: "yijue",
		enable: "phaseUse",
		usable: 1,
		filterTarget(card, player, target) {
			return target !== player && target.hasCards("h");
		},
		filterCard: lib.filter.cardDiscardable,
		position: "he",
		async content(event, trigger, player) {
			const target = event.target;
			if (!target.hasCards("h")) return;
			const { cards } = await target
				.chooseCard({
					prompt: "义绝，展示一张手牌",
					position: "h",
					forced: true,
					ai: card => (get.color(card) === "red" && get.player().isDamaged() ? 8 : 0) - get.value(card),
				})
				.forResult();
			if (!cards?.length) return;
			await target.showCards(cards);
			if (get.color(cards[0], target) === "black") {
				if (!target.hasSkill("fengyin")) target.addTempSkill("fengyin");
				target.addTempSkill("new_yijue_seal");
				target.markAuto("new_yijue_seal", [player]);
			} else if (get.color(cards[0], target) === "red") {
				await player.gain({ cards, source: target, animate: "give", bySelf: true });
				if (
					target.isDamaged() &&
					(await player
						.chooseBool({
							prompt: `义绝，是否令${get.translation(target)}回复1点体力？`,
							choice: get.recoverEffect(target, player, player) > 0,
						})
						.forResultBool())
				)
					await target.recover();
			}
		},
		subSkill: {
			seal: {
				charlotte: true,
				mark: true,
				marktext: "绝",
				onremove: true,
				intro: { content: "本回合不能使用或打出手牌，非锁定技失效，受到来自$的红桃【杀】伤害加1点。" },
				mod: {
					cardEnabled2(card) {
						if (get.position(card) === "h") return false;
					},
				},
				trigger: { player: "damageBegin1" },
				filter(event, player) {
					return event.card?.name === "sha" && get.suit(event.card) === "heart" && player.getStorage("new_yijue_seal").includes(event.source);
				},
				forced: true,
				popup: false,
				async content(event, trigger, player) {
					trigger.num++;
				},
			},
		},
		check: card => 7 - get.value(card),
		ai: {
			order: 8,
			result: {
				target(player, target) {
					return get.attitude(player, target) > 0 && target.isDamaged() ? 0.5 : -1;
				},
			},
		},
	},
	fangquan: {
		audio: 2,
		trigger: { player: "phaseUseBefore" },
		preHidden: true,
		async cost(event, trigger, player) {
			event.result = await player
				.chooseBool({
					prompt: get.prompt2(event.skill),
					choice: player.hasDiscardableCards(player, "h") && player.countCards("h") <= player.hp + 1 && game.hasPlayer(current => current !== player && get.attitude(player, current) > 0),
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			trigger.cancel();
			player.addTempSkill("fangquan_pass");
			player.addMark("fangquan_pass", 1, false);
		},
		subSkill: {
			pass: {
				charlotte: true,
				onremove: true,
				trigger: { player: "phaseEnd" },
				getIndex: (event, player) => player.countMark("fangquan_pass"),
				filter(event, player) {
					return player.hasDiscardableCards(player, "h") && game.hasPlayer(target => target !== player);
				},
				async cost(event, trigger, player) {
					event.result = await player
						.chooseCardTarget({
							prompt: "放权，是否弃置一张手牌，令一名其他角色进行一个额外回合？",
							position: "h",
							filterCard: lib.filter.cardDiscardable,
							filterTarget: lib.filter.notMe,
							ai1: card => 9 - get.value(card),
							ai2: target => (target.isTurnedOver() ? 0 : get.attitude(get.player(), target) * get.threaten(target)),
						})
						.forResult();
				},
				async content(event, trigger, player) {
					const cost = player.discard({ cards: event.cards });
					await cost;
					const target = event.targets[0];
					// 插入的回合在本回合结束后才开始。
					if (cost.done?.hs?.length && target.isIn()) target.insertPhase("fangquan");
				},
			},
		},
	},
	rejieyin: {
		audio: 2,
		enable: "phaseUse",
		usable: 1,
		position: "he",
		discard: false,
		lose: false,
		delay: false,
		filterCard(card, player) {
			if (get.position(card) === "e") return game.hasPlayer(target => target.hasSex("male") && target.canEquip(card));
			return lib.filter.cardDiscardable(card, player, "rejieyin");
		},
		filterTarget(card, player, target) {
			const selected = ui.selected.cards[0];
			return !!selected && target.hasSex("male") && (get.position(selected) !== "e" || target.canEquip(selected));
		},
		async content(event, trigger, player) {
			const target = event.target,
				card = event.cards[0];
			if (get.position(card) === "e") {
				player.$give(event.cards, target, false);
				await target.equip(card);
			} else {
				const discard = player.discard({ cards: event.cards });
				await discard;
				if (!discard.done?.hs?.length) return;
			}
			if (player.hp === target.hp) return;
			const [higher, lower] = player.hp > target.hp ? [player, target] : [target, player];
			await higher.draw();
			if (lower.isDamaged()) await lower.recover();
		},
		check: card => 8 - get.value(card),
		ai: {
			order: 6,
			result: {
				target(player, target) {
					return player.hp === target.hp ? 0 : 1;
				},
			},
		},
	},
	haoshi2: {
		trigger: { player: "phaseDrawEnd" },
		forced: true,
		popup: false,
		audio: false,
		sourceSkill: "haoshi",
		async content(event, trigger, player) {
			player.removeSkill("haoshi2");
			const hand = player.countCards("h");
			if (hand <= 5) return;
			const others = game.filterPlayer(target => target !== player);
			if (!others.length) return;
			const min = Math.min(...others.map(target => target.countCards("h")));
			const { cards, targets } = await player
				.chooseCardTarget({
					prompt: `好施，将${get.cnNumber(Math.floor(hand / 2))}张手牌交给其他角色中手牌最少的一名角色`,
					position: "h",
					selectCard: Math.floor(hand / 2),
					filterTarget: (card, player, target) => target !== player && target.countCards("h") === get.event().least,
					forced: true,
					ai1: card => 10 - get.value(card),
					ai2: target => get.attitude(get.player(), target),
				})
				.set("least", min)
				.forResult();
			if (targets?.length) await player.give(cards, targets[0]);
		},
	},
	guzheng: {
		audio: 2,
		audioname: ["re_zhangzhang"],
		trigger: { global: "phaseDiscardAfter" },
		preHidden: true,
		logTarget: "player",
		filter(event, player) {
			return event.player !== player && event.player.isIn() && event.player.hasHistory("lose", loss => loss.type === "discard" && loss.getParent("phaseDiscard") === event && loss.hs?.someInD("d"));
		},
		async cost(event, trigger, player) {
			const cards = [];
			for (const loss of trigger.player.getHistory("lose", evt => evt.type === "discard" && evt.getParent("phaseDiscard") === trigger)) {
				cards.addArray(loss.cards.filterInD("d"));
			}
			if (!cards.length) return;
			const result = await player
				.chooseButton({
					createDialog: [`固政，是否令${get.translation(trigger.player)}收回其中一张牌？`, cards],
					ai: button => (get.event().friend ? get.value(button.link) : 10 - get.value(button.link)),
				})
				.set("friend", get.attitude(player, trigger.player) > 0)
				.setHiddenSkill(event.skill)
				.forResult();
			event.result = { bool: result.bool, cost_data: result.links?.[0] };
		},
		async content(event, trigger, player) {
			const card = event.cost_data;
			if (get.position(card, true) !== "d") return;
			await trigger.player.gain({ cards: [card], animate: "gain2", giver: player });
			const rest = [];
			for (const move of game.getGlobalHistory("cardMove")) {
				if (move.getParent("phaseDiscard") !== trigger || (move.name !== "cardsDiscard" && move.position !== ui.discardPile)) continue;
				rest.addArray(move.cards.filterInD("d"));
			}
			rest.remove(card);
			if (!rest.length) return;
			const take = await player
				.chooseBool({
					prompt: "固政，是否获得此弃牌阶段进入弃牌堆且仍在其中的其余牌？",
					createDialog: ["固政，是否获得其余牌？", rest],
					choice: get.value(rest, player) > 0,
				})
				.forResultBool();
			if (take) await player.gain({ cards: rest, animate: "gain2" });
		},
	},
	gzguicai: {
		...guicai,
		async content(event, trigger, player) {
			const old = trigger.player.judging[0];
			await rest.gzhuanshi.content(event, trigger, player);
			if (trigger.player.judging[0] !== old) (trigger.gzguicaiReplaced ??= []).push({ owner: player, card: old });
		},
	},
	gzhuanshi: {
		audio: "huanshi",
		trigger: { global: "judge" },
		preHidden: true,
		logTarget: "player",
		canRespond(card, player) {
			return game.checkMod(card, player, "unchanged", "cardEnabled2", player) !== false && game.checkMod(card, player, "unchanged", "cardRespondable", player) !== false;
		},
		filter(event, player) {
			return player.hasCards("he", card => lib.skill.gzhuanshi.canRespond(card, player));
		},
		async cost(event, trigger, player) {
			const target = trigger.player;
			const old = target.judging[0];
			const improve = get.attitude(player, target) > 0 && player.hasCards("he", card => lib.skill.gzhuanshi.canRespond(card, player) && trigger.judge(card) > trigger.judge(old));
			event.result = await player
				.chooseBool({
					prompt: `缓释，是否令${get.translation(target)}观看你的手牌并选择你的一张牌代替判定牌${get.translation(old)}？`,
					choice: improve,
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			const result = await target
				.choosePlayerCard({
					target: player,
					position: "he",
					visible: true,
					forced: true,
					prompt: "缓释，选择一张牌代替你的判定牌",
					filterButton: button => lib.skill.gzhuanshi.canRespond(button.link, get.event().target),
					ai: button => {
						const event = get.event();
						const judge = event.getTrigger().judge;
						return 20 * judge(button.link) - Math.sign(get.attitude(event.player, event.target)) * get.value(button.link, event.target);
					},
				})
				.forResult();
			if (!result.links?.length) return;
			event.cards = result.links;
			await rest.gzhuanshi.content(event, trigger, player);
		},
		ai: { rejudge: true, expose: 0.2, tag: { rejudge: 1 } },
	},
	gzhongyuan: {
		audio: "hongyuan",
		trigger: { player: "phaseDrawBegin2" },
		preHidden: true,
		filter(event, player) {
			return !event.numFixed && event.num > 0 && game.hasPlayer(target => target !== player);
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: "弘援，是否少摸一张牌，令一至两名其他角色各摸一张牌？",
					selectTarget: [1, 2],
					filterTarget: lib.filter.notMe,
					ai: target => (target.hasSkillTag("nogain") ? 0 : get.attitude(get.player(), target) / Math.sqrt(1 + target.countCards("h"))),
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			trigger.num--;
			await game.asyncDraw(event.targets.sortBySeat());
		},
		ai: { expose: 0.15 },
	},
	gzmingzhe: {
		audio: "mingzhe",
		trigger: { player: ["useCard", "respond", "loseAfter"], global: "loseAsyncAfter" },
		frequent: true,
		preHidden: true,
		filter(event, player) {
			if (player === _status.currentPhase || player.hasSkill("gzmingzhe_used")) return false;
			if (event.name === "useCard" || event.name === "respond") return get.color(event.card) === "red";
			return event.type === "discard" && event.getl(player)?.cards2?.some(card => get.color(card, player) === "red");
		},
		async content(event, trigger, player) {
			player.addTempSkill("gzmingzhe_used");
			await player.draw();
		},
		subSkill: { used: { charlotte: true } },
		ai: { threaten: 0.8 },
	},
};
