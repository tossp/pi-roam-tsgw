import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

// 页面测试与服务端测试共用一个单元，防止两个会话同时启动整套测试。
const page = process.argv[2] === "page";
const args = [
	"--max-old-space-size=512",
	"--disable-warning=ExperimentalWarning",
	"--import",
	`@earendil-works/pi-roam/v1/testing/${page ? "page" : "register"}`,
	"--test",
	"--test-concurrency=1",
	`--test-timeout=${page ? 30000 : 120000}`,
	...(page ? ["--test-force-exit"] : []),
	...process.argv.slice(3),
	`test/**/*.test.${page ? "tsx" : "ts"}`,
];
const systemd = process.platform === "linux" && existsSync("/run/systemd/system");
const duration = page ? 45 : 180;
const unit = "pi-tsgw-roam-tests.service";
const command = systemd
	? [
			"systemd-run",
			"--user",
			"--wait",
			"--pipe",
			"--collect",
			`--unit=${unit}`,
			"--same-dir",
			"--setenv=PATH",
			"-p",
			"MemoryMax=1536M",
			"-p",
			"MemorySwapMax=0",
			"-p",
			"OOMPolicy=kill",
			"-p",
			"LimitCORE=0",
			"-p",
			"KillMode=control-group",
			"-p",
			"TimeoutStopSec=2",
			"-p",
			`RuntimeMaxSec=${duration}`,
			process.execPath,
		]
	: [process.execPath];
if (!systemd) console.warn("当前环境无 systemd，只有 Node 堆限制和超时保护，无法限制整个进程组的内存。");
const child = spawn(command[0]!, [...command.slice(1), ...args], {
	stdio: "inherit",
	detached: !systemd && process.platform !== "win32",
});
function stop() {
	if (!child.pid) return;
	if (systemd) child.kill("SIGTERM");
	else if (process.platform === "win32") child.kill("SIGKILL");
	else {
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			/* 测试进程组已退出。 */
		}
	}
}
const deadline = setTimeout(stop, (duration + 5) * 1000);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
child.on("error", () => {
	console.error("无法启动测试，请检查 Node 和 systemd 用户服务。");
	process.exitCode = 1;
});
child.on("close", (code) => {
	clearTimeout(deadline);
	process.exitCode = code ?? 1;
});
