/**
 * Which texts each `<ClientMessages>` has to hand to the browser, read from the source of the build customers get. A page is
 * walked the way it renders: layouts, server components, JSX, with the build switches folded to their real values, so the
 * demo's half is left out. Each client component belongs to the nearest provider above it, because a provider inside another
 * one replaces its texts. From a client component the walk follows every declaration it uses, lazy imports included, and
 * collects `useTranslations('…')`.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

export const SRC = resolve(__dirname, '../../src');
const APP = join(SRC, 'app', '[locale]');
export const short = (file: string) => file.slice(SRC.length + 1).replaceAll('\\', '/');

/** The switches as the build customers get has them (`lib/data-mode.ts`, `lib/auth/mode.ts`). */
const SWITCHES: Readonly<Record<string, string>> = {
  NEXT_PUBLIC_DATA_MODE: 'api',
  NEXT_PUBLIC_AUTH_MODE: 'firebase',
  NEXT_PUBLIC_FIREBASE_VAPID_KEY: 'set',
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: 'set',
};

interface Import {
  file: string | null;
  /** The exported name, `default`, or `*` for the whole module. */
  name: string;
}
interface Mod {
  file: string;
  ast: ts.SourceFile;
  client: boolean;
  imports: Map<string, Import>;
  /** Declarations at the top of the file, by name. */
  top: Map<string, ts.Node>;
  /** What the file exports: a name of its own, or one passed on from another file. */
  exports: Map<string, string | Import>;
  passAll: string[];
  /** Somewhere in it `useTranslations()` is called without a group. */
  nameless: boolean;
}

/** Another text for a file, or a file that is only made up for a test, by its path under `src`. */
let edited: Readonly<Record<string, string>> = {};
const exists = (file: string) => short(file) in edited || (existsSync(file) && statSync(file).isFile());

function locate(from: string, spec: string): string | null {
  const base = spec.startsWith('@/')
    ? join(SRC, spec.slice(2))
    : spec.startsWith('.')
      ? resolve(dirname(from), spec)
      : null;
  if (base === null) return null;
  const found = ['', '.tsx', '.ts', '/index.tsx', '/index.ts'].map((end) => base + end).find(exists);
  return found && /\.tsx?$/.test(found) ? found : null;
}

const mods = new Map<string, Mod>();
function load(file: string): Mod {
  const known = mods.get(file);
  if (known) return known;
  const text = edited[short(file)] ?? readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const mod: Mod = {
    file,
    ast,
    client: /^['"]use client['"]/m.test(text),
    imports: new Map(),
    top: new Map(),
    exports: new Map(),
    passAll: [],
    nameless: false,
  };
  mods.set(file, mod);
  const exported = (s: ts.Statement) =>
    ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  const isDefault = (s: ts.Statement) =>
    ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
  for (const s of ast.statements) {
    if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier)) {
      const clause = s.importClause;
      if (!clause || clause.phaseModifier === ts.SyntaxKind.TypeKeyword) continue;
      const target = locate(file, s.moduleSpecifier.text);
      if (clause.name) mod.imports.set(clause.name.text, { file: target, name: 'default' });
      const named = clause.namedBindings;
      if (named && ts.isNamespaceImport(named)) mod.imports.set(named.name.text, { file: target, name: '*' });
      if (named && ts.isNamedImports(named))
        for (const e of named.elements)
          if (!e.isTypeOnly)
            mod.imports.set(e.name.text, { file: target, name: (e.propertyName ?? e.name).text });
    } else if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) {
      const name = s.name?.text ?? 'default';
      mod.top.set(name, s);
      if (exported(s)) mod.exports.set(isDefault(s) ? 'default' : name, name);
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        mod.top.set(d.name.text, d);
        if (exported(s)) mod.exports.set(d.name.text, d.name.text);
      }
    } else if (ts.isExportAssignment(s)) {
      mod.top.set('default', s.expression);
      mod.exports.set('default', 'default');
    } else if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
      const from = s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? s.moduleSpecifier.text : null;
      const target = from === null ? null : locate(file, from);
      if (!s.exportClause) {
        if (target) mod.passAll.push(target);
      } else if (ts.isNamedExports(s.exportClause))
        for (const e of s.exportClause.elements) {
          const inner = (e.propertyName ?? e.name).text;
          mod.exports.set(e.name.text, from === null ? inner : { file: target, name: inner });
        }
    }
  }
  const words = [...mod.imports].find(([, from]) => from.name === 'useTranslations')?.[0];
  mod.nameless = words !== undefined && new RegExp(`\\b${words}\\(\\s*\\)`).test(text);
  return mod;
}

