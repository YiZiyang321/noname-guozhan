// SPDX-License-Identifier: GPL-3.0-only
// This module receives only the selecting seat's offered generals and public definitions.
import { skillTags } from "./skillTags.js";

const pending = new WeakMap();
const clock = () => globalThis.performance?.now?.() ?? Date.now();

// Direction matters. For example, Fangzhu draws for the target, not the owner.
// Mark only recurring or accessible interactions; an unmarked tag stays descriptive.
const interactions = {
	本人补牌: "gzwenji gztunjiang gzrelixia gz_gushe twfenghan gzshicai gzcongcha gzshoucheng gz_jianxiong refankui tiandu gzyiji luoshen jiezi lizhan gzjieming xingshang gzpaoxiao gz_guanxing new_longdan gz_jizhi xinkuanggu gz_juanyu gz_shuomeng rezaiqi juxiang dcshushen gz_shengju gz_shelie new_kurou gz_yingzi gzqianxun gzxiaoji haoshi gzmingzhe biyue gzsuishi gzzishou shengxi qiluan wangxi rehengjiang jiang baka_hunshang gz_hengzheng zhiyu gzdiaodu gzjili fakedujin gz_wanggui fakechengshang gzjianliang gzfenglve gzmingfa gzzhengbi gzjieyue gzyongsi huibian gzxingmou gz_hongde gzpindi luoying rejiangchi jyzongshi olbingyi xinanguo jianying jigong beizhan",
	本人回复: "qingyin retishen xinkuanggu gzniepan rezaiqi shenzhi rejieyin buqu releiji gzxiongyi gzguixiu huibian chunlao xinanguo shibei",
	本人付牌: "gz_tuxi gzluoyi gzshensu gz_qiaobian new_duanliang reqiangxi xiaoguo gz_jiyu gz_wusheng new_yijue gz_lianhuan fakeshuangxiong fangquan shenzhi gzzhiheng gz_qixi new_kurou reguose liuli gzdushi rejieyin gztianxiang dimeng fenxun new_chuli jijiu lijian new_luanji gzbeige zhendu wendao gzsanyao gzanyong gzbuyi fakekeshou gzpindi rejiangchi refuman xingongji shenxing xinanguo",
	可动装备: "gzxishe gz_qiaobian reqiangxi gz_wusheng new_yijue gz_lianhuan gzzhiheng gz_qixi new_kurou reguose liuli rejieyin dimeng fenxun new_chuli jijiu lijian gzbeige wendao gzdiaodu yongjin gzganlu fakejueyan refuman xingongji shenxing xinanguo",
	失装备收益: "gzxiaoji decadexuanfeng",
	增加杀来源: "gz_wusheng new_longdan rejinjiu refuman fakeshuangxiong xianwan",
	多杀: "gzpaoxiao new_kurou qimou tianyi rexianzhen rejiangchi",
	调整射程: "mashu gz_wusheng qimou tianyi fenxun tuntian fakekuangcai rexianzhen rejiangchi",
	改判: "gzguicai guidao gzhuanshi",
	自身判定: "luoshen reganglie new_tieji tuntian",
	过牌锦囊: "gz_jizhi",
	转化锦囊: "gz_lianhuan gz_qixi new_duanliang reguose new_luanji gzjixi gzqice",
};
const signals = new Map();
for (const [label, ids] of Object.entries(interactions)) {
	for (const id of ids.split(" ")) {
		if (!signals.has(id)) signals.set(id, []);
		signals.get(id).push(label);
	}
}

function profile(name, info, main) {
	const skills = [];
	const tags = new Set();
	const printed = info.maxHp;
	let penalty = 0;
	if (!Number.isInteger(printed) || printed < 1 || !Array.isArray(info.skills)) return null;
	for (const id of info.skills) {
		const labels = skillTags[id];
		if (!labels) return null;
		if (labels.includes(main ? "副将技" : "主将技")) continue;
		if (labels.includes("减体力上限")) penalty++;
		skills.push(id);
		for (const tag of labels) tags.add(tag);
		for (const tag of signals.get(id) ?? []) tags.add(tag);
	}
	return { name, printed, penalty, tags, skills };
}

/**
 * Match Player.init and removeMaxHp: the average mode alone carries half-fish.
 * Other modes consume a whole point per active initial penalty.
 */
