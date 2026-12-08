import { spawnSync } from "node:child_process";
import { argv, loadEnvFile } from "node:process";

const [file, command, ...args] = argv.slice(2);
if (!file || !command) throw new Error("Use: node scripts/with-env.mjs <env file> <command> [arguments]");

loadEnvFile(file);
const result = spawnSync(command, args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
