import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.2";
const UI_SIZES = [16, 20, 24];
const ILLUSTRATION_SIZES = [32, 48];
const LUCIDE_DEFAULT_SIZE = 24;
const BREAKPOINTS = ["", "sm", "md", "lg", "xl", "2xl"];
const TEXT = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 24],
  lg: [18, 28],
  xl: [20, 28],
  "2xl": [24, 32],
};
const LEADING = {
  none: 1,
  tight: 1.25,
  snug: 1.375,
  normal: 1.5,
  relaxed: 1.625,
  loose: 2,
};
const MT = { 0: 0, px: 1, 0.5: 2, 1: 4, 1.5: 6, 2: 8 };
const ALIGN_TOLERANCE = 1.5;
const ALLOWED_ICON_LIBRARIES = [/^lucide-react$/, /^react-icons\/si$/];
const OTHER_ICON_LIBRARY =
  /(^|\/)(react-icons|@heroicons|@fortawesome|phosphor-react|@phosphor-icons|@tabler\/icons|@radix-ui\/react-icons|react-feather|@mui\/icons)/;

function toPx(value) {
  if (value == null) return null;
  const arbitrary = value.match(/^\[(\d+(?:\.\d+)?)(px|rem)\]$/);
  if (arbitrary)
    return arbitrary[2] === "rem"
      ? Number(arbitrary[1]) * 16
      : Number(arbitrary[1]);
  if (/^\d+(\.5)?$/.test(value)) return Number(value) * 4;
  return null;
}

function tailwindStep(px) {
  return String(px / 4);
}

function nearest(px, set) {
  return set.reduce(
    (best, s) =>
      Math.abs(s - px) < Math.abs(best - px) ||
      (Math.abs(s - px) === Math.abs(best - px) && s > best)
        ? s
        : best,
    set[0],
  );
}

function targetSize(px, besideText) {
  if (besideText || px <= 24) return nearest(px, UI_SIZES);
  return nearest(px, ILLUSTRATION_SIZES);
}

function tokenAt(cls, kind, bp, valuePattern) {
  const prefix = bp ? `${bp}:` : "";
  const re = new RegExp(
    `(?:^|\\s)${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${kind}-(${valuePattern})(?=\\s|$)`,
  );
  const m = cls.match(re);
  return m ? m[1] : null;
}

function cascade(cls, kind, bp, valuePattern) {
  const upto = BREAKPOINTS.slice(0, BREAKPOINTS.indexOf(bp) + 1).reverse();
  for (const b of upto) {
    const v = tokenAt(cls, kind, b, valuePattern);
    if (v != null) return v;
  }
  return null;
}

const SIZE_VALUE = "\\d+(?:\\.5)?|\\[\\d+(?:\\.\\d+)?(?:px|rem)\\]";

function loadTypeScript(repoRoot) {
  const requireFromRepo = createRequire(path.join(repoRoot, "package.json"));
  return requireFromRepo("typescript");
}

function makeHelpers(ts) {
  function classText(el) {
    const opening = ts.isJsxElement(el) ? el.openingElement : el;
    if (!opening.attributes) return null;
    for (const a of opening.attributes.properties) {
      if (
        !ts.isJsxAttribute(a) ||
        a.name.getText() !== "className" ||
        !a.initializer
      )
        continue;
      return collectStrings(a.initializer).join(" ");
    }
    return null;
  }
  function collectStrings(node) {
    const out = [];
    (function visit(n) {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))
        out.push(n.text);
      else if (ts.isTemplateExpression(n)) {
        out.push(n.head.text);
        n.templateSpans.forEach((s) => {
          visit(s.expression);
          out.push(s.literal.text);
        });
      } else ts.forEachChild(n, visit);
    })(node);
    return out;
  }
  function attr(el, name) {
    const opening = ts.isJsxElement(el) ? el.openingElement : el;
    for (const a of opening.attributes.properties) {
      if (ts.isJsxAttribute(a) && a.name.getText() === name) return a;
    }
    return null;
  }
  function tagName(el) {
    const opening = ts.isJsxElement(el) ? el.openingElement : el;
    return opening.tagName.getText();
  }
  function kids(el) {
    if (!ts.isJsxElement(el)) return [];
    return el.children.filter(
      (c) =>
        ts.isJsxElement(c) ||
        ts.isJsxSelfClosingElement(c) ||
        (ts.isJsxText(c) && c.text.trim()) ||
        ts.isJsxExpression(c),
    );
  }
  return { classText, attr, tagName, kids, strings: collectStrings };
}

