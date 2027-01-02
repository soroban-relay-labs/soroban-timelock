import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DOCS_DIR = path.join(ROOT, "docs");
const OUT_DIR = path.join(ROOT, "site");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function collectMarkdownFiles(dir, base = "") {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = base ? path.posix.join(base, entry.name) : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(full, rel));
    } else if (entry.name.endsWith(".md")) {
      results.push(rel);
    }
  }
  return results;
}

function mdRelToHtmlRel(rel) {
  if (rel === "README.md") return "index.html";
  if (rel.endsWith("/README.md")) return rel.slice(0, -"/README.md".length) + "/index.html";
  return rel.replace(/\.md$/, ".html");
}

function rewriteHref(href) {
  if (/^(https?:|mailto:|#)/i.test(href)) return href;
  const [rawPath, hash] = href.split("#");
  if (!rawPath) return href;
  const normalized = rawPath.replace(/\.md$/, ".html").replace(/(^|\/)README\.html$/, "$1index.html");
  return hash ? `${normalized}#${hash}` : normalized;
}

function renderInline(text) {
  const tokens = [];
  const stash = (html) => {
    const key = `\u0000${tokens.length}\u0000`;
    tokens.push(html);
    return key;
  };

  let out = text.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const safeHref = escapeHtml(rewriteHref(href.trim()));
    return stash(`<a href="${safeHref}">${escapeHtml(label)}</a>`);
  });
  out = escapeHtml(out);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out.replace(/\u0000(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? "");
}

function extractTitle(md, fallback) {
  const match = md.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

function renderMarkdown(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let inCode = false;
  let codeLang = "";
  let codeLines = [];
  let inUl = false;
  let inOl = false;
  let inTable = false;

  const closeListsAndTable = () => {
    if (inUl) { html.push("</ul>"); inUl = false; }
    if (inOl) { html.push("</ol>"); inOl = false; }
    if (inTable) { html.push("</tbody></table></div>"); inTable = false; }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith("```")) {
      if (inCode) {
        html.push(`<pre><code class="lang-${escapeHtml(codeLang)}">${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        inCode = false;
        codeLang = "";
        codeLines = [];
      } else {
        closeListsAndTable();
        inCode = true;
        codeLang = line.slice(3).trim();
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      closeListsAndTable();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeListsAndTable();
      html.push("<hr />");
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      closeListsAndTable();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed.slice(1, -1).split("|").map((c) => c.trim());
      const next = (lines[i + 1] ?? "").trim();
      if (!inTable && /^\|[\s:-]+(\|[\s:-]+)*\|$/.test(next)) {
        closeListsAndTable();
        html.push('<div class="table-wrap"><table><thead><tr>' + cells.map((c) => `<th>${renderInline(c)}</th>`).join("") + "</tr></thead><tbody>");
        inTable = true;
        i += 1;
        continue;
      }
      if (inTable) {
        html.push("<tr>" + cells.map((c) => `<td>${renderInline(c)}</td>`).join("") + "</tr>");
        continue;
      }
    }
    if (trimmed.startsWith("> ")) {
      closeListsAndTable();
      html.push(`<blockquote>${renderInline(trimmed.slice(2))}</blockquote>`);
      continue;
    }
    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) { html.push("</ol>"); inOl = false; }
      if (inTable) { html.push("</tbody></table></div>"); inTable = false; }
      if (!inUl) { html.push("<ul>"); inUl = true; }
      html.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) { html.push("</ul>"); inUl = false; }
      if (inTable) { html.push("</tbody></table></div>"); inTable = false; }
      if (!inOl) { html.push("<ol>"); inOl = true; }
      html.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }
    closeListsAndTable();
    html.push(`<p>${renderInline(trimmed)}</p>`);
  }
  closeListsAndTable();
  if (inCode) {
    html.push(`<pre><code class="lang-${escapeHtml(codeLang)}">${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  return html.join("\n");
}

function buildNav(pages, currentHtmlRel) {
  const currentDir = path.posix.dirname(currentHtmlRel);
  const items = pages.map((page) => {
    let relHref = path.posix.relative(currentDir === "." ? "" : currentDir, page.htmlRel);
    if (!relHref) relHref = page.htmlRel;
    const active = page.htmlRel === currentHtmlRel ? ' class="active"' : "";
    return `<li><a${active} href="${escapeHtml(relHref)}">${escapeHtml(page.title)}</a></li>`;
  });
  return `<ul>${items.join("\n")}</ul>`;
}

function renderPage({ title, bodyHtml, navHtml }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)} — soroban-timelock docs</title>
<style>
  :root {
    --bg: #ffffff;
    --sidebar: #f6f8fa;
    --fg: #1f2328;
    --muted: #656d76;
    --border: #d0d7de;
    --accent: #0969da;
    --code-bg: #eff1f3;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0d1117;
      --sidebar: #161b22;
      --fg: #e6edf3;
      --muted: #8b949e;
      --border: #30363d;
      --accent: #58a6ff;
      --code-bg: #21262d;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; background: var(--bg); color: var(--fg); line-height: 1.6; }
  .layout { display: grid; grid-template-columns: 260px 1fr; min-height: 100vh; }
  nav { background: var(--sidebar); border-right: 1px solid var(--border); padding: 20px 16px; }
  nav h2 { margin: 0 0 12px; font-size: 1rem; }
  nav ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
  nav a { display: block; padding: 6px 8px; border-radius: 6px; color: var(--fg); text-decoration: none; font-size: 0.9rem; }
  nav a:hover, nav a.active { background: var(--code-bg); color: var(--accent); font-weight: 600; }
  main { padding: 32px 40px; max-width: 920px; width: 100%; }
  a { color: var(--accent); }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.88em; }
  code { background: var(--code-bg); padding: 1px 5px; border-radius: 4px; }
  pre { background: var(--code-bg); padding: 14px; border-radius: 8px; overflow-x: auto; }
  pre code { background: transparent; padding: 0; }
  .table-wrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; }
  th, td { border: 1px solid var(--border); padding: 8px 10px; text-align: left; }
  blockquote { margin: 12px 0; padding: 4px 12px; border-left: 3px solid var(--border); color: var(--muted); }
  @media (max-width: 780px) { .layout { grid-template-columns: 1fr; } nav { border-right: none; border-bottom: 1px solid var(--border); } main { padding: 20px; } }
</style>
</head>
<body>
<div class="layout">
  <nav>
    <h2>soroban-timelock</h2>
    ${navHtml}
  </nav>
  <main>
    ${bodyHtml}
  </main>
</div>
</body>
</html>
`;
}

const files = collectMarkdownFiles(DOCS_DIR);
if (files.length === 0) {
  console.error("No Markdown files found under docs/");
  process.exit(1);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const pages = files.map((rel) => {
  const md = fs.readFileSync(path.join(DOCS_DIR, rel), "utf-8");
  return {
    rel,
    htmlRel: mdRelToHtmlRel(rel),
    title: extractTitle(md, rel.replace(/\.md$/, "")),
    md,
  };
});

// Put index first, then top-level docs, then module pages
pages.sort((a, b) => {
  if (a.htmlRel === "index.html") return -1;
  if (b.htmlRel === "index.html") return 1;
  const aDepth = a.htmlRel.split("/").length;
  const bDepth = b.htmlRel.split("/").length;
  if (aDepth !== bDepth) return aDepth - bDepth;
  return a.htmlRel.localeCompare(b.htmlRel);
});

for (const page of pages) {
  const outPath = path.join(OUT_DIR, page.htmlRel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const navHtml = buildNav(pages, page.htmlRel);
  const bodyHtml = renderMarkdown(page.md);
  fs.writeFileSync(outPath, renderPage({ title: page.title, bodyHtml, navHtml }), "utf-8");
}

// Verify every module page exists in output
const moduleDocs = pages.filter((p) => p.rel.startsWith("modules/"));
for (const mod of moduleDocs) {
  const target = path.join(OUT_DIR, mod.htmlRel);
  if (!fs.existsSync(target)) {
    console.error(`Missing built module page: ${mod.htmlRel}`);
    process.exit(1);
  }
}

console.log(`Built static docs site: ${pages.length} pages (${moduleDocs.length} module pages) -> site/`);
