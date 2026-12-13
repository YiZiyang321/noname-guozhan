import { lib, game, ui, get, _status } from "noname";

// 同名技能只在国战中覆盖，避免改动共用武将包。
export default {
	retishen: {
		audio: 2,
		skillAnimation: true,
		animationColor: "soil",
		limited: true,
		trigger: { player: "phaseZhunbeiBegin" },
		filter(event, player) {
			return typeof player.storage.retishen2 === "number" && player.hp < player.storage.retishen2;
		},
		check(event, player) {
			return player.hp <= 1 || player.hp < player.storage.retishen2 - 1;
		},
		async content(event, trigger, player) {
			player.awakenSkill(event.name);
			const recovery = player.recover({ num: player.storage.retishen2 - player.hp });
			await recovery;
			// 只计这次回复直接造成的体力变化，不计联动技能的额外回复或失去体力。
			const changes = game.getGlobalHistory("changeHp", evt => evt.player === player && evt.getParent() === recovery);
			const amount = changes.reduce((sum, evt) => sum + evt.changedHp, 0);
			if (amount > 0) {
				await player.draw(amount);
			}
		},
		intro: {
			mark(dialog, content, player) {
				if (!player.storage.retishen) {
					return "上回合体力：" + (player.storage.retishen2 ?? "无");
				}
			},
			content: "limited",
		},
		group: "retishen2",
	},
	retishen2: {
		trigger: { player: "phaseAfter" },
		lastDo: true,
		silent: true,
		sourceSkill: "retishen",
		async content(event, trigger, player) {
			player.storage.retishen2 = player.hp;
			game.broadcast(
				(current, hp) => {
					current.storage.retishen2 = hp;
				},
				player,
				player.hp
			);
			player.syncStorage("retishen2");
		},
	},
	sijian: {
		audio: 2,
		preHidden: true,
		trigger: {
			player: ["loseAfter", "damageEnd", "recoverAfter"],
			global: ["equipAfter", "addJudgeAfter", "gainAfter", "loseAsyncAfter", "addToExpansionAfter"],
		},
		filter(event, player) {
			if (!game.hasPlayer(target => target !== player && target.countDiscardableCards(player, "he") > 0)) return false;
			if (event.name === "damage" || event.name === "recover") return event.num > 0 && player.hp === 1;
			return !player.hasCards("h") && event.getl(player)?.hs?.length > 0;
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt("sijian"),
					prompt2: "弃置一名其他角色的一张牌",
					filterTarget: (card, player, target) => target !== player && target.countDiscardableCards(player, "he") > 0,
					ai: target => -get.attitude(get.event().player, target),
				})
				.setHiddenSkill("sijian")
				.forResult();
		},
		async content(event, trigger, player) {
			await player.discardPlayerCard({ target: event.targets[0], position: "he", forced: true });
		},
		ai: { expose: 0.2 },
	},
	dimeng: {
		audio: 2,
		enable: "phaseUse",
		usable: 1,
		position: "he",
		selectCard: [0, Infinity],
		selectTarget: 2,
		complexCard: true,
		complexTarget: true,
		multitarget: true,
		multiline: true,
		validCost(player, first, last, count) {
			const gap = Math.abs(first.countCards("h") - last.countCards("h"));
			return count === gap || (count === 0 && gap > player.countCards("he"));
		},
		filterCard(card, player) {
			if (!lib.filter.cardDiscardable(card, player, "dimeng")) return false;
			const [first, last] = ui.selected.targets;
			return !last || ui.selected.cards.length < Math.abs(first.countCards("h") - last.countCards("h"));
		},
		filterTarget(card, player, target) {
			if (target === player) return false;
			const [first] = ui.selected.targets;
			return !first || lib.skill.dimeng.validCost(player, first, target, ui.selected.cards.length);
		},
		filterOk() {
			const [first, last] = ui.selected.targets;
			return !!last && lib.skill.dimeng.validCost(get.event().player, first, last, ui.selected.cards.length);
		},
		async content(event, trigger, player) {
			const [first, last] = event.targets;
			// 弃牌由引擎在发动前结算。零弃牌且双方手牌数不等才支付体力。
			if (!event.cards.length && first.countCards("h") !== last.countCards("h")) await player.loseHp();
			if (first.isIn() && last.isIn()) await first.swapHandcards(last);
		},
		check(card) {
			const player = get.event().player;
			const targets = game.filterPlayer(target => target !== player);
			const friends = targets.filter(target => get.attitude(player, target) > 0);
			const enemies = targets.filter(target => get.attitude(player, target) < 0);
			const costs = friends.flatMap(friend => enemies.map(enemy => enemy.countCards("h") - friend.countCards("h")));
			const gap = Math.max(0, ...costs.filter(count => count <= player.countCards("he")));
			return ui.selected.cards.length < gap ? 6 - get.value(card) : 0;
		},
		ai: {
			order: 7,
			result: {
				target(player, target) {
					const [first] = ui.selected.targets;
					if (!first) return 1 / (1 + target.countCards("h"));
					const gain = target.countCards("h") - first.countCards("h");
					if (gain <= 0 || (player.hp <= 1 && gain > player.countCards("he"))) return 0;
					return -gain;
				},
			},
		},
	},
	gzpindi: {
		audio: "repindi",
		enable: "phaseUse",
		position: "he",
		filterTarget(card, player, target) {
			return !player.getStorage("gzpindi_target").includes(target);
		},
		filterCard(card, player) {
			return !player.getStorage("gzpindi_type").includes(get.type2(card, player));
		},
		check(card) {
			return 6 + get.event().player.getHistory("useSkill", entry => entry.skill === "gzpindi").length - get.value(card);
		},
		async content(event, trigger, player) {
			const { target, cards } = event;
			player.addTempSkill("gzpindi_clear", ["phaseUseAfter", "phaseAfter"]);
			player.markAuto("gzpindi_target", [target]);
			player.markAuto("gzpindi_type", [get.type2(cards[0], cards[0].original === "h" ? player : false)]);
			const count = player.getStat("skill").gzpindi;
			const name = get.translation(target);
			const n = get.cnNumber(count);
			if (target.countCards("he")) {
				const { index } = await player
					.chooseControl({
						choiceList: [`令${name}摸${n}张牌`, `令${name}弃置${n}张牌`],
						ai: () => (get.attitude(player, target) > 0 ? 0 : 1),
					})
					.forResult();
				if (index === 1) {
					await target.chooseToDiscard({ position: "he", selectCard: count, forced: true });
					return;
				}
			}
			await target.draw(count);
		},
		subSkill: {
			clear: {
				charlotte: true,
				onremove(player) {
					delete player.storage.gzpindi_target;
					delete player.storage.gzpindi_type;
				},
			},
		},
		ai: {
			order: 9,
			threaten: 1.9,
			result: {
				target(player, target) {
					const att = get.attitude(player, target);
					if (att <= 0 && target.countCards("he") <= player.getHistory("useSkill", entry => entry.skill === "gzpindi").length) return 0;
					return Math.sign(att);
				},
			},
		},
	},
	gzzishou: {
		audio: "zishou",
		trigger: { player: "phaseDrawBegin2" },
		preHidden: true,
		filter(event) {
			return !event.numFixed && game.countGroup() > 0;
		},
		check(event, player) {
			const offense = player.countCards("h", card => get.tag(card, "damage") && game.hasPlayer(target => target !== player && player.canUse(card, target) && get.effect(target, card, player, player) > 0));
			return game.countGroup() > offense;
		},
		async content(event, trigger, player) {
			trigger.num += game.countGroup();
			player.addTempSkill("gzzishou2");
		},
		ai: { threaten: 1.5 },
	},
	gzzishou2: {
		charlotte: true,
		mark: true,
		marktext: "守",
		intro: { name: "自守", content: "本回合防止你对其他角色造成的伤害" },
		trigger: { source: "damageBegin4" },
		forced: true,
		locked: false,
		filter(event, player) {
			return event.player !== player;
		},
		async content(event, trigger) {
			trigger.cancel();
		},
		ai: {
			effect: {
				player(card, player, target) {
					if (player !== target && get.tag(card, "damage")) return "zerotarget";
				},
			},
		},
	},
	gzzongshi: { audio: "zongshi", inherit: "zongshi" },
	gz_fenyue: {
		audio: "fenyue",
		inherit: "xinfenyue",
		usable() {
			return game.countGroup();
		},
		filter(event, player) {
			return (player.getStat().skill.gz_fenyue || 0) < game.countGroup() && player.countCards("h") > 0 && game.hasPlayer(target => player.canCompare(target));
		},
	},
	gz_huomo: {
		audio: "huomo",
		enable: "chooseToUse",
		names: ["sha", "shan", "jiu"],
		material(card) {
			return get.type(card) !== "basic" && get.color(card) === "black";
		},
		canUseInk(player) {
			return !player.hasSkill("gz_huomo_used") && player.hasCard(lib.skill.gz_huomo.material, "he");
		},
		hiddenCard(player, name) {
			return lib.skill.gz_huomo.names.includes(name) && lib.skill.gz_huomo.canUseInk(player);
		},
		options(event, player) {
			return lib.skill.gz_huomo.names.filter(name => lib.inpile.includes(name) && event.filterCard({ name, isCard: true }, player, event));
		},
		filter(event, player) {
			return event.type !== "wuxie" && lib.skill.gz_huomo.canUseInk(player) && lib.skill.gz_huomo.options(event, player).length > 0;
		},
		chooseButton: {
			dialog(event, player) {
				return ui.create.dialog("活墨", [lib.skill.gz_huomo.options(event, player).map(name => ["基本", "", name]), "vcard"], "hidden");
			},
			check(button) {
				return { jiu: 3.01, sha: 2.9, shan: 1 }[button.link[2]] || 0;
			},
			backup(links) {
				return {
					check: card => 1 / Math.max(0.1, get.value(card)),
					filterCard: lib.skill.gz_huomo.material,
					position: "he",
					viewAs: { name: links[0][2], suit: "none", number: null, isCard: true },
					popname: true,
					ignoreMod: true,
					async precontent(event, trigger, player) {
						const { cards, card } = event.result;
						player.logSkill("gz_huomo");
						player.addTempSkill("gz_huomo_used");
						game.log(player, "将", cards, "置于牌堆顶");
						event.result.card = { name: card.name, suit: "none", number: null, isCard: true };
						event.result.cards = [];
						await player.lose({ cards, position: ui.cardPile, insert_card: true, visible: true });
					},
				};
			},
			prompt(links) {
				return "将一张黑色非基本牌置于牌堆顶并视为使用一张" + get.translation(links[0][2]);
			},
		},
		subSkill: { used: { charlotte: true } },
		ai: {
			order() {
				const evt = get.event();
				return evt.filterCard({ name: "jiu" }, evt.player, evt) && get.effect(evt.player, { name: "jiu" }) > 0 ? 3.1 : 2.9;
			},
			respondSha: true,
			respondShan: true,
			save: true,
			skillTagFilter(player, tag, arg) {
				if (!lib.skill.gz_huomo.canUseInk(player) || (tag === "respondSha" && arg !== "use")) return false;
			},
			result: { player: 1 },
		},
	},
	gz_duoding: {
		audio: "zuoding",
		trigger: { global: "useCardToPlayered" },
		round: 1,
		preHidden: true,
		filter(event, player) {
			return event.getParent().triggeredTargets3.length <= 1 && get.suit(event.card) === "spade" && _status.currentPhase === event.player && event.player !== player && event.targets?.length && !game.countPlayer2(current => current.getHistory("damage").length > 0);
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt("gz_duoding"),
					prompt2: "令其中一名目标角色摸一张牌",
					targetlist: trigger.targets.slice(),
					filterTarget: (card, player, target) => get.event().targetlist.includes(target),
					ai: target => get.attitude(get.event().player, target),
				})
				.setHiddenSkill("gz_duoding")
				.forResult();
		},
		async content(event) {
			await event.targets[0].draw();
		},
		ai: { expose: 0.2 },
	},
	gz_gushe: {
		audio: "gushe",
		enable: "phaseUse",
		usable: 1,
		preHidden: true,
		filter(event, player) {
			return ui.cardPile.childNodes.length > 0 && game.countGroup() > 0 && game.hasPlayer(current => player.canCompare(current, true));
		},
		plan(player) {
			const mine = Math.min(13, 7 + 3 * player.countMark("gz_jici"));
			const candidates = game
				.filterPlayer(t => player.canCompare(t, true))
				.map(target => {
					const win = ((mine - 1) / 13) ** Math.max(1, target.countCards("h"));
					return { target, value: 1.5 * win - 0.5 - 0.8 * Math.sign(get.attitude(player, target)) };
				})
				.sort((a, b) => b.value - a.value);
			const chosen = [];
			let score = 0;
			const max = game.countGroup();
			for (const { target, value } of candidates) {
				if (value <= 0 || chosen.length >= max) break;
				if (chosen.some(other => other.isFriendOf(target))) continue;
				chosen.push(target);
				score += value;
			}
			return { chosen, score };
		},
		async content(event, trigger, player) {
			const { chosen } = lib.skill.gz_gushe.plan(player);
			const result = await player
				.chooseTarget({
					prompt: get.prompt2("gz_gushe"),
					selectTarget: [1, game.countGroup()],
					complexTarget: true,
					filterTarget(card, player, target) {
						return player.canCompare(target, true) && !ui.selected.targets.some(other => other.isFriendOf(target));
					},
					chosen,
					ai(target) {
						const i = get.event().chosen.indexOf(target);
						return i < 0 ? 0 : 10 - i;
					},
				})
				.setHiddenSkill("gz_gushe")
				.forResult();
			if (!result.bool || !result.targets?.length) return;
			player.logSkill("gz_gushe", result.targets);
			const [top] = get.cards(1);
			if (!top) return;
			await game.cardsGotoOrdering([top]);
			const compare = player.chooseToCompare(result.targets);
			compare.fixedResult = { [player.playerid]: top };
			compare.callback = lib.skill.gz_gushe.callback;
			await compare;
		},
		async callback(event, trigger, player) {
			if (event.winner === player) await player.draw();
			else if (player.countCards("he")) await player.chooseToDiscard({ position: "he", forced: true, prompt: "鼓舌，弃置一张牌" });
		},
		ai: { expose: 0.3, order: 6, result: { player: player => lib.skill.gz_gushe.plan(player).score } },
	},
	gz_jici: {
		audio: "jici",
		locked: true,
		mark: true,
		marktext: "词",
		intro: { name: "激词", content: (storage, player) => "你的拼点点数+" + 3 * player.countMark("gz_jici") },
		trigger: { player: "compare", target: "compare" },
		forced: true,
		filter(event, player) {
			const key = event.player === player ? "num1" : "num2";
			return typeof event[key] === "number" && 3 * player.countMark("gz_jici") !== (event.gz_jici_applied?.[player.playerid] || 0);
		},
		async content(event, trigger, player) {
			// 一对多拼点共用发起方点数，每次只补上相对前一目标的差值。
			const applied = (trigger.gz_jici_applied ??= {});
			const bonus = 3 * player.countMark("gz_jici");
			const key = trigger.player === player ? "num1" : "num2";
			trigger[key] += bonus - (applied[player.playerid] || 0);
			applied[player.playerid] = bonus;
			game.log(player, "的拼点点数变为", "#g" + trigger[key]);
		},
		group: "gz_jici_count",
		ai: { combo: "gz_gushe" },
		subSkill: {
			count: {
				trigger: { player: ["chooseToCompareAfter", "compareMultipleAfter"], target: ["chooseToCompareAfter", "compareMultipleAfter"] },
				forced: true,
				popup: false,
				silent: true,
				filter(event, player) {
					return !event.compareMultiple && typeof event.num1 === "number" && typeof event.num2 === "number" && (event.player === player || event.target === player);
				},
				async content(event, trigger, player) {
					const diff = (trigger.num1 - trigger.num2) * (trigger.player === player ? 1 : -1);
					if (diff > 0) player.clearMark("gz_jici");
					else if (diff < 0) player.addMark("gz_jici", 1);
				},
			},
		},
	},
	gz_hongde: {
		audio: "hongde",
		preHidden: true,
		trigger: { player: ["loseAfter", "gainAfter"], global: "loseAsyncAfter" },
		filter(event, player) {
			const cards = event.name === "gain" ? event.cards : event.getl(player)?.cards2;
			return cards?.length >= 2 && game.hasPlayer(target => !player.getStorage("gz_hongde_used").includes(target));
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2("gz_hongde"),
					filterTarget: (card, player, target) => !player.getStorage("gz_hongde_used").includes(target),
					ai(target) {
						const player = get.event().player;
						const att = get.attitude(player, target);
						if (att > 0) return target.hasSkillTag("nogain") ? 0 : att / Math.sqrt(1 + target.countCards("h"));
						if (att === 0) return 0;
						const hidden = !target.isAllCardsKnown(player);
						const cards = target.getDiscardableCards(target, "he", card => card.isKnownBy(player));
						if (!hidden && !cards.length) return 0;
						// get.value also counts identical cards stored under Wooden Ox. Cargo is not a discard option.
						const useBase = hidden || target.hasCards("s", card => !card.isKnownBy(player));
						const values = cards.map(card => {
							if (!useBase) return get.value(card, target);
							if (get.position(card) === "e") return get.equipValueNumber(card) || 4;
							const ai = get.info(card, false).ai;
							const value = ai?.value ?? ai?.basic?.value;
							const base = Array.isArray(value) ? value[0] : value;
							return Number.isFinite(base) ? base : 4;
						});
						return Math.max(0, Math.min(hidden ? 4 : 8, ...values)) / 2;
					},
				})
				.setHiddenSkill("gz_hongde")
				.forResult();
		},
		async content(event, trigger, player) {
			const [target] = event.targets;
			player.addTempSkill("gz_hongde_used");
			player.markAuto("gz_hongde_used", [target]);
			if (target.countDiscardableCards(target, "he")) {
				const { index } = await player
					.chooseControl({
						controls: ["摸一张牌", "弃一张牌"],
						prompt: "弘德，令" + get.translation(target) + "…",
						choice: get.attitude(player, target) > 0 ? 0 : 1,
					})
					.forResult();
				if (index === 1) {
					await target.chooseToDiscard({ position: "he", forced: true });
					return;
				}
			}
			await target.draw();
		},
		subSkill: { used: { charlotte: true, onremove: true } },
	},
	gz_dingpan: {
		audio: "dingpan",
		enable: "phaseUse",
		usable: 1,
		position: "he",
		filterCard: true,
		selectCard: 2,
		filter(event, player) {
			return player.countCards("he") >= 2 && game.hasPlayer(current => current.countCards("e") > 0);
		},
		filterTarget(card, player, target) {
			return target.countCards("e") > 0;
		},
		check: card => 6 - get.value(card),
		async content(event, trigger, player) {
			const { target } = event;
			if (target.countDiscardableCards(player, "e")) {
				const { index } = await target
					.chooseControl({
						prompt: "定叛，选择一项",
						choiceList: [`令${get.translation(player)}弃置你装备区的一张牌`, `将你装备区的牌收回手牌，然后受到${get.translation(player)}造成的1点伤害`],
						source: player,
						ai(event, me) {
							const from = get.event().source;
							return get.effect(me, { name: "guohe_copy2" }, from, me) >= me.countCards("e") * 2 + get.damageEffect(me, from, me) ? 0 : 1;
						},
					})
					.forResult();
				if (index === 0) {
					await player.discardPlayerCard({ target, position: "e", forced: true });
					return;
				}
			}
			const cards = target.getCards("e");
			if (cards.length) await target.gain({ cards, animate: "gain2" });
			await target.damage({ source: player });
		},
		ai: {
			order: 6,
			result: {
				target(player, target) {
					const count = target.countCards("e");
					if (!count) return 0;
					return Math.min(get.effect(target, { name: "guohe_copy2" }, player, player), get.damageEffect(target, player, player) + 0.8 * count * Math.sign(get.attitude(player, target)));
				},
			},
		},
	},
};
