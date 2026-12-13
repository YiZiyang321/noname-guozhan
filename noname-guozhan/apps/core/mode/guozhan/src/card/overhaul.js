import { game, get, lib, _status } from "noname";

const excludedCards = new Set(["zhaoshu", "gz_haolingtianxia", "gz_kefuzhongyuan", "gz_guguoanbang", "gz_wenheluanwu"]);
const guarded = new WeakSet();

/** 牌名、实体牌和视为牌共用同一份国战规则。 */
export function isExcludedCard(card) {
	return excludedCards.has(typeof card === "string" ? card : card?.name);
}

// 普通技能从牌名表、牌堆或牌包枚举，强制转化另走 forceEnable。重连时注册表可能已重建。
function removeSummons() {
	for (const name of excludedCards) {
		delete lib.card[name];
		delete lib.translate[name];
		delete lib.translate[name + "_info"];
		delete lib.translate[name + "_info_guozhan"];
	}
	for (const name of ["zhaoshu_skill", "zhaoshu_global", "zhaoshu_cards"]) {
		delete lib.skill[name];
		delete lib.translate[name];
		delete lib.translate[name + "_info"];
	}
	for (const names of [lib.inpile, ...Object.values(lib.cardPack)]) {
		if (!Array.isArray(names)) continue;
		for (let i = names.length - 1; i >= 0; i--) {
			if (isExcludedCard(names[i])) names.splice(i, 1);
		}
	}
	if (Array.isArray(lib.card.list)) lib.card.list = lib.card.list.filter(entry => !isExcludedCard(entry[2]));
	for (const key of ["cardEnabled", "cardRespondable"]) {
		const filter = lib.filter[key];
		if (guarded.has(filter)) continue;
		lib.filter[key] = function (card, player, event) {
			return !isExcludedCard(card) && filter.call(this, card, player, event);
		};
		guarded.add(lib.filter[key]);
	}
}

function deferDecree() {
	const current = _status.currentPhase;
	if (!current) return;
	_status.chiling = true;
	current.addTempSkill("g_chiling3");
}

// 仅在国战的启动与重连入口替换注册表条目，不改动通用牌包的定义对象。
const descriptions = {
	chiling: "出牌阶段，对所有未确定势力的角色使用。每名目标角色选择一项：明置一张武将牌并摸一张牌；弃置一张装备牌；失去1点体力。当此牌因弃置或判定进入弃牌堆时，将其移出游戏。此回合结束时，所有未确定势力的角色依次选择上述一项。",
	feilongduofeng: "以下两项每回合各限一次。①当你使用【杀】指定一名目标后，你可以令其弃置一张牌。②当你使用的【杀】使其他角色进入濒死状态时，你可以获得其一张手牌。",
	taipingyaoshu: "锁定技。①当你即将受到属性伤害时，防止此伤害。②你的手牌上限加1。③当你失去装备区里的【太平要术】时，你摸两张牌，然后若你的体力值大于1，你失去1点体力。",
	lianjunshengyan: "出牌阶段，若你已确定势力，你可以对自己和另一个势力的所有角色使用。你选择摸X张牌，再回复Y点体力（X与Y之和为其他目标数，Y不超过你已损失的体力值）。其他目标各摸一张牌，然后重置。此牌可重铸。",
	diaohulishan: "出牌阶段，对一至两名其他角色使用。这些角色视为移出游戏，直到本回合结束。此牌可重铸。",
	yuanjiao: "出牌阶段，若你已确定势力，你可以对一名已确定势力的敌方角色使用。其摸一张牌，然后你摸三张牌。此牌可重铸。",
};

// 回合末与主动使用共用每人的选项和禁明检查，不额外产生用牌或无懈响应。
async function resolveDecree(event, trigger, player) {
	_status.chiling = false;
	const targets = game.filterPlayer(target => target.isUnseen());
	targets.sort(lib.sort.seat);
	for (const target of targets) {
		const choice = game.createEvent("chiling", false);
		choice.player = player;
		choice.target = target;
		choice.setContent(lib.card.chiling.content);
		await choice;
	}
}

async function inspect(event, trigger, player) {
	const { target } = event;
	const controls = [];
	if (target.hasCards("h")) controls.push("手牌");
	if (target.isUnseen(0)) controls.push("主将");
	if (target.isUnseen(1)) controls.push("副将");
	if (!controls.length) return;
	let control = controls[0];
	if (controls.length > 1) {
		const { control: chosen } = await player
			.chooseControl({
				controls,
				ai(event, player) {
					const { target } = event;
					if (target.isUnseen(0) && !player.getInspectedGeneral?.(target, 0)) return "主将";
					if (target.isUnseen(1) && !player.getInspectedGeneral?.(target, 1)) return "副将";
					return 0;
				},
			})
			.forResult();
		control = chosen;
	}
	if (control === "手牌") {
		// Keep the remote confirmation dialog. Grant knowledge only for the cards it actually displays.
		const cards = target.getCards("h");
		game.log(player, "观看了", target, "的手牌");
		await player.chooseControl({ controls: ["ok"], dialog: [get.translation(target) + "的手牌", cards] });
		game.addCardKnower(cards, player);
	} else if (control === "主将" || control === "副将") {
		await player.viewCharacter(target, control === "主将" ? 0 : 1);
	}
}

export function applyCardRules() {
	removeSummons();
	if (lib.card.chiling) lib.card.chiling = { ...lib.card.chiling, onDestroy: deferDecree };
	if (lib.card.chiling && lib.skill.g_chiling3) {
		lib.skill.g_chiling3 = { ...lib.skill.g_chiling3, content: resolveDecree };
	}
	for (const name of ["feilongduofeng", "feilongduofeng3"]) {
		const skill = lib.skill[name];
		if (skill) lib.skill[name] = { ...skill, usable: 1 };
	}
	const armor = lib.skill.taipingyaoshu;
	if (armor) {
		lib.skill.taipingyaoshu = {
			...armor,
			mod: {
				...armor.mod,
				maxHandcard(player, num) {
					return num + 1;
				},
			},
		};
	}
	for (const name of ["lianjunshengyan", "diaohulishan", "yuanjiao"]) {
		if (lib.card[name]) lib.card[name] = { ...lib.card[name], recastable: true };
	}
	for (const [name, text] of Object.entries(descriptions)) {
		if (!lib.card[name]) continue;
		lib.translate[name + "_info"] = text;
		lib.translate[name + "_info_guozhan"] = text;
	}
	const zhibi = lib.card.zhibi;
	if (zhibi) {
		lib.card.zhibi = {
			...zhibi,
			content: inspect,
			ai: {
				...zhibi.ai,
				result: {
					...zhibi.ai.result,
					player(player, target) {
						if (player.countCards("h") <= player.hp || !target.isUnseen()) return 0;
						return player.getInspectedGeneral?.(target, 0) ? 0 : 1;
					},
				},
			},
		};
	}
}
