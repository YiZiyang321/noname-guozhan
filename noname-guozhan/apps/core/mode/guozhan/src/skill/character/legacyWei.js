import { lib, game, get, _status } from "noname";

export const labels = {
	gzguicai_gain: "鬼才",
	gz_shicao_max: "食槽",
	gz_shicao_copy: "食槽",
	gz_xibing_banned: "息兵",
};

export default {
	refankui: {
		audio: 2,
		trigger: { player: "damageEnd" },
		direct: true,
		preHidden: true,
		filter(event, player) {
			return event.num > 0 && event.source?.isIn() && event.source.hasGainableCards(player, event.source === player ? "e" : "he");
		},
		async content(event, trigger, player) {
			const source = trigger.source,
				position = source === player ? "e" : "he";
			for (let i = 0; i < trigger.num && source.isIn() && source.hasGainableCards(player, position); i++) {
				const result = await player
					.gainPlayerCard({
						target: source,
						position,
						prompt: get.prompt(event.name, source),
						logSkill: [event.name, source],
						ai: button => {
							const { player, target } = get.event();
							const value = get.buttonValue(button);
							return get.attitude(player, target) > 0 ? 1 - value : value;
						},
					})
					.setHiddenSkill(event.name)
					.forResult();
				if (!result.bool || !player.hasSkill(event.name)) break;
			}
		},
		ai: { maixie: true, maixie_hp: true },
	},
	gzguicai: {
		// 借用国战缓释的改判流程，只有拿回旧牌受次数限制。
		inherit: "gzhuanshi",
		audio: "reguicai",
		filter(event, player) {
			return player.hasCards("hes");
		},
		async content(event, trigger, player) {
			const old = trigger.player.judging[0];
			await lib.skill.gzhuanshi.content(event, trigger, player);
			if (trigger.player.judging[0] !== old) {
				(trigger.gzguicaiReplaced ??= []).push({ owner: player, card: old });
			}
		},
		group: "gzguicai_gain",
		subSkill: {
			gain: {
				audio: "reguicai",
				trigger: { global: "judgeEnd" },
				priority: -1,
				card(event, player) {
					return event.gzguicaiReplaced?.find(item => item.owner === player && get.position(item.card, true) === "d")?.card;
				},
				filter(event, player) {
					return !player.hasSkill("gzguicai_used") && !!lib.skill.gzguicai_gain.card(event, player);
				},
				prompt2(event, player) {
					return "获得被替换的判定牌" + get.translation(lib.skill.gzguicai_gain.card(event, player));
				},
				check(event, player) {
					return get.value(lib.skill.gzguicai_gain.card(event, player), player) > 0;
				},
				async content(event, trigger, player) {
					const card = lib.skill.gzguicai_gain.card(trigger, player);
					if (!card) return;
					player.addTempSkill("gzguicai_used");
					await player.gain({ cards: [card], animate: "gain2" });
				},
			},
			used: { charlotte: true },
		},
	},
	gz_shicao: {
		trigger: { global: "drawBefore" },
		preHidden: true,
		filter(event, player) {
			const killer = event.player;
			return !!event.gzShicaoVictim && event.num > 0 && killer !== player && killer.isIn() && killer.isFriendOf(player);
		},
		logTarget: "player",
		async cost(event, trigger, player) {
			event.result = await player
				.chooseBool({
					prompt: get.prompt(event.skill, trigger.player),
					prompt2: "代替" + get.translation(trigger.player) + "摸击杀奖励的" + get.cnNumber(trigger.num) + "张牌，然后本局手牌上限加一",
					choice: !player.hasSkillTag("nogain") && (player.countCards("h") <= trigger.player.countCards("h") || player.hp <= 2),
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			// 只替代 dieAfter2 已算好的奖励，禁止把奖励标记带到新的摸牌事件。
			trigger.cancel();
			await player.draw(trigger.num);
			player.addSkill("gz_shicao_max");
			player.addMark("gz_shicao_max", 1, false);
		},
		group: "gz_shicao_copy",
		subSkill: {
			max: {
				charlotte: true,
				mark: true,
				marktext: "槽",
				intro: { content: "本局手牌上限+#" },
				mod: {
					maxHandcard(player, num) {
						return num + player.countMark("gz_shicao_max");
					},
				},
			},
			copy: {
				trigger: { global: "dieAfter" },
				preHidden: true,
				candidates(dead, player) {
					return [dead.name1, dead.name2].filter(name => name && lib.character[name] && !name.startsWith("gz_shibing") && !get.is.jun(name) && name !== player.name1 && name !== player.name2);
				},
				filter(event, player) {
					const dead = event.player;
					return event.source && event.source !== player && dead !== player && dead !== event.source && player.name2 && player.hasViceCharacter() && dead.isFriendOf(player) && lib.skill.gz_shicao_copy.candidates(dead, player).length > 0;
				},
				async cost(event, trigger, player) {
					const list = lib.skill.gz_shicao_copy.candidates(trigger.player, player);
					const result = await player
						.chooseButton({
							createDialog: [get.prompt("gz_shicao"), "选择阵亡队友的一张武将牌替换你的副将", [list, "character"]],
							ai: button => {
								const player = get.player();
								return get.guozhanRank(button.link) - get.guozhanRank(player.name2, player);
							},
						})
						.setHiddenSkill(event.skill)
						.forResult();
					event.result = { bool: result.bool, cost_data: result.links?.[0] };
				},
				async content(event, trigger, player) {
					const name = event.cost_data;
					event.toRemove = player.name2;
					event.toChange = name;
					await event.trigger("removeCharacterBefore");
					player.viceChanged = true;
					game.log(player, "将副将替换为", "#g" + get.translation(name));
					await player.reinitCharacter(event.toRemove, name, false);
				},
			},
		},
	},
	gz_huodi: {
		audio: "huodi",
		trigger: { player: "damageEnd" },
		preHidden: true,
		filter(event, player) {
			return !player.getExpansions("gz_huodi").length && event.cards?.someInD("od");
		},
		async cost(event, trigger, player) {
			const cards = trigger.cards.filterInD("od");
			if (cards.length === 1) {
				const result = await player
					.chooseBool({ prompt: get.prompt(event.skill), prompt2: "将" + get.translation(cards) + "置于武将牌上作为“变”", choice: true })
					.setHiddenSkill(event.skill)
					.forResult();
				event.result = { bool: result.bool, cards };
			} else if (cards.length) {
				const result = await player
					.chooseButton({ createDialog: [get.prompt(event.skill), "将其中一张牌置于武将牌上作为“变”", cards], ai: button => get.value(button.link) })
					.setHiddenSkill(event.skill)
					.forResult();
				event.result = { bool: result.bool, cards: result.links };
			}
		},
		async content(event, trigger, player) {
			const cards = event.cards.filterInD("od");
			if (cards.length && !player.getExpansions("gz_huodi").length) await player.addToExpansion({ cards, animate: "gain2", gaintag: ["gz_huodi"] });
		},
		marktext: "变",
		intro: { content: "expansion", markcount: "expansion" },
		onremove(player, skill) {
			const cards = player.getExpansions(skill);
			if (cards.length) player.loseToDiscardpile({ cards });
		},
	},
	gz_qiaobian: {
		audio: "qiaobian",
		preHidden: true,
		trigger: { player: ["phaseJudgeBefore", "phaseDrawBefore", "phaseUseBefore", "phaseDiscardBefore"] },
		filter(event, player) {
			return player.getExpansions("gz_huodi").length > 0 || player.hasCard(card => lib.filter.cardDiscardable(card, player, "gz_qiaobian"), "he");
		},
		shouldSkip(event, player) {
			switch (event.name) {
				case "phaseJudge":
					return player.hasCard(card => get.effect(player, { name: card.viewAs || card.name, cards: [card] }, player, player) < 0, "j");
				case "phaseDraw":
					return game.countPlayer(target => target !== player && target.hasGainableCards(player, "h") && get.attitude(player, target) < 0) >= 2;
				case "phaseUse":
					return player.canMoveCard(true) && player.countCards("h", card => player.hasValueTarget(card)) < 2;
				case "phaseDiscard":
					return player.needsToDiscard() > 0;
			}
			return false;
		},
		async cost(event, trigger, player) {
			const phase = { phaseJudge: "判定", phaseDraw: "摸牌", phaseUse: "出牌", phaseDiscard: "弃牌" }[trigger.name];
			const prompt = "巧变：是否跳过" + phase + "阶段？";
			const token = player.getExpansions("gz_huodi")[0];
			const canDiscard = player.hasCard(card => lib.filter.cardDiscardable(card, player, event.skill), "he");
			const shouldSkip = lib.skill.gz_qiaobian.shouldSkip(trigger, player);
			if (token) {
				const controls = canDiscard ? ["弃置“变”", "弃置牌", "cancel2"] : ["弃置“变”", "cancel2"];
				const result = await player
					.chooseControl({ controls, prompt, ai: () => (get.event().skipPhase ? 0 : "cancel2") })
					.set("skipPhase", shouldSkip)
					.setHiddenSkill(event.skill)
					.forResult();
				if (result.control !== "弃置牌") {
					event.result = { bool: result.control === "弃置“变”", cost_data: token };
					return;
				}
			}
			event.result = await player
				.chooseToDiscard({ prompt, position: "he", ai: card => (get.event().skipPhase ? 7 - get.value(card) : -1) })
				.set("skipPhase", shouldSkip)
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			if (event.cost_data) await player.loseToDiscardpile({ cards: [event.cost_data] });
			trigger.cancel();
			if (trigger.name === "phaseUse" && player.canMoveCard()) {
				await player.moveCard();
			} else if (trigger.name === "phaseDraw" && game.hasPlayer(target => target !== player && target.hasGainableCards(player, "h"))) {
				const result = await player
					.chooseTarget({
						prompt: "是否获得至多两名其他角色的各一张手牌？",
						selectTarget: [1, 2],
						filterTarget: (card, player, target) => target !== player && target.hasGainableCards(player, "h"),
						ai: target => 1 - get.attitude(get.player(), target),
					})
					.forResult();
				if (result.bool) {
					player.line(result.targets, "green");
					await player.gainMultiple(result.targets.sortBySeat());
				}
			}
		},
	},
	quhu: {
		inherit: "gz_quhu",
		audio: 2,
		filter(event, player) {
			return player.hasCards("h") && game.hasPlayer(target => lib.skill.quhu.filterTarget(null, player, target));
		},
		filterTarget(card, player, target) {
			return (target.hp > player.hp || target.countCards("h") > player.countCards("h")) && player.canCompare(target);
		},
	},
	gzjieming: {
		audio: "jieming",
		preHidden: true,
		trigger: { player: "damageEnd" },
		getIndex: event => event.num,
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt(event.skill),
					prompt2: "令一名角色选择摸一张牌或将手牌补至体力上限",
					filterTarget: () => true,
					ai: target => (target.hasSkillTag("nogain") ? 0 : get.attitude(get.player(), target) * Math.max(1, target.maxHp - target.countCards("h"))),
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			const result = await target
				.chooseControl({
					controls: ["摸一张牌", "将手牌摸至体力上限"],
					prompt: "节命：选择一项",
					ai: () => (get.player().maxHp - get.player().countCards("h") > 1 ? 1 : 0),
				})
				.forResult();
			if (result.index === 1) {
				if (target.countCards("h") < target.maxHp) await target.drawTo(target.maxHp);
			} else await target.draw();
		},
		ai: { maixie: true, maixie_hp: true },
	},
	gzwangzuo: {
		preHidden: true,
		trigger: { global: ["gainAfter", "loseAsyncAfter"] },
		// 同一批得牌按收牌人分开结算。子 gain 的 getg 在批量移动中为空。
		getIndex(event, player) {
			return game.filterPlayer(target => target !== _status.currentPhase && target.isFriendOf(player) && event.getg(target).length > 0).sortBySeat();
		},
		filter(event, player, name, target) {
			return target?.isIn() && target.isFriendOf(player) && target !== _status.currentPhase && !player.getStorage("gzwangzuo_used").includes(target);
		},
		logTarget: (event, player, name, target) => target,
		check(event, player, name, target) {
			return !target.hasSkillTag("nogain") && get.attitude(player, target) > 0;
		},
		async content(event, trigger, player) {
			const target = event.indexedData;
			player.addTempSkill("gzwangzuo_used");
			player.markAuto("gzwangzuo_used", [target]);
			await target.draw();
			if (target.isIn()) await target.chooseToDiscard({ position: "he", forced: true });
		},
		subSkill: { used: { charlotte: true, onremove: true } },
	},
	gzjixi: {
		inherit: "jixi",
		audio: "jixi",
		mainSkill: true,
		init(player) {
			if (player.checkMainSkill("gzjixi")) player.removeMaxHp();
		},
		chooseButton: {
			dialog(event, player) {
				return lib.skill.jixi.chooseButton.dialog(event, player);
			},
			filter(button, player) {
				return lib.skill.jixi.chooseButton.filter(button, player);
			},
			backup(links, player) {
				// 通用急袭只认识新版 gz_jixi_backup，旧包另有独立的备用技能名。
				const info = lib.skill.jixi.chooseButton.backup(links, player);
				info.filterCard = card => card === lib.skill.gzjixi_backup.card;
				return info;
			},
			prompt(links, player) {
				return lib.skill.jixi.chooseButton.prompt(links, player);
			},
		},
		subSkill: { backup: {} },
	},
	gz_wanggui: {
		audio: "wanggui",
		preHidden: true,
		filter(event, player) {
			return !player.hasSkill("gz_wanggui_used");
		},
		subSkill: { used: { charlotte: true } },
		trigger: { player: "damageEnd", source: "damageSource" },
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2(event.skill),
					filterTarget: (card, player, target) => target.isFriendOf(player),
					ai: target => (target === get.player() ? 1 : target.hasSkillTag("nogain") ? 0 : 2 + get.attitude(get.player(), target)),
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const target = event.targets[0];
			player.addTempSkill("gz_wanggui_used");
			await target.draw();
			if (target !== player) await player.draw();
		},
	},
	gz_xibing: {
		audio: "xibing",
		preHidden: true,
		trigger: { global: "useCardToPlayered" },
		logTarget: "player",
		filter(event, player) {
			const user = event.player;
			if (user === player || !user.isIn() || event.targets.length !== 1 || user.countCards("h") >= Math.min(5, user.hp)) return false;
			const phase = event.getParent("phaseUse");
			if (!phase || phase.player !== user) return false;
			// 先按牌名和颜色找第一张，再看这张牌是否只有一个目标。
			const first = user.getHistory("useCard", use => use.getParent("phaseUse") === phase && (use.card.name === "sha" || get.type(use.card, null, false) === "trick") && get.color(use.card, false) === "black")[0];
			return first === event.getParent();
		},
		async cost(event, trigger, player) {
			const target = trigger.player;
			const num = Math.min(5, target.hp) - target.countCards("h");
			event.result = await player
				.chooseBool({
					prompt: get.prompt(event.skill, target),
					prompt2: "令其摸" + get.cnNumber(num) + "张牌。若其因此摸牌，其本回合不能再使用牌指定其他角色为目标。",
					choice: get.attitude(player, target) < 0 && num <= 2,
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const user = trigger.player;
			const num = Math.min(5, user.hp) - user.countCards("h");
			if (num <= 0) return;
			const draw = user.draw(num);
			await draw;
			if (user.hasHistory("gain", gain => gain.getParent() === draw && gain.cards.length)) user.addTempSkill("gz_xibing_banned");
		},
		subSkill: {
			banned: {
				charlotte: true,
				mark: true,
				marktext: "兵",
				intro: { content: "本回合不能使用牌指定其他角色为目标" },
				mod: {
					playerEnabled(card, player, target) {
						if (target !== player) return false;
					},
				},
			},
		},
	},
};
