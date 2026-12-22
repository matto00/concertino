'use strict';
// CON-313: a zero-dependency stand-in for the three ESLint recommended rules
// that rendered scripts have broken in a consuming repo: no-unused-vars,
// no-control-regex and no-useless-escape.
//
// It parses with the acorn that Node itself bundles, which is why it must run
// as `node --expose-internals rendered-lint.js <file>...`. It prints a JSON
// array of findings. That module is internal to Node: if a Node release moves
// it, this fails loudly on the require, it does not pass silently.
//
// This is not ESLint. Known blind spots:
//   - ESLint comment directives (global, exported, eslint-disable) are ignored.
//   - No-unused-vars corner cases are not reported: an unused name of a
//     function or class *expression*, a self-assignment whose right side holds
//     a function (`a = f(() => a)`), and a cycle of functions that only call
//     each other.
//   - Regex escapes are not checked under the `v` flag, and control characters
//     in a RegExp() argument are seen only when it is a string literal.
//   - No other recommended rule (no-empty, no-undef, ...) is checked.

const fs = require('node:fs');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const LOOPS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']);

function parse(source, file) {
  const base = { ecmaVersion: 'latest', locations: true, allowHashBang: true };
  const script = { ...base, sourceType: 'script', allowReturnOutsideFunction: true };
  if (file.endsWith('.cjs')) return acorn.parse(source, script);
  try {
    return acorn.parse(source, { ...base, sourceType: 'module' });
  } catch (error) {
    if (file.endsWith('.mjs')) throw error;
    return acorn.parse(source, script);
  }
}

function children(node) {
  const out = [];
  for (const key of Object.keys(node)) {
    for (const value of Array.isArray(node[key]) ? node[key] : [node[key]]) {
      if (value && typeof value.type === 'string') out.push(value);
    }
  }
  return out;
}

// --- no-unused-vars ---------------------------------------------------------