/** Where an exported name is declared, through any number of files that pass it on. */
function declared(file: string, name: string, depth = 0): { mod: Mod; name: string } | null {
  if (depth > 8) return null;
  const mod = load(file);
  const e = mod.exports.get(name);
  if (typeof e === 'string') {
    if (mod.top.has(e)) return { mod, name: e };
    const via = mod.imports.get(e);
    return via?.file ? declared(via.file, via.name, depth + 1) : null;
  }
  if (e) return e.file ? declared(e.file, e.name, depth + 1) : null;
  for (const f of mod.passAll) {
    const found = declared(f, name, depth + 1);
    if (found) return found;
  }
  return null;
}

/** The value of an expression made of the build switches, or undefined when it depends on something else. */
function fold(e: ts.Expression, mod: Mod, depth = 0): string | boolean | undefined {
  if (depth > 12) return undefined;
  const next = (x: ts.Expression) => fold(x, mod, depth + 1);
  if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e))
    return next(e.expression);
  if (ts.isStringLiteralLike(e)) return e.text;
  if (e.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (e.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isPropertyAccessExpression(e))
    return e.expression.getText() === 'process.env' ? SWITCHES[e.name.text] : undefined;
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) {
    const v = next(e.operand);
    return v === undefined ? undefined : !v;
  }
  if (ts.isConditionalExpression(e)) {
    const v = next(e.condition);
    return v === undefined ? undefined : next(v ? e.whenTrue : e.whenFalse);
  }
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    const a = next(e.left);
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      if (a !== undefined && !a) return a;
      const b = next(e.right);
      return b !== undefined && !b ? b : a === undefined ? undefined : b;
    }
    if (op === ts.SyntaxKind.BarBarToken) {
      if (a) return a;
      const b = next(e.right);
      if (b) return b;
      return a === undefined ? undefined : b;
    }
    const b = next(e.right);
    if (a === undefined || b === undefined) return undefined;
    if (op === ts.SyntaxKind.EqualsEqualsEqualsToken) return a === b;
    if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken) return a !== b;
    return undefined;
  }
  if (ts.isIdentifier(e)) {
    const own = mod.top.get(e.text);
    if (own && ts.isVariableDeclaration(own) && own.initializer) return next(own.initializer);
    const from = mod.imports.get(e.text);
    const there = from?.file ? declared(from.file, from.name) : null;
    const d = there?.mod.top.get(there.name);
    if (there && d && ts.isVariableDeclaration(d) && d.initializer)
      return fold(d.initializer, there.mod, depth + 1);
  }
  return undefined;
}

