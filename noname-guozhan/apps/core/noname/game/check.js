import { _status, get, lib, game, ui } from "noname";

/**
 * 同一次询问中，目标合法性可受已选按钮、牌及其顺序影响。
 * 保留类型边界与完整 ID。临时对象缺少稳定 ID 时重新过滤。
 * @param {string} type 当前正在筛选的对象类型
 * @returns {string | null} 当前事件内的缓存键，无稳定键时返回 null
 */
function selectionKey(type) {
	if (type === "button") {
		return "[]";
	}
	const buttons = ui.selected.buttons.map(button => button.buttonid);
	const cards = type === "target" ? ui.selected.cards.map(card => card.cardid) : [];
	const valid = id => (typeof id === "string" && id.length > 0) || Number.isSafeInteger(id);
	if (!buttons.every(valid) || !cards.every(valid)) {
		return null;
	}
	return JSON.stringify([buttons, cards]);
}

export class Check {
	processSelection({ type, items, event, useCache, isSelectable }) {
		let ok = true,
			auto;
		let selectableItems = false;
		const uppercaseType = type => type[0].toUpperCase() + type.slice(1);
		const uiSelected = ui.selected[`${type}s`];
		const range = get.select(event[`select${uppercaseType(type)}`]);

		if (event.forceAuto && uiSelected.length === range[1]) {
			auto = true;
		} else if (range[0] !== range[1] || range[0] > 1) {
			auto = false;
		}

		let cache;
		let firstCheck = false;

		const cacheId = useCache ? selectionKey(type) : null;
		if (cacheId !== null) {
			if (!event[`_${type}Choice`]) {
				event[`_${type}Choice`] = {};
			}
			if (!event[`_${type}Choice`][cacheId]) {
				event[`_${type}Choice`][cacheId] = [];
				firstCheck = true;
			}
			cache = event[`_${type}Choice`][cacheId];
		}

		items.forEach(item => {
			let selectable;
			if (!lib.filter.cardAiIncluded(item)) {
				selectable = false;
			} else if (!cache) {
				selectable = isSelectable(item, event);
			} else {
				if (!firstCheck) {
					selectable = cache.includes(item);
				} else {
					selectable = isSelectable(item, event);
					if (selectable) {
						cache.push(item);
					}
				}
			}

			if (range[1] <= -1) {
				if (selectable) {
					item.classList.add("selected");
					uiSelected.add(item);
				} else {
					item.classList.remove("selected");
					uiSelected.remove(item);
				}
				if (item.updateTransform) {
					item.updateTransform(selectable);
				}
			} else {
				if (selectable && uiSelected.length < range[1]) {
					item.classList.add("selectable");
				} else {
					item.classList.remove("selectable");
				}
			}

			if (item.classList.contains("selectable")) {
				selectableItems = true;
			} else if (item.classList.contains("selected")) {
				item.classList.add("selectable");
			}

			game.callHook(`check${uppercaseType(type)}`, [item, event]);
		});

		if (event[`${type}Required`] && uiSelected.length === 0) {
			ok = false;
		} else if (uiSelected.length < range[0] && (!event.forced || selectableItems || event.complexSelect)) {
			ok = false;
		}

		if (typeof event.custom?.add?.[type] == "function") {
			event.custom.add[type]();
		}

		return { ok, auto };
	}
	button(event, useCache) {
		const player = event.player;
		const buttons = event.dialog.buttons;
		const isSelectable = (button, event) => {
			if (!lib.filter.buttonIncluded(button)) {
				return false;
			}
			if (button.classList.contains("unselectable")) {
				return false;
			}
			return event.filterButton(button, player);
		};
		return game.Check.processSelection({ type: "button", items: buttons, event, useCache, isSelectable });
	}
	card(event, useCache) {
		const player = event.player;
		const cards = player.getCards(event.position);
		const isSelectable = (card, event) => {
			if (card.classList.contains("uncheck")) {
				return false;
			}
			if (player.isOut()) {
				return false;
			}
			if (!lib.filter.cardRespondable(card, player)) {
				return false;
			}
			return event.filterCard(card, player);
		};
		return game.Check.processSelection({ type: "card", items: cards, event, useCache, isSelectable });
	}
	target(event, useCache) {
		const player = event.player;
		const card = get.card();
		const targets = game.players.slice();
		if (event.deadTarget || (card && get.info(card)?.deadTarget)) {
			targets.addArray(game.dead);
		}
		const isSelectable = (target, event) => {
			if (game.chess && !(event.chessForceAll || (card && get.info(card)?.chessForceAll)) && player && get.distance(player, target, "pure") > 7) {
				return false;
			}
			if (target.isOut() && !event.includeOut && !(event.skill && get.info(event.skill)?.includeOut) && !(card && get.info(card)?.includeOut)) {
				return false;
			}
			return event.filterTarget(card, player, target);
		};
		return game.Check.processSelection({ type: "target", items: targets, event, useCache, isSelectable });
	}
	skill(event) {
		if (ui.skills) {
			ui.skills.close();
		}
		if (ui.skills2) {
			ui.skills2.close();
		}
		if (ui.skills3) {
			ui.skills3.close();
		}
		if (event.skill || !get.noSelected() || _status.noconfirm) {
			return;
		}

		const player = event.player;
		if (!event._skillChoice) {
			event._skillChoice = game.expandSkills(player.getSkills("invisible").concat(lib.skill.global)).filter(skill => lib.filter.filterEnable(event, player, skill));
		}

		const skills = event._skillChoice.filter(i => event.isMine() || !event._aiexclude.includes(i));
		const globallist = game.expandSkills(lib.skill.global.slice());
		const ownedlist = game.expandSkills(player.getSkills("invisible", false));

		const ownedSkills = [],
			globalSkills = [],
			equipSkills = [];
		skills.forEach(skill => {
			if (globallist.includes(skill)) {
				globalSkills.push(skill);
			} else if (!ownedlist.includes(skill)) {
				equipSkills.push(skill);
			} else {
				ownedSkills.push(skill);
			}
		});

		if (ownedSkills.length) {
			ui.create.skills(ownedSkills);
		}
		if (globalSkills.length) {
			ui.create.skills2(globalSkills);
		}
		if (equipSkills.length) {
			ui.create.skills3(equipSkills);
		}
	}
	confirm(event, confirm) {
		ui.arena.classList.add("selecting");
		if (event.filterTarget && (!event.filterCard || !event.position || (typeof event.position == "string" && !event.position.includes("e")))) {
			ui.arena.classList.add("tempnoe");
		}
		game.countChoose();
		if (!_status.noconfirm && !_status.event.noconfirm && (_status.mouseleft || !_status.mousedown)) {
			ui.create.confirm(confirm);
		}
	}
}
