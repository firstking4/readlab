// texts/manifest.json + texts/*.txt → js/library.js
// 사용법: node tools/build-library.mjs
// 빌드 도구 없이 index.html을 바로 열어도(file://) 예제가 보이도록 텍스트를 JS 파일에 넣어 둡니다.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "texts/manifest.json"), "utf8"));
const items = manifest.map(({ file, ...meta }) => ({
  ...meta,
  text: readFileSync(join(root, "texts", file), "utf8").replace(/\r\n?/g, "\n").trim(),
}));
const out =
  "// 자동 생성 파일입니다. 직접 고치지 말고 texts/ 를 수정한 뒤\n" +
  "// `node tools/build-library.mjs` 를 실행하세요.\n" +
  "window.ReadLab = window.ReadLab || {};\n" +
  "window.ReadLab.library = " + JSON.stringify(items, null, 1) + ";\n";
writeFileSync(join(root, "js/library.js"), out);
console.log(`js/library.js: ${items.length}개 텍스트`);