function unusedBindings(program) {
  const entries = [];
  const paramLists = [];

  // `fn` is the function the scope belongs to, or null at the top level.
  const newScope = (parent, fn = parent && parent.fn) => ({ parent, fn, names: new Map() });

  function declare(scope, id) {
    let entry = scope.names.get(id.name);
    if (!entry) {
      entry = { id, used: false, referenced: false, self: [], fn: scope.fn };
      scope.names.set(id.name, entry);
      entries.push(entry);
    }
    return entry;
  }

  function patternIds(pattern, out = []) {
    if (!pattern) return out;
    if (pattern.type === 'Identifier') out.push(pattern);
    else if (pattern.type === 'ObjectPattern') for (const p of pattern.properties) patternIds(p.value || p.argument, out);
    else if (pattern.type === 'ArrayPattern') for (const e of pattern.elements) patternIds(e, out);
    else if (pattern.type === 'RestElement') patternIds(pattern.argument, out);
    else if (pattern.type === 'AssignmentPattern') patternIds(pattern.left, out);
    return out;
  }

  function declareStatement(scope, node) {
    if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) {
        for (const id of patternIds(d.id)) {
          const entry = declare(scope, id);
          if (d.init && FUNCTIONS.has(d.init.type) && d.id === id) entry.self.push(d.init);
        }
      }
    } else if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) {
      declare(scope, node.id).self.push(node);
    } else if (node.type === 'ImportDeclaration') {
      for (const s of node.specifiers) declare(scope, s.local);
    } else if ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') && node.declaration) {
      declareStatement(scope, node.declaration);
      const d = node.declaration;
      const ids = d.declarations ? d.declarations.flatMap((x) => patternIds(x.id)) : [d.id].filter(Boolean);
      for (const id of ids) if (scope.names.has(id.name)) scope.names.get(id.name).used = true;
    }
  }

  // let/const/class/function belong to the block; `var` is hoisted separately.
  function declareLexical(scope, statements) {
    for (const s of statements) if (!(s.type === 'VariableDeclaration' && s.kind === 'var')) declareStatement(scope, s);
  }

  function declareVars(scope, node) {
    if (FUNCTIONS.has(node.type)) return;
    if (node.type === 'VariableDeclaration' && node.kind === 'var') declareStatement(scope, node);
    for (const child of children(node)) declareVars(scope, child);
  }

  // Is the value of the expression at the top of `stack` thrown away?
  function discarded(stack) {
    const node = stack[stack.length - 1];
    const parent = stack[stack.length - 2];
    if (!parent) return false;
    if (parent.type === 'ExpressionStatement') return true;
    if (parent.type === 'SequenceExpression') {
      return parent.expressions[parent.expressions.length - 1] !== node || discarded(stack.slice(0, -1));
    }
    return false;
  }

  // In a loop, or in a function other than the binding's own, what an
  // assignment writes can be read by a later run of it.
  function canRunAgain(fn, stack) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (FUNCTIONS.has(stack[i].type)) return stack[i] !== fn;
      if (LOOPS.has(stack[i].type)) return true;
    }
    return false;
  }

  // `n++`, `t += 2` and `a = a + 1` read a binding only to write it back.
  function readsOnlyForItself(entry, stack) {
    const node = stack[stack.length - 1];
    const parent = stack[stack.length - 2];
    if (parent.type === 'UpdateExpression' && discarded(stack.slice(0, -1))) return true;
    if (parent.type === 'AssignmentExpression' && parent.left === node) {
      // ESLint does not report a logical assignment (`t ||= 2`).
      return !['||=', '&&=', '??='].includes(parent.operator) && discarded(stack.slice(0, -1));
    }
    for (let i = stack.length - 2; i >= 0; i -= 1) {
      const up = stack[i];
      if (FUNCTIONS.has(up.type)) return false;
      if (up.type === 'AssignmentExpression' && up.left.type === 'Identifier' && up.left.name === entry.id.name) {
        const assignment = stack.slice(0, i + 1);
        return discarded(assignment) && !canRunAgain(entry.fn, assignment);
      }
    }
    return false;
  }

  function lookup(scope, name) {
    let s = scope;
    while (s && !s.names.has(name)) s = s.parent;
    return s && s.names.get(name);
  }

  function reference(scope, id, stack, isRead) {
    const entry = lookup(scope, id.name);
    if (!entry) return;
    // A declaration is not a reference, except that a default value writes it.
    if (entry.id !== id || stack[stack.length - 2].type === 'AssignmentPattern') entry.referenced = true;
    if (!isRead) return;
    if (entry.self.some((f) => id.start >= f.start && id.end <= f.end)) return;
    if (!readsOnlyForItself(entry, stack)) entry.used = true;
  }

  // A binding pattern or assignment target: its names are writes, but default
  // values, computed keys and member targets are ordinary expressions.
  function target(node, scope, stack) {
    if (!node) return;
    const next = [...stack, node];
    if (node.type === 'Identifier') reference(scope, node, next, false);
    else if (node.type === 'ObjectPattern') {
      for (const p of node.properties) {
        if (p.computed) walk(p.key, scope, next);
        target(p.value || p.argument, scope, next);
      }
    } else if (node.type === 'ArrayPattern') {
      for (const e of node.elements) target(e, scope, next);
    } else if (node.type === 'RestElement') target(node.argument, scope, next);
    else if (node.type === 'AssignmentPattern') {
      walk(node.right, scope, next);
      target(node.left, scope, next);
    } else walk(node, scope, stack);
  }

  function walk(node, scope, stack) {
    if (!node) return;
    const here = [...stack, node];
    const go = (child, s = scope) => walk(child, s, here);

    if (node.type === 'Identifier') {
      reference(scope, node, here, true);
    } else if (FUNCTIONS.has(node.type)) {
      const inner = newScope(scope, node);
      const params = node.params.flatMap((p) => patternIds(p)).map((id) => declare(inner, id));
      // Only a plain identifier parameter gets the `after-used` exemption: not a
      // destructured name, a defaulted one or a rest binding.
      for (const entry of params) entry.plain = node.params.includes(entry.id);
      // ESLint never reports a setter's parameter.
      if (stack.length && stack[stack.length - 1].kind === 'set') for (const entry of params) entry.used = true;
      paramLists.push(params);
      for (const p of node.params) target(p, inner, here);
      if (node.body.type === 'BlockStatement') {
        declareVars(inner, node.body);
        declareLexical(inner, node.body.body);
        for (const s of node.body.body) walk(s, inner, [...here, node.body]);
      } else go(node.body, inner);
    } else if (node.type === 'BlockStatement' || node.type === 'StaticBlock') {
      const inner = newScope(scope);
      declareLexical(inner, node.body);
      for (const s of node.body) go(s, inner);
    } else if (node.type === 'SwitchStatement') {
      go(node.discriminant);
      const inner = newScope(scope);
      declareLexical(inner, node.cases.flatMap((c) => c.consequent));
      for (const c of node.cases) go(c, inner);
    } else if (node.type === 'CatchClause') {
      const inner = newScope(scope);
      for (const id of patternIds(node.param)) declare(inner, id);
      target(node.param, inner, here);
      go(node.body, inner);
    } else if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      const inner = newScope(scope);
      const head = node.init || node.left;
      if (head && head.type === 'VariableDeclaration') declareLexical(inner, [head]);
      if (node.left && node.left.type !== 'VariableDeclaration') target(node.left, inner, here);
      for (const child of children(node)) if (child !== node.left || head.type === 'VariableDeclaration') go(child, inner);
    } else if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) {
        target(d.id, scope, [...here, d]);
        walk(d.init, scope, [...here, d]);
      }
    } else if (node.type === 'AssignmentExpression') {
      // `h = function () { h(); }` is h using only itself.
      if (node.operator === '=' && node.left.type === 'Identifier' && FUNCTIONS.has(node.right.type)) {
        const entry = lookup(scope, node.left.name);
        if (entry) entry.self.push(node.right);
      }
      if (node.operator === '=') target(node.left, scope, here);
      else go(node.left);
      go(node.right);
    } else if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
      go(node.superClass);
      go(node.body);
    } else if (node.type === 'MemberExpression') {
      go(node.object);
      if (node.computed) go(node.property);
    } else if (node.type === 'Property' || node.type === 'MethodDefinition' || node.type === 'PropertyDefinition') {
      if (node.computed) go(node.key);
      go(node.value);
    } else if (node.type === 'LabeledStatement') {
      go(node.body);
    } else if (node.type === 'ExportSpecifier') {
      go(node.local);
    } else if (!['BreakStatement', 'ContinueStatement', 'MetaProperty', 'ImportDeclaration', 'ExportAllDeclaration'].includes(node.type)) {
      for (const child of children(node)) go(child);
    }
  }

  const top = newScope(null);
  declareVars(top, program);
  declareLexical(top, program.body);
  for (const s of program.body) walk(s, top, [program]);

  // ESLint's `after-used`: a parameter before one that is referenced is fine.
  const beforeUsed = new Set();
  for (const params of paramLists) {
    let later = false;
    for (let i = params.length - 1; i >= 0; i -= 1) {
      if (later && params[i].plain) beforeUsed.add(params[i]);
      if (params[i].referenced) later = true;
    }
  }

  return entries
    .filter((e) => !e.used && !beforeUsed.has(e))
    .map((e) => ({ line: e.id.loc.start.line, rule: 'no-unused-vars', name: e.id.name }));
}

