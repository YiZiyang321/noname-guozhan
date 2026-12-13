import { get, _status } from "noname";

/**
 * 势力人数包含已阵亡的成员。已有成员留在原势力时传 0，预判多个暗将时传累计人数。
 * @param {string} group
 * @param {number} [additional]
 */
export function canJoinGroup(group, additional = 1) {
	if (_status.yeidentity?.includes(group)) {
		return false;
	}
	const half = get.population() / 2;
	const limit = _status.separatism ? Math.max(half - 1, 1) : half;
	return get.totalPopulation(group) + additional <= limit;
}
