import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import type { NextConfig } from "next";

if (existsSync("../../.env")) loadEnvFile("../../.env");
const config: NextConfig = {};
export default config;
