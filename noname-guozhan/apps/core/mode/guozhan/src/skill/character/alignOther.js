import { lib, get } from "noname";
import rest from "./rest.js";
import overhaul from "./overhaul.js";

export const labels = {};

export default {
	gzqice: {
		...rest.gzqice,
		chooseButton: {
			...rest.gzqice.chooseButton,
			backup(links, player) {
				return {
					...rest.gzqice.chooseButton.backup(links, player),
					selectTarget() {
						// 只限制这次奇策的目标数，保留锦囊共用的目标范围。
						const [min, max] = get.select(get.info(get.card()).selectTarget);
						return [min, Math.min(max, get.player().countCards("h"))];
					},
				};
			},
		},
	},
	gzpindi: {
		...overhaul.gzpindi,
		filterCard(card, player) {
			return lib.filter.cardDiscardable(card, player) && overhaul.gzpindi.filterCard(card, player);
		},
		async content(event, trigger, player) {
			const { target, cards } = event;
			player.addTempSkill("gzpindi_clear", ["phaseUseAfter", "phaseAfter"]);
			player.markAuto("gzpindi_target", [target]);
			player.markAuto("gzpindi_type", [get.type2(cards[0], cards[0].original === "h" ? player : false)]);
			// 出牌阶段开始时会重置技能次数，品第的张数改看本回合完整发动记录。
			const count = player.getHistory("useSkill", entry => entry.skill === "gzpindi").length;
			const name = get.translation(target);
			const num = get.cnNumber(count);
			if (target.countDiscardableCards(target, "he")) {
				const { index } = await player
					.chooseControl({
						choiceList: ["令" + name + "摸" + num + "张牌", "令" + name + "弃置" + num + "张牌"],
						ai: () => (get.attitude(get.player(), get.event().recipient) > 0 ? 0 : 1),
					})
					.set("recipient", target)
					.forResult();
				if (index === 1) {
					await target.chooseToDiscard({ position: "he", selectCard: count, forced: true });
					return;
				}
			}
			await target.draw(count);
		},
	},
};