function sizesOf(h, el) {
  const cls = h.classText(el) || "";
  const out = {};
  let height = null;
  let width = null;
  for (const bp of BREAKPOINTS) {
    const size = tokenAt(cls, "size", bp, SIZE_VALUE);
    if (size != null) {
      height = size;
      width = size;
    }
    height = tokenAt(cls, "h", bp, SIZE_VALUE) ?? height;
    width = tokenAt(cls, "w", bp, SIZE_VALUE) ?? width;
    out[bp] = { h: toPx(height), w: toPx(width) };
  }
  const sizeProp = h.attr(el, "size");
  const propText = sizeProp?.initializer
    ? sizeProp.initializer.getText().replace(/[{}"']/g, "")
    : "";
  const propPx = /^\d+$/.test(propText) ? Number(propText) : null;
  if (propPx != null)
    for (const bp of BREAKPOINTS) {
      const s = out[bp];
      if (s.h == null && s.w == null) out[bp] = { h: propPx, w: propPx };
    }
  const unsetSide = propPx ?? LUCIDE_DEFAULT_SIZE;
  for (const bp of BREAKPOINTS) {
    const s = out[bp];
    if (s.h != null && s.w == null) s.w = unsetSide;
    else if (s.w != null && s.h == null) s.h = unsetSide;
  }
  return out;
}

function textOfClass(cls, bp) {
  if (!cls) return { text: null, lead: null };
  return {
    text: cascade(cls, "text", bp, "xs|sm|base|lg|xl|2xl"),
    lead: cascade(
      cls,
      "leading",
      bp,
      "none|tight|snug|normal|relaxed|loose|\\d+",
    ),
  };
}

function scanFile(file, source, ts) {
  const h = makeHelpers(ts);
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const findings = [];
  const lucide = new Set();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st)) continue;
    const from = st.moduleSpecifier.text;
    if (from === "lucide-react") {
      const named = st.importClause?.namedBindings;
      if (named && ts.isNamedImports(named))
        for (const e of named.elements) lucide.add(e.name.text);
    } else if (
      OTHER_ICON_LIBRARY.test(from) &&
      !ALLOWED_ICON_LIBRARIES.some((r) => r.test(from))
    ) {
      findings.push({
        rule: "source",
        line: sf.getLineAndCharacterOfPosition(st.getStart()).line + 1,
        detail: `icons imported from "${from}"; use lucide-react`,
      });
    }
  }
  (function attrs(node) {
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText();
      const strings = h.strings(node.initializer);
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      for (const str of strings) {
        const svgSel =
          /(?:^|\s)\[&(?:>|_)svg\]:(h|w|size)-(\d+(?:\.5)?|\[\d+(?:\.\d+)?(?:px|rem)\])(?=\s|$)/g;
        for (const m of str.matchAll(svgSel)) {
          const px = toPx(m[2]);
          if (px != null && !UI_SIZES.includes(px))
            findings.push({
              rule: "size",
              line,
              tag: `[&svg] in ${name}`,
              px,
              want: targetSize(px, true),
              start: node.getStart(),
              end: node.getEnd(),
              selector: true,
              detail: `svg sized ${px}px by a parent selector; use ${targetSize(px, true)}px`,
            });
        }
        if (
          /^icon\w*class(name)?$/i.test(name) ||
          /^\w*iconclass(name)?$/i.test(name)
        ) {
          const hv =
            cascade(str, "h", "", SIZE_VALUE) ??
            cascade(str, "size", "", SIZE_VALUE);
          const px = toPx(hv);
          if (
            px != null &&
            !UI_SIZES.includes(px) &&
            !ILLUSTRATION_SIZES.includes(px)
          )
            findings.push({
              rule: "size",
              line,
              tag: name,
              bp: "",
              px,
              want: targetSize(px, true),
              start: node.getStart(),
              end: node.getEnd(),
              detail: `icon sized ${px}px through ${name}; use ${targetSize(px, true)}px`,
            });
        }
      }
    }
    ts.forEachChild(node, attrs);
  })(sf);
  const isIcon = (tag) =>
    lucide.has(tag) ||
    /^Icon$|Icon$/.test(tag.split(".").pop()) ||
    /\.icon$/i.test(tag);
  const icons = [];

  function visit(node, ancestors) {
    if (ts.isJsxSelfClosingElement(node) && isIcon(h.tagName(node))) {
      icons.push({ node, parent: ancestors[0], ancestors });
    }
    if (ts.isJsxElement(node)) ancestors = [node, ...ancestors];
    ts.forEachChild(node, (c) => visit(c, ancestors));
  }
  visit(sf, []);

  for (const { node, parent, ancestors } of icons) {
    const tag = h.tagName(node);
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const sizes = sizesOf(h, node);
    if (sizes[""].h == null && !lucide.has(tag)) continue;
    const iconClass = h.classText(node) || "";
    if (
      /^(Circle|CircleDot|Dot)$/.test(tag) &&
      sizes[""].h != null &&
      sizes[""].h < 16
    )
      continue;
    const siblings = parent
      ? h
          .kids(parent)
          .filter(
            (c) =>
              !(
                c.getStart() <= node.getStart() && c.getEnd() >= node.getEnd()
              ) &&
              !(
                ts.isJsxExpression(c) &&
                /^\s*\{?\s*[\w.!&|?:\s()]*\s*\}?\s*$/.test(c.getText()) ===
                  false &&
                !/["'`]|<[a-z]/.test(c.getText()) &&
                /<[A-Z]/.test(c.getText())
              ),
          )
      : [];
    const parentCls = parent ? h.classText(parent) || "" : "";
    const parentTag = parent ? h.tagName(parent) : "";
    const stacked =
      /(^|\s)(mx-auto|block)(\s|$)/.test(iconClass) ||
      /(^|\s)flex-col(\s|$)/.test(parentCls);
    const inLine =
      /(^|\s)(inline-)?flex(\s|$)/.test(parentCls) ||
      /^(span|p|a|button|label|li|h[1-6]|Button|Badge|Label|Link|TabsTrigger|SelectItem|DropdownMenuItem|AlertTitle)$/.test(
        parentTag,
      );
    const besideText = siblings.length > 0 && inLine && !stacked;
    for (const bp of BREAKPOINTS) {
      const s = sizes[bp];
      if (
        bp &&
        JSON.stringify(s) ===
          JSON.stringify(sizes[BREAKPOINTS[BREAKPOINTS.indexOf(bp) - 1]])
      )
        continue;
      if (bp && iconClass.indexOf(`${bp}:`) === -1) continue;
      if (s.h == null) continue;
      if (s.w != null && s.w !== s.h)
        findings.push({
          rule: "square",
          line,
          tag,
          bp,
          detail: `${s.w}x${s.h}px; an icon is square`,
        });
      const allowed = besideText
        ? UI_SIZES
        : [...UI_SIZES, ...ILLUSTRATION_SIZES];
      if (!allowed.includes(s.h))
        findings.push({
          rule: "size",
          line,
          tag,
          bp,
          px: s.h,
          want: targetSize(s.h, besideText),
          besideText,
          start: node.getStart(),
          end: node.getEnd(),
          detail: `${s.h}px${besideText ? " beside text" : ""}; use ${targetSize(s.h, besideText)}px`,
        });
    }
    const reported = new Set(
      findings
        .filter((f) => f.rule === "size" && f.start === node.getStart())
        .map((f) => f.px),
    );
    const anySize = new RegExp(
      `(?:^|\\s)(?:([a-z0-9]+):)?(?:h|w|size)-(${SIZE_VALUE})(?=\\s|$)`,
      "g",
    );
    for (const m of iconClass.matchAll(anySize)) {
      const px = toPx(m[2]);
      const allowed = besideText
        ? UI_SIZES
        : [...UI_SIZES, ...ILLUSTRATION_SIZES];
      if (px == null || allowed.includes(px) || reported.has(px)) continue;
      reported.add(px);
      findings.push({
        rule: "size",
        line,
        tag,
        bp: m[1] && BREAKPOINTS.includes(m[1]) ? m[1] : "",
        px,
        want: targetSize(px, besideText),
        besideText,
        start: node.getStart(),
        end: node.getEnd(),
        detail: `${px}px in one of its class branches${besideText ? ", beside text" : ""}; use ${targetSize(px, besideText)}px`,
      });
    }
    if (
      besideText &&
      /(^|\s)(inline-)?flex(\s|$)/.test(parentCls) &&
      !/(^|\s)(flex-)?shrink-0(\s|$)/.test(iconClass) &&
      !/^(Button|DropdownMenuItem|SelectItem|TabsTrigger|CommandItem|ContextMenuItem|MenubarItem)$/.test(
        parentTag,
      )
    )
      findings.push({
        rule: "shrink",
        line,
        tag,
        start: node.getStart(),
        end: node.getEnd(),
        detail:
          "in a flex row with text, without shrink-0; long text squeezes it narrower than it is tall",
      });
    if (!parent) continue;
    const rowCls = h.classText(parent) || "";
    if (
      !/(^|\s)flex(\s|$)/.test(rowCls) ||
      !/(^|\s)items-start(\s|$)/.test(rowCls) ||
      /(^|\s)flex-col(\s|$)/.test(rowCls)
    )
      continue;
    const children = h.kids(parent);
    const sib = children[children.indexOf(node) + 1];
    if (!sib || ts.isJsxText(sib) || ts.isJsxExpression(sib)) continue;
    const iconCls = iconClass;
    let lastAlignKey = null;
    for (const bp of BREAKPOINTS) {
      const px = sizes[bp].h;
      if (px == null) continue;
      let text = null,
        lead = null;
      let cur = sib;
      for (
        let d = 0;
        d < 4 && cur && !ts.isJsxText(cur) && !ts.isJsxExpression(cur);
        d++
      ) {
        const r = textOfClass(h.classText(cur), bp);
        if (r.text) {
          text = r.text;
          lead = r.lead;
        } else if (r.lead) lead = r.lead;
        cur = h.kids(cur)[0];
      }
      for (const a of ancestors) {
        if (text && lead) break;
        const r = textOfClass(h.classText(a), bp);
        if (!text && r.text) {
          text = r.text;
          lead = lead || r.lead;
        } else if (text && !lead && r.lead && !r.text) lead = r.lead;
        if (text && r.text) break;
      }
      if (!text) continue;
      const [fs, base] = TEXT[text];
      const lh = lead
        ? LEADING[lead]
          ? fs * LEADING[lead]
          : Number(lead) * 4
        : base;
      const mtKey = cascade(
        iconCls,
        "mt",
        bp,
        "0\\.5|1\\.5|0|1|2|px|\\[\\d+(?:\\.\\d+)?(?:px|rem)\\]",
      );
      const mt = mtKey ? (MT[mtKey] ?? toPx(mtKey) ?? 0) : 0;
      const want = (lh - px) / 2;
      const key = `${px}|${lh}|${mt}`;
      if (key === lastAlignKey) continue;
      lastAlignKey = key;
      if (Math.abs(mt - want) >= ALIGN_TOLERANCE)
        findings.push({
          rule: "align",
          line,
          tag,
          bp,
          px,
          lineHeight: lh,
          mt,
          want,
          start: node.getStart(),
          end: node.getEnd(),
          detail: `${px}px icon beside a ${lh}px line sits ${Math.abs(mt - want)}px ${mt > want ? "low" : "high"}; top margin should be ${want}px`,
        });
    }
  }
  return findings;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (
        ["node_modules", "__tests__", "dist", "build", ".git"].includes(e.name)
      )
        continue;
      walk(p, out);
    } else if (/\.tsx$/.test(p) && !/\.(test|spec|stories)\.tsx$/.test(p))
      out.push(p);
  }
  return out;
}

