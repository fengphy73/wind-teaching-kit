// 比對 components.json 記的 commit 和各設計器倉庫 main 的最新 commit。
// 有差就代表那張卡片的數字可能過時，要回去重讀原始碼。
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(await readFile(join(root, 'docs', 'data', 'components.json'), 'utf8'));

let stale = 0;
let failed = 0;
for (const d of data.designers) {
  const repo = new URL(d.links.github).pathname.replace(/^\/|\/$/g, '');
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/commits/main`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'wind-teaching-kit' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const head = await res.json();
    const date = head.commit?.committer?.date?.slice(0, 10) || '';
    if (head.sha === d.commit) {
      console.log(`✓ ${d.name} v${d.version}：和 main 相同`);
    } else {
      stale += 1;
      console.log(`✗ ${d.name} v${d.version}：main 已更新到 ${head.sha.slice(0, 7)}（${date}），卡片記的是 ${d.commit.slice(0, 7)}`);
      console.log(`  https://github.com/${repo}/compare/${d.commit}...${head.sha}`);
    }
  } catch (error) {
    failed += 1;
    console.log(`? ${d.name}：查不到 main（${error.message}）`);
  }
}
if (stale) console.log(`\n${stale} 個設計器有新版。請照 README「更新一個設計器」重讀數字。`);
process.exit(stale || failed ? 1 : 0);
