import { game, lib, get, ui, _status } from "noname";
import rest from "./rest.js";
import zhen from "./zhen.js";

export const labels = {};

export default {
	// 「量反」收回“函”、打标签及失去体力均沿用原技能。伤害扣血后、濒死前即结算摸牌。
	liangfan2: {
		audio: "liangfan",
		mark: true,
		marktext: "反",
		charlotte: true,
		sourceSkill: "liangfan",
		intro: { content: "本回合内，使用含“函”的牌对其他角色造成伤害时，你可以摸一张牌。" },
		trigger: { source: "damage" },
		prompt: "量反，是否摸一张牌？",
		filter(event, player) {
			if (!event.player || event.player === player) return false;
			const use = event.getParent(2);
			if (use.name !== "useCard" || use.card !== event.card) return false;
			return player.hasHistory("lose", loss => (loss.relatedEvent || loss.getParent()) === use && Object.values(loss.gaintag_map ?? {}).some(tags => tags.includes("liangfan")));
		},
		async content(event, trigger, player) {
			await player.draw();
		},
		onremove(player) {
			player.removeGaintag("liangfan");
		},
		mod: {
			aiOrder(player, card, num) {
				if (get.itemtype(card) === "card" && card.hasGaintag("liangfan")) return num + 0.1;
			},
		},
	},
	gztunjiang: {
		...rest.gztunjiang,
		async content(event, trigger, player) {
			await player.draw(Math.min(3, game.countGroup()));
		},
	},
	gzzhuhai: {
		audio: "zhuhai",
		audioname: ["gz_re_xushu"],
		trigger: { global: "phaseJieshuBegin" },
		direct: true,
		preHidden: true,
		filter(event, player) {
			return event.player !== player && rest.gzzhuhai.filter(event, player);
		},
		async content(event, trigger, player) {
			await player
				.chooseToUse({
					prompt: `诛害，是否对${get.translation(trigger.player)}使用一张【杀】？`,
					filterCard(card, player, event) {
						return get.name(card) === "sha" && lib.filter.filterCard(card, player, event);
					},
					filterTarget(card, player, target) {
						const required = get.event().sourcex;
						return (target === required || ui.selected.targets.includes(required)) && lib.filter.targetEnabled(card, player, target);
					},
				})
				.set("logSkill", "gzzhuhai")
				.set("complexSelect", true)
				.set("sourcex", trigger.player)
				.setHiddenSkill(event.name);
		},
	},
	gzjiancai: {
		...rest.gzjiancai,
		// 只保留防止伤害和变更副将，不增加候选武将数。
		group: [],
		subSkill: {},
	},
	xinfu_gongqing: {
		audio: 2,
		audioname2: { gz_panjun: "xinfu_gongqing_gz_panjun" },
		ai: {
			filterDamage: true,
			skillTagFilter(player, tag, arg) {
				const source = arg?.player;
				return !!source && !source.hasSkillTag("jueqing", false, player) && source.getAttackRange() < 3;
			},
		},
		trigger: { player: "damageBegin4" },
		forced: true,
		preHidden: true,
		filter(event, player) {
			if (!event.source) return false;
			return event.source.getAttackRange() !== 3;
		},
		async content(event, trigger, player) {
			if (trigger.source.getAttackRange() < 3) trigger.num = 1;
			else trigger.num++;
		},
	},
	gzxishe: {
		...rest.gzxishe,
		material(card, player) {
			return get.position(card) === "e" || get.name(card, player) === "sha";
		},
		filter(event, player) {
			if (event.player === player || !event.player.isIn() || !player.canUse("sha", event.player, false)) return false;
			return player.hasCards("e") || (_status.connectMode ? player.hasCards("h") : player.hasCards("h", { name: "sha" }));
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			do {
				const result = await player
					.chooseCard({
						position: "he",
						prompt: get.prompt("gzxishe", target),
						prompt2: `将装备区里的一张牌或手牌中的一张【杀】当普通【杀】对其使用${player.hp > target.hp ? "，其不能响应" : ""}。`,
						filterCard(card, player) {
							return lib.skill.gzxishe.material(card, player) && player.canUse({ name: "sha", cards: [card] }, get.event().target, false);
						},
						ai(card) {
							const { player, target } = get.event();
							const effect = get.effect(target, { name: "sha", cards: [card] }, player, player);
							if (effect <= 0) return 0;
							if (target.hp === 1 && player.hp > 1) return 10 / Math.max(1, get.value(card));
							return effect - get.value(card);
						},
					})
					.set("target", target)
					.setHiddenSkill(event.name)
					.forResult();
				if (!result.bool) return;
				const use = player.useCard({ card: { name: "sha" }, cards: result.cards, skill: "gzxishe", targets: [target], addCount: false });
				if (player.hp > target.hp)
					use.oncard = () => {
						use.directHit.add(target);
					};
				await use;
				if (target.isDead()) {
					await player.mayChangeVice(null, "hidden");
					return;
				}
			} while (lib.skill.gzxishe.filter(trigger, player));
		},
	},
	gzduwu: {
		...rest.gzduwu,
		subSkill: { count: { ...rest.gzduwu.subSkill.count, onremove: true } },
		async content(event, trigger, player) {
			player.awakenSkill("gzduwu");
			player.addSkill("gzduwu_count");
			const players = event.targets.slice().sortBySeat();
			const { junling, targets } = await player.chooseJunlingFor(players[0]).set("prompt", "黩武，为所有目标选择一道军令").forResult();
			for (const current of players) {
				if (!current.isIn()) continue;
				const result = await current
					.chooseJunlingControl(player, junling, targets)
					.set("prompt", "黩武")
					.set("choiceList", ["执行此军令", `拒绝执行，由${get.translation(player)}选择对你造成1点伤害或其摸一张牌`])
					.set("ai", () => {
						const { source, junling, player, targets } = get.event().getParent();
						const obey = get.junlingEffect(source, junling, player, targets, player);
						const damage = get.damageEffect(player, source, player);
						const draw = get.effect(source, { name: "draw" }, source, player);
						return obey > Math.min(damage, draw) ? 0 : 1;
					})
					.forResult();
				if (result.index === 0) {
					await current.carryOutJunling(player, junling, targets);
					continue;
				}
				const { index } = await player
					.chooseControl({
						controls: ["造成伤害", "摸牌"],
						prompt: `黩武，${get.translation(current)}拒绝执行军令。对其造成1点伤害或摸一张牌`,
						choice: get.damageEffect(current, player, player) > 0 ? 0 : 1,
					})
					.forResult();
				if (index === 0) await current.damage({ source: player, num: 1 });
				else await player.draw();
			}
			const penalty = player.getStorage("gzduwu_count").some(target => target.isAlive());
			player.removeSkill("gzduwu_count");
			if (penalty) await player.loseHp();
		},
	},
	xinliegong: {
		audio: "liegong",
		audioname: ["re_huangzhong", "ol_huangzhong"],
		mod: {
			attackRange(player, distance) {
				return distance + 1;
			},
			aiOrder(player, card, num) {
				if (num > 0 && (card.name === "sha" || get.tag(card, "draw"))) return num + 6;
			},
		},
		locked: false,
		trigger: { player: "useCardToTargeted" },
		logTarget: "target",
		filter(event, player) {
			return event.card.name === "sha" && (event.target.countCards("h") <= player.countCards("h") || event.target.hp >= player.hp);
		},
		check(event, player) {
			return get.attitude(player, event.target) <= 0;
		},
		async content(event, trigger, player) {
			const target = trigger.target,
				use = trigger.getParent();
			let direct = target.countCards("h") <= player.countCards("h");
			if (direct && target.hp >= player.hp) {
				const { index } = await player
					.chooseControl({
						controls: ["不能响应", "伤害加1点"],
						prompt: `烈弓，为此【杀】对${get.translation(target)}的效果选择一项`,
						choice: target.hp <= 1 || !target.hasCards("h") ? 1 : 0,
					})
					.forResult();
				direct = index === 0;
			}
			if (direct) use.directHit.add(target);
			else {
				const args = (use.customArgs[target.playerid] ??= {});
				args.extraDamage = (args.extraDamage ?? 0) + 1;
			}
		},
	},
	xiangle: {
		audio: 2,
		audioname: ["re_liushan", "ol_liushan"],
		trigger: { target: "useCardToTargeted" },
		forced: true,
		preHidden: true,
		filter(event, player) {
			return event.player !== player && event.card.name === "sha";
		},
		async content(event, trigger, player) {
			const result = await trigger.player
				.chooseToDiscard({
					position: "h",
					prompt: `享乐，弃置一张基本牌，否则此【杀】对${get.translation(player)}无效。`,
					filterCard: card => get.type(card) === "basic",
					ai: card => (get.event().effectValue > 0 ? 10 - get.value(card) : 0),
				})
				.set("effectValue", get.effect(player, trigger.card, trigger.player, trigger.player))
				.forResult();
			if (!result.bool) trigger.getParent().excluded.add(player);
		},
		ai: {
			effect: {
				target(card, player, target) {
					if (card.name !== "sha" || get.attitude(player, target) >= 0 || get.event().name === "xiangle") return;
					const spent = card.cards ?? ui.selected.cards;
					if (!player.hasCards("h", c => c !== card && !spent.includes(c) && get.type(c) === "basic")) return "zerotarget";
				},
			},
		},
	},
	dcshushen: {
		audio: "shushen",
		trigger: { player: "recoverEnd" },
		direct: true,
		filter(event, player) {
			return event.num > 0 && game.hasPlayer(current => current !== player);
		},
		async content(event, trigger, player) {
			for (let left = trigger.num; left > 0 && player.isIn(); left--) {
				const { bool, targets } = await player
					.chooseTarget({
						prompt: get.prompt("dcshushen"),
						prompt2: `选择一名其他角色，你与其各摸一张牌。还可选择${get.cnNumber(left)}次，取消则结束本次选择。`,
						filterTarget: lib.filter.notMe,
						ai: target => get.attitude(get.player(), target),
					})
					.setHiddenSkill(event.name)
					.forResult();
				if (!bool) return;
				player.logSkill("dcshushen", targets[0]);
				await game.asyncDraw([player, targets[0]].sortBySeat(_status.currentPhase));
			}
		},
	},
	gz_shelie: {
		audio: "shelie",
		trigger: { player: "phaseDrawBegin1" },
		filter(event, player) {
			return !event.numFixed;
		},
		async content(event, trigger, player) {
			trigger.changeToZero();
			const cards = get.cards(5);
			await game.cardsGotoOrdering(cards);
			await player.showCards(cards, `${get.translation(player)}发动了「涉猎」`);
			const result = await player
				.chooseButton({
					createDialog: ["涉猎，每种花色各选一张", cards],
					forced: true,
					selectButton: new Set(cards.map(card => get.suit(card))).size,
					filterButton: button => !ui.selected.buttons.some(other => get.suit(other.link) === get.suit(button.link)),
					ai: button => get.value(button.link, get.player()),
				})
				.forResult();
			if (result.links?.length) await player.gain({ cards: result.links, animate: "gain2" });
		},
		ai: { threaten: 1.2 },
	},
	gzxiaoji: {
		...rest.gzxiaoji,
		async content(event, trigger, player) {
			await player.draw(player === _status.currentPhase ? 1 : 2);
		},
	},
	yinghun: { inherit: "gzyinghun", audio: 2 },
	gztongduo: {
		...rest.gztongduo,
		async cost(event, trigger, player) {
			const target = trigger.player;
			const discarded = target.getHistory("lose", loss => loss.type === "discard" && loss.getParent("phaseDiscard").player === target);
			const num = Math.min(
				2,
				discarded.reduce((sum, loss) => sum + loss.cards2.length, 0)
			);
			const next = target.chooseBool({ prompt: `是否发动「统度」摸${get.cnNumber(num)}张牌？` });
			if (player === target) next.setHiddenSkill("gztongduo");
			const { bool } = await next.forResult();
			event.result = { bool, targets: [target], cost_data: num };
		},
	},
	yizhi: {
		init: zhen.yizhi.init,
		viceSkill: true,
		audio: 2,
		trigger: { player: "phaseZhunbeiBegin" },
		frequent: true,
		preHidden: true,
		async content(event, trigger, player) {
			await player.chooseToGuanxing(5);
		},
		ai: { guanxing: true },
	},
};