// --- no-control-regex, no-useless-escape ------------------------------------

function hasControlCharacter(pattern) {
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern.charCodeAt(i) <= 0x1f) return true;
    if (pattern[i] !== '\\') continue;
    const hex = /^(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|u\{([0-9a-fA-F]+)\})/.exec(pattern.slice(i + 1, i + 12));
    if (hex && parseInt(hex[1] || hex[2] || hex[3], 16) <= 0x1f) return true;
    i += 1;
  }
  return false;
}

const CLASS_ESCAPES = new Set('\\bcdDfnpPqrsStvwWxu0123456789]');
const PATTERN_ESCAPES = new Set([...CLASS_ESCAPES, ...'^/.$*+?[{}|()Bk']);

function uselessRegexEscapes(pattern) {
  const found = [];
  let classStart = -1;
  for (let i = 0; i < pattern.length; i += 1) {
    const c = pattern[i];
    if (c === '\\') {
      const next = pattern[i + 1];
      let ok;
      if (classStart < 0) ok = PATTERN_ESCAPES.has(next);
      else {
        ok = CLASS_ESCAPES.has(next)
          || (next === '^' && i === classStart + 1)
          || (next === '-' && i !== classStart + 1 && pattern[i + 2] !== ']');
      }
      if (!ok) found.push(`\\${next}`);
      i += 1;
    } else if (c === '[' && classStart < 0) classStart = i;
    else if (c === ']') classStart = -1;
  }
  return found;
}

const STRING_ESCAPES = new Set('\\nrvtbfux0123456789\n\r\u2028\u2029');

function uselessStringEscapes(raw, quote) {
  const found = [];
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] !== '\\') continue;
    const next = raw[i + 1];
    let ok = STRING_ESCAPES.has(next) || next === quote;
    if (quote === '`') ok = ok || (next === '$' && raw[i + 2] === '{') || (next === '{' && raw[i - 1] === '$');
    if (!ok) found.push(`\\${next}`);
    i += 1;
  }
  return found;
}

function patternFindings(program) {
  const found = [];
  const report = (node, rule, name) => found.push({ line: node.loc.start.line, rule, name });
  (function visit(node, tagged) {
    if (node.type === 'Literal' && node.regex) {
      const { pattern, flags } = node.regex;
      if (hasControlCharacter(pattern)) report(node, 'no-control-regex', node.raw);
      if (!flags.includes('v')) for (const e of uselessRegexEscapes(pattern)) report(node, 'no-useless-escape', e);
    } else if (node.type === 'Literal' && typeof node.value === 'string') {
      for (const e of uselessStringEscapes(node.raw.slice(1, -1), node.raw[0])) report(node, 'no-useless-escape', e);
    } else if (node.type === 'TemplateElement' && !tagged) {
      for (const e of uselessStringEscapes(node.value.raw, '`')) report(node, 'no-useless-escape', e);
    } else if ((node.type === 'CallExpression' || node.type === 'NewExpression') && node.callee.name === 'RegExp') {
      const first = node.arguments[0];
      if (first && typeof first.value === 'string' && hasControlCharacter(first.value)) {
        report(first, 'no-control-regex', first.raw);
      }
    }
    for (const child of children(node)) {
      visit(child, node.type === 'TaggedTemplateExpression' ? true : tagged && node.type === 'TemplateLiteral');
    }
  })(program, false);
  return found;
}

function lintFile(file) {
  const program = parse(fs.readFileSync(file, 'utf8'), file);
  return [...unusedBindings(program), ...patternFindings(program)]
    .sort((a, b) => a.line - b.line)
    .map((f) => ({ file, ...f }));
}

process.stdout.write(JSON.stringify(process.argv.slice(2).flatMap(lintFile)));