function checkIcons(repoRoot, sourceDirs) {
  const ts = loadTypeScript(repoRoot);
  const all = [];
  for (const d of sourceDirs) {
    for (const file of walk(path.join(repoRoot, d))) {
      for (const f of scanFile(file, fs.readFileSync(file, "utf8"), ts))
        all.push({ file: path.relative(repoRoot, file), ...f });
    }
  }
  return all;
}

function format(f) {
  return `${f.file}:${f.line} ${f.rule}${f.tag ? ` <${f.tag}>` : ""}${f.bp ? ` at ${f.bp}:` : ""} ${f.detail}`;
}

export {
  VERSION,
  checkIcons,
  scanFile,
  loadTypeScript,
  format,
  targetSize,
  tailwindStep,
  UI_SIZES,
  ILLUSTRATION_SIZES,
  BREAKPOINTS,
};

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [repoRoot, ...dirs] = process.argv.slice(2);
  const findings = checkIcons(path.resolve(repoRoot), dirs);
  const byRule = {};
  for (const f of findings) byRule[f.rule] = (byRule[f.rule] || 0) + 1;
  if (process.env.JSON) console.log(JSON.stringify(findings));
  else for (const f of findings) console.log(format(f));
  console.error(JSON.stringify(byRule));
  process.exit(findings.length ? 1 : 0);
}
