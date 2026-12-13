import { lib, game, get, _status, ui } from "noname";
import base from "./index.js";

const mapName = "yuanjiangfenghuotu";
const mapInfo = "①每名吴势力角色的出牌阶段限一次，其可以将一张装备牌置于图上，称为“烽火”。②每名吴势力角色的准备阶段开始时，其可以从已开放的技能中任选一项获得，直到回合结束。“烽火”达到一张时开放「英姿」，达到两张时再开放「好施」，达到三张时再开放「涉猎」，达到四张时再开放「秉壹」。③锁定技。当你受到基本牌或锦囊牌造成的伤害后，你将一张“烽火”置入弃牌堆。";
const beaconSkills = {
	reyingzi: "jiahe_reyingzi",
	haoshi: "jiahe_haoshi",
	gz_shelie: "jiahe_shelie",
	olbingyi: "jiahe_bingyi",
};

export const labels = {
	yuanjiangfenghuotu_info: mapInfo,
	jiahe_bingyi: "秉壹",
};

function discarded(event, player) {
	return event.getl(player)?.cards2?.filter(card => get.position(card, true) === "d") ?? [];
}

export default {
	lirang: {
		audio: 2,
		preHidden: true,
		trigger: { player: "loseAfter", global: "loseAsyncAfter" },
		filter(event, player) {
			return event.type === "discard" && event.getlx !== false && discarded(event, player).length > 0 && game.hasPlayer(target => target !== player);
		},
		async cost(event, trigger, player) {
			if (trigger.delay === false) await game.delay();
			const cards = discarded(trigger, player);
			const gifts = new Map();
			if (_status.connectMode)
				game.broadcastAll(() => {
					_status.noclearcountdown = true;
				});
			try {
				while (cards.length) {
					const result = await player
						.chooseButtonTarget({
							createDialog: ["礼让：选择要分配的牌和一名其他角色", cards.slice()],
							selectButton: [1, Infinity],
							allowChooseAll: true,
							canHidden: true,
							filterTarget: lib.filter.notMe,
							ai1(button) {
								return Math.abs(get.value(button.link, get.player()));
							},
							ai2(target) {
								const value = ui.selected.buttons.reduce((sum, button) => sum + get.value(button.link, target), 0);
								return (value * get.attitude(get.player(), target)) / (target.countCards("h") + 1);
							},
						})
						.setHiddenSkill("lirang")
						.forResult();
					if (!result.bool || !result.links?.length) break;
					const [target] = result.targets;
					if (!gifts.has(target)) gifts.set(target, []);
					gifts.get(target).push(...result.links);
					cards.removeArray(result.links);
				}
			} finally {
				if (_status.connectMode)
					game.broadcastAll(() => {
						delete _status.noclearcountdown;
						game.stopCountChoose();
					});
			}
			event.result = { bool: gifts.size > 0, targets: Array.from(gifts.keys()).sortBySeat(), cost_data: Array.from(gifts) };
		},
		async content(event, trigger, player) {
			const gain_list = [];
			for (const [target, cards] of event.cost_data) {
				const remaining = cards.filter(card => get.position(card, true) === "d");
				if (target.isIn() && remaining.length) gain_list.push([target, remaining]);
			}
			if (gain_list.length) await game.loseAsync({ gain_list, giver: player, animate: "gain2" }).setContent("gaincardMultiple");
		},
		ai: {
			expose: 0.1,
			effect: {
				target(card, player, target, current) {
					if (target.hasFriend() && get.tag(card, "discard")) return current < 0 ? 0 : [1, 1];
				},
			},
		},
	},
	jiahe: {
		...base.jiahe,
		derivation: [mapName, ...Object.values(beaconSkills)],
	},
	yuanjiangfenghuotu: {
		...base.yuanjiangfenghuotu,
		intro: {
			...base.yuanjiangfenghuotu.intro,
			mark(dialog, storage, player) {
				const cards = player.getExpansions(mapName);
				if (cards.length) dialog.addSmall(cards);
				dialog.addText(mapInfo, false);
			},
		},
	},
	jiahe_damage: {
		...base.jiahe_damage,
		filter(event, player) {
			return event.card && ["basic", "trick"].includes(get.type(event.card, "trick")) && event.getParent("useCard")?.card === event.card && player.getExpansions(mapName).length > 0;
		},
	},
	jiahe_skill: {
		...base.jiahe_skill,
		async content(event, trigger, player) {
			const lord = get.zhu(player, "jiahe");
			if (!lord) return;
			const controls = Object.keys(beaconSkills)
				.slice(0, lord.getExpansions(mapName).length)
				.filter(id => !player.hasSkill(id) && !player.hasSkill(beaconSkills[id]) && (id !== "gz_shelie" || !player.hasSkill("shelie")));
			if (!controls.length) return;
			const { control } = await player
				.chooseControl({
					controls: [...controls, "cancel2"],
					prompt: get.translation(mapName),
					prompt2: "你可以获得下列一项技能直到回合结束",
					centerprompt2: true,
					ai(event, player) {
						const options = get.event().controls;
						if (options.includes("haoshi") && player.countCards("h") <= (player.hasSkill("reyingzi") ? 0 : 1)) return "haoshi";
						return ["gz_shelie", "reyingzi", "olbingyi", "haoshi", "cancel2"].find(id => options.includes(id));
					},
				})
				.forResult();
			if (!controls.includes(control)) return;
			player.logSkill("jiahe_put");
			await player.addTempSkills(beaconSkills[control]);
		},
	},
	jiahe_shelie: { inherit: "gz_shelie", audio: 2 },
	jiahe_bingyi: { inherit: "olbingyi", audio: "bingyi" },
};
