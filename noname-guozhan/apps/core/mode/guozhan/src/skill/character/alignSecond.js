import { game, get, lib, ui, _status } from "noname";
import base from "./index.js";

const banner = "其他魏势力角色的准备阶段开始时，其可以弃置一张牌，选择自己一张暗置的武将牌。若两张均明置，则改为暗置其中一张。其本回合不能明置所选武将牌，并获得「突袭」「巧变」「骁果」「节钺」「断粮」中场上无人拥有的一项技能，直到君主的下个回合开始。";
const generals = ["gz_tuxi", "gz_qiaobian", "xiaoguo", "gzjieyue", "new_duanliang"];
// 旧包以指定版本判断能否选择，实际授予的是国战武将技能。
const grants = {
	new_rewusheng: "fz_wusheng",
	gzpaoxiao: "fz_new_paoxiao",
	new_longdan: "fz_new_longdan",
	new_tieji: "fz_new_tieji",
	liegong: "fz_liegong",
};
const canGrant = () => Object.keys(grants).filter(id => !game.hasPlayer(current => current.hasSkill(id)));
const canBorrow = () => generals.filter(id => !game.hasPlayer(current => current.hasSkill(id)));

export const labels = {
	gzxuanhuo_others: "授钺",
	gzxuanhuo_others_info: "出牌阶段限一次，你可以弃置一张手牌，获得「武圣」「咆哮」「龙胆」「铁骑」「烈弓」中一项可选技能，直到回合结束。",
	fz_new_longdan_info: "你可以将【杀】当【闪】、【闪】当【杀】、【桃】当【酒】使用或打出，然后摸一张牌。",
	wuziliangjiangdao_info: banner,
	g_jianan_info: banner,
	jianan_eff: "建安",
	jianan_eff_info: "本回合不能明置以「建安」选定的武将牌。",
};

function recoverable(event, player) {
	const cards = [];
	const sword = card => card.name === "feilongduofeng";
	if (event.name === "equip" && event.player !== player) {
		cards.addArray(event.cards.filter(card => sword(card) && event.player.getCards("e").includes(card)));
	}
	if (event.name === "lose" && event.getParent().name === "equip") return cards;
	const owners = event.name === "loseAsync" ? game.players : [event.player];
	for (const owner of owners) {
		if (!owner || owner === player) continue;
		const loss = event.getl(owner);
		if (loss) cards.addArray([...(loss.hs || []), ...(loss.es || [])].filter(card => sword(card) && get.position(card, true) === "d"));
	}
	return cards;
}

