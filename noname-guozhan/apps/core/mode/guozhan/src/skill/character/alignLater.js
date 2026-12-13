import { lib, game, ui, get, _status } from "noname";
import rest from "./rest.js";

export const labels = {
	fakejueyan_clear: "决堰",
	jianglue_limit: "将略",
	fakejueyan_free: "决堰",
};

export default {
	gzmingfa: {
		...rest.gzmingfa,
		subSkill: {
			effect: {
				...rest.gzmingfa.subSkill.effect,
				async content(event, trigger, player) {
					const target = trigger.player;
					player.unmarkAuto("gzmingfa", [target]);
					if (!target.isIn()) return;
					const diff = target.countCards("h") - player.countCards("h");
					if (diff > 0) {
						await player.draw(Math.min(5, diff));
						return;
					}
					if (diff < 0) await target.damage({ source: player });
					if (target.isIn() && player.isIn() && target.countGainableCards(player, "he")) await player.gainPlayerCard({ target, position: "he", forced: true });
				},
			},
		},
	},
	gzbuyi: {
		...rest.gzbuyi,
		filter(event, player) {
			return rest.gzbuyi.filter(event, player) && player.countDiscardableCards(player, "he") > 0;
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseToDiscard({
					prompt: get.prompt2("gzbuyi", trigger.source),
					position: "he",
					ai: card => 7 - get.value(card),
				})
				.setHiddenSkill("gzbuyi")
				.forResult();
		},
	},
	huibian: {
		...rest.huibian,
		async content(event, trigger, player) {
			const [hurt, heal] = event.targets;
			await hurt.damage({ source: player });
			if (player.isIn()) await player.draw(hurt === player ? 2 : 1);
			if (player !== hurt && hurt.isIn()) await hurt.draw();
			if (heal.isIn()) await heal.recover({ source: player });
		},
	},
	gzdangxian: {
		trigger: { player: "phaseBegin" },
		forced: true,
		preHidden: true,
		audio: "dangxian",
		content: rest.gzdangxian.content,
		group: "gzdangxian_show",
		subSkill: { show: rest.gzdangxian.subSkill.show },
	},
	gzweidi: {
		...rest.gzweidi,
		async content(event, trigger, player) {
			const { target } = event;
			const { junling, targets } = await player.chooseJunlingFor(target).forResult();
			const { index } = await target
				.chooseJunlingControl(player, junling, targets)
				.set("prompt", "伪帝")
				.set("choiceList", ["执行该军令", "令" + get.translation(player) + "获得你" + get.cnNumber(target.maxHp) + "张手牌或装备区里的牌（不足则全部获得），然后交给你等量的牌"])
				.set("ai", () => {
					const { source, player, junling, targets } = get.event().getParent();
					return get.junlingEffect(source, junling, player, targets || [], player) >= (get.attitude(player, source) >= 0 ? 0 : -1) ? 0 : 1;
				})
				.forResult();
			if (index === 0) {
				await target.carryOutJunling(player, junling, targets);
				return;
			}
			const count = Math.min(target.maxHp, target.countGainableCards(player, "he"));
			if (!count) return;
			const gained = await player.gainPlayerCard({ target, position: "he", selectButton: count, forced: true, allowChooseAll: true }).forResult();
			const num = gained.cards?.length;
			if (!num || !target.isIn() || !player.isIn()) return;
			const { cards } = await player
				.chooseCard({
					position: "he",
					selectCard: num,
					forced: true,
					prompt: "交给" + get.translation(target) + get.cnNumber(num) + "张牌",
					ai: card => -get.value(card),
				})
				.forResult();
			if (cards?.length) await player.give(cards, target);
		},
	},
	fakejueyan: {
		audio: "drlt_jueyan",
		trigger: { player: "phaseZhunbeiBegin" },
		async cost(event, trigger, player) {
			const { control } = await player
				.chooseControl({
					controls: ["判定区", "装备区", "手牌区", "cancel2"],
					prompt: get.prompt("fakejueyan") + "（结束阶段开始时弃置所选区域里的所有牌）",
					choiceList: ["判定区：跳过判定阶段", "装备区：摸一张牌，本回合手牌上限+3", "手牌区：本回合使用牌无距离和次数限制"],
					ai: () => {
						const player = get.player();
						if (player.countCards("j")) return "判定区";
						if (player.countCards("h", "sha") > player.getCardUsable("sha") && player.countCards("h") < 5) return "手牌区";
						return player.countCards("e") ? "cancel2" : "装备区";
					},
				})
				.forResult();
			event.result = { bool: control !== "cancel2", cost_data: { 判定区: "j", 装备区: "e", 手牌区: "h" }[control] };
		},
		async content(event, trigger, player) {
			const zone = event.cost_data;
			player.addTempSkill("fakejueyan_clear");
			player.markAuto("fakejueyan_clear", [zone]);
			if (zone === "j") player.skip("phaseJudge");
			if (zone === "e") {
				await player.draw();
				player.addTempSkill("drlt_jueyan3");
			}
			if (zone === "h") player.addTempSkill("fakejueyan_free");
		},
		subSkill: {
			clear: {
				charlotte: true,
				onremove: true,
				intro: {
					content(storage) {
						return "结束阶段开始时弃置" + storage.map(zone => ({ j: "判定区", e: "装备区", h: "手牌区" })[zone]).join("、") + "里的所有牌";
					},
				},
				trigger: { player: "phaseJieshuBegin" },
				forced: true,
				popup: false,
				async content(event, trigger, player) {
					const cards = player.getCards(player.getStorage("fakejueyan_clear").join(""));
					player.removeSkill("fakejueyan_clear");
					if (cards.length) await player.discard({ cards });
				},
			},
			free: {
				charlotte: true,
				mod: {
					cardUsable() {
						return Infinity;
					},
					targetInRange() {
						return true;
					},
				},
			},
		},
	},
	jianglue: {
		...rest.jianglue,
		async content(event, trigger, player) {
			player.awakenSkill("jianglue");
			const { junling, targets } = await player.chooseJunlingFor(player).set("prompt", "选择一项军令，令与你势力相同的其他角色选择是否执行").forResult();
			const members = [player];
			const others = game.filterPlayer(current => current !== player && (current.isFriendOf(player) || (player.identity !== "ye" && current.isUnseen()))).sortBySeat();
			for (const current of others) {
				if (!current.isIn()) continue;
				const hidden = !current.isFriendOf(player);
				const reveal = [current.name1, current.name2].map((name, index) => (lib.character[name]?.group === player.identity && !get.is.double(name) ? index : -1)).filter(i => i !== -1);
				const choice = current.chooseJunlingControl(player, junling, targets).set("prompt", "将略");
				// 暗将都看到军令，不能加入该势力时只需确认。
				if (hidden && (!reveal.length || !current.wontYe(player.identity))) {
					await choice.set("controls", ["ok"]);
					continue;
				}
				const { index } = await choice
					.set("choiceList", [(hidden ? "明置一张武将牌并" : "") + "执行此军令，手牌上限永久+1，然后选择回复1点体力或摸一张牌", "不执行此军令"])
					.set("ai", () => {
						const { player, junling } = get.event().getParent();
						if (player.isUnseen() && lib.skill._mingzhi1.canBecomeJun(player) && get.is.double(player.name2)) return 1;
						if (junling === "junling6" && (player.countCards("h") > 3 || player.countCards("e") > 2)) return 1;
						return junling === "junling5" && !player.isTurnedOver() ? 1 : 0;
					})
					.forResult();
				if (index !== 0) continue;
				if (hidden) {
					const which =
						reveal.length === 1
							? reveal[0]
							: (
									await current
										.chooseControl({
											controls: ["主将", "副将"],
											prompt: "选择要明置的武将牌",
											ai: () => (lib.skill._mingzhi1.canBecomeJun(get.player()) ? 1 : 0),
										})
										.forResult()
								).index;
					await current.showCharacter(which);
				}
				if (!current.isIn()) continue;
				await current.carryOutJunling(player, junling, targets);
				members.push(current);
			}
			for (const member of members) {
				if (!member.isIn()) continue;
				member.addSkill("jianglue_limit");
				member.addMark("jianglue_limit", 1, false);
				game.log(member, "的手牌上限", "#g永久+1");
				const { index } = await member
					.chooseControl({
						controls: ["回复1点体力", "摸一张牌"],
						prompt: "将略：选择一项",
						ai: () => {
							const current = get.player();
							return current.isDamaged() && get.recoverEffect(current, current, current) > 0 ? 0 : 1;
						},
					})
					.forResult();
				if (index === 0) await member.recover();
				else await member.draw();
			}
		},
		subSkill: {
			limit: {
				charlotte: true,
				marktext: "将",
				intro: { content: "手牌上限+#" },
				mod: {
					maxHandcard(player, num) {
						return num + player.countMark("jianglue_limit");
					},
				},
			},
		},
	},
	twxuanhuo: {
		audio: "xuanhuo",
		trigger: { player: "phaseDrawEnd" },
		filter(event, player) {
			return player.countCards("h") >= 2 && game.countPlayer() > 2;
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseCardTarget({
					prompt: get.prompt2("twxuanhuo"),
					position: "h",
					filterCard: true,
					selectCard: 2,
					filterTarget: lib.filter.notMe,
					ai1: card => 7 - get.value(card),
					ai2: target => {
						if (get.attitude(get.player(), target) <= 0) return 0;
						return Math.max(...["sha", "juedou"].map(name => target.getUseValue({ name, isCard: true }, false))) / (target.hasSkillTag("nogain") ? 4 : 1);
					},
				})
				.forResult();
		},
		async content(event, trigger, player) {
			const [recipient] = event.targets;
			await player.give(event.cards, recipient);
			if (!recipient.isIn() || !player.isIn() || game.countPlayer() < 3) return;
			const result = await player
				.chooseTarget({
					prompt: "选择" + get.translation(recipient) + "使用【杀】或【决斗】的目标",
					forced: true,
					filterTarget: (card, player, target) => target !== player && target !== get.event().recipient,
					ai: target => {
						const { recipient, player } = get.event();
						return Math.max(
							...["sha", "juedou"].map(name => {
								const card = { name, isCard: true };
								return recipient.canUse(card, target, false) ? get.effect(target, card, recipient, player) : 0;
							})
						);
					},
				})
				.set("recipient", recipient)
				.forResult();
			if (!result.bool) return;
			const [target] = result.targets;
			player.line(target);
			const choices = ["sha", "juedou"].filter(name => recipient.canUse({ name, isCard: true }, target, false));
			const canTake = recipient.countGainableCards(player, "h") > 0;
			if (canTake) choices.push("交出手牌");
			if (!choices.length) return;
			const name =
				choices.length === 1
					? choices[0]
					: (
							await recipient
								.chooseControl({
									controls: choices,
									prompt: "视为对" + get.translation(target) + "使用一张牌" + (canTake ? "，或令" + get.translation(player) + "获得你的两张手牌" : ""),
									ai: () => {
										const { victim, player, controls, giver } = get.event();
										return controls.slice().sort((a, b) => {
											const score = name => (name === "交出手牌" ? (get.attitude(player, giver) > 0 ? 0 : -2) : get.effect(victim, { name, isCard: true }, player, player));
											return score(b) - score(a);
										})[0];
									},
								})
								.set("victim", target)
								.set("giver", player)
								.forResult()
						).control;
			if (name === "交出手牌") {
				await player.gainPlayerCard({ target: recipient, position: "h", selectButton: 2, forced: true, allowChooseAll: true });
			} else {
				await recipient.useCard({ card: { name, isCard: true }, targets: [target], addCount: false });
			}
		},
		ai: { expose: 0.15 },
	},
	gzyinpan: {
		...rest.gzyinpan,
		subSkill: {
			effect: {
				...rest.gzyinpan.subSkill.effect,
				mod: {
					cardUsable(card, player, num) {
						if (_status.currentPhase === player && card.name === "sha") return num + player.countMark("gzyinpan_effect");
					},
				},
			},
		},
		async content(event, trigger, player) {
			const victim = event.target;
			const attackers = game.filterPlayer(current => current !== victim && current.isEnemyOf(victim)).sortBySeat();
			for (const attacker of attackers) {
				if (!victim.isIn()) return;
				if (!attacker.isIn() || (!_status.connectMode && lib.config.skip_shan && !attacker.hasSha())) continue;
				await attacker
					.chooseToUse({
						prompt: "是否对" + get.translation(victim) + "使用一张【杀】？",
						filterCard: (card, player, chooseEvent) => get.name(card) === "sha" && lib.filter.filterCard(card, player, chooseEvent),
						complexTarget: true,
						filterTarget: (card, player, target) => {
							const victim = get.event().sourcex;
							if (target !== victim && !ui.selected.targets.includes(victim)) return false;
							return lib.filter.filterTarget(card, player, target);
						},
					})
					.set("targetRequired", true)
					.set("complexSelect", true)
					.set("sourcex", victim);
			}
			if (!victim.isIn()) return;
			const hits = victim.getHistory("damage", damage => {
				if (damage.card?.name !== "sha") return false;
				const use = damage.getParent("useCard");
				return use.card === damage.card && use.getParent(2) === event;
			});
			if (!hits.length) return;
			victim.addTempSkill("gzyinpan_effect", { player: "phaseAfter" });
			victim.addMark("gzyinpan_effect", hits.length, false);
			if (hits.some(hit => hit._dyinged)) await victim.recover({ source: player });
		},
	},
	stdshefu: {
		audio: "shefu",
		trigger: { player: "phaseUseEnd" },
		filter(event, player) {
			return player.hasCards("h");
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseCard({
					prompt: get.prompt("stdshefu"),
					prompt2: "将一张手牌扣置于武将牌上，称为“伏兵”",
					position: "h",
					ai: card => (lib.card.list.filter(list => list[2] === card.name).length - 1) / (get.value(card) || 0.5),
				})
				.forResult();
		},
		async content(event, trigger, player) {
			await player.addToExpansion({ cards: event.cards, source: player, animate: "giveAuto", gaintag: ["stdshefu"] });
		},
		marktext: "伏",
		intro: {
			markcount: "expansion",
			mark(dialog, storage, player) {
				const cards = player.getExpansions("stdshefu");
				if (player.isUnderControl(true) && cards.length) dialog.addAuto(cards);
				else return "共有" + get.cnNumber(cards.length) + "张“伏兵”";
			},
		},
		onremove(player, skill) {
			const cards = player.getExpansions(skill);
			if (cards.length) player.loseToDiscardpile({ cards });
		},
		group: "stdshefu_effect",
		subSkill: {
			effect: {
				audio: "shefu",
				trigger: { global: "useCard" },
				filter(event, player) {
					return player.getExpansions("stdshefu").some(card => card.name === event.card.name);
				},
				async cost(event, trigger, player) {
					const cards = player.getExpansions("stdshefu").filter(card => card.name === trigger.card.name);
					const result = await player
						.chooseButton({
							createDialog: [get.prompt("stdshefu") + "（移去一张同名“伏兵”，令" + get.translation(trigger.card) + "无效并摸一张牌）", cards],
							ai: () => (get.event().goon ? 1 : 0),
						})
						.set("goon", lib.skill.sbkanpo.subSkill.kanpo.check(trigger, player))
						.forResult();
					event.result = { bool: result.bool, cards: result.links };
				},
				async content(event, trigger, player) {
					await player.loseToDiscardpile({ cards: event.cards });
					trigger.targets.length = 0;
					trigger.all_excluded = true;
					await player.draw();
				},
			},
		},
	},
	chunlao: {
		trigger: { player: "phaseJieshuBegin" },
		audio: 2,
		audioname: ["xin_chengpu"],
		filter(event, player) {
			return !player.getExpansions("chunlao").length && player.hasCards("he", card => _status.connectMode || get.type(card) !== "basic");
		},
		intro: { content: "expansion", markcount: "expansion" },
		async cost(event, trigger, player) {
			event.result = await player
				.chooseCard({
					prompt: get.prompt("chunlao"),
					prompt2: "将一张非基本牌置于武将牌上，称为“醇”",
					position: "he",
					filterCard: card => get.type(card) !== "basic",
					ai: card => (get.position(card) === "e" ? 6 + get.player().hp : 8) - get.value(card),
				})
				.forResult();
		},
		async content(event, trigger, player) {
			await player.addToExpansion({ cards: event.cards, source: player, animate: "giveAuto", gaintag: ["chunlao"] });
		},
		ai: { threaten: 1.4 },
		group: "chunlao2",
	},
	zhiyan: {
		audio: 2,
		audioname: ["gexuan", "re_yufan"],
		trigger: { player: "phaseJieshuBegin" },
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2("zhiyan"),
					filterTarget: lib.filter.notMe,
					ai: target => get.attitude(get.player(), target) * (target.isDamaged() ? 2 : 1),
				})
				.forResult();
		},
		async content(event, trigger, player) {
			const [target] = event.targets;
			const { cards } = await target.draw({ visible: true }).forResult();
			const card = cards?.[0];
			if (!card || get.type(card) !== "equip") return;
			if (target.getCards("h").includes(card) && target.hasUseTarget(card)) {
				await target.chooseUseTarget({ card, forced: true, nopopup: true });
			}
			if (target.isIn()) await target.recover({ source: player });
		},
		ai: { expose: 0.2, threaten: 1.2 },
	},
	olbingyi: {
		audio: "bingyi",
		usable: 1,
		trigger: { player: "loseAfter", global: "loseAsyncAfter" },
		filter(event, player) {
			return event.type === "discard" && event.getl(player).cards2.length > 0 && player.hasCards("h");
		},
		check(event, player) {
			return get.color(player.getCards("h")) !== "none";
		},
		async content(event, trigger, player) {
			const cards = player.getCards("h");
			await player.showCards(cards, get.translation(player) + "发动了「秉壹」");
			if (get.color(cards) === "none") return;
			const { bool, targets } = await player
				.chooseTarget({
					prompt: "秉壹：令至多" + get.cnNumber(cards.length) + "名角色各摸一张牌",
					selectTarget: [1, cards.length],
					ai: target => {
						const player = get.player();
						if (target === player) return 10;
						return get.attitude(player, target) / Math.sqrt(1 + target.countCards("h")) / (target.hasSkillTag("nogain") ? 10 : 1);
					},
				})
				.forResult();
			if (!bool) return;
			player.line(targets, "green");
			await game.asyncDraw(targets.sortBySeat());
		},
	},
	xinfencheng: {
		skillAnimation: "epic",
		animationColor: "gray",
		audio: 2,
		audioname: ["re_liru"],
		enable: "phaseUse",
		filterTarget: lib.filter.notMe,
		limited: true,
		selectTarget: -1,
		multitarget: true,
		multiline: true,
		line: "fire",
		async content(event, trigger, player) {
			player.awakenSkill("xinfencheng");
			let minimum = 1;
			for (const target of event.targets.slice().sortBySeat(player)) {
				if (!target.isIn()) continue;
				const result = await target
					.chooseToDiscard({
						prompt: "焚城：弃置至少" + get.cnNumber(minimum) + "张牌或受到1点火焰伤害",
						selectCard: [minimum, Infinity],
						position: "he",
						allowChooseAll: true,
						ai: card => {
							const { minimum, player, source } = get.event();
							if (ui.selected.cards.length >= minimum || get.damageEffect(player, source, player, "fire") >= 0) return -1;
							return (player.hp <= 1 ? 15 : 8) - get.value(card);
						},
					})
					.set("minimum", minimum)
					.set("source", player)
					.forResult();
				if (result.bool && result.cards?.length) {
					minimum = Math.min(3, result.cards.length + 1);
				} else {
					await target.damage({ source: player, num: 1, nature: "fire" });
					minimum = 1;
				}
			}
		},
		ai: {
			order: 1,
			result: {
				player(player) {
					let score = 0;
					let minimum = 1;
					for (const target of game.filterPlayer(current => current !== player).sortBySeat(player)) {
						if (get.damageEffect(target, player, target, "fire") >= 0 || target.countDiscardableCards(target, "he") < minimum) {
							score += get.damageEffect(target, player, player, "fire");
							minimum = 1;
						} else {
							score -= (get.attitude(player, target) * minimum) / 4;
							minimum = Math.min(3, minimum + 1);
						}
					}
					return score > 3 ? score : 0;
				},
			},
		},
	},
	jianying: {
		audio: 2,
		locked: false,
		trigger: { player: "useCard" },
		frequent: true,
		usable: 2,
		matches(previous, card) {
			if (!previous) return false;
			const suit = get.suit(previous),
				number = get.number(previous, false);
			return (lib.suit.includes(suit) && suit === get.suit(card)) || (typeof number === "number" && number === get.number(card));
		},
		mod: {
			aiOrder(player, card, num) {
				if (typeof card !== "object" || !player.isPhaseUsing() || player.getStat("triggerSkill").jianying >= 2) return;
				const last = player.getLastUsed();
				if (last && last.getParent("phaseUse") === get.event().getParent("phaseUse") && lib.skill.jianying.matches(last.card, card)) return num + 10;
			},
		},
		filter(event, player) {
			if (!player.isPhaseUsing()) return false;
			const phase = event.getParent("phaseUse");
			if (phase.player !== player) return false;
			const last = player.getLastUsed(1);
			return !!last && last.getParent("phaseUse") === phase && lib.skill.jianying.matches(last.card, event.card);
		},
		async content(event, trigger, player) {
			await player.draw({ nodelay: true });
			if (player.getStat("triggerSkill").jianying >= 2) player.removeTip("jianying");
		},
		onremove(player) {
			player.removeTip("jianying");
		},
		group: "jianying_hint",
		subSkill: {
			hint: {
				charlotte: true,
				trigger: { player: "useCard1" },
				silent: true,
				filter(event, player) {
					return player.isPhaseUsing() && player.getStat("triggerSkill").jianying !== 2;
				},
				async content(event, trigger, player) {
					const suit = get.suit(trigger.card),
						number = get.number(trigger.card, false);
					const hint = (lib.suit.includes(suit) ? get.translation(suit) : "") + (typeof number === "number" ? get.strNumber(number) : "");
					if (hint) player.addTip("jianying", "渐营 " + hint, "phaseUseAfter");
					else player.removeTip("jianying");
				},
			},
		},
	},
	shifei: {
		audio: 2,
		audioname: ["re_guotufengji"],
		enable: ["chooseToRespond", "chooseToUse"],
		viewAs: { name: "shan", isCard: true },
		viewAsFilter(player) {
			return !!_status.currentPhase?.isIn() && player.hasCards("h") && !player.hasSkill("shifei_used");
		},
		prompt: "交给当前回合角色一张手牌，视为使用或打出一张【闪】",
		position: "h",
		filterCard: true,
		selectCard: 1,
		check: card => 8 - get.value(card),
		async precontent(event, trigger, player) {
			const cards = event.result.cards.slice();
			// 交出的手牌不作为虚拟【闪】的实体牌，避免展示或重复失去。
			event.result.cards = [];
			event.result.card = get.autoViewAs({ name: "shan", isCard: true });
			player.addTempSkill("shifei_used");
			await player.give(cards, _status.currentPhase);
		},
		subSkill: { used: { charlotte: true } },
		ai: {
			respondShan: true,
			skillTagFilter(player) {
				return lib.skill.shifei.viewAsFilter(player);
			},
			order: 3,
		},
	},
	beizhan: {
		audio: 2,
		trigger: { player: "phaseJieshuBegin" },
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2("beizhan"),
					ai: target => {
						const attitude = get.attitude(get.player(), target);
						const cap = Math.min(5, target.maxHp);
						const hand = target.countCards("h");
						if (hand >= cap && target.isMaxHandcard()) return -attitude * hand;
						if (hand < cap && game.hasPlayer(current => current.countCards("h") > cap)) return attitude * 2 * (cap - hand);
						return 0;
					},
				})
				.forResult();
		},
		async content(event, trigger, player) {
			const [target] = event.targets;
			await target.drawTo(Math.min(5, target.maxHp));
			target.addSkill("beizhan2");
		},
		ai: { expose: 0.25 },
	},
};