const leaves = (s: ts.Statement): boolean =>
  ts.isReturnStatement(s) ||
  ts.isThrowStatement(s) ||
  (ts.isExpressionStatement(s) &&
    /^(?:notFound|redirect|permanentRedirect)\(/.test(s.expression.getText())) ||
  (ts.isBlock(s) && s.statements.some(leaves));

/** Visits what can run in the build customers get: switches folded, types and the code after a sure return left out. */
function eachLive(node: ts.Node, mod: Mod, visit: (child: ts.Node) => void): void {
  const cond = (test: ts.Expression, yes: ts.Node, no: ts.Node | undefined) => {
    const v = fold(test, mod);
    if (v === undefined) visit(test);
    if (v === undefined || v) visit(yes);
    if (no && !v) visit(no);
  };
  if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
  if (ts.isConditionalExpression(node)) {
    cond(node.condition, node.whenTrue, node.whenFalse);
    return;
  }
  if (ts.isIfStatement(node)) {
    cond(node.expression, node.thenStatement, node.elseStatement);
    return;
  }
  if (ts.isBinaryExpression(node)) {
    const v = fold(node.left, mod);
    const and = node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
    const or = node.operatorToken.kind === ts.SyntaxKind.BarBarToken;
    if (v !== undefined && ((and && !v) || (or && v))) return;
  }
  if (ts.isBlock(node) || ts.isSourceFile(node)) {
    for (const s of node.statements) {
      visit(s);
      if (leaves(s) || (ts.isIfStatement(s) && leaves(s.thenStatement) && fold(s.expression, mod))) return;
    }
    return;
  }
  ts.forEachChild(node, (child) => {
    if (!ts.isTypeNode(child)) visit(child);
  });
}

/** The names a lazy `import('./x')` takes from its module: `.then((m) => m.X)`, `const { X } = await import(…)`, else default. */
function taken(call: ts.CallExpression): string[] {
  const up = call.parent;
  if (ts.isPropertyAccessExpression(up) && up.name.text === 'then' && ts.isCallExpression(up.parent)) {
    const [fn] = up.parent.arguments;
    if (fn && ts.isArrowFunction(fn)) {
      const [p] = fn.parameters;
      if (p && ts.isObjectBindingPattern(p.name))
        return p.name.elements.map((x) => (x.propertyName ?? x.name).getText());
      const m = p?.name.getText() ?? '';
      const found = [...fn.body.getText().matchAll(new RegExp(`\\b${m}\\.(\\w+)`, 'g'))].map(
        (x) => x[1] ?? '',
      );
      if (found.length > 0) return found;
    }
  }
  const holder = ts.isAwaitExpression(up) ? up.parent : up;
  if (ts.isVariableDeclaration(holder) && ts.isObjectBindingPattern(holder.name))
    return holder.name.elements.map((x) => (x.propertyName ?? x.name).getText());
  return ['default'];
}
/** Code that asks for a group, or for a file, whose name this walk cannot read. */
let unreadable = new Set<string>();
const cannotRead = (node: ts.Node, mod: Mod) => {
  unreadable.add(`${short(mod.file)}: ${node.getText().replace(/\s+/g, ' ').slice(0, 80)}`);
};

const lazyTarget = (node: ts.Node, mod: Mod) => {
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  const [spec] = node.arguments;
  if (!spec || !ts.isStringLiteralLike(spec)) {
    cannotRead(node, mod);
    return null;
  }
  const file = locate(mod.file, spec.text);
  return file ? { file, names: taken(node) } : null;
};

/** An identifier that names a value, not a property, a label of an attribute or a key. */
const isUse = (id: ts.Identifier) => {
  const p = id.parent;
  if (ts.isPropertyAccessExpression(p)) return p.expression === id;
  if (ts.isPropertyAssignment(p)) return p.initializer === id;
  if (ts.isJsxAttribute(p) || ts.isBindingElement(p) || ts.isParameter(p)) return false;
  return !(ts.isVariableDeclaration(p) && p.name === id);
};

/** Helpers that build the name of a text group from an argument or a prop: what stands before it. */
const NAMED_BY_ARGUMENT: Readonly<Record<string, string>> = {
  useErrorText: 'ustaad.',
  useSocialError: 'ustaad.',
};
const NAMED_BY_PROP: Readonly<Record<string, string>> = { StaffResignInCard: 'ns' };

const literal = (e: ts.Node | undefined) => (e && ts.isStringLiteralLike(e) ? e.text : null);
/** What a called name was called where it was exported: `import { useTranslations as useWords }`. */
const calledName = (e: ts.Expression, mod: Mod): string =>
  ts.isPropertyAccessExpression(e) ? e.name.text : (mod.imports.get(e.getText())?.name ?? e.getText());

/** `const t = useTranslations()`: a translator without a group, whose group stands in each key. */
const isNameless = (id: ts.Identifier, mod: Mod): boolean => {
  const from = local(id);
  return (
    from !== null &&
    ts.isCallExpression(from) &&
    from.arguments.length === 0 &&
    calledName(from.expression, mod) === 'useTranslations'
  );
};
/** The group in a key: all of a plain one, and of `garage.${x}` the part before the last dot. */
const groupOfKey = (key: ts.Expression | undefined): string | null => {
  if (!key) return null;
  if (ts.isTemplateExpression(key)) return /^(.+)\./.exec(key.head.text)?.[1] ?? null;
  return literal(key);
};

/** The group one piece of code asks for, or null. */
function asked(node: ts.Node, mod: Mod): string | null {
  if (ts.isCallExpression(node)) {
    const callee = calledName(node.expression, mod);
    const name = literal(node.arguments[0]);
    if (callee === 'useTranslations') {
      if (name === null && node.arguments.length > 0) cannotRead(node, mod);
      return name;
    }
    const before = Object.hasOwn(NAMED_BY_ARGUMENT, callee) ? NAMED_BY_ARGUMENT[callee] : undefined;
    return before === undefined || name === null ? null : before + name;
  }
  // Asked of every word of the code, so first the cheap question whether the file has such a translator at all.
  if (ts.isIdentifier(node) && mod.nameless && isUse(node) && isNameless(node, mod)) {
    // `t('garage.title')` or `t.rich('garage.title')`; handed on to other code, its keys are out of sight.
    const callee = ts.isPropertyAccessExpression(node.parent) ? node.parent : node;
    const call = callee.parent;
    const group =
      ts.isCallExpression(call) && call.expression === callee ? groupOfKey(call.arguments[0]) : null;
    if (group === null) cannotRead(call, mod);
    return group;
  }
  if (ts.isJsxAttribute(node)) {
    const tag = node.parent.parent.tagName.getText();
    return NAMED_BY_PROP[tag] === node.name.getText() ? literal(node.initializer) : null;
  }
  // `const shipped = useMessages(); shipped.gstStates`
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression))
    return local(node.expression)?.getText().startsWith('useMessages()') ? node.name.text : null;
  return null;
}

