import { execSync } from "node:child_process";
import fs from "node:fs/promises";
import { join } from "node:path";

// A failed child build may leave the last successful bundle in apps/core/dist.
// Stop before staging anything in that case.
execSync("pnpm -F noname... build", { stdio: "inherit" });
execSync("pnpm -F ./packages/extension/** build", { stdio: "inherit" });

console.log("合并打包结果");
const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");
const output = join(root, "output");
await fs.mkdir(output, { recursive: true });
const stage = await fs.mkdtemp(join(output, "web-"));
const next = join(stage, "next");
await fs.mkdir(next);
await Promise.all([fs.cp("apps/core/dist", next, { recursive: true }), ...["audio", "image", "extension"].map(name => fs.cp(join("apps/core", name), join(next, name), { recursive: true })), ...["docs", ".nomedia", "LICENSE", "README.md"].map(name => fs.cp(name, join(next, name), { recursive: true }))]);
for (const file of ["index.html", "noname.js", "mode/guozhan.js", "card/guozhan.js", "game/config.json", "service-worker.js"]) {
	const stat = await fs.stat(join(next, file));
	if (!stat.isFile() || !stat.size) {
		throw new Error(`国战构建产物无效 ${file}`);
	}
}
// A Windows file lock must not turn an unsuccessful swap into a missing release.
const previous = join(stage, "previous");
const hadDist = (await fs.readdir(root)).includes("dist");
if (hadDist) {
	await fs.rename(dist, previous);
}
try {
	await fs.rename(next, dist);
} catch (error) {
	if (hadDist) {
		await fs.rename(previous, dist);
	}
	throw error;
}
if (hadDist) {
	console.log("上一版网页构建已保留在", previous);
} else {
	await fs.rmdir(stage);
}
