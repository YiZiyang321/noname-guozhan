import { lib, game, get, ui, _status } from "noname";
import rest from "./rest.js";

export const labels = {
	rejiangchi_limit: "将驰",
	refuman_watch: "抚蛮",
};

export default {
	fakeqizhi: {
		...rest.fakeqizhi,
		filter(event, player) {
			return _status.currentPhase === player && get.type(event.card) !== "equip" && game.hasPlayer(current => !event.targets?.includes(current) && current.hasDiscardableCards(player, "he"));
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2("fakeqizhi"),
					filterTarget: (card, player, target) => !get.event().getTrigger().targets?.includes(target) && target.hasDiscardableCards(player, "he"),
					ai: target => (target === get.player() ? 2 : get.attitude(get.player(), target) <= 0 ? 1 : 0.5),
				})
				.forResult();
		},
	},
	rejiangchi: {
		audio: 2,
		trigger: { player: "phaseUseBegin" },
		async cost(event, trigger, player) {
			const controls = ["摸牌", "cancel2"];
			if (player.countDiscardableCards(player, "he")) controls.unshift("弃牌");
			const { control } = await player
				.chooseControl({
					controls,
					prompt: get.prompt2("rejiangchi"),
					ai: () => {
						const { player, controls } = get.event();
						if (controls.includes("弃牌") && player.countCards("h", "sha") > 1) return "弃牌";
						return player.countCards("h", "sha") ? "cancel2" : "摸牌";
					},
				})
				.forResult();
			event.result = { bool: control !== "cancel2", cost_data: control };
		},
		async content(event, trigger, player) {
			if (event.cost_data === "摸牌") {
				await player.draw();
				player.addTempSkill("rejiangchi_limit");
				player.addMark("rejiangchi_limit", 1, false);
				player.addTempSkill("rejiangchi3", "phaseUseEnd");
			} else if ((await player.chooseToDiscard({ position: "he", forced: true }).forResult()).bool) {
				player.addTempSkill("jiangchi2", "phaseUseEnd");
			}
		},
		subSkill: {
			limit: {
				charlotte: true,
				onremove: true,
				intro: { content: "手牌上限+#" },
				mod: {
					maxHandcard(player, num) {
						return num + player.countMark("rejiangchi_limit");
					},
				},
			},
		},
	},
	qiaoshui3: {
		audio: "qiaoshui",
		sourceSkill: "qiaoshui",
		trigger: { player: "useCard2" },
		silent: true,
		charlotte: true,
		filter(event) {
			return get.type(event.card) === "trick";
		},
		async content(event, trigger, player) {
			player.removeSkill("qiaoshui3");
			const { card, targets } = trigger;
			const info = get.info(card);
			if (!targets?.length || info.multitarget) return;
			const addable = info.allowMultiple === false ? [] : game.filterPlayer(current => current !== player && !targets.includes(current) && lib.filter.targetEnabled2(card, player, current) && lib.filter.targetInRange(card, player, current));
			const removable = targets.length > 1 ? targets.slice() : [];
			if (!addable.length && !removable.length) return;
			const { bool, targets: chosen } = await player
				.chooseTarget({
					prompt: "巧说：" + (addable.length && removable.length ? "增加一名其他目标或减少一名目标" : addable.length ? "增加一名其他目标" : "减少一名目标"),
					filterTarget: (card, player, target) => get.event().eligible.includes(target),
					ai: target => {
						const { player, card, targets } = get.event().getTrigger();
						return (targets.includes(target) ? -1 : 1) * get.effect(target, card, player, player);
					},
				})
				.set("eligible", addable.concat(removable))
				.forResult();
			if (!bool) return;
			player.logSkill("qiaoshui3", chosen);
			if (removable.includes(chosen[0])) targets.remove(chosen[0]);
			else targets.add(chosen[0]);
		},
	},
	jigong2: {
		charlotte: true,
		mod: {
			maxHandcardBase(player, num) {
				const last = player.getHistory("useSkill", evt => evt.skill === "jigong").at(-1);
				const phase = last?.event.getParent("phaseUse");
				if (!phase || phase.player !== player) return 0;
				return player.getHistory("sourceDamage", damage => damage.getParent("phaseUse") === phase).reduce((total, damage) => total + damage.num, 0);
			},
		},
	},

	refuman: {
		audio: 2,
		enable: "phaseUse",
		usable: 1,
		position: "he",
		filterCard: lib.filter.cardDiscardable,
		filterTarget: true,
		filter(event, player) {
			return player.countDiscardableCards(player, "he") > 0;
		},
		check(card) {
			return get.discardPile("sha") || card.name === "sha" ? 7 - get.value(card) : 0;
		},
		async content(event, trigger, player) {
			const { target } = event;
			const card = get.discardPile(card => card.name === "sha");
			if (!card) return;
			const gain = target.gain({ cards: [card], animate: "gain2" });
			if (target !== player) {
				target.addTempSkill("refuman_watch", { player: "phaseAfter" });
				target.markAuto("refuman_watch", [player]);
				gain.gaintag.add("refuman");
			}
			await gain;
		},
		ai: { order: 4, result: { target: 1 } },
		subSkill: {
			watch: {
				charlotte: true,
				trigger: { player: ["useCard", "respond"] },
				silent: true,
				filter(event, player) {
					return player.hasHistory("lose", evt => (evt.relatedEvent || evt.getParent()) === event && event.cards.some(card => evt.gaintag_map?.[card.cardid]?.includes("refuman")));
				},
				async content(event, trigger, player) {
					for (const giver of player.getStorage("refuman_watch")) {
						if (!giver.isIn()) continue;
						giver.logSkill("refuman", player);
						await giver.draw();
					}
				},
				onremove(player) {
					player.removeGaintag("refuman");
					delete player.storage.refuman_watch;
				},
			},
		},
	},
	luoying: {
		audio: 2,
		trigger: { global: ["loseAfter", "loseAsyncAfter", "cardsDiscardAfter"] },
		usable: 1,
		cards(event, player) {
			if (event.name === "cardsDiscard") {
				const judge = event.getParent().relatedEvent;
				if (judge?.name !== "judge" || judge.player === player) return [];
				return event.cards.filterInD("d").filter(card => get.suit(card) === "club");
			}
			if (event.type !== "discard" || event.getlx === false) return [];
			return game
				.filterPlayer2(target => target !== player)
				.flatMap(target => {
					const cards = event.getl(target)?.cards2 || [];
					return cards.filterInD("d").filter(card => card.original !== "j" && get.suit(card, target) === "club");
				});
		},
		filter(event, player) {
			return lib.skill.luoying.cards(event, player).length > 0;
		},
		async cost(event, trigger, player) {
			const cards = lib.skill.luoying.cards(trigger, player);
			if (!cards.length) return;
			const { bool, links } = await player
				.chooseButton({
					createDialog: ["落英：选择要获得的牌", cards],
					selectButton: [1, cards.length],
					allowChooseAll: true,
					ai: button => get.value(button.link, get.player(), "raw"),
				})
				.forResult();
			event.result = { bool, cards: links };
		},
		async content(event, trigger, player) {
			const cards = event.cards.filterInD("d");
			if (cards.length) await player.gain({ cards, animate: "gain2", log: true });
		},
	},
	xinanguo: {
		audio: "anguo",
		enable: "phaseUse",
		usable: 1,
		filter(event, player) {
			return player.countDiscardableCards(player, "he") > 0;
		},
		position: "he",
		filterCard: lib.filter.cardDiscardable,
		check: card => 7 - get.value(card),
		async content(event, trigger, player) {
			const { targets } = await player
				.chooseTarget({
					prompt: "安国：选择一名角色",
					forced: true,
					ai: target => get.attitude(get.player(), target) * (Number(target.isMinHandcard()) + 2 * Number(target.isDamaged() && target.isMinHp()) + Number(target.isMinEquip())),
				})
				.forResult();
			const target = targets?.[0];
			if (!target) return;
			player.line(target, "green");
			if (target.isMinHandcard()) await target.draw();
			if (target.isIn() && target.isMinHp() && target.isDamaged()) await target.recover({ source: player });
			if (target.isIn() && target.isMinEquip()) {
				const equip = Array.from(ui.cardPile.childNodes)
					.filter(card => get.type(card) === "equip" && target.hasUseTarget(card))
					.randomGet();
				if (equip) await target.chooseUseTarget({ card: equip, throw: false, nopopup: true, forced: true });
				game.updateRoundNumber();
			}
		},
		ai: {
			order: 5,
			result: {
				player(player) {
					return game.hasPlayer(target => get.attitude(player, target) > 0 && (target.isMinHandcard() || target.isMinEquip() || (target.isMinHp() && target.isDamaged()))) ? 1 : 0;
				},
			},
		},
	},

	gzwenji: {
		...rest.gzwenji,
		async content(event, trigger, player) {
			const [target] = event.targets;
			const { cards, bool } = await target.chooseCard({ position: "he", forced: true, prompt: "问计：交给" + get.translation(player) + "一张牌" }).forResult();
			if (!bool) return;
			const gain = target.give(cards, player);
			const friendly = () => target.identity === "unknown" || target.isFriendOf(player);
			const initial = friendly();
			if (initial) gain.gaintag.add("gzwenji");
			await gain;
			if (friendly()) {
				if (!initial) player.addGaintag(cards, "gzwenji");
				player.addTempSkill("gzwenji_respond");
				return;
			}
			// 本次来自敌方的牌不享受先前“问计”留下的同势力加成。
			if (initial) player.removeGaintag("gzwenji", cards);
			if (!target.isIn()) return;
			if (player.hasCard(card => !cards.includes(card) && !card.hasGaintag("gzwenji"), "he")) {
				const back = await player
					.chooseCard({
						prompt: "交给" + get.translation(target) + "一张其他牌，或令其摸一张牌",
						position: "he",
						filterCard: card => !get.event().received.includes(card) && !card.hasGaintag("gzwenji"),
						ai: card => 5 - get.value(card),
					})
					.set("received", cards)
					.forResult();
				if (back.bool) {
					await player.give(back.cards, target);
					return;
				}
			}
			await target.draw();
		},
	},
	gzpozhen: {
		...rest.gzpozhen,
		async content(event, trigger, player) {
			player.awakenSkill("gzpozhen");
			const target = trigger.player;
			target.addTempSkill("gzpozhen2");
			const list = game.filterPlayer(current => current.inline(target));
			// 对每一个围攻关系取完整的三人，兼有多个关系时同一人只询问一次。
			for (const center of [target.getPrevious(), target, target.getNext()]) {
				if (!center?.sieged()) continue;
				const members = [center.getPrevious(), center, center.getNext()];
				if (members.includes(target)) list.addArray(members);
			}
			list.remove(player);
			for (const current of list.sortBySeat(target)) {
				if (!current.isIn() || !current.hasDiscardableCards(player, "he")) continue;
				await player
					.discardPlayerCard({
						target: current,
						position: "he",
						prompt: "破阵：是否弃置" + get.translation(current) + "的一张牌？",
						ai: button => {
							const { target, player } = get.event();
							return get.attitude(player, target) > 0 ? -1 : get.buttonValue(button);
						},
					})
					.set("boolline", true);
			}
		},
	},
	qingjian: {
		audio: 2,
		trigger: { player: "gainAfter" },
		usable: 4,
		filter(event, player) {
			return event.getParent("phaseDraw")?.player !== player && event.getg(player).some(card => get.position(card) === "h" && get.owner(card) === player);
		},
		choose(player, cards) {
			return player
				.chooseCardTarget({
					prompt: "清俭：将本次获得的任意张牌交给一名其他角色",
					position: "h",
					selectCard: [1, cards.length],
					filterCard: card => get.event().available.includes(card),
					filterTarget: lib.filter.notMe,
					allowChooseAll: true,
					ai1: card => {
						if (ui.selected.cards.length) return -1;
						return card.name === "du" ? 20 : get.player().needsToDiscard();
					},
					ai2: target => {
						const att = get.attitude(get.player(), target);
						if (ui.selected.cards[0]?.name === "du") return target.hasSkillTag("nodu") ? 0 : 1 - att;
						return target.countCards("h") > get.player().countCards("h") ? 0 : att - 4;
					},
				})
				.set("available", cards);
		},
		async cost(event, trigger, player) {
			event.result = await lib.skill.qingjian.choose(player, trigger.getg(player)).forResult();
		},
		async content(event, trigger, player) {
			const pending = trigger.getg(player).slice();
			let choice = { cards: event.cards, targets: event.targets };
			while (choice?.cards?.length) {
				const { cards, targets } = choice;
				pending.removeArray(cards);
				await player.give(cards, targets[0], true);
				const available = pending.filter(card => get.position(card) === "h" && get.owner(card) === player);
				if (!available.length) break;
				choice = await lib.skill.qingjian.choose(player, available).forResult();
				if (!choice.bool) break;
				player.line(choice.targets, "green");
			}
		},
	},
};