/** The text groups a client component asks for, with the file that asks. */
const clientMemo = new Map<string, Map<string, string>>();
export function clientTexts(file: string, name: string): Map<string, string> {
  const key = `${file}#${name}`;
  const known = clientMemo.get(key);
  if (known) return known;
  const found = new Map<string, string>();
  clientMemo.set(key, found);
  const seen = new Set<string>();
  const queue: { mod: Mod; name: string }[] = [];
  const add = (f: string, n: string) => {
    const names = n === '*' ? [...load(f).exports.keys()] : [n];
    for (const one of names) {
      const at = declared(f, one);
      if (!at || seen.has(`${at.mod.file}#${at.name}`)) continue;
      seen.add(`${at.mod.file}#${at.name}`);
      queue.push(at);
    }
  };
  add(file, name);
  for (let at = queue.pop(); at; at = queue.pop()) {
    const { mod } = at;
    const walk = (node: ts.Node): void => {
      const ns = asked(node, mod);
      if (ns !== null && !found.has(ns)) found.set(ns, short(mod.file));
      const lazy = lazyTarget(node, mod);
      if (lazy) for (const n of lazy.names) add(lazy.file, n);
      if (ts.isIdentifier(node) && isUse(node)) {
        const from = mod.imports.get(node.text);
        if (from?.file) add(from.file, from.name);
        else if (mod.top.has(node.text) && !seen.has(`${mod.file}#${node.text}`)) {
          seen.add(`${mod.file}#${node.text}`);
          queue.push({ mod, name: node.text });
        }
      }
      eachLive(node, mod, walk);
    };
    const d = mod.top.get(at.name);
    if (d) walk(d);
  }
  return found;
}

