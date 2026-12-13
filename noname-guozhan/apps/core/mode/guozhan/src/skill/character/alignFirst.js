import { game, get, lib, ui, _status } from "noname";
import rest from "./rest.js";

export const labels = {
	gz_jizhi_block: "集智",
	gzcongcha_zhibi: "聪察",
	shuangren_ban: "双刃",
	rehengjiang_draw: "横江",
};

// 既包括判定和用牌结算后的清理，也包括从角色的牌区直接进入弃牌堆的牌。
function discardEntries(inUsePhase = false) {
	return game
		.getGlobalHistory("cardMove", move => {
			if (inUsePhase && !move.getParent("phaseUse", true)) return false;
			return move.name === "cardsDiscard" || move.position === ui.discardPile;
		})
		.flatMap(move => move.cards ?? []);
}

export default {
	qiuan: {
		audio: 2,
		trigger: { player: "damageBegin2" },
		preHidden: true,
		filter(event, player) {
			return !player.getExpansions("qiuan").length && event.cards?.some(card => get.position(card, true) === "o");
		},
		async content(event, trigger, player) {
			const cards = trigger.cards.filter(card => get.position(card, true) === "o");
			if (!cards.length) return;
			trigger.cancel();
			await player.addToExpansion({ cards, animate: "gain2", gaintag: ["qiuan"] });
		},
		intro: { content: "expansion", markcount: "expansion" },
		marktext: "函",
	},
	gz_jizhi: {
		audio: "jizhi",
		trigger: { player: "useCard" },
		preHidden: true,
		filter(event, player) {
			return !player.hasSkill("gz_jizhi_block") && get.type(event.card, "trick") === "trick";
		},
		async cost(event, trigger, player) {
			event.result = await player
				.chooseBool({ prompt: get.prompt2(event.skill), choice: true })
				.setHiddenSkill(event.skill)
				.forResult();
		},
		async content(event, trigger, player) {
			const converted = get.is.convertedCard(trigger.card);
			const result = await player.draw().forResult();
			if (converted && result?.cards?.length) player.addTempSkill("gz_jizhi_block");
		},
		subSkill: { block: { charlotte: true, mark: true, intro: { content: "本回合「集智」失效。" } } },
		ai: { threaten: 1.4 },
	},
	chuanxin: {
		audio: 2,
		trigger: { source: "damageBegin2" },
		preHidden: true,
		logTarget: "player",
		filter(event, player) {
			if (!event.isPhaseUsing(player) || !["sha", "juedou"].includes(event.card?.name)) return false;
			const use = event.getParent(2);
			return event.getParent().name === event.card.name && use.name === "useCard" && use.player === player && use.targets.includes(event.player);
		},
		check(event, player) {
			return get.attitude(player, event.player) < 0 && event.num === 1 && (event.player.hasCards("e") || event.player.hp > 1);
		},
		async content(event, trigger, player) {
			trigger.cancel();
			const target = trigger.player;
			if (target.hasViceCharacter()) {
				const { index } = await target
					.chooseControl({
						controls: ["弃装备并失去体力", "移除副将"],
						prompt: "穿心，选择一项",
						choiceList: ["弃置装备区里的所有牌，然后失去1点体力（即使未弃牌）", "移除副将"],
						choice: target.hp <= 1 || (target.hp === 2 && target.countCards("e") >= 2) ? 1 : 0,
					})
					.forResult();
				if (index === 1) {
					await target.removeCharacter(1);
					return;
				}
			}
			const cards = target.getCards("e", card => lib.filter.cardDiscardable(card, target, "chuanxin"));
			if (cards.length) await target.discard({ cards });
			await target.loseHp();
		},
	},
	gzrelixia: {
		...rest.gzrelixia,
		async content(event, trigger, player) {
			const actor = trigger.player;
			const name = get.translation(player);
			const { index } = await actor
				.chooseControl({
					prompt: "礼下，选择一项",
					controls: ["失去体力", "令其摸牌"],
					choiceList: [`你失去1点体力，然后${name}自行弃置装备区里的一张牌和一张手牌`, `${name}摸一张牌`],
					choice: actor.hp > 2 && player.hasCards("e") && player.hasCards("h") && get.attitude(actor, player) < 0 ? 0 : 1,
				})
				.forResult();
			if (index === 1) {
				await player.draw();
				return;
			}
			await actor.loseHp();
			for (const position of ["e", "h"]) {
				if (player.isIn() && player.hasDiscardableCards(player, position)) await player.chooseToDiscard({ position, forced: true, selectCard: 1, prompt: `礼下，弃置一张${position === "e" ? "装备区里的牌" : "手牌"}` });
			}
		},
	},
	gzchenglve: {
		audio: 2,
		trigger: { global: "useCardAfter" },
		direct: true,
		preHidden: true,
		filter: rest.gzchenglve.filter,
		canGive(player, target) {
			return target.isFriendOf(player) && !["yexinjia_mark", "xianqu_mark", "yinyang_mark", "zhulianbihe_mark"].some(mark => target.hasMark(mark));
		},
		async content(event, trigger, player) {
			const user = trigger.player;
			const draw = await player
				.chooseBool({
					prompt: `成略，是否令${get.translation(user)}摸一张牌？`,
					choice: !user.hasSkillTag("nogain"),
				})
				.setHiddenSkill(event.name)
				.forResultBool();
			if (draw) {
				player.logSkill(event.name, user);
				await user.draw();
			}
			if (!player.hasHistory("damage", damage => damage.card === trigger.card && damage.getParent("useCard", true) === trigger)) return;
			if (!game.hasPlayer(current => lib.skill.gzchenglve.canGive(player, current))) return;
			const result = await player
				.chooseTarget({
					prompt: "成略，是否令一名没有国战标记的己方角色获得一枚“阴阳鱼”？",
					filterTarget: (card, player, target) => lib.skill.gzchenglve.canGive(player, target),
					ai: target => get.attitude(get.player(), target) / (1 + target.countCards("h")),
				})
				.setHiddenSkill(event.name)
				.forResult();
			if (result.bool) {
				const target = result.targets[0];
				if (!draw) player.logSkill(event.name, target);
				else player.line(target, "green");
				target.addMark("yinyang_mark", 1);
			}
		},
	},
	gzcongcha: {
		...rest.gzcongcha,
		preHidden: ["gzcongcha_draw", "gzcongcha_zhibi"],
		group: ["gzcongcha_draw", "gzcongcha_zhibi"],
		subSkill: {
			draw: {
				...rest.gzcongcha.subSkill.draw,
				prompt: "聪察，是否多摸一张牌？",
				filter(event, player) {
					return !event.numFixed && !game.hasPlayer(current => current.isUnseen(2));
				},
				async content(event, trigger, player) {
					trigger.num++;
				},
			},
			zhibi: {
				audio: "gzcongcha",
				trigger: { player: "phaseUseBegin" },
				forced: true,
				filter(event, player) {
					return !game.hasPlayer(current => current.isUnseen()) && player.hasUseTarget({ name: "zhibi", isCard: true });
				},
				async content(event, trigger, player) {
					await player.chooseUseTarget({ card: { name: "zhibi", isCard: true }, prompt: "聪察，选择【知己知彼】的目标", forced: true });
				},
			},
		},
	},
	gzcongcha2: {
		...rest.gzcongcha2,
		onremove(player) {
			const target = player.storage.gzcongcha2;
			delete player.storage.gzcongcha2;
			if (target && !game.hasPlayer(current => current.storage.gzcongcha2 === target)) target.removeSkill("gzcongcha_ai");
		},
		async content(event, trigger, player) {
			player.removeSkill("gzcongcha2");
			if (player.isFriendOf(trigger.player)) await game.asyncDraw([player, trigger.player].sortBySeat(_status.currentPhase));
			else await trigger.player.loseHp();
		},
	},
	rezaiqi: {
		audio: 2,
		trigger: { player: "phaseJieshuBegin" },
		direct: true,
		filter(event, player) {
			return player.isDamaged();
		},
		async content(event, trigger, player) {
			const max = player.getDamagedHp();
			if (discardEntries().filter(card => get.suit(card, false) === "heart").length >= player.hp) {
				const { index } = await player
					.chooseControl({
						controls: ["回复体力", "令角色摸牌"],
						prompt: `再起，回复1点体力或令至多${get.cnNumber(max)}名角色各摸一张牌`,
						choice: player.hp <= 2 || max === 1 ? 0 : 1,
					})
					.forResult();
				if (index === 0) {
					player.logSkill(event.name);
					await player.recover();
					return;
				}
			}
			const result = await player
				.chooseTarget({
					prompt: `再起，令至多${get.cnNumber(max)}名角色各摸一张牌`,
					selectTarget: [1, max],
					ai: target => (target.hasSkillTag("nogain") ? 0 : get.attitude(get.player(), target)),
				})
				.setHiddenSkill(event.name)
				.forResult();
			if (!result.bool) return;
			player.logSkill(event.name, result.targets);
			await game.asyncDraw(result.targets.sortBySeat());
		},
	},
	gz_keji: {
		audio: "keji",
		locked: true,
		mod: {
			maxHandcard(player, num) {
				const suits = new Set(
					discardEntries(true)
						.map(card => get.suit(card, false))
						.filter(suit => lib.suit.includes(suit))
				);
				return num + 4 - suits.size;
			},
		},
	},
	fakeduanbing: {
		...rest.fakeduanbing,
		group: "fakeduanbing_sha",
		subSkill: {
			sha: {
				...rest.fakeduanbing.subSkill.sha,
				lastDo: true,
				filter(event, player) {
					return rest.fakeduanbing.subSkill.sha.filter(event, player) && typeof event.getParent().customArgs[event.target.playerid]?.shanRequired === "number";
				},
				async content(event, trigger, player) {
					trigger.getParent().customArgs[trigger.target.playerid].shanRequired++;
				},
			},
		},
	},
	shuangren: {
		audio: 2,
		enable: "phaseUse",
		usable: 1,
		preHidden: true,
		filter(event, player) {
			return !player.hasHistory("useCard", use => use.card.name === "sha") && game.hasPlayer(target => target !== player && player.canCompare(target));
		},
		filterTarget(card, player, target) {
			return target !== player && player.canCompare(target);
		},
		async content(event, trigger, player) {
			const opponent = event.target;
			const { bool } = await player.chooseToCompare(opponent).forResult();
			if (!bool) {
				player.addTempSkill("shuangren_ban");
				return;
			}
			const card = { name: "sha", isCard: true };
			const candidates = game.filterPlayer(target => target !== player && (target === opponent || target.isFriendOf(opponent)) && player.canUse(card, target, false));
			if (!candidates.length) return;
			let target = candidates[0];
			if (candidates.length > 1) {
				const { targets } = await player
					.chooseTarget({
						prompt: "双刃，选择一名角色，视为对其使用【杀】",
						forced: true,
						filterTarget: (_card, _player, target) => get.event().candidates.includes(target),
						ai: target => get.effect(target, { name: "sha" }, get.player(), get.player()),
					})
					.set("candidates", candidates)
					.forResult();
				target = targets[0];
			}
			await player.useCard({ card, targets: [target], cards: [], addCount: false });
		},
		subSkill: {
			ban: {
				charlotte: true,
				mark: true,
				intro: { content: "本回合不能对其他角色使用【杀】。" },
				mod: {
					playerEnabled(card, player, target) {
						if (card.name === "sha" && target !== player) return false;
					},
				},
			},
		},
		ai: {
			order: 8,
			result: {
				target(player, target) {
					if (!player.hasCards("h", card => get.number(card, player) >= 10 && get.value(card, player) < 7)) return 0;
					return -1 / target.countCards("h");
				},
			},
		},
	},
	tuntian: {
		audio: 2,
		audioname: ["gz_dengai"],
		trigger: { player: "loseAfter", global: ["equipAfter", "addJudgeAfter", "gainAfter", "loseAsyncAfter", "addToExpansionAfter"] },
		frequent: true,
		preHidden: true,
		filter(event, player) {
			return player !== _status.currentPhase && !(event.name === "gain" && event.player === player) && event.getl(player)?.cards2?.length > 0;
		},
		async content(event, trigger, player) {
			const result = await player
				.judge({
					judge: card => (get.suit(card) === "heart" ? -1 : 1),
					judge2: result => result.bool,
					async callback(event, trigger, player) {
						if (event.judgeResult.suit === "heart" && get.position(event.card, true) === "o") await player.gain({ cards: [event.card], animate: "gain2" });
					},
				})
				.forResult();
			const card = result?.card;
			if (!card || result.suit === "heart" || get.position(card, true) !== "d") return;
			const accept = await player.chooseBool({ prompt: `屯田，是否将${get.translation(card)}置于武将牌上，称为“田”？`, choice: true }).forResultBool();
			if (accept && get.position(card, true) === "d") await player.addToExpansion({ cards: [card], animate: "gain2", gaintag: ["tuntian"] });
		},
		marktext: "田",
		intro: { content: "expansion", markcount: "expansion" },
		onremove(player, skill) {
			const cards = player.getExpansions(skill);
			if (cards.length) player.loseToDiscardpile({ cards });
		},
		group: "tuntian_dist",
		locked: false,
		subSkill: {
			dist: {
				locked: false,
				mod: {
					globalFrom(from, to, distance) {
						const fields = from.getExpansions("tuntian");
						const using = ["jixi_backup", "gz_jixi_backup", "gzjixi_backup"].includes(get.event().skill);
						return distance - Math.max(0, fields.length - (using ? 1 : 0));
					},
				},
			},
		},
		ai: { threaten: 1.3 },
	},
	tiaoxin: {
		audio: 2,
		audioname: ["sp_jiangwei", "xiahouba", "re_jiangwei", "gz_jiangwei", "ol_jiangwei"],
		enable: "phaseUse",
		usable: 1,
		filterTarget(card, player, target) {
			return target !== player && target.inRange(player);
		},
		async content(event, trigger, player) {
			const target = event.target;
			const ask = target
				.chooseToUse({
					prompt: `挑衅，对${get.translation(player)}使用一张【杀】。未使用或未对其造成伤害，其弃置你一张牌。`,
					targetRequired: true,
					complexSelect: true,
					filterCard(card, player, event) {
						return get.name(card) === "sha" && lib.filter.filterCard(card, player, event);
					},
					filterTarget(card, player, target) {
						const required = get.event().sourcex;
						return (target === required || ui.selected.targets.includes(required)) && lib.filter.filterTarget(card, player, target);
					},
				})
				.set("sourcex", player);
			await ask;
			const hit = player.hasHistory("damage", damage => {
				const use = damage.getParent("useCard", true);
				return damage.source === target && use?.getParent() === ask && use.card.name === "sha" && damage.card === use.card;
			});
			if (!hit && target.isIn() && target.hasDiscardableCards(player, "he")) await player.discardPlayerCard({ target, position: "he", forced: true });
		},
		ai: {
			order: 4,
			result: {
				target(player, target) {
					if (!target.hasDiscardableCards(player, "he")) return 0;
					return player.hasShan() || target.countCards("h") < 2 ? -1 : 0;
				},
			},
		},
	},
	rehengjiang: {
		audio: "hengjiang",
		trigger: { player: "damageEnd" },
		preHidden: true,
		getIndex: event => event.num,
		filter(event, player) {
			return event.source?.isIn() && event.source.hasDiscardableCards(player, "he");
		},
		check(event, player) {
			return event.source === _status.currentPhase || get.attitude(player, event.source) <= 0;
		},
		logTarget: "source",
		async content(event, trigger, player) {
			const source = trigger.source;
			const discard = player.discardPlayerCard({ target: source, position: "he", forced: true });
			await discard;
			// 独立记录实际弃掉牌的次数。非当前回合的来源仅弃牌，不留待其下个回合。
			if (source !== _status.currentPhase || !discard.done?.done?.cards2?.length) return;
			player.addTempSkill("rehengjiang_draw", { global: ["phaseAfter", "phaseBefore"] });
			player.addMark("rehengjiang_draw", 1, false);
		},
		subSkill: {
			draw: {
				charlotte: true,
				audio: "hengjiang",
				mark: true,
				intro: { content: "本回合结束时，若当前回合角色未在弃牌阶段弃牌，你摸#张牌。" },
				onremove: true,
				trigger: { global: "phaseEnd" },
				forced: true,
				filter(event, player) {
					return player.hasMark("rehengjiang_draw") && event.player === _status.currentPhase;
				},
				async content(event, trigger, player) {
					const number = player.countMark("rehengjiang_draw");
					player.removeSkill("rehengjiang_draw");
					const discarded = trigger.player.hasHistory("lose", loss => loss.type === "discard" && loss.cards2?.length && loss.getParent("phaseDiscard", true)?.player === trigger.player);
					if (!discarded) {
						for (let i = 0; i < number && player.isIn(); i++) await player.draw();
					}
				},
			},
		},
	},
	gzqianxi: {
		audio: 2,
		trigger: { global: "recoverEnd" },
		preHidden: true,
		usable: 1,
		filter(event, player) {
			return event.num > 0 && event.player !== player && player.inRange(event.player) && player.canUse("sha", event.player, false) && player.hasDiscardableCards(player, "h");
		},
		async cost(event, trigger, player) {
			const effect = get.effect(trigger.player, { name: "sha" }, player, player);
			const cost = player
				.chooseToDiscard({
					position: "h",
					prompt: `潜袭，是否弃置一张手牌，视为对${get.translation(trigger.player)}使用一张【杀】？`,
					ai: card => (get.event().valueOfAttack > 0 ? 7 - get.value(card) : 0),
				})
				.set("valueOfAttack", effect)
				.setHiddenSkill(event.skill);
			await cost;
			event.result = { bool: !!cost.done?.done?.hs?.length, targets: [trigger.player] };
		},
		async content(event, trigger, player) {
			await player.useCard({ card: { name: "sha", isCard: true }, cards: [], targets: [trigger.player], addCount: false });
		},
	},
};
