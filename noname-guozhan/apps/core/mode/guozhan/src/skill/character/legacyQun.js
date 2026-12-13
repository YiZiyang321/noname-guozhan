import { game, get, lib, ui } from "noname";

export const labels = {
	fakeshuangxiong_sha: "双雄",
	fakeshuangxiong_juedou: "双雄",
	fakeshuangxiong_color: "双雄",
	gz_hengzheng_pay: "横征",
};

function duelColor(card, player) {
	const color = get.color(card, player);
	return ["red", "black"].includes(color) && player.getStorage("fakeshuangxiong_color").some(paid => paid !== color);
}

function attackColor(card, player) {
	return player.getStorage("fakeshuangxiong_color").includes(get.color(card, player));
}

export default {
	gzshizhan: {
		audio: "wushuang",
		enable: "phaseUse",
		usable: 1,
		filterTarget(card, player, target) {
			return target !== player && target.canUse("juedou", player);
		},
		async content(event, trigger, player) {
			await event.target.useCard({ card: { name: "juedou", isCard: true }, targets: [player], noai: true });
		},
		ai: {
			order: 2,
			result: {
				player(player, target) {
					return player.hasSha(true) ? get.effect(player, { name: "juedou", isCard: true }, target, player) : -1;
				},
			},
		},
	},
	gz_xueyi: {
		audio: "xueyi",
		forced: true,
		preHidden: true,
		mod: {
			maxHandcard(player, num) {
				// 群势力按已确定的身份计算，不从武将所属势力推断暗将。
				return num + get.population("qun");
			},
		},
	},
	fakeshuangxiong: {
		audio: "shuangxiong",
		trigger: { player: "phaseUseBegin" },
		preHidden: true,
		filter(event, player) {
			return player.countDiscardableCards(player, "he") > 0;
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseToDiscard({
					position: "he",
					prompt: get.prompt2("fakeshuangxiong"),
					ai: card => {
						const current = get.player();
						if (!current.hasCards("he", other => other !== card && get.color(other, current) !== get.color(card, current))) {
							return 0;
						}
						return 6 - get.value(card);
					},
				})
				.setHiddenSkill("fakeshuangxiong")
				.forResult();
		},
		async content(event, trigger, player) {
			const color = get.color(event.cards[0], player);
			if (color === "red" || color === "black") {
				player.addTempSkill("fakeshuangxiong_color");
				player.markAuto("fakeshuangxiong_color", [color]);
			}
		},
		subSkill: {
			color: {
				charlotte: true,
				onremove: true,
				group: ["fakeshuangxiong_sha", "fakeshuangxiong_juedou"],
				intro: {
					content(colors) {
						return "本回合可将与" + get.translation(colors) + "相同颜色的牌当【杀】，不同颜色的牌当【决斗】";
					},
				},
			},
			sha: {
				audio: "shuangxiong",
				enable: ["chooseToUse", "chooseToRespond"],
				viewAs: { name: "sha" },
				position: "hes",
				filterCard: attackColor,
				viewAsFilter(player) {
					return player.hasCards("hes", card => attackColor(card, player));
				},
				prompt: "将与双雄弃牌颜色相同的牌当杀使用或打出",
				check(card) {
					return 6 - get.value(card);
				},
				ai: {
					order: 3,
					respondSha: true,
					skillTagFilter(player) {
						return player.hasCards("hes", card => attackColor(card, player));
					},
				},
			},
			juedou: {
				audio: "shuangxiong",
				enable: "chooseToUse",
				viewAs: { name: "juedou" },
				position: "hes",
				filterCard: duelColor,
				viewAsFilter(player) {
					return player.hasCards("hes", card => duelColor(card, player));
				},
				prompt: "将与双雄弃牌颜色不同的牌当决斗使用",
				check(card) {
					return 6 - get.value(card);
				},
				ai: { order: 7 },
			},
		},
	},
	gz_yinchuang: {
		trigger: { global: "phaseJieshuBegin" },
		frequent: true,
		preHidden: true,
		getCards() {
			const candidates = new Set();
			// 用牌结算后弃置与从手牌区直接弃置走不同的移牌事件。
			for (const move of game.getGlobalHistory("cardMove")) {
				if (move.name !== "cardsDiscard" && !(move.name === "lose" && move.position === ui.discardPile)) {
					continue;
				}
				for (const card of move.cards) {
					if (get.name(card, false) === "sha" && get.position(card, true) === "d") {
						candidates.add(card);
					}
				}
			}
			return Array.from(candidates);
		},
		filter(event, player) {
			return player.getHistory("damage").length > 0 && lib.skill.gz_yinchuang.getCards().length > 0;
		},
		async content(event, trigger, player) {
			const cards = lib.skill.gz_yinchuang.getCards();
			let card = cards[0];
			if (cards.length > 1) {
				const result = await player.chooseCardButton({ cards, prompt: "饮创：获得本回合进入弃牌堆的一张杀", forced: true, select: 1, ai: button => get.value(button.link) }).forResult();
				card = result.links?.[0];
			}
			if (card && get.position(card, true) === "d") {
				await player.gain({ cards: [card], animate: "gain2" });
			}
		},
	},
	gzbeige: {
		audio: "beige",
		preHidden: true,
		trigger: { global: "damageEnd" },
		filter(event, player) {
			return event.card?.name === "sha" && event.player.isIn() && player.countDiscardableCards(player, "he") > 0;
		},
		async cost(event, trigger, player) {
			const goon = get.attitude(player, trigger.player) > 0 && (!trigger.source || get.attitude(player, trigger.source) <= 0);
			event.result = await player
				.chooseToDiscard({
					position: "he",
					prompt: get.prompt2("gzbeige", trigger.player),
					ai: card => (get.event().goon ? 8 - get.value(card) : 0),
				})
				.set("goon", goon)
				.setHiddenSkill("gzbeige")
				.forResult();
		},
		logTarget: "player",
		async content(event, trigger, player) {
			const { player: hurt, source } = trigger;
			const { suit } = await hurt.judge().forResult();
			if (suit === "heart") {
				await hurt.recover(trigger.num);
			} else if (suit === "diamond") {
				await hurt.draw(3);
			} else if (source?.isIn()) {
				if (suit === "club") {
					const count = Math.min(2, source.countDiscardableCards(player, "he"));
					if (count) {
						await player.discardPlayerCard({ target: source, position: "he", selectButton: count, forced: true });
					}
				} else if (suit === "spade") {
					await source.turnOver();
				}
			}
		},
		ai: { expose: 0.3 },
	},
	gzxiongyi: {
		audio: "xiongyi",
		skillAnimation: true,
		animationColor: "gray",
		limited: true,
		enable: "phaseUse",
		multitarget: true,
		multiline: true,
		selectTarget: -1,
		filterTarget(card, player, target) {
			if (player === target) return true;
			if (target.isUnseen()) return player.identity !== "ye";
			if (player.identity === "unknown") return player.wontYe("qun") && target.identity === "qun";
			return target.isFriendOf(player);
		},
		async content(event, trigger, player) {
			player.awakenSkill(event.name);
			const group = player.identity === "unknown" ? "qun" : player.identity;
			const recipients = [];
			for (const current of event.targets.slice().sortBySeat()) {
				if (!current.isIn()) continue;
				if (current === player || current.isFriendOf(player)) {
					recipients.push(current);
					continue;
				}
				if (group === "ye" || !current.isUnseen()) continue;
				// 所有未确定势力的座位都会收到询问，旁观者看不到谁能加入。
				const options = [];
				if (current.wontYe(group)) {
					for (const [slot, name] of [current.name1, current.name2].entries()) {
						if (lib.character[name]?.group === group && !get.is.double(name)) {
							options.push(slot === 0 ? "明置主将" : "明置副将");
						}
					}
				}
				const { control } = await current
					.chooseControl({
						controls: [...options, "不明置"],
						prompt: "雄异：你可以明置一张同势力的单势力武将牌，并摸三张牌",
						ai: () => {
							const { controls, player } = get.event();
							if (!lib.skill._mingzhi1.canBecomeJun(player)) return 0;
							return controls.includes("明置副将") ? controls.indexOf("明置副将") : controls.indexOf("不明置");
						},
					})
					.forResult();
				if (options.includes(control) && current.isIn() && current.wontYe(group)) {
					current.showCharacter(control === "明置主将" ? 0 : 1);
					if (current.isFriendOf(player)) recipients.push(current);
				}
			}
			await game.asyncDraw(
				recipients.filter(current => current.isIn()),
				3
			);
			if (player.isDamaged() && player.isMinor(true)) {
				await player.recover();
			}
		},
		ai: {
			order: 1,
			result: {
				player(player) {
					return player.isDamaged() || player.needsToDiscard(-2) === 0 ? 1 : 0;
				},
			},
		},
	},
	gz_hengzheng: {
		audio: "hengzheng",
		preHidden: true,
		trigger: { player: "phaseDrawBegin1" },
		filter(event, player) {
			return !event.numFixed && game.hasPlayer(target => target !== player && target.hasGainableCards(player, "hej"));
		},
		check(event, player) {
			const pool = game.filterPlayer(current => current !== player && get.attitude(player, current) < 0 && current.hasGainableCards(player, "hej"));
			const picked = [];
			for (const target of pool) {
				if (!picked.some(current => current.isFriendOf(target))) picked.push(target);
			}
			return picked.length * 2 > player.countCards("h") + event.num + player.countMark("gz_hengzheng") + 1;
		},
		async content(event, trigger, player) {
			trigger.changeToZero();
			const cards = player.getCards("h");
			if (cards.length) await player.discard({ cards });
			const result = await player
				.chooseTarget({
					prompt: "横征：从势力各不相同或尚未确定势力的角色处各获得一张牌",
					selectTarget: [1, Infinity],
					forced: true,
					complexTarget: true,
					filterTarget: (card, player, target) => target.hasGainableCards(player, "hej") && !ui.selected.targets.some(current => current !== target && current.isFriendOf(target)),
					ai: target => (get.attitude(get.player(), target) < 0 ? target.countCards("hej") : 0),
				})
				.forResult();
			if (result.bool) {
				const chosen = [];
				for (const target of result.targets) {
					if (!chosen.some(current => current.isFriendOf(target))) chosen.push(target);
				}
				player.line(chosen, "green");
				for (const target of chosen.sortBySeat()) {
					if (target.isIn() && target.hasGainableCards(player, "hej")) {
						await player.gainPlayerCard({ target, position: "hej", forced: true });
					}
				}
			}
			player.addMark("gz_hengzheng", 1, false);
			player.addTempSkill("gz_hengzheng_pay");
		},
		marktext: "征",
		intro: { content: "本局游戏已发动〖横征〗#次" },
		ai: { threaten: 1.2 },
		subSkill: {
			pay: {
				charlotte: true,
				forced: true,
				popup: false,
				trigger: { player: "phaseJieshuBegin" },
				filter(event, player) {
					return player.countMark("gz_hengzheng") > 0 && player.countDiscardableCards(player, "h") > 0;
				},
				async content(event, trigger, player) {
					const count = Math.min(player.countMark("gz_hengzheng"), player.countDiscardableCards(player, "h"));
					await player.chooseToDiscard({ position: "h", selectCard: count, forced: true });
				},
			},
		},
	},
};
