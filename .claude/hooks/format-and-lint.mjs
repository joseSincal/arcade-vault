// Hook PostToolUse (Write|Edit): formatea con Prettier y corrige con ESLint.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);

let filePath;
try {
  filePath = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.tool_input
    ?.file_path;
} catch {
  process.exit(0);
}
if (!filePath) process.exit(0);

const projectDir = path.resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
const absFile = path.resolve(filePath);
const rel = path.relative(projectDir, absFile);

// Fuera del proyecto o en directorios ignorados: no hacer nada.
if (rel.startsWith("..") || path.isAbsolute(rel)) process.exit(0);
if (/(^|[\\/])(node_modules|\.next|\.git)([\\/]|$)/.test(rel)) process.exit(0);
if (!existsSync(absFile)) process.exit(0);

const run = (args) =>
  spawnSync("pnpm", ["exec", ...args], {
    cwd: projectDir,
    shell: true,
    encoding: "utf8",
  });

const quoted = `"${absFile}"`;

const isCode = /\.(js|jsx|ts|tsx|mjs|cjs|css)$/.test(absFile);

// Elimina todas las líneas en blanco (solo en archivos de código).
const stripBlankLines = () => {
  const original = readFileSync(absFile, "utf8");
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  const stripped =
    original
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .join(eol) + eol;
  if (stripped !== original) writeFileSync(absFile, stripped);
};

if (isCode) stripBlankLines();

const prettier = run(["prettier", "--write", "--ignore-unknown", quoted]);
if (prettier.status !== 0) {
  process.stderr.write(
    `Prettier falló en ${rel}:\n${prettier.stdout}${prettier.stderr}`,
  );
  process.exit(2);
}

if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(absFile)) {
  const eslint = run(["eslint", "--fix", quoted]);
  if (eslint.status !== 0) {
    process.stderr.write(
      `ESLint encontró errores en ${rel}:\n${eslint.stdout}${eslint.stderr}`,
    );
    process.exit(2);
  }
}

// ESLint --fix o Prettier no deben reintroducir líneas en blanco.
if (isCode) stripBlankLines();

process.exit(0);
