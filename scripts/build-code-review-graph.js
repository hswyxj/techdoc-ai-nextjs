const fs = require("node:fs/promises");
const path = require("node:path");
const ts = require("typescript");

const ROOT = process.cwd();
const OUTPUT_DIR = path.join(ROOT, ".code-review-graph");
const OUTPUT_GRAPH = path.join(OUTPUT_DIR, "graph.json");
const OUTPUT_STATS = path.join(OUTPUT_DIR, "graph-stats.json");

const SOURCE_EXTS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
]);

const IGNORE_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  ".trae",
  ".figma",
  ".claude",
  ".cursor",
  ".code-review-graph",
  "coverage",
  "out",
  "build",
]);

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function rel(p) {
  return toPosix(path.relative(ROOT, p));
}

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function walk(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const ent of entries) {
    if (ent.isDirectory()) {
      if (IGNORE_DIRS.has(ent.name)) continue;
      files.push(...(await walk(path.join(dir, ent.name))));
      continue;
    }
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (!SOURCE_EXTS.has(ext)) continue;
    files.push(path.join(dir, ent.name));
  }
  return files;
}

function scriptKindForExt(ext) {
  if (ext === ".tsx") return ts.ScriptKind.TSX;
  if (ext === ".jsx") return ts.ScriptKind.JSX;
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") return ts.ScriptKind.JS;
  if (ext === ".ts" || ext === ".mts" || ext === ".cts") return ts.ScriptKind.TS;
  return ts.ScriptKind.Unknown;
}

function extractModuleSpecifiers(sourceFile) {
  const specs = new Set();

  function visit(node) {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier)) specs.add(node.moduleSpecifier.text);
    }

    if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier)) specs.add(node.moduleSpecifier.text);
    }

    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require" &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.add(node.arguments[0].text);
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.add(node.arguments[0].text);
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return [...specs];
}

async function resolveImport(fromFileAbs, spec) {
  const fromDir = path.dirname(fromFileAbs);

  const isRelative = spec.startsWith(".") || spec.startsWith("..");
  const isAlias = spec.startsWith("@/");

  let base;
  if (isRelative) base = path.resolve(fromDir, spec);
  else if (isAlias) base = path.resolve(ROOT, spec.slice(2));
  else return null;

  const candidates = [];
  if (path.extname(base)) candidates.push(base);
  else {
    for (const ext of SOURCE_EXTS) candidates.push(`${base}${ext}`);
    for (const ext of SOURCE_EXTS) candidates.push(path.join(base, `index${ext}`));
  }

  for (const c of candidates) {
    if (await pathExists(c)) return c;
  }

  return null;
}

function extractExports(sourceFile) {
  const exported = [];

  function push(name, kind) {
    if (!name) return;
    exported.push({ name, kind });
  }

  function visit(node) {
    const isExported =
      (node.modifiers || []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ||
      (ts.isVariableStatement(node) &&
        (node.modifiers || []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword));

    if (isExported) {
      if (ts.isFunctionDeclaration(node)) push(node.name?.text, "function");
      if (ts.isClassDeclaration(node)) push(node.name?.text, "class");
      if (ts.isInterfaceDeclaration(node)) push(node.name.text, "interface");
      if (ts.isTypeAliasDeclaration(node)) push(node.name.text, "type");
      if (ts.isEnumDeclaration(node)) push(node.name.text, "enum");
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) push(decl.name.text, "const");
        }
      }
    }

    if (ts.isExportAssignment(node)) push("default", "default");

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return exported;
}

async function main() {
  const startedAt = new Date().toISOString();
  const files = await walk(ROOT);

  const nodes = [];
  const nodeIndexByPath = new Map();
  const exportsByFile = new Map();
  const edges = [];
  const edgeKey = new Set();

  for (const abs of files) {
    const content = await fs.readFile(abs, "utf8");
    const ext = path.extname(abs).toLowerCase();
    const sourceFile = ts.createSourceFile(
      abs,
      content,
      ts.ScriptTarget.Latest,
      true,
      scriptKindForExt(ext)
    );

    const id = rel(abs);
    const loc = content.split(/\r?\n/).length;
    const node = { id, type: "file", path: id, ext, loc };
    nodeIndexByPath.set(id, nodes.length);
    nodes.push(node);

    const exports = extractExports(sourceFile);
    if (exports.length) exportsByFile.set(id, exports);

    const specs = extractModuleSpecifiers(sourceFile);
    for (const spec of specs) {
      const resolved = await resolveImport(abs, spec);
      if (!resolved) continue;
      const toId = rel(resolved);
      const key = `${id}=>${toId}`;
      if (edgeKey.has(key)) continue;
      edgeKey.add(key);
      edges.push({ from: id, to: toId, type: "imports" });
    }
  }

  const graph = {
    version: 1,
    root: toPosix(ROOT),
    generatedAt: startedAt,
    nodes,
    edges,
    exports: Object.fromEntries(exportsByFile.entries()),
  };

  const stats = {
    generatedAt: startedAt,
    fileCount: nodes.length,
    edgeCount: edges.length,
    filesWithExports: exportsByFile.size,
    topFilesByOutDegree: (() => {
      const out = new Map();
      for (const e of edges) out.set(e.from, (out.get(e.from) || 0) + 1);
      return [...out.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([file, count]) => ({ file, count }));
    })(),
  };

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_GRAPH, JSON.stringify(graph, null, 2), "utf8");
  await fs.writeFile(OUTPUT_STATS, JSON.stringify(stats, null, 2), "utf8");

  process.stdout.write(
    JSON.stringify(
      {
        output: {
          graph: rel(OUTPUT_GRAPH),
          stats: rel(OUTPUT_STATS),
        },
        stats,
      },
      null,
      2
    ) + "\n"
  );
}

main().catch((err) => {
  process.stderr.write(String(err?.stack || err) + "\n");
  process.exit(1);
});

