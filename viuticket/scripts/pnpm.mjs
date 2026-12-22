import { execFileSync, spawn } from "node:child_process";

// No Windows, pnpm.cmd não pode ser chamado diretamente por execFileSync.
// Reutilize a CLI que iniciou o script, sem interpretar argumentos no shell.
function command(args) {
  const cli = process.env.npm_execpath;
  return cli && /\.[cm]?js$/i.test(cli)
    ? [process.execPath, [cli, ...args]]
    : [cli || "pnpm", args];
}

export function pnpm(args, options = {}) {
  return execFileSync(...command(args), { stdio: "inherit", ...options });
}

export function spawnPnpm(args) {
  return spawn(...command(args), { stdio: "inherit" });
}
