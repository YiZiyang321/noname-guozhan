import { game, get, lib } from "noname";
import shi from "./shi.js";

export const labels = {};

export default {
	yingyang: {
		...shi.yingyang,
		filter(event, player) {
			// 发起者只亮牌一次，依次应战的角色各自在自己的牌亮出时选择。
			return player === event.target || !event.iwhile;
		},
	},
	xinkuanggu: {
		audio: "kuanggu",
		audioname: ["re_weiyan", "ol_weiyan"],
		trigger: { source: "damage" },
		preHidden: true,
		// 扣血后、濒死前按此刻的距离排入逐点选择，后续距离变化不改变次数。
		getIndex(event, player) {
			return event.player && get.distance(player, event.player) <= 1 ? event.num : 0;
		},
		async cost(event, trigger, player) {
			const controls = ["draw_card"];
			if (player.isDamaged()) controls.push("recover_hp");
			controls.push("cancel2");
			const recover = player.isDamaged() && get.recoverEffect(player) > 0 && (player.hp === 1 || player.countCards("hs", card => card.name === "sha" && player.hasValueTarget(card)) >= player.getCardUsable("sha"));
			const { control } = await player
				.chooseControl({
					prompt: get.prompt("xinkuanggu"),
					controls,
					choice: recover ? 1 : 0,
				})
				.setHiddenSkill(event.skill)
				.forResult();
			event.result = { bool: control === "draw_card" || control === "recover_hp", cost_data: control };
		},
		async content(event, trigger, player) {
			if (event.cost_data === "recover_hp") await player.recover();
			else await player.draw();
		},
	},
	qimou: {
		limited: true,
		audio: 2,
		enable: "phaseUse",
		skillAnimation: true,
		animationColor: "orange",
		filter(event, player) {
			return player.hp > 0;
		},
		async content(event, trigger, player) {
			const controls = Array.from({ length: player.hp }, (_, i) => get.cnNumber(i + 1, true));
			const preferred = Math.min(3, player.hp - 1, player.countCards("h", "sha"));
			const { index } = await player
				.chooseControl({
					controls,
					prompt: "奇谋，选择失去的体力点数",
					choice: Math.max(0, preferred - 1),
				})
				.forResult();
			player.awakenSkill("qimou");
			const loss = player.loseHp(index + 1);
			await loss;
			if (!player.isIn()) return;
			// 只数本次失去体力直接造成的变化，不把濒死获救或其他技能的体力变化抵消在内。
			const paid = game.getGlobalHistory("changeHp", evt => evt.player === player && evt.getParent() === loss && evt.changedHp < 0).reduce((sum, evt) => sum - evt.changedHp, 0);
			if (!paid) return;
			player.storage.qimou2 = paid;
			player.addTempSkill("qimou2");
		},
		ai: {
			order: 2,
			result: {
				player(player) {
					if (player.hp <= 1) return 0;
					const card = player.getCards("h", "sha")[0];
					if (!card || !lib.filter.cardEnabled(card, player) || lib.filter.cardUsable(card, player)) return 0;
					const reach = Math.min(3, player.hp - 1, player.countCards("h", "sha"));
					return game.hasPlayer(target => target !== player && get.distance(player, target, "attack") <= reach + 1 && player.canUse(card, target, false) && get.effect(target, card, player, player) > 0) ? 1 : 0;
				},
			},
		},
	},
	shenzhi: {
		audio: 2,
		trigger: { player: "phaseZhunbeiBegin" },
		preHidden: true,
		filter(event, player) {
			return player.hasCards("h", card => lib.filter.cardDiscardable(card, player, "shenzhi"));
		},
		check(event, player) {
			const cards = player.getCards("h", card => lib.filter.cardDiscardable(card, player, "shenzhi"));
			return player.isDamaged() && player.hp <= 2 && cards.length >= player.hp && cards.length <= 3 && cards.every(card => get.value(card) <= 7 && !get.tag(card, "recover"));
		},
		async content(event, trigger, player) {
			const cards = player.getCards("h", card => lib.filter.cardDiscardable(card, player, "shenzhi"));
			if (!cards.length) return;
			const discard = player.discard({ cards });
			await discard;
			const count = discard.done?.hs?.length ?? 0;
			if (count >= player.hp) await player.recover();
		},
	},
};
