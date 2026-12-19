import fs from "node:fs";
import path from "node:path";

const ESLINT_CONFIG_FILES = ["eslint.config.mjs", "eslint.config.js", "eslint.config.cjs"];
const REPO_ROOT = process.cwd();

function findEslintConfigDir(filePath) {
  let dir = path.dirname(filePath);

  while (true) {
    if (ESLINT_CONFIG_FILES.some((name) => fs.existsSync(path.join(dir, name)))) {
      return dir;
    }

    if (dir === REPO_ROOT) {
      break;
    }

    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }

  return null;
}

function quote(value) {
  return JSON.stringify(value);
}

/** @type {import("lint-staged").Configuration} */
export default {
  "*.{ts,tsx,js,mjs}": (filenames) => {
    const filesByConfigDir = new Map();

    for (const file of filenames) {
      const configDir = findEslintConfigDir(file);
      if (!configDir) {
        continue;
      }

      const files = filesByConfigDir.get(configDir) ?? [];
      files.push(path.relative(configDir, file));
      filesByConfigDir.set(configDir, files);
    }

    const eslintCommands = Array.from(filesByConfigDir.entries()).map(([configDir, files]) => {
      const relConfigDir = path.relative(REPO_ROOT, configDir) || ".";
      const fileArgs = files.map(quote).join(" ");
      return `pnpm --dir ${quote(relConfigDir)} exec eslint --fix --no-warn-ignored ${fileArgs}`;
    });

    const prettierCommand = `prettier --write ${filenames.map(quote).join(" ")}`;

    return [...eslintCommands, prettierCommand];
  },
  "*.{json,md,css,yml,yaml}": ["prettier --write"],
};