function evaluate(main, vice, perfect, hpRule) {
	const total = main.printed + vice.printed;
	const loss = main.penalty + vice.penalty;
	const odd = hpRule === "pingjun" && (total - loss) % 2 === 1;
	const limits = {
		pingjun: Math.floor((total - loss) / 2),
		zuidazhi: Math.max(main.printed, vice.printed) - loss,
		zuixiaozhi: Math.min(main.printed, vice.printed) - loss,
		zonghe: total - loss,
		hejiansan: total - 3 - loss,
	};
	const hp = limits[hpRule];
	const terms = [];
	const add = (reason, points) => {
		if (points) terms.push({ reason, points });
	};
	const has = (side, labels) => labels.some(tag => side.tags.has(tag));
	const pair = (a, b) => (has(main, a) && has(vice, b)) || (has(vice, a) && has(main, b));
	const income = ["本人补牌"];
	const attack = ["出杀", "增伤", "强命"];
	const pressure = [...attack, "控牌", "伤害", "行动控制"];
	add("起始体力上限", (hp - 3) * 8);
	if (odd) add("余半个阴阳鱼", 2);
	if (perfect) add("珠联璧合", 7);
	add("可用技能", Math.min(4, new Set([...main.skills, ...vice.skills]).size) * 2);
	if (has(main, income) || has(vice, income)) add("有补牌手段", 2);
	if (pair(income, ["本人付牌", "拼点"])) add("补牌支撑用牌", 4);
	if (pair(["增加杀来源"], ["多杀"])) add("补杀与多杀", 6);
	if (pair(["出杀"], ["增伤", "强命", "调整射程"])) add("出杀配合", 4);
	if (pair(["控牌", "行动控制"], attack)) add("限制后进攻", 3);
	if (pair(["本人回复"], ["体力代价", "受伤收益"])) add("回复支撑体力消耗", 4);
	if (pair(["失装备收益"], ["可动装备"])) add("装备周转", 5);
	if (pair(["改判"], ["自身判定"])) add("调整自身判定", 4);
	if (pair(["过牌锦囊"], ["转化锦囊"])) add("转化锦囊补牌", 3);
	if (pair(["防御", "回复", "队友支援"], pressure)) add("攻守互补", 2);
	if (pair(["本人付牌"], ["本人付牌"]) && !has(main, income) && !has(vice, income)) add("争用手牌", -3);
	if (hp <= 3 && pair(["体力代价"], ["体力代价"]) && !has(main, ["本人回复"]) && !has(vice, ["本人回复"])) add("体力消耗重叠", -3);
	const score = terms.reduce((total, term) => total + term.points, 0);
	return { main: main.name, vice: vice.name, hp, odd, terms, score };
}

/**
 * Compare the configurations admitted by the existing draft filter. Original
 * choice order wins ties. Never reorder the offered list or the return pool.
 */
export function comparePairs(names, lib, get, legal) {
	if (names.length < 2 || names.length > 10 || new Set(names).size !== names.length) return null;
	const hpRule = get.config("double_hp", "guozhan");
	if (!["pingjun", "zuidazhi", "zuixiaozhi", "zonghe", "hejiansan"].includes(hpRule)) return null;
	const profiles = names.map(name => {
		const c = lib.character[name];
		return c && [profile(name, c, true), profile(name, c, false)];
	});
	if (profiles.some(p => !p?.[0] || !p[1])) return null;
	const candidates = [];
	for (let i = 0; i < names.length - 1; i++) {
		for (let j = i + 1; j < names.length; j++) {
			const a = names[i],
				b = names[j];
			const normal = legal(a, b),
				reverse = legal(b, a);
			if (!normal && !reverse) continue;
			const preferred = !normal || (reverse && get.guozhanReverse(a, b));
			const perfect = !!lib.element.player.perfectPair.call({ name1: a, name2: b });
			for (const flip of preferred ? [true, false] : [false, true]) {
				if (!(flip ? reverse : normal)) continue;
				const left = flip ? j : i,
					right = flip ? i : j;
				const detail = evaluate(profiles[left][0], profiles[right][1], perfect, hpRule);
				candidates.push({ i, j, flip, ...detail });
			}
		}
	}
	if (!candidates.length) return null;
	const original = candidates[0];
	const best = candidates.reduce((a, b) => (a.score >= b.score ? a : b));
	return { original, best, count: candidates.length, hpRule };
}

/** Apply only on an offline normal AI seat. Missing definitions always preserve the original draft. */
export function trialPair(player, list, lib, get, legal) {
	const trial = get.config("gz_pair_draft", "guozhan") === true;
	const observe = ["analyze", "tactics"].includes(get.config("gz_decision_review", "guozhan"));
	if (!trial && !observe) return null;
	try {
		const start = clock();
		const proposal = comparePairs(list, lib, get, legal);
		if (!proposal) return null;
		const ms = Math.round((clock() - start) * 1000) / 1000;
		const { original, best } = proposal;
		const change = trial && ms <= 8 && best.score >= original.score + 2;
		if (observe) pending.set(player, { kind: "draft", ...proposal, ms, trial, changed: change });
		return change ? best : null;
	} catch {
		return null;
	}
}

/** Seat numbers are assigned only after everyone has chosen. */
export function draftRecords(players) {
	const records = [];
	for (const player of players) {
		const row = pending.get(player);
		if (!row) continue;
		pending.delete(player);
		const expected = row.changed ? row.best : row.original;
		records.push({ ...row, actor: player.getSeatNum(), matched: player.name1 === expected.main && player.name2 === expected.vice });
	}
	return records;
}