export interface Provider {
  /** `file:line` of the element. */
  at: string;
  names: ReadonlySet<string>;
}
export interface Gap {
  provider: string;
  ns: string;
  via: string;
  page: string;
}

/** The names of a `namespaces={…}` list, of a list chosen by a switch the real one; null when the code cannot be read. */
function listed(e: ts.Expression, mod: Mod): string[] | null {
  if (ts.isArrayLiteralExpression(e)) {
    const parts = e.elements.map((x) => listed(x, mod));
    return parts.includes(null) ? null : parts.flatMap((x) => x ?? []);
  }
  if (ts.isStringLiteralLike(e)) return [e.text];
  if (
    ts.isSpreadElement(e) ||
    ts.isParenthesizedExpression(e) ||
    ts.isAsExpression(e) ||
    ts.isSatisfiesExpression(e)
  )
    return listed(e.expression, mod);
  if (ts.isConditionalExpression(e)) {
    const v = fold(e.condition, mod);
    if (v !== undefined) return listed(v ? e.whenTrue : e.whenFalse, mod);
    // Not one of the build switches: only what both lists hold is sure to be there.
    const yes = listed(e.whenTrue, mod);
    const no = listed(e.whenFalse, mod);
    return yes && no ? yes.filter((n) => no.includes(n)) : null;
  }
  if (ts.isIdentifier(e)) {
    const from = mod.imports.get(e.text);
    const there = from?.file ? declared(from.file, from.name) : { mod, name: e.text };
    const d = there?.mod.top.get(there.name);
    if (there && d && ts.isVariableDeclaration(d) && d.initializer) return listed(d.initializer, there.mod);
  }
  return null;
}

const providerAt = (mod: Mod, tag: ts.JsxTagNameExpression) =>
  `${short(mod.file)}:${String(mod.ast.getLineAndCharacterOfPosition(tag.getStart()).line + 1)}`;

/** Every `<ClientMessages namespaces={…}>` in the code of a file. */
export function providersIn(file: string): string[] {
  const mod = load(file);
  const found: string[] = [];
  const look = (node: ts.Node): void => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === 'ClientMessages'
    )
      found.push(providerAt(mod, node.tagName));
    ts.forEachChild(node, look);
  };
  look(mod.ast);
  return found;
}

interface Slot {
  render: (provider: Provider | null) => void;
  used: boolean;
}
interface Scope {
  mod: Mod;
  provider: Provider | null;
  slots: ReadonlyMap<string, Slot>;
  /** Declarations being walked, so a component that uses itself ends. */
  open: ReadonlySet<ts.Node>;
}

const drawing = new WeakMap<ts.Node, boolean>();
const hasJsx = (node: ts.Node): boolean => {
  const known = drawing.get(node);
  if (known !== undefined) return known;
  const found =
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node) ||
    ts.forEachChild(node, hasJsx) === true;
  drawing.set(node, found);
  return found;
};

/** A declaration by this name in the blocks around the use (not at the top of the file, not a parameter). */
function local(id: ts.Identifier): ts.Node | null {
  const binds = (name: ts.BindingName): boolean =>
    ts.isIdentifier(name)
      ? name.text === id.text
      : name.elements.some((e) => !ts.isOmittedExpression(e) && binds(e.name));
  for (let at: ts.Node = id.parent; !ts.isSourceFile(at); at = at.parent)
    if (ts.isBlock(at))
      for (const s of at.statements) {
        if (ts.isFunctionDeclaration(s) && s.name?.text === id.text) return s;
        if (ts.isVariableStatement(s))
          for (const d of s.declarationList.declarations) if (binds(d.name)) return d.initializer ?? null;
      }
  return null;
}

/** An imported name that draws something or runs in the browser: not a number, not a helper. */
function isComponent(file: string, name: string): boolean {
  const at = declared(file, name);
  const node = at?.mod.top.get(at.name);
  return node !== undefined && (at?.mod.client === true || hasJsx(node));
}

