// npm run release [patch|minor|major] — bump the version, commit and push to main.
// GitHub Actions then builds the installer and publishes the release; installed apps update themselves.
import { execSync } from 'node:child_process';
const kind = process.argv[2] || 'minor';
if (!['patch', 'minor', 'major'].includes(kind)) { console.error('usage: npm run release [patch|minor|major]'); process.exit(1); }
const sh = (c) => execSync(c, { stdio: 'inherit' });
if (execSync('git status --porcelain').toString().trim()) { console.error('Commit your changes first.'); process.exit(1); }
sh(`npm version ${kind} --no-git-tag-version`);
const v = JSON.parse((await import('node:fs')).readFileSync('package.json', 'utf8')).version;
sh('git add package.json package-lock.json');
sh(`git commit -m "Release v${v}"`);
sh('git push origin main');
console.log(`\nv${v} pushed. GitHub Actions is building it: https://github.com/youssefmantouran1996/Motoshop/actions`);