function canTransmute(player) {
	return player.countMark("spwuku") > 0 && player.hasCards("he") && !player.hasSkill("spmiewu_used");
}
function transmutations(event, player) {
	return get.inpileVCardList(([type, , name, nature]) => ["basic", "trick"].includes(type) && event.filterCard(get.autoViewAs({ name, nature }, "unsure"), player, event));
}
const reward = base.fakechengshang.subSkill.effect;
export default {
	zhangwu: {
		...base.zhangwu,
		trigger: { global: ["loseAfter", "loseAsyncAfter", "equipAfter"] },
		filter(event, player) {
			return recoverable(event, player).length > 0;
		},
		async content(event, trigger, player) {
			const cards = recoverable(trigger, player);
			const fromEquip = cards.filter(card => get.owner(card));
			const fromDiscard = cards.filter(card => get.position(card, true) === "d");
			if (fromEquip.length) await player.gain({ cards: fromEquip, source: trigger.player, animate: "give", bySelf: true });
			if (fromDiscard.length) await player.gain({ cards: fromDiscard, animate: "gain2" });
		},
		subSkill: {
			draw: {
				...base.zhangwu.subSkill.draw,
				filter(event, player) {
					if (event.getParent().name === "useCard") return false;
					return event.getl(player)?.cards2?.some(card => card.name === "feilongduofeng" && get.owner(card) !== player && get.position(card, true) !== "c");
				},
				async content(event, trigger, player) {
					const cards = trigger.getl(player).cards2.filter(card => card.name === "feilongduofeng" && get.owner(card) !== player && get.position(card, true) !== "c");
					await player.showCards(cards, get.translation(player) + "发动了「章武」");
					for (const card of cards) {
						const owner = get.owner(card);
						if (owner) await owner.lose({ cards: [card], position: ui.cardPile }).set("_triggered", null);
						else await game.cardsGotoPile(card);
					}
					await player.draw();
				},
			},
		},
	},
	jizhao: {
		...base.jizhao,
		limited: true,
		async content(event, trigger, player) {
			player.awakenSkill("jizhao");
			player.storage.jizhao = true;
			const count = 3 - player.countCards("h");
			if (count > 0) await player.draw(count);
			if (player.hp < 1) await player.recover(1 - player.hp);
			await player.changeSkills(["rerende"], ["gzxuanhuo"]);
		},
	},
	gzxuanhuo: {
		...base.gzxuanhuo,
		lordSkill: true,
		derivation: Object.values(grants),
		subSkill: {
			others: {
				...base.gzxuanhuo.subSkill.others,
				prompt: "弃置一张手牌，获得一项可选的五虎将技能直到回合结束",
				filter(event, player) {
					const lord = get.zhu(player, "gzxuanhuo");
					return !!lord && player !== lord && player.identity === "shu" && player.hasCards("h") && canGrant().length > 0;
				},
				async content(event, trigger, player) {
					const controls = canGrant();
					if (!controls.length) return;
					const { control } = await player
						.chooseControl({
							controls,
							prompt: "授钺：获得一项技能直到回合结束",
							prompt2: controls.map(id => get.poptip(grants[id])).join("、"),
							ai(event, player) {
								const list = get.event().controls;
								if (list.includes("gzpaoxiao") && player.countCards("h", "sha") > player.getCardUsable("sha")) return "gzpaoxiao";
								if (list.includes("new_longdan") && (player.hasCards("h", "shan") || player.hasCards("h", "tao"))) return "new_longdan";
								return list.includes("liegong") ? "liegong" : list[0];
							},
						})
						.forResult();
					if (!controls.includes(control)) return;
					await player.addTempSkills(grants[control]);
				},
			},
		},
	},
	fz_new_paoxiao: { ...base.fz_new_paoxiao, inherit: "gzpaoxiao" },
	fz_new_longdan: { audio: true, inherit: "new_longdan" },
	fz_new_tieji: { ...base.fz_new_tieji, inherit: "new_tieji" },
	fz_liegong: { ...base.fz_liegong, inherit: "xinliegong" },
	jianan: { ...base.jianan, derivation: ["wuziliangjiangdao", ...generals] },
	g_jianan: {
		trigger: { player: ["phaseZhunbeiBegin", "phaseBefore"] },
		audio: "wuziliangjiangdao",
		forceaudio: true,
		direct: true,
		filter(event, player, name) {
			if (name === "phaseBefore") return player.hasSkill("jianan");
			const lord = get.zhu(player, "jianan");
			return !!lord && player !== lord && player.identity === "wei" && !player.isUnseen() && player.hasCards("he") && canBorrow().length > 0;
		},
		async content(event, trigger, player) {
			if (event.triggername === "phaseBefore") {
				await event.trigger("jiananUpdate");
				return;
			}
			const result = await player
				.chooseToDiscard({
					position: "he",
					logSkill: "g_jianan",
					prompt: "是否发动「五子良将纛」？",
					prompt2:
						"弃置一张牌，选定一张暗将（双将明置时须暗置一张），本回合不能明置该武将牌。可借：" +
						canBorrow()
							.map(id => get.translation(id))
							.join("、"),
					ai: card => 5 - get.value(card),
				})
				.forResult();
			if (!result.bool) return;
			if (!player.isUnseen(2)) {
				const { control } = await player
					.chooseControl({
						controls: ["主将", "副将"],
						prompt: "建安：选择一张武将牌暗置",
						ai(event, player) {
							return get.guozhanRank(player.name1, player) < get.guozhanRank(player.name2, player) ? "主将" : "副将";
						},
					})
					.forResult();
				await player.hideCharacter(control === "主将" ? 0 : 1);
			}
			player.addTempSkill("jianan_eff");
			const controls = canBorrow();
			if (!controls.length) return;
			const { control } = await player
				.chooseControl({
					controls,
					prompt: "选择获得一项技能，直到君主的下个回合开始",
					prompt2: controls.map(id => get.poptip(id)).join("、"),
					ai(event, player) {
						const list = get.event().controls;
						if (list.includes("gz_qiaobian") && player.countCards("h") > 3) return "gz_qiaobian";
						if (list.includes("gzjieyue") && player.hasCards("h", c => get.value(c) < 7)) return "gzjieyue";
						return list[0];
					},
				})
				.forResult();
			if (!controls.includes(control)) return;
			player.addTempSkill(control, { global: "jiananUpdate" });
			game.log(player, "获得了技能", "#g【" + get.translation(control) + "】");
		},
	},
	jianan_eff: { ...base.jianan_eff, charlotte: true },
	gzzongyu: {
		...base.gzzongyu,
		subSkill: {
			...base.gzzongyu.subSkill,
			player: {
				...base.gzzongyu.subSkill.player,
				trigger: { player: "useCardAfter" },
			},
		},
	},
	decadexuanfeng: {
		audio: "xuanfeng",
		trigger: { player: ["loseAfter", "phaseDiscardEnd"], global: ["equipAfter", "addJudgeAfter", "gainAfter", "loseAsyncAfter", "addToExpansionAfter"] },
		filter(event, player) {
			if (_status.dying.length || !game.hasPlayer(current => current !== player && current.hasDiscardableCards(player, "he"))) return false;
			if (event.name === "phaseDiscard") return player.hasHistory("lose", evt => evt.type === "discard" && evt.getParent("phaseDiscard") === event && evt.cards2?.length);
			return event.getl(player)?.es?.length > 0;
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseTarget({
					prompt: get.prompt2("decadexuanfeng"),
					filterTarget: (card, player, target) => target !== player && target.hasDiscardableCards(player, "he"),
					ai: target => get.effect(target, { name: "guohe_copy2" }, get.player(), get.player()),
				})
				.setHiddenSkill("decadexuanfeng")
				.forResult();
		},
		async content(event, trigger, player) {
			await player.discardPlayerCard({ target: event.targets[0], position: "he", forced: true });
		},
	},
	gzdiaodu: {
		...base.gzdiaodu,
		subSkill: {
			use: {
				...base.gzdiaodu.subSkill.use,
				filter(event, player) {
					return base.gzdiaodu.subSkill.use.filter(event, player) && player.countMark("gzdiaodu_count") < 2;
				},
				async content(event, trigger, player) {
					player.addTempSkill("gzdiaodu_count");
					player.addMark("gzdiaodu_count", 1, false);
					const result = await trigger.player.draw({ nodelay: true }).forResult();
					if (!result?.cards?.length) player.removeMark("gzdiaodu_count", 1, false);
				},
			},
			count: { charlotte: true, onremove: true },
		},
	},
	fakedujin: {
		...base.fakedujin,
		subSkill: {
			first: {
				...base.fakedujin.subSkill.first,
				filter(event, player) {
					const revealed = evt => evt.name === "showCharacter" && evt.player === player && evt.toShow.some(id => get.character(id, 3).includes("fakedujin"));
					return revealed(event) && game.getAllGlobalHistory("everything", revealed, event)[0] === event;
				},
				async content(event, trigger, player) {
					await player.draw();
				},
			},
		},
	},
	gzshejian: {
		...base.gzshejian,
		filter(event, player) {
			if (player === event.player || event.targets.length !== 1 || !event.player.isIn()) return false;
			const hand = player.getCards("h");
			return hand.length > 0 && hand.every(card => lib.filter.cardDiscardable(card, player, "gzshejian"));
		},
		async content(event, trigger, player) {
			const target = trigger.player;
			const { cards } = await player.modedDiscard(player.getCards("h")).forResult();
			if (!cards?.length || !target.isIn()) return;
			const num = Math.min(cards.length, target.countDiscardableCards(player, "he"));
			if (num) {
				const { index } = await player
					.chooseControl({
						choiceList: ["弃置" + get.translation(target) + get.cnNumber(num) + "张牌", "对" + get.translation(target) + "造成1点伤害"],
						ai: () => 1,
					})
					.forResult();
				if (index === 0) {
					await player.discardPlayerCard({ target, selectButton: num, position: "he", forced: true });
					return;
				}
			}
			await target.damage({ source: player, num: 1, nocard: true });
		},
	},
	gzdeshao: {
		...base.gzdeshao,
		async content(event, trigger, player) {
			if (player.hasCard(c => lib.filter.cardDiscardable(c, player, "gzdeshao"), "he")) await player.chooseToDiscard({ position: "he", forced: true });
			if (trigger.player.isIn() && trigger.player.hasDiscardableCards(player, "he")) await player.discardPlayerCard({ target: trigger.player, position: "he", forced: true });
		},
	},
	fakekeshou: {
		...base.fakekeshou,
		async cost(event, trigger, player) {
			const pairs = ["red", "black"].filter(color => player.countCards("he", card => get.color(card) === color && lib.filter.cardDiscardable(card, player, "fakekeshou")) >= 2);
			if (!pairs.length) {
				event.result = { bool: false };
				return;
			}
			event.result = await player
				.chooseToDiscard({
					prompt: get.prompt("fakekeshou"),
					prompt2: "弃置两张颜色相同的牌，令即将受到的伤害减少1点",
					position: "he",
					selectCard: 2,
					complexCard: true,
					logSkill: "fakekeshou",
					filterCard: card => !ui.selected.cards.length || get.color(card) === get.color(ui.selected.cards[0]),
					ai(card) {
						const { player, pairs, lethal } = get.event();
						if (!pairs.includes(get.color(card))) return -1;
						return (lethal ? 12 : 6) - get.value(card);
					},
				})
				.set("pairs", pairs)
				.set("lethal", player.hp <= trigger.num)
				.setHiddenSkill("fakekeshou")
				.forResult();
		},
		group: "fakekeshou_link",
		subSkill: {
			link: {
				trigger: { player: "linkBefore" },
				audio: "keshou",
				forced: true,
				filter(event, player) {
					return !player.isLinked();
				},
				async content(event, trigger, player) {
					trigger.cancel();
				},
			},
		},
	},
	stdyibing: {
		audio: "benyu",
		trigger: { global: "dying" },
		filter(event, player) {
			return event.player.hasDiscardableCards(player, "he");
		},
		check(event, player) {
			return get.effect(event.player, { name: "guohe_copy2" }, player, player) > 0;
		},
		logTarget: "player",
		async content(event, trigger, player) {
			const target = trigger.player;
			if (target === player) await player.chooseToDiscard({ position: "he", forced: true });
			else await player.discardPlayerCard({ target, position: "he", forced: true });
		},
	},
	spmiewu: {
		audio: 2,
		enable: "chooseToUse",
		filter(event, player) {
			return canTransmute(player) && transmutations(event, player).length > 0;
		},
		chooseButton: {
			dialog(event, player) {
				return ui.create.dialog("灭吴", [transmutations(event, player), "vcard"]);
			},
			check(button) {
				if (get.event().getParent().type !== "phase") return 1;
				return get.player().getUseValue({ name: button.link[2], nature: button.link[3] });
			},
			backup(links, player) {
				return {
					audio: "spmiewu",
					position: "he",
					filterCard: true,
					popname: true,
					log: false,
					check: card => 8 - get.value(card),
					viewAs: { name: links[0][2], nature: links[0][3] },
					async precontent(event, trigger, player) {
						player.addTempSkill("spmiewu_used");
						player.logSkill("spmiewu");
						player.removeMark("spwuku", 1);
					},
				};
			},
			prompt(links) {
				return "将一张手牌或装备区里的牌当" + get.translation({ name: links[0][2], nature: links[0][3] }) + "使用";
			},
		},
		hiddenCard(player, name) {
			return canTransmute(player) && lib.inpile.includes(name) && ["basic", "trick"].includes(get.type(name)) && get.event().name !== "chooseToRespond";
		},
		ai: {
			combo: "spwuku",
			order: 7,
			result: {
				player(player) {
					return get.event().dying ? get.attitude(player, get.event().dying) : 1;
				},
			},
		},
		subSkill: { backup: {}, used: { charlotte: true } },
	},
	fakechengshang: {
		...base.fakechengshang,
		usable: undefined,
		async content(event, trigger, player) {
			const card = trigger.card;
			const record = [get.suit(card, false), get.number(card), card.name];
			player.tempBanSkill("fakechengshang", "phaseUseAfter", false);
			await player.draw();
			player.addTempSkill("fakechengshang_effect");
			player.markAuto("fakechengshang_effect", [record]);
		},
		subSkill: {
			effect: {
				...reward,
				filter(event, player) {
					return player.hasCards("h") && player.getStorage("fakechengshang_effect").length > 0;
				},
				hiddenCard(player, name) {
					return player.isPhaseUsing() && player.hasCards("h") && reward.hiddenCard(player, name);
				},
				chooseButton: {
					...reward.chooseButton,
					filter(button, player) {
						const parent = get.event().getParent();
						return parent.filterCard({ name: button.link[2], nature: button.link[3] }, player, parent);
					},
					backup(links, player) {
						return {
							...reward.chooseButton.backup(links, player),
							position: "h",
							async precontent(event, trigger, player) {
								player.logSkill("fakechengshang_effect");
								const card = event.result.card;
								const entry = player.getStorage("fakechengshang_effect").find(([suit, num, name]) => name !== card.name && lib.card.list.some(list => list[0] === suit && list[1] === num && list[2] === card.name && (list[3] || null) === (card.nature || null)));
								if (entry) player.unmarkAuto("fakechengshang_effect", [entry]);
							},
						};
					},
				},
			},
		},
	},
};
