const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const icons = require("@fortawesome/free-solid-svg-icons");

const root = path.resolve(__dirname, "..");
const htmlPath = path.join(root, "index.html");
const styleBlock = /  <!-- generated styles:start -->[\s\S]*?  <!-- generated styles:end -->/;
const html = fs.readFileSync(htmlPath, "utf8");
if (!styleBlock.test(html)) throw new Error("Generated style markers are missing.");

const source = html.replace(styleBlock, "");
const tailwind = execFileSync(process.execPath, [
  require.resolve("tailwindcss/lib/cli.js"),
  "--config", "tailwind.config.cjs",
  "--input", "styles/tailwind.css",
  "--minify"
], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

const definitions = new Map();
for (const definition of Object.values(icons)) {
  if (!definition?.icon) continue;
  const [, , aliases] = definition.icon;
  for (const name of [definition.iconName, ...aliases]) {
    if (typeof name === "string") definitions.set(name, definition);
  }
}
definitions.set("file-spreadsheet", icons.faFileExcel);

const names = new Set(Array.from(source.matchAll(/\bfa-([a-z][a-z-]*)\b/g), match => match[1]));
names.delete("solid");
names.delete("regular");
const iconCss = [...names].sort().map(name => {
  const definition = definitions.get(name);
  if (!definition) throw new Error("Unknown icon: " + name);
  const [width, height, , , shape] = definition.icon;
  const paths = [shape].flat().map(d => '<path d="' + d + '"/>').join("");
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    width + " " + height + '">' + paths + "</svg>";
  return '.fa-' + name + '{--icon:url("data:image/svg+xml,' + encodeURIComponent(svg) + '")}';
}).join("\n");

const block = [
  "  <!-- generated styles:start -->",
  "  <style>",
  tailwind.trim(),
  "/* Font Awesome Free 6.4.2 icons by Fonticons, Inc. — CC BY 4.0 (https://fontawesome.com/license/free) */",
  ":where(.fa-solid,.fa-regular){display:inline-block;width:1em;height:1em;flex-shrink:0;vertical-align:-.125em;background-color:currentColor;mask:var(--icon) center/contain no-repeat;-webkit-mask:var(--icon) center/contain no-repeat}",
  iconCss,
  "  </style>",
  "  <!-- generated styles:end -->"
].join("\n");
fs.writeFileSync(htmlPath, html.replace(styleBlock, () => block));
