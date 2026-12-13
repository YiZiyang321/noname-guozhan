import { lib, game, ui, get } from "noname";
import normal from "./normal.js";

export const labels = {
	gz_qixi_extra: "奇袭",
	gz_qixi_draw: "奇袭",
	gz_jiedu_range: "节度",
	gz_jiedu_fire: "节度",
	gz_jiedu_direct: "节度",
	gzdushi_sha: "度势",
	gzdushi_shan: "度势",
	gzdushi_gain: "度势",
	gzzhanyan_restore: "绽炎",
};

export default {
	// 复用国战制衡的选牌上限，包括弃掉夜明珠时收回的豁免。
	gzzhiheng: {
		...normal.gz_zhiheng,
		allowChooseAll: false,
		filterCard(card, player) {
			if (!lib.filter.cardDiscardable(card, player)) return false;
			return ui.selected.cards.length < player.maxHp || !player.hasSkill("dinglanyemingzhu_skill") || card !== player.getEquip("dinglanyemingzhu");
		},
	},
	// 装备包只检查 gz_zhiheng。旧孙权用另一标识，不能因此获得第二次制衡。
	dinglanyemingzhu_skill: {
		equipSkill: true,
		inherit: "zhiheng",
		filter(event, player) {
			return !player.hasSkill("gz_zhiheng", true) && !player.hasSkill("gzzhiheng", true);
		},
		selectCard() {
			return [1, get.player().maxHp];
		},
		filterCard(card, player) {
			const jewels = player.getEquips("dinglanyemingzhu");
			return !jewels.length || jewels.some(jewel => jewel !== card && !ui.selected.cards.includes(jewel));
		},
		prompt: "出牌阶段限一次，你可以弃置至多X张牌（X为你的体力上限），然后摸等量的牌",
	},
	gz_shengju: {
		audio: "zhiheng",
		trigger: {
			player: "loseAfter",
			global: ["equipAfter", "addJudgeAfter", "gainAfter", "loseAsyncAfter", "addToExpansionAfter"],
		},
		frequent: true,
		preHidden: true,
		filter(event, player) {
			return player.isPhaseUsing() && !player.hasSkill("gz_shengju_used") && !player.hasCards("h") && event.getl(player)?.hs?.length > 0;
		},
		async content(event, trigger, player) {
			player.addTempSkill("gz_shengju_used", { player: ["phaseUseAfter", "phaseAfter"] });
			await player.draw();
		},
		subSkill: { used: { charlotte: true } },
		ai: { noh: true },
	},
	// 奋威沿用 refresh 中的限定技。奇袭加目标与转化分开注册，不能让用牌时的判断挡住转化入口。
	gz_qixi: {
		audio: "qixi",
		enable: "chooseToUse",
		preHidden: true,
		position: "hes",
		viewAs: { name: "guohe" },
		filterCard(card, player) {
			return get.color(card, player) === "black";
		},
		hiddenCard(player, name) {
			return name === "guohe" && lib.skill.gz_qixi.viewAsFilter(player);
		},
		viewAsFilter(player) {
			return player.hasCard(card => get.color(card, player) === "black", "hes");
		},
		prompt: "将一张黑色牌当【过河拆桥】使用",
		check(card) {
			const player = get.player();
			const guohe = { name: "guohe" };
			const canEmpty = game.hasPlayer(target => player.canUse(guohe, target) && get.attitude(player, target) < 0 && (target.countCards("h") === 1 || target.countCards("e") === 1));
			return (canEmpty && !player.hasSkill("gz_qixi_converted") ? 8 : 5) - get.value(card, player);
		},
		group: ["gz_qixi_extra", "gz_qixi_record", "gz_qixi_draw"],
		subSkill: {
			extra: {
				audio: "qixi",
				preHidden: true,
				trigger: { player: "useCard2" },
				filter(event, player) {
					return event.card.name === "guohe" && event.skill !== "gz_qixi" && !get.is.convertedCard(event.card) && game.hasPlayer(target => !event.targets.includes(target) && lib.filter.targetEnabled2(event.card, player, target));
				},
				async cost(event, trigger, player) {
					event.result = await player
						.chooseTarget({
							prompt: "奇袭，是否为【过河拆桥】增加一至两名目标？",
							selectTarget: [1, 2],
							filterTarget(card, player, target) {
								const use = get.event().getTrigger();
								return !use.targets.includes(target) && lib.filter.targetEnabled2(use.card, player, target);
							},
							ai(target) {
								const player = get.player();
								return get.effect(target, get.event().getTrigger().card, player, player);
							},
						})
						.setHiddenSkill("gz_qixi")
						.forResult();
				},
				async content(event, trigger, player) {
					trigger.targets.addArray(event.targets.sortBySeat());
					trigger.gz_qixi_extra = true;
				},
			},
			record: {
				// 当场记下哪张拆直接弃空了区域，不能因连营等技能随后补牌而漏记。
				trigger: { global: "loseAfter" },
				firstDo: true,
				silent: true,
				filter(event, player) {
					if (event.type !== "discard" || event.getParent(2).name !== "discardPlayerCard" || event.getParent(3).name !== "guohe") return false;
					const use = event.getParent(4);
					if (use.name !== "useCard" || use.player !== player || (use.skill !== "gz_qixi" && !use.gz_qixi_extra) || !use.targets.includes(event.player)) return false;
					return (event.hs?.length && !event.player.hasCards("h")) || (event.es?.length && !event.player.hasCards("e"));
				},
				async content(event, trigger, player) {
					trigger.getParent(4).gz_qixi_emptied = true;
				},
			},
			draw: {
				trigger: { player: "useCardAfter" },
				forced: true,
				filter(event, player) {
					return event.gz_qixi_emptied && !player.hasSkill(event.gz_qixi_extra ? "gz_qixi_added" : "gz_qixi_converted");
				},
				async content(event, trigger, player) {
					player.addTempSkill(trigger.gz_qixi_extra ? "gz_qixi_added" : "gz_qixi_converted");
					await player.draw();
				},
			},
			added: { charlotte: true },
			converted: { charlotte: true },
		},
	},
	gz_yingzi: {
		audio: "yingzi",
		forced: true,
		preHidden: true,
		trigger: { player: "phaseDrawBegin2" },
		filter(event, player) {
			return !event.numFixed;
		},
		async content(event, trigger, player) {
			trigger.num++;
		},
		mod: {
			maxHandcard(player, num) {
				return num + player.getDamagedHp();
			},
		},
		ai: { threaten: 1.2 },
	},
	gz_jiedu: {
		trigger: { player: "phaseUseBegin" },
		preHidden: true,
		filter(event, player) {
			return game.hasPlayer(current => current !== player);
		},
		check() {
			return true;
		},
		/** 先收齐再按原座次交还。牌色仅用于当事人的选择，不随标记广播牌面。 */
		async content(event, trigger, player) {
			player.addTempSkill("gz_jiedu_used");
			const givers = [];
			const others = game.filterPlayer(target => target !== player).sortBySeat(player);
			for (const target of others) {
				if (!player.isIn()) return;
				if (!target.isIn() || !target.hasCards("h")) continue;
				const result = await target
					.chooseCard({
						position: "h",
						prompt: "节度：是否交给" + get.translation(player) + "一张手牌？",
						ai(card) {
							const me = get.player();
							const zhouyu = get.event().zhouyu;
							const att = get.attitude(me, zhouyu);
							if (att > 0) return 5 + att / 2 - get.value(card, me);
							return !zhouyu.inRange(me) && me.hp <= 2 ? 4 - get.value(card, me) : -1;
						},
					})
					.set("zhouyu", player)
					.forResult();
				if (!result.bool) continue;
				const color = get.color(result.cards[0], target);
				const gain = target.give(result.cards, player);
				await gain;
				if (!player.hasHistory("gain", evt => evt === gain && evt.cards.includes(result.cards[0]))) continue;
				givers.push({ target, color });
				player.addTempSkill("gz_jiedu_gained");
			}
			const free = others.filter(current => current.isIn() && !givers.some(pair => pair.target === current));
			if (free.length) {
				player.addTempSkill("gz_jiedu_range");
				player.markAuto("gz_jiedu_range", free);
			}
			for (const { target, color } of givers) {
				if (!player.isIn() || !player.hasCards("h")) break;
				if (!target.isIn()) continue;
				const done = player.getStorage("gz_jiedu_done");
				const effects = { red: "双红令下次伤害改为火焰伤害且加1点", black: "双黑令下一张牌不能被响应", mixed: "异色摸一张牌" };
				const available = Object.keys(effects)
					.filter(key => !done.includes(key))
					.map(key => effects[key]);
				const result = await player
					.chooseCard({
						position: "h",
						forced: true,
						prompt: "节度：交还" + get.translation(target) + "一张手牌",
						prompt2: "对方交来的是" + get.translation(color) + "牌。" + (available.length ? "本回合还可触发" + available.join("，") + "。" : "本回合三项效果均已触发。"),
						ai(card) {
							const me = get.player();
							const own = get.color(card, me);
							const got = get.event().receivedColor;
							const score = me.getStorage("gz_jiedu_done").includes(own === got ? own : "mixed") ? 0 : own !== got ? 4 : me.hasCard(c => get.tag(c, "damage"), "hs") ? 5 : 1;
							return score + 8 - get.value(card, me);
						},
					})
					.set("receivedColor", color)
					.forResult();
				if (!result.bool) continue;
				const back = get.color(result.cards[0], player);
				const gain = player.give(result.cards, target);
				await gain;
				if (!target.hasHistory("gain", evt => evt === gain && evt.cards.includes(result.cards[0]))) continue;
				if (!["black", "red"].includes(color) || !["black", "red"].includes(back)) continue;
				const reward = color === back ? color : "mixed";
				if (player.getStorage("gz_jiedu_done").includes(reward)) continue;
				player.addTempSkill("gz_jiedu_done");
				player.markAuto("gz_jiedu_done", [reward]);
				if (back !== color) await player.draw();
				else player.addTempSkill(color === "red" ? "gz_jiedu_fire" : "gz_jiedu_direct");
			}
		},
		subSkill: {
			used: { charlotte: true },
			gained: { charlotte: true },
			done: { charlotte: true, onremove: true },
			range: {
				charlotte: true,
				onremove: true,
				marktext: "节",
				intro: { content: "本回合对$使用牌无距离限制" },
				mod: {
					targetInRange(card, player, target) {
						if (player.getStorage("gz_jiedu_range").includes(target)) return true;
					},
				},
			},
			fire: {
				charlotte: true,
				forced: true,
				mark: true,
				marktext: "焰",
				intro: { content: "本回合下次造成的伤害改为火焰伤害且加1点" },
				trigger: { source: "damageBegin1" },
				filter(event, player) {
					return event.num > 0;
				},
				async content(event, trigger, player) {
					trigger.nature = "fire";
					trigger.num++;
					player.removeSkill(event.name);
				},
				ai: { damageBonus: true },
			},
			direct: {
				charlotte: true,
				forced: true,
				mark: true,
				marktext: "断",
				intro: { content: "本回合使用的下一张牌不可被响应" },
				trigger: { player: "useCard" },
				async content(event, trigger, player) {
					trigger.directHit.addArray(game.players);
					trigger.nowuxie = true;
					player.removeSkill(event.name);
				},
				ai: { directHit_ai: true },
			},
		},
	},
	gz_liaodi: {
		enable: "phaseUse",
		usable: 1,
		preHidden: true,
		filter(event, player) {
			return player.hasSkill("gz_jiedu_used") && !player.hasSkill("gz_jiedu_gained") && game.hasPlayer(target => target !== player && target.hasDiscardableCards(player, "h"));
		},
		filterTarget(card, player, target) {
			return target !== player && target.hasDiscardableCards(player, "h");
		},
		async content(event, trigger, player) {
			await player.discardPlayerCard({ target: event.target, position: "h", forced: true, visible: true });
		},
		ai: { order: 8, result: { target: -1.5 } },
	},
	gzqianxun: {
		audio: "qianxun",
		preHidden: true,
		trigger: { target: "useCardToTargeted" },
		frequent: true,
		usable: 1,
		filter(event, player) {
			return event.player !== player && event.targets?.length === 1;
		},
		async content(event, trigger, player) {
			await player.draw();
		},
	},
	gzdushi: {
		audio: "duoshi",
		enable: "phaseUse",
		usable: 1,
		position: "h",
		preHidden: true,
		filter(event, player) {
			return player.hasCard(card => ["sha", "shan"].includes(get.name(card, player)) && lib.filter.cardDiscardable(card, player), "h");
		},
		filterCard(card, player) {
			const name = get.name(card, player);
			return ["sha", "shan"].includes(name) && (!ui.selected.cards.length || name === get.name(ui.selected.cards[0], player)) && lib.filter.cardDiscardable(card, player);
		},
		selectCard: [1, Infinity],
		complexCard: true,
		async content(event, trigger, player) {
			const count = event.cards.length;
			const key = "gzdushi_" + get.name(event.cards[0], player);
			const state = player.getStorage(key, { left: 0, total: 0 });
			// 额外出牌阶段再次发动时，保留之前没用完的次数。
			player.storage[key] = { left: state.left + count, total: state.total + count };
			player.addTempSkill(key, { player: "phaseBegin" });
			player.markSkill(key, true);
		},
		check(card) {
			const player = get.player();
			const selected = ui.selected.cards.length;
			const kills = player.countCards("h", "sha");
			if (get.name(card, player) === "shan") {
				if (kills <= selected || player.hp < 2 || !game.hasPlayer(target => get.attitude(player, target) < 0 && player.canUse("sha", target, false))) return 0;
				return 7 - get.value(card, player);
			}
			if (selected >= 2 || player.hp <= 1) return 0;
			return (player.needsToDiscard() > selected || kills > selected + 1 ? 6 : 3) - get.value(card, player);
		},
		ai: { order: 9.5, result: { player: 1 } },
		subSkill: {
			sha: {
				audio: "duoshi",
				charlotte: true,
				onremove: true,
				marktext: "守",
				intro: {
					markcount: state => state?.left || 0,
					content: state => (state ? "手牌上限+" + state.total + "，还可因受伤摸两张牌" + state.left + "次" : ""),
				},
				mod: {
					maxHandcard(player, num) {
						return num + (player.storage.gzdushi_sha?.total || 0);
					},
				},
				frequent: true,
				trigger: { player: "damageEnd" },
				filter(event, player) {
					return player.storage.gzdushi_sha?.left > 0;
				},
				async content(event, trigger, player) {
					player.storage.gzdushi_sha.left--;
					player.markSkill("gzdushi_sha", true);
					await player.draw(2);
				},
				ai: {
					maixie: true,
					skillTagFilter(player) {
						return player.storage.gzdushi_sha?.left > 0;
					},
				},
			},
			shan: {
				charlotte: true,
				onremove: true,
				marktext: "攻",
				intro: {
					markcount: state => (state ? state.total + state.left : 0),
					content: state => (state ? "接下来" + state.total + "张牌无距离限制且不计次数，还可在造成伤害后取牌" + state.left + "次" : ""),
				},
				mod: {
					targetInRange(card, player) {
						if (player.storage.gzdushi_shan?.total > 0) return true;
					},
					cardUsable(card, player) {
						if (player.storage.gzdushi_shan?.total > 0) return Infinity;
					},
					aiOrder(player, card, num) {
						if (player.storage.gzdushi_shan?.total > 0 && get.itemtype(card) === "card" && get.name(card, player) === "sha") return Math.max(num, 8.2);
					},
				},
				group: "gzdushi_gain",
				trigger: { player: "useCard1" },
				forced: true,
				popup: false,
				filter(event, player) {
					return player.storage.gzdushi_shan?.total > 0;
				},
				async content(event, trigger, player) {
					player.storage.gzdushi_shan.total--;
					// 进入 useCard1 时引擎已经记过一次，其他效果已免计的牌不能重复退还。
					if (trigger.addCount !== false) {
						trigger.addCount = false;
						const stat = player.getStat("card");
						if (stat[trigger.card.name] > 0) stat[trigger.card.name]--;
					}
					player.markSkill("gzdushi_shan", true);
				},
			},
			gain: {
				charlotte: true,
				audio: "duoshi",
				trigger: { source: "damageEnd" },
				filter(event, player) {
					return player.storage.gzdushi_shan?.left > 0 && event.player.isIn() && event.player.hasGainableCards(player, "he");
				},
				check(event, player) {
					return get.effect(event.player, { name: "shunshou_copy2" }, player, player) > 0;
				},
				logTarget: "player",
				async content(event, trigger, player) {
					const gain = await player.gainPlayerCard({ target: trigger.player, position: "he", forced: true }).forResult();
					if (gain.bool && player.storage.gzdushi_shan) {
						player.storage.gzdushi_shan.left--;
						player.markSkill("gzdushi_shan", true);
					}
				},
			},
		},
	},
	gzzhanyan: {
		unique: true,
		limited: true,
		skillAnimation: true,
		animationColor: "fire",
		enable: "phaseUse",
		filterTarget: true,
		async content(event, trigger, player) {
			player.awakenSkill(event.name);
			const targets = game.filterPlayer(current => current === event.target || current.inline(event.target)).sortBySeat(player);
			player.addTempSkill("gzzhanyan_restore");
			player.line(targets, "fire");
			for (const target of targets) {
				if (target.isIn()) await target.damage({ source: player, nature: "fire", num: 1 });
			}
		},
		ai: {
			order: 10,
			threaten: 1.5,
			result: {
				player(player, target) {
					const targets = game.filterPlayer(current => current === target || current.inline(target));
					if (targets.some(current => current.isLinked())) targets.addArray(game.filterPlayer(current => current.isLinked()));
					let score = 0;
					let kills = 0;
					for (const current of targets) {
						const effect = get.damageEffect(current, player, player, "fire");
						score += effect;
						if (current.hp <= 1) kills += Math.sign(effect);
					}
					return kills > 0 || score >= 4 ? score : 0;
				},
			},
		},
		subSkill: {
			restore: {
				charlotte: true,
				trigger: { player: "phaseJieshuBegin" },
				forced: true,
				filter(event, player) {
					// 伤害被防止不入记录，伤后立即回复仍算受伤。只追溯本次技能和它引发的连环伤害。
					return (
						player.awakenedSkills.includes("gzzhanyan") &&
						player.hasHistory("sourceDamage", damage => {
							if (damage.num <= 0 || !damage.player.isDead()) return false;
							const parent = damage.getParent();
							if (parent.name === "gzzhanyan") return parent.player === player;
							return parent.name === "_lianhuan" && parent.getTrigger()?.getParent().name === "gzzhanyan";
						})
					);
				},
				async content(event, trigger, player) {
					player.restoreSkill("gzzhanyan");
					game.log(player, "复原了", "#g【绽炎】");
				},
			},
		},
	},
	gzganlu: {
		audio: "ganlu",
		enable: "phaseUse",
		usable: 1,
		selectTarget: 2,
		multitarget: true,
		filterTarget(card, player, target) {
			if (target.isMin()) return false;
			const first = ui.selected.targets[0];
			return !first || first.hasCards("e") || target.hasCards("e");
		},
		async content(event, trigger, player) {
			const [a, b] = event.targets;
			// 交换可能触发白银狮子等装备效果，差额与已损体力均须提前锁定。
			const cost = Math.abs(a.countCards("e") - b.countCards("e")) - player.getDamagedHp();
			await a.swapEquip(b);
			if (cost > 0 && player.isIn()) await player.loseHp(cost);
		},
		ai: {
			order: 10,
			result: {
				player(player, target) {
					const score = current => {
						const delta = target.countCards("e") - current.countCards("e");
						const loss = Math.max(0, Math.abs(delta) - player.getDamagedHp());
						if (loss >= player.hp || target === current || current.isMin()) return 0;
						return delta * (Math.sign(get.attitude(player, current)) - Math.sign(get.attitude(player, target))) - loss * 2.5;
					};
					const first = ui.selected.targets[0];
					return first ? score(first) : Math.max(0, ...game.filterPlayer().map(score));
				},
			},
		},
	},
};
