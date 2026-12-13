import { game, get, lib, ui, _status } from "noname";
import normal from "./normal.js";

export const labels = {
	rerende_targeted: "仁德",
	gz_dianpei: "颠沛",
	gz_dianpei_info: "每回合限一次，你可以弃置两张牌，然后视为使用一张你本回合未使用过的基本牌。",
	gz_dianpei_backup: "颠沛",
	gz_lianhuan_add: "连环",
	gz_guanshi_trigger: "观势",
	gz_guanshi_bg: "兆",
};

const canSee = player => player === game.me || player.isUnderControl();
const canDiscard = (card, player) => lib.filter.cardDiscardable(card, player, "gz_dianpei");
const canAdd = (card, player, targets, current) => !targets.includes(current) && lib.filter.targetEnabled2(card, player, current);

/** 只按公开弃牌估计花色余量，不查看牌堆和他人的手牌。
 * @param {string} suit
 * @returns {number}
 */
function suitValue(suit) {
	const seen = Array.from(ui.discardPile.childNodes, card => get.suit(card, false)).filter(value => lib.suit.includes(value));
	return seen.length < 8 ? 0 : 1 - (4 * seen.filter(value => value === suit).length) / seen.length;
}

export default {
	rerende: {
		...normal.gz_rende,
		audio: 2,
		marktext: "仁",
		intro: { content: "本阶段已交给其他角色#张牌" },
		onremove: true,
		filter(event, player) {
			return player.hasCards("h") && game.hasPlayer(target => lib.skill.rerende.filterTarget(null, player, target));
		},
		filterTarget(card, player, target) {
			return target !== player && !player.getStorage("rerende_targeted").includes(target);
		},
		async content(event, trigger, player) {
			const { cards, target } = event;
			// 同一阶段只累计本次新增张数。跨过两张门槛后，即使放弃用牌也不再询问。
			const previous = player.countMark("rerende");
			player.addTempSkill("rerende_targeted", { player: "phaseUseAfter" });
			player.markAuto("rerende_targeted", [target]);
			player.addMark("rerende", cards.length, false);
			await player.give(cards, target);
			if (previous >= 2 || previous + cards.length < 2 || !player.isIn()) return;
			const list = get.inpileVCardList(([type, , name, nature]) => type === "basic" && !(name === "tao" && _status._aozhan) && player.hasUseTarget(get.autoViewAs({ name, nature, isCard: true }), undefined, true));
			if (!list.length) return;
			const { links } = await player
				.chooseButton({
					createDialog: ["仁德，是否视为使用一张基本牌？", [list, "vcard"]],
					ai: button => get.player().getUseValue({ name: button.link[2], nature: button.link[3], isCard: true }),
				})
				.forResult();
			if (!links?.length) return;
			const [, , name, nature] = links[0];
			await player.chooseUseTarget({ card: get.autoViewAs({ name, nature, isCard: true }), forced: true });
		},
		subSkill: {
			targeted: {
				charlotte: true,
				onremove(player) {
					delete player.storage.rerende_targeted;
					player.clearMark("rerende", false);
				},
			},
		},
	},
	gz_jiyu: {
		audio: "rerende",
		enable: "phaseUse",
		limited: true,
		skillAnimation: true,
		animationColor: "fire",
		derivation: "gz_dianpei",
		filter(event, player) {
			return player.hasSkill("rerende");
		},
		async content(event, trigger, player) {
			player.awakenSkill(event.name);
			await player.changeSkills(["gz_dianpei"], ["rerende"]);
		},
		ai: {
			order: 0.5,
			result: {
				player(player) {
					return !game.hasPlayer(current => current !== player && current.isFriendOf(player)) || (game.roundNumber >= 3 && player.countCards("he") >= 2) ? 1 : 0;
				},
			},
		},
	},
	gz_dianpei: {
		audio: "rerende",
		enable: "chooseToUse",
		usableNow(player) {
			return !player.hasSkill("gz_dianpei_used") && player.countCards("he", card => canDiscard(card, player)) >= 2;
		},
		nameOk(player, name) {
			return lib.inpile.includes(name) && get.type(name) === "basic" && !(name === "tao" && _status._aozhan) && !player.hasHistory("useCard", evt => evt.card?.name === name);
		},
		choices(event, player) {
			return get.inpileVCardList(([, , name, nature]) => lib.skill.gz_dianpei.nameOk(player, name) && event.filterCard(get.autoViewAs({ name, nature, isCard: true }), player, event));
		},
		hiddenCard(player, name) {
			return lib.skill.gz_dianpei.usableNow(player) && lib.skill.gz_dianpei.nameOk(player, name);
		},
		filter(event, player) {
			return lib.skill.gz_dianpei.usableNow(player) && lib.skill.gz_dianpei.choices(event, player).length > 0;
		},
		chooseButton: {
			dialog(event, player) {
				return ui.create.dialog("颠沛，选择要使用的基本牌", [lib.skill.gz_dianpei.choices(event, player), "vcard"], "hidden");
			},
			check(button) {
				if (get.event().getParent().type !== "phase") return 1;
				return get.player().getUseValue({ name: button.link[2], nature: button.link[3], isCard: true }) / 4;
			},
			backup(links) {
				const [, , name, nature] = links[0];
				return {
					selectCard: 2,
					position: "he",
					filterCard(card, player) {
						return lib.filter.cardDiscardable(card, player, "gz_dianpei");
					},
					viewAs: { name, nature, suit: "none", number: null, isCard: true },
					ignoreMod: true,
					check: card => 6 - get.value(card),
					async precontent(event, trigger, player) {
						player.logSkill("gz_dianpei");
						player.addTempSkill("gz_dianpei_used");
						const { cards, card } = event.result;
						// 这两张牌是弃置的代价，不作为基本牌的实体牌。
						event.result.card = { name: card.name, nature: card.nature, isCard: true };
						event.result.cards = [];
						delete event.result.skill;
						await player.discard({ cards });
					},
				};
			},
			prompt(links) {
				return "弃置两张牌，视为使用" + get.translation({ name: links[0][2], nature: links[0][3] });
			},
		},
		subSkill: { used: { charlotte: true } },
		ai: {
			order: 1,
			save: true,
			respondShan: true,
			skillTagFilter(player, tag) {
				return lib.skill.gz_dianpei.hiddenCard(player, tag === "save" ? "tao" : "shan");
			},
			result: { player: 1 },
		},
	},
	gz_lianhuan: {
		...normal.gz_lianhuan,
		position: "hes",
		hiddenCard(player, name) {
			return name === "tiesuo" && player.hasCard(card => get.suit(card, player) === "club", "hes");
		},
		filter(event, player) {
			return lib.skill.gz_lianhuan.hiddenCard(player, "tiesuo") && (event.type === "phase" || event.filterCard(get.autoViewAs({ name: "tiesuo" }, "unsure"), player, event));
		},
		group: "gz_lianhuan_add",
		subSkill: {
			add: {
				audio: "lianhuan",
				trigger: { player: "useCard2" },
				preHidden: true,
				filter(event, player) {
					if (event.card.name !== "tiesuo" || get.is.converted(event) || !event.targets?.length) return false;
					const info = get.info(event.card);
					return info.allowMultiple !== false && !info.multitarget && game.hasPlayer(current => canAdd(event.card, player, event.targets, current));
				},
				async cost(event, trigger, player) {
					event.result = await player
						.chooseTarget({
							prompt: "连环，是否为这张【铁索连环】额外指定一个目标？",
							original: trigger.targets.slice(),
							chain: trigger.card,
							filterTarget(card, owner, current) {
								const { original, chain } = get.event();
								return !original.includes(current) && lib.filter.targetEnabled2(chain, owner, current);
							},
							ai(target) {
								return get.effect(target, get.event().chain, get.player(), get.player());
							},
						})
						.setHiddenSkill("gz_lianhuan")
						.forResult();
				},
				async content(event, trigger, player) {
					trigger.targets.addArray(event.targets);
					game.log(event.targets, "也成为了", trigger.card, "的目标");
				},
			},
		},
	},
	gzniepan: {
		audio: "niepan",
		enable: "chooseToUse",
		limited: true,
		unique: true,
		mark: true,
		skillAnimation: true,
		animationColor: "orange",
		filter(event, player) {
			return event.type === "dying" && player === event.dying && !player.awakenedSkills.includes("gzniepan");
		},
		async content(event, trigger, player) {
			player.awakenSkill(event.name);
			const cards = player.getCards("hej");
			if (cards.length) await player.discard({ cards });
			await player.link(false);
			await player.turnOver(false);
			await player.draw(2);
			if (player.hp < 2) await player.recover(2 - player.hp);
			player.removeSkill("gz_juanyu");
		},
		ai: {
			order: 1,
			save: true,
			skillTagFilter(player, tag, target) {
				return player === target && !player.awakenedSkills.includes("gzniepan");
			},
			result: {
				player: player => (player.hp <= 0 ? 10 : 0),
			},
		},
	},
	gz_juanyu: {
		trigger: { source: "damageEnd" },
		preHidden: true,
		frequent: true,
		filter(event, player) {
			return event.player?.isIn() && event.hasNature("fire") && !player.getStorage("gz_juanyu_used").includes(event.player);
		},
		async content(event, trigger, player) {
			player.addTempSkill("gz_juanyu_used");
			player.markAuto("gz_juanyu_used", [trigger.player]);
			await player.draw();
		},
		subSkill: { used: { charlotte: true, onremove: true } },
		ai: { threaten: 1.4 },
	},
	gz_guanshi: {
		audio: "guanxing",
		enable: "phaseUse",
		usable: 1,
		preHidden: true,
		group: "gz_guanshi_trigger",
		/** 先在私有选择框定好“兆”和牌序，再移动牌，避免换兆触发的摸牌拿走待排序的牌。
		 * @param {GameEvent} event
		 * @param {GameEvent} trigger
		 * @param {Player} player
		 * @returns {Promise<void>}
		 */
		async content(event, trigger, player) {
			const cards = get.cards(3);
			if (!cards.length) return;
			const pick = await player
				.chooseButton({
					createDialog: ["观势，选一张扣置为“兆”", cards],
					forced: true,
					ai(button) {
						return lib.skill.gz_guanshi.suitValue(get.suit(button.link, false)) * 6 + get.value(button.link, get.player());
					},
				})
				.forResult();
			const omen = cards.includes(pick.links?.[0]) ? pick.links[0] : cards[0];
			const rest = cards.filter(card => card !== omen);
			if (rest.length > 1) {
				const top = await player
					.chooseButton({
						createDialog: ["观势，选择放在牌堆最上面的一张", rest],
						forced: true,
						ai(button) {
							const owner = get.player();
							return get.value(button.link, owner) * (get.attitude(owner, owner.getNext()) >= 0 ? 1 : -1);
						},
					})
					.forResult();
				if (top.links?.[0] === rest[1]) rest.reverse();
			}
			if (rest.length) await game.cardsGotoPile(rest.reverse(), "insert");
			const previous = player.getExpansions("gz_guanshi");
			if (previous.length) await player.loseToDiscardpile({ cards: previous });
			const placement = player.addToExpansion({ cards: [omen], animate: "draw" });
			placement.gaintag.add("gz_guanshi");
			await placement;
		},
		suitValue,
		marktext: "兆",
		intro: {
			markcount: "expansion",
			mark(dialog, content, player) {
				const cards = player.getExpansions("gz_guanshi");
				if (!cards.length) return;
				if (canSee(player)) dialog.addAuto(cards);
				else return "有一张“兆”";
			},
			content(content, player) {
				const cards = player.getExpansions("gz_guanshi");
				if (cards.length) return canSee(player) ? get.translation(cards) : "有一张“兆”";
			},
		},
		onremove(player, skill) {
			const cards = player.getExpansions(skill);
			if (cards.length) player.loseToDiscardpile({ cards });
		},
		ai: {
			order: 9,
			result: { player: player => (player.getExpansions("gz_guanshi").length ? 0.4 : 1) },
			threaten: 1.2,
		},
		subSkill: {
			used: { charlotte: true },
			trigger: {
				audio: "guanxing",
				trigger: { global: "useCard" },
				forced: true,
				logTarget: "player",
				filter(event, player) {
					if (event.player === player || event.player !== _status.currentPhase || player.hasSkill("gz_guanshi_used")) return false;
					const [omen] = player.getExpansions("gz_guanshi");
					if (!omen) return false;
					const suit = get.suit(omen, player);
					return lib.suit.includes(suit) && get.suit(event.card, event.player) === suit;
				},
				async content(event, trigger, player) {
					const [omen] = player.getExpansions("gz_guanshi");
					if (!omen) return;
					player.addTempSkill("gz_guanshi_used");
					await player.showCards([omen], get.translation(player) + "的“兆”");
					// 只把当次用牌交给看破，避免摸牌或换兆期间嵌套的用牌误触发。
					event.omenUse = trigger;
					await player.draw();
					if (!player.getExpansions("gz_guanshi").includes(omen)) return;
					const keep = _status.currentPhase?.getNext() !== player && player.hasCard(card => get.value(card, player) <= 6, "h");
					if (player.hasCards("h")) {
						const result = await player
							.chooseControl({
								controls: ["获得“兆”", "更换“兆”"],
								prompt: "观势，获得“兆”或弃掉它并另扣一张手牌",
								choice: keep ? 1 : 0,
							})
							.forResult();
						if (result.index === 1) {
							await player.loseToDiscardpile({ cards: [omen] });
							if (!player.hasCards("h")) return;
							const choice = await player
								.chooseCard({
									position: "h",
									forced: true,
									prompt: "观势，将一张手牌扣置为新的“兆”",
									ai(card) {
										return lib.skill.gz_guanshi.suitValue(get.suit(card, get.player())) * 3 - get.value(card, get.player());
									},
								})
								.forResult();
							if (choice.cards?.length) {
								const placement = player.addToExpansion({ cards: choice.cards, source: player, animate: "giveAuto" });
								placement.gaintag.add("gz_guanshi");
								await placement;
							}
							return;
						}
					}
					await player.gain({ cards: [omen], animate: "gain2" });
				},
			},
		},
	},
	gz_wolong_kanpo: {
		audio: "kanpo",
		trigger: { player: "gz_guanshi_triggerAfter" },
		preHidden: true,
		filter(event) {
			const use = event.omenUse;
			if (!use || use.all_excluded) return false;
			const type = get.type(use.card);
			if (type === "equip" || type === "delay") return true;
			return (type === "basic" || type === "trick") && use.targets?.some(target => target.isIn() && !use.excluded?.includes(target));
		},
		async cost(event, trigger, player) {
			const use = trigger.omenUse;
			const type = get.type(use.card);
			if (type === "equip" || type === "delay") {
				const value = use.targets.reduce((sum, target) => sum + get.effect(target, use.card, use.player, player), 0);
				const result = await player
					.chooseBool({
						prompt: "看破，是否令" + get.translation(use.card) + "无效并将其置入弃牌堆？",
						choice: value < 0,
					})
					.setHiddenSkill(event.skill)
					.forResult();
				event.result = { bool: result.bool, targets: [use.player], cost_data: true };
				return;
			}
			event.result = await player
				.chooseTarget({
					prompt: "看破，是否令" + get.translation(use.card) + "对其中一名目标无效？",
					candidates: use.targets.filter(target => target.isIn() && !use.excluded?.includes(target)),
					usedCard: use.card,
					user: use.player,
					filterTarget: (card, owner, target) => get.event().candidates.includes(target),
					ai(target) {
						const { usedCard, user } = get.event();
						return -get.effect(target, usedCard, user, get.player());
					},
				})
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const use = trigger.omenUse;
			if (event.cost_data) {
				// 用牌结算结束后，由引擎将仍在处理区的实体牌统一弃置。
				use.targets.length = 0;
				use.all_excluded = true;
				game.log(use.card, "被无效了");
			} else {
				use.excluded.add(event.targets[0]);
				game.log(use.card, "对", event.targets[0], "无效了");
			}
		},
		ai: { threaten: 1.4 },
	},
	gz_shuomeng: {
		trigger: { global: "gainAfter" },
		round: 1,
		preHidden: true,
		other(event, player) {
			// source 也可能是被取牌的人。只有 giver 表示明确的交给。
			if (!event.giver || !event.cards?.length) return;
			const other = event.giver === player ? event.player : event.player === player ? event.giver : null;
			if (other && other !== player && other.isIn() && !other.isFriendOf(player)) return other;
		},
		filter(event, player) {
			return Boolean(lib.skill.gz_shuomeng.other(event, player));
		},
		async cost(event, trigger, player) {
			const other = lib.skill.gz_shuomeng.other(trigger, player);
			if (!other) return;
			const result = await player
				.chooseBool({
					prompt: get.prompt(event.skill, other),
					prompt2: "你与" + get.translation(other) + "各摸一张牌，每轮限一次。",
					choice: get.attitude(player, other) > -4,
				})
				.setHiddenSkill(event.skill)
				.forResult();
			event.result = { bool: result.bool, targets: [other] };
		},
		async content(event, trigger, player) {
			const other = lib.skill.gz_shuomeng.other(trigger, player);
			if (other) await game.asyncDraw([player, other].sortBySeat());
		},
	},
};
