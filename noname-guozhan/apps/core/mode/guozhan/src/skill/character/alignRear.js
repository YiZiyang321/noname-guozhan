import { lib, game, get, _status } from "noname";
import yingbian from "./yingbian.js";
import rest from "./rest.js";

export const labels = {};

export default {
	rexianzhen2: {
		charlotte: true,
		sourceSkill: "rexianzhen",
		// 原拼点结算保留最近一次拼赢的目标。每次结算后追加，供额外出牌阶段沿用。
		trigger: { player: "useSkillAfter" },
		silent: true,
		filter(event, player) {
			return event.skill === "rexianzhen" && !!player.storage.rexianzhen;
		},
		async content(event, trigger, player) {
			player.markAuto("rexianzhen2", [player.storage.rexianzhen]);
		},
		onremove(player) {
			delete player.storage.rexianzhen;
			delete player.storage.rexianzhen2;
		},
		won(player, target) {
			return target === player.storage.rexianzhen || player.getStorage("rexianzhen2").includes(target);
		},
		mod: {
			targetInRange(card, player, target) {
				if (lib.skill.rexianzhen2.won(player, target)) return true;
			},
			cardUsableTarget(card, player, target) {
				if (lib.skill.rexianzhen2.won(player, target)) return true;
			},
		},
		ai: {
			unequip: true,
			skillTagFilter(player, tag, arg) {
				return !!arg?.target && lib.skill.rexianzhen2.won(player, arg.target);
			},
		},
	},
	gzenyuan: {
		...rest.gzenyuan,
		subSkill: {
			...rest.gzenyuan.subSkill,
			damage: {
				...rest.gzenyuan.subSkill.damage,
				logTarget: "source",
				async content(event, trigger, player) {
					const { source } = trigger;
					const { bool, cards } = await source
						.chooseCard({
							prompt: "交给" + get.translation(player) + "一张手牌，或失去1点体力",
							position: "h",
							ai: card => (get.attitude(get.player(), get.event().recipient) > 0 ? 11 : 7) - get.value(card),
						})
						.set("recipient", player)
						.forResult();
					if (bool) await source.give(cards, player);
					else await source.loseHp();
				},
			},
		},
	},
	fakexuanbei: {
		...yingbian.fakexuanbei,
		subSkill: {
			...yingbian.fakexuanbei.subSkill,
			effect: {
				...yingbian.fakexuanbei.subSkill.effect,
				ai: { forceYingbian: true },
			},
			give: {
				...yingbian.fakexuanbei.subSkill.give,
				async cost(event, trigger, player) {
					const cards = trigger.cards.filterInD();
					const { bool, targets } = await player
						.chooseTarget({
							prompt: get.prompt("fakexuanbei"),
							prompt2: "令一名其他角色获得" + get.translation(cards),
							filterTarget: lib.filter.notMe,
							ai: target => {
								const player = get.player();
								const attitude = get.attitude(player, target);
								return attitude / ((1 + get.distance(player, target, "absolute")) * (target.hasJudge("lebu") ? 2 : 1) * (target.hasSkillTag("nogain") ? 10 : 1));
							},
						})
						.forResult();
					event.result = { bool, targets, cards };
				},
			},
		},
	},
	xianwan: {
		audio: 2,
		enable: "chooseToUse",
		filter(event, player) {
			return !!event.filterCard?.({ name: player.isLinked() ? "sha" : "shan", isCard: true }, player, event);
		},
		viewAs(cards, player) {
			return { name: player.isLinked() ? "sha" : "shan", isCard: true };
		},
		filterCard: () => false,
		selectCard: -1,
		prompt: "未横置时，横置武将牌，视为使用【闪】。已横置时，重置武将牌，视为使用【杀】。",
		log: false,
		check: () => 1,
		async precontent(event, trigger, player) {
			player.logSkill("xianwan");
			await player.link();
		},
		ai: {
			order: 3.4,
			respondSha: true,
			respondShan: true,
			skillTagFilter(player, tag) {
				return tag === (player.isLinked() ? "respondSha" : "respondShan");
			},
			effect: {
				target(card, player, target, current) {
					if (get.tag(card, "respondShan") && current < 0 && !target.isLinked()) return 0.4;
				},
			},
		},
	},
	fakenaxiang: {
		...yingbian.fakenaxiang,
		group: [...yingbian.fakenaxiang.group, "fakenaxiang_assist"],
		subSkill: {
			...yingbian.fakenaxiang.subSkill,
			yingbian: {
				...yingbian.fakenaxiang.subSkill.yingbian,
				filter(event, player) {
					return !event.card.yingbian && (get.is.yingbian(event.card) || event.temporaryYingbian?.length);
				},
				async content(event, trigger, player) {
					const pending = trigger.temporaryYingbian || [];
					if (!pending.includes("force") && !get.cardtag(trigger.card, "yingbian_force") && !trigger.forceYingbian && !player.hasSkillTag("forceYingbian")) {
						trigger.yingbianZhuzhanAI = (player, card, source, targets) => cardx => {
							if (get.attitude(player, source) <= 0) return 0;
							return Math.max(get.info(card)?.ai?.yingbian?.(card, source, targets, player) || 0, 6) - get.value(cardx);
						};
						const response = await lib.yingbian.condition.complex.get("zhuzhan")(trigger).forResult();
						// 没有候选人时，原助战流程可能直接结束而无返回值。此时不能回退到原牌条件。
						if (!response?.bool) {
							trigger.card.yingbian = true;
							return;
						}
					}
					// 条件已满足，应变效果仍由同一张牌的常规应变流程结算一次。
					pending.add("force");
					trigger.temporaryYingbian = pending;
				},
			},
			discard: {
				...yingbian.fakenaxiang.subSkill.discard,
				async content(event, trigger, player) {
					trigger.filterCard = lib.filter.cardDiscardable;
					trigger.prompt = "纳降：是否弃置一张手牌，为" + get.translation(trigger.getParent().card) + "助战？";
				},
			},
			assist: {
				trigger: { global: "yingbianZhuzhanBegin" },
				forced: true,
				popup: false,
				lastDo: true,
				filter(event, player) {
					// 联机时原流程询问所有有手牌的人，只有本地模式会先筛牌的类别。
					return !_status.connectMode && player.hasCards("h") && (player !== event.player || player.hasSkill("fakecaiwang")) && !player.hasCard(card => get.type2(card) === get.type2(event.card), "h");
				},
				async content(event, trigger, player) {
					trigger.setContent(lib.skill.fakenaxiang.assistOffline);
				},
			},
		},
		// 仅在原候选表会漏掉“纳降”角色时重建整张表，避免将其插队到正常响应者之前或之后。
		async assistOffline(event, trigger, player) {
			const type = get.type2(event.card);
			const eligible = game.filterPlayer(current => (current !== player || current.hasSkill("fakecaiwang")) && current.hasCards("h", card => current.hasSkill("fakenaxiang") || get.type2(card) === type)).sortBySeat(_status.currentPhase || player);
			event.result = { bool: false };
			for (const current of eligible) {
				if (!current.isIn()) continue;
				const result = await current
					.chooseCard({
						position: "h",
						prompt: get.translation(player) + "使用了" + get.translation(event.card) + "，是否弃置一张" + get.translation(type) + "为其助战？",
						filterCard: card => get.type2(card) === type && lib.filter.cardDiscardable(card, current),
						ai:
							typeof trigger.yingbianZhuzhanAI === "function"
								? trigger.yingbianZhuzhanAI(current, event.card, player, trigger.targets)
								: card => {
										const value = get.info(event.card)?.ai?.yingbian?.(event.card, player, trigger.targets, current);
										return (value ?? (get.attitude(current, player) > 0 ? 5 : 0)) - get.value(card);
									},
					})
					.forResult();
				if (!result.bool) continue;
				event.zhuzhanresult = current;
				event.zhuzhanresult2 = result;
				if (current === player) player.logSkill("fakecaiwang");
				current.line(player, "green");
				const discard = current.modedDiscard({ cards: result.cards });
				event.afterYingbianZhuzhan?.(event, trigger);
				current.popup("yingbian_zhuzhan_tag", lib.yingbian.condition.color.get("zhuzhan"));
				game.log(current, "响应了", current === player ? "自己" : player, "发起的", "yingbian_zhuzhan_tag");
				current.addExpose(0.2);
				event.result = { bool: true };
				await discard;
				return;
			}
		},
	},
};