function walkPage(chain: readonly string[], page: string, gaps: Gap[], providers: Set<string>): void {
  const ask = (texts: ReadonlyMap<string, string>, provider: Provider | null) => {
    for (const [ns, via] of texts) {
      // `pages` covers `pages.shop`.
      const parts = ns.split('.');
      if (parts.some((_, i) => provider?.names.has(parts.slice(0, i + 1).join('.')))) continue;
      gaps.push({ provider: provider?.at ?? 'no provider above it', ns, via, page });
    }
  };

  const render = (file: string, name: string, scope: Omit<Scope, 'mod'>): void => {
    const at = declared(file, name);
    if (!at) return;
    const node = at.mod.top.get(at.name);
    if (!node || scope.open.has(node)) return;
    if (at.mod.client || load(file).client) {
      ask(clientTexts(file, name), scope.provider);
      return;
    }
    walk(node, { ...scope, mod: at.mod, open: new Set([...scope.open, node]) });
  };

  const element = (
    tag: ts.JsxTagNameExpression,
    attributes: ts.JsxAttributes,
    children: readonly ts.JsxChild[],
    scope: Scope,
  ): void => {
    const name = tag.getText();
    const attr = (n: string) => {
      const a = attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === n);
      const v = a && ts.isJsxAttribute(a) ? a.initializer : undefined;
      return v && ts.isJsxExpression(v) ? v.expression : undefined;
    };
    if (name === 'ClientMessages' || name === 'NextIntlClientProvider') {
      const at = providerAt(scope.mod, tag);
      const list = attr('namespaces');
      // The bare provider of the shop's error text names its groups as the keys of an object.
      const given = attr('messages');
      const keys =
        given && ts.isObjectLiteralExpression(given)
          ? given.properties.map((x) => x.name?.getText() ?? '')
          : [];
      if (list) providers.add(at);
      const names = list ? listed(list, scope.mod) : keys;
      if (names === null) {
        // One gap for the provider, not one for every text below it.
        const via = `namespaces={${list?.getText().slice(0, 80) ?? ''}}`;
        gaps.push({ provider: at, ns: 'a list this check can read', via, page });
        return;
      }
      const provider: Provider = { at, names: new Set(names) };
      for (const c of children) walk(c, { ...scope, provider });
      return;
    }
    const inside = (nodes: readonly ts.Node[]): Slot => {
      const slot: Slot = {
        used: false,
        render: (provider) => {
          slot.used = true;
          for (const n of nodes) walk(n, { ...scope, provider });
        },
      };
      return slot;
    };
    const slots = new Map<string, Slot>();
    if (children.length > 0) slots.set('children', inside(children));
    for (const p of attributes.properties) {
      if (ts.isJsxAttribute(p) && p.initializer) slots.set(p.name.getText(), inside([p.initializer]));
      else if (ts.isJsxSpreadAttribute(p)) walk(p.expression, scope);
    }
    if (ts.isIdentifier(tag)) {
      const own = local(tag) ?? scope.mod.top.get(tag.text) ?? null;
      const from = scope.mod.imports.get(tag.text);
      if (own && !scope.open.has(own)) {
        const inner = { ...scope, slots, open: new Set([...scope.open, own]) };
        if (hasJsx(own)) walk(own, inner);
        else picked(own, inner, new Set());
      } else if (from?.file) render(from.file, from.name, { ...scope, slots });
    }
    // Handed to a client or library component, which renders it in its own place.
    for (const s of slots.values()) if (!s.used) s.render(scope.provider);
  };

  /** `const Picked = VIEWS[kind]`: which one it is only shows at run time, so each of them has to work here. */
  const picked = (node: ts.Node, scope: Scope, seen: Set<ts.Node>): void => {
    if (seen.has(node)) return;
    seen.add(node);
    if (ts.isIdentifier(node) && isUse(node)) {
      const own = local(node) ?? scope.mod.top.get(node.text);
      const from = scope.mod.imports.get(node.text);
      if (own && scope.open.has(own)) return;
      if (own && hasJsx(own)) walk(own, { ...scope, open: new Set([...scope.open, own]) });
      else if (own) picked(own, scope, seen);
      else if (from?.file && isComponent(from.file, from.name)) render(from.file, from.name, scope);
      return;
    }
    const lazy = lazyTarget(node, scope.mod);
    for (const n of lazy?.names ?? []) render(lazy?.file ?? '', n, scope);
    eachLive(node, scope.mod, (child) => {
      picked(child, scope, seen);
    });
  };

  const walk = (node: ts.Node, scope: Scope): void => {
    if (ts.isJsxElement(node)) {
      element(node.openingElement.tagName, node.openingElement.attributes, node.children, scope);
      return;
    }
    if (ts.isJsxSelfClosingElement(node)) {
      element(node.tagName, node.attributes, [], scope);
      return;
    }
    // Kept in a variable or a local function: it belongs to the place that uses it. A capital letter: a component.
    if (
      ts.isVariableDeclaration(node) &&
      !scope.open.has(node) &&
      node.initializer &&
      (hasJsx(node.initializer) || /^[A-Z]/.test(node.name.getText()))
    )
      return;
    if (ts.isFunctionDeclaration(node) && !scope.open.has(node)) return;
    if (ts.isPropertyAccessExpression(node) && node.expression.getText() === 'props') {
      scope.slots.get(node.name.text)?.render(scope.provider);
      return;
    }
    if (ts.isIdentifier(node) && isUse(node)) {
      const own = local(node);
      const top = own ? null : scope.mod.top.get(node.text);
      const found = own ?? top;
      if (found && !scope.open.has(found) && hasJsx(found)) {
        walk(found, { ...scope, open: new Set([...scope.open, found]) });
        return;
      }
      // Handed on as a value, `icon={Picked}`.
      if (found && /^[A-Z]/.test(node.text)) {
        if (!scope.open.has(found))
          picked(found, { ...scope, open: new Set([...scope.open, found]) }, new Set());
        return;
      }
      if (!found) {
        const slot = scope.slots.get(node.text);
        if (slot) {
          slot.render(scope.provider);
          return;
        }
        const from = scope.mod.imports.get(node.text);
        if (from?.file && isComponent(from.file, from.name))
          render(from.file, from.name, { ...scope, slots: new Map() });
      }
      return;
    }
    eachLive(node, scope.mod, (child) => {
      walk(child, scope);
    });
  };

  const from = (i: number, provider: Provider | null): void => {
    const file = chain[i];
    if (file === undefined) return;
    const children: Slot = {
      used: false,
      render: (p) => {
        children.used = true;
        from(i + 1, p);
      },
    };
    render(file, 'default', { provider, slots: new Map([['children', children]]), open: new Set() });
  };
  from(0, null);
}

/**
 * Every text group a provider owes a client component below it and does not hand over, over all given pages (`page.tsx`, or
 * the `error.tsx`, `loading.tsx` and `not-found.tsx` that can stand in its place). `made` holds made-up files for a test, by
 * their path under `src`: they are never on the disk, where Next would take them for pages.
 */
export function findGaps(
  pages: readonly string[],
  made: Readonly<Record<string, string>> = {},
): { gaps: Gap[]; providers: ReadonlySet<string>; unreadable: ReadonlySet<string> } {
  edited = made;
  unreadable = new Set();
  mods.clear();
  clientMemo.clear();
  const gaps: Gap[] = [];
  const providers = new Set<string>();
  for (const page of pages) {
    const chain = [page];
    for (let dir = dirname(page); dir.startsWith(APP); dir = dirname(dir)) {
      const layout = join(dir, 'layout.tsx');
      if (exists(layout)) chain.unshift(layout);
    }
    walkPage(chain, short(page), gaps, providers);
  }
  return { gaps, providers, unreadable };
}
