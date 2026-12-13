import { game, get, _status, ui } from "noname";

const star = "gz_guanxing";
const isAttack = card => card?.name === "sha" || card?.name === "juedou";
const canSee = player => player === game.me || player.isUnderControl();

/** 只看公开判定区的第一张延时锦囊，按判定者与自己的关系调整正负。 */
function judgeFor(player, target) {
	const [first] = target.getCards("j");
	if (!first) return;
	const judge = get.judge(first);
	if (typeof judge !== "function") return;
	const sign = get.attitude(player, target) >= 0 ? 1 : -1;
	return card => judge(card) * sign;
}

export default {
	gz_guanxing: {
		audio: "guanxing",
		trigger: { player: "phaseBegin" },
		forced: true,
		locked: true,
		group: "gz_guanxing_exchange",
		async content(event, trigger, player) {
			const previous = player.getExpansions(star);
			if (previous.length) {
				await player.gain({ cards: previous, animate: "draw" });
			}
			const count = game.countPlayer(current => current.isIn());
			if (count > 0) {
				const placement = player.addToExpansion({ cards: get.cards(count), animate: "draw" });
				placement.gaintag.add(star);
				await placement;
			}
		},
		subSkill: {
			exchange: {
				locked: true,
				trigger: { player: "phaseDrawEnd" },
				direct: true,
				filter(event, player) {
					return player.getExpansions(star).length > 0 && player.countCards("h") > 0;
				},
				async content(event, trigger, player) {
					const stars = player.getExpansions(star);
					const hand = player.getCards("h");
					if (!stars.length || !hand.length) return;
					const move = player.chooseToMove({
						prompt: "观星，是否用任意张手牌替换等量的“星”？",
						list: [
							["你的“星”", stars],
							["手牌区", hand],
						],
						processAI(list) {
							const owner = get.event().player;
							const judges = game
								.filterPlayer()
								.map(target => judgeFor(owner, target))
								.filter(Boolean);
							const ranked = list[0][1].concat(list[1][1]).map(card => {
								const impact = Math.max(0, ...judges.map(judge => judge(card) || 0));
								return { card, score: get.value(card, owner) - 2 * impact };
							});
							const sorted = ranked.sort((a, b) => a.score - b.score).map(entry => entry.card);
							const count = list[0][1].length;
							return [sorted.slice(0, count), sorted.slice(count)];
						},
					});
					// chooseToMove 构造时会重置这两个过滤器，需要在创建后设置。
					move.set("filterMove", (from, to) => typeof to !== "number");
					move.set("starCount", stars.length);
					move.set("handCount", hand.length);
					move.set("filterOk", moved => moved[0].length === get.event().starCount && moved[1].length === get.event().handCount);
					const { bool, moved } = await move.forResult();
					if (!bool || !Array.isArray(moved) || moved.length !== 2 || !moved.every(Array.isArray)) return;
					const current = player.getExpansions(star);
					const held = player.getCards("h");
					const all = new Set([...current, ...held]);
					const proposed = [...moved[0], ...moved[1]];
					if (moved[0].length !== current.length || moved[1].length !== held.length || new Set(proposed).size !== all.size || proposed.some(card => !all.has(card))) return;
					const put = moved[0].filter(card => held.includes(card));
					const take = moved[1].filter(card => current.includes(card));
					if (!put.length || put.length !== take.length) return;
					player.logSkill(star);
					const placement = player.addToExpansion({ cards: put, source: player, animate: "giveAuto" });
					placement.gaintag.add(star);
					await placement;
					await player.gain({ cards: take, animate: "draw" });
				},
			},
		},
		marktext: "星",
		intro: {
			markcount: "expansion",
			mark(dialog, content, player) {
				const cards = player.getExpansions(star);
				if (!canSee(player)) return "共有" + get.cnNumber(cards.length) + "张星";
				dialog.addAuto(cards);
			},
			content(content, player) {
				const cards = player.getExpansions(star);
				return canSee(player) ? get.translation(cards) : "共有" + get.cnNumber(cards.length) + "张星";
			},
		},
		onremove(player) {
			const cards = player.getExpansions(star);
			if (cards.length) player.loseToDiscardpile({ cards });
		},
	},
	gz_shensuan: {
		trigger: { global: "phaseZhunbeiBegin" },
		forced: true,
		locked: true,
		filter(event, player) {
			return player.getExpansions(star).length > 0;
		},
		async content(event, trigger, player) {
			const cards = player.getExpansions(star);
			if (!cards.length) return;
			const { bool, links } = await player
				.chooseCardButton({
					prompt: "神算，选择一张“星”置于牌堆顶",
					cards,
					select: 1,
					forced: true,
					ai(button) {
						const owner = get.event().player;
						const target = get.event().getTrigger().player;
						const result = judgeFor(owner, target)?.(button.link);
						if (result) return result * 10;
						return get.value(button.link, target) * (get.attitude(owner, target) >= 0 ? 1 : -1);
					},
				})
				.forResult();
			if (!bool || links?.length !== 1 || !player.getExpansions(star).includes(links[0])) return;
			await player.loseToDiscardpile({ cards: links, position: ui.cardPile, insert_card: true, log: false });
			game.log(player, "将", links, "置于牌堆顶");
			game.updateRoundNumber();
		},
	},
	gz_kongcheng: {
		audio: "kongcheng",
		trigger: { player: "damageBegin4" },
		locked: true,
		forced: true,
		group: "gz_kongcheng_gain",
		filter(event, player) {
			return event.num > 0 && isAttack(event.card) && !player.countCards("h");
		},
		async content(event, trigger, player) {
			trigger.num--;
		},
		subSkill: {
			gain: {
				trigger: { player: "gainBefore" },
				forced: true,
				filter(event, player) {
					return player !== _status.currentPhase && !player.countCards("h");
				},
				async content(event, trigger, player) {
					// 就地改写原获得事件，避免同一批牌触发两次获得或遗失来源。
					trigger.name = "addToExpansion";
					trigger.setContent("addToExpansion");
					trigger.gaintag = [star];
					trigger.untrigger();
					await trigger.trigger("addToExpansionBefore");
				},
			},
		},
		ai: {
			filterDamage: true,
			skillTagFilter(player, tag, arg) {
				return !player.countCards("h") && isAttack(arg?.card);
			},
			effect: {
				target(card, player, target) {
					if (target.countCards("h") || !isAttack(card)) return;
					return card.name === "sha" && player.hasSkill("jiu") ? 0.5 : "zeroplayertarget";
				},
			},
		},
	},
};
