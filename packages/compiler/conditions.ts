/** Conditions remain plain strings in author data. A plan stores only comparisons and boolean groups. */
export type ConditionAtom = {
  kind: 'self' | 'target' | 'var' | 'signal'
  name: string
  negated: boolean
  compare: string
  value: number
}
export type Condition = ConditionAtom | { kind: 'all' | 'any'; items: Condition[]; negated: boolean }

const comparison = /^(self|target|var):([a-z][a-z0-9_]{0,47})(?:(>=|<=|==|>|<)(-?\d+))?$/
const tokens = /&&|\|\||[!&|()]|[^\s!&|()]+/g
function atom(text: string): ConditionAtom {
  const m = comparison.exec(text)
  if (!m) return { kind: 'signal', name: text, negated: false, compare: '>=', value: 1 }
  const value = Number(m[4] ?? 1)
  if (!Number.isFinite(value)) throw new Error('条件比较值超出数值范围')
  return {
    kind: m[1] as ConditionAtom['kind'],
    name: m[2],
    negated: false,
    compare: m[3] ?? '>=',
    value,
  }
}

export function parseCondition(source: string): Condition {
  const list = source.match(tokens) ?? []
  let pos = 0
  function expression(depth: number): Condition {
    if (depth > 16) throw new Error('条件括号最多嵌套 16 层')
    return group('||', () => group('&&', () => primary(depth)))
  }
  function group(op: string, read: () => Condition): Condition {
    const first = read()
    if (list[pos] !== op) return first
    const items = [first]
    while (list[pos] === op) {
      pos++
      items.push(read())
    }
    return { kind: op === '&&' ? 'all' : 'any', items, negated: false }
  }
  function primary(depth: number) {
    let negate = false
    while (list[pos] === '!') {
      negate = !negate
      pos++
    }
    const token = list[pos++]
    if (!token || /^[)&|]/.test(token)) throw new Error('条件缺少判断项，请用 && 或 || 连接')
    const c = token === '(' ? expression(depth + 1) : atom(token)
    if (token === '(' && list[pos++] !== ')') throw new Error('条件缺少右括号')
    if (negate) c.negated = !c.negated
    return c
  }
  const condition = expression(0)
  if (pos !== list.length) throw new Error('条件之间需要 && 或 ||，请检查括号')
  return condition
}

export function conditionAtoms(source?: string): ConditionAtom[] {
  if (!source) return []
  const atoms: ConditionAtom[] = []
  function visit(c: Condition) {
    if ('items' in c) c.items.forEach(visit)
    else atoms.push(c)
  }
  visit(parseCondition(source))
  return atoms
}

export function usesBuff(c: ConditionAtom, id: string) {
  return c.kind === 'signal'
    ? c.name.startsWith('buff.' + id + '.')
    : (c.kind === 'self' || c.kind === 'target') && c.name === id
}

/** Change just the reference name, keeping whitespace, parentheses, comparisons and negation verbatim. */
export function rewriteCondition(source: string, rename: (atom: ConditionAtom) => string | undefined) {
  return source.replace(tokens, (text) => {
    if (/^[!&|()]/.test(text)) return text
    const c = atom(text)
    const name = rename(c)
    if (!name || name === c.name) return text
    return c.kind === 'signal' ? name : c.kind + ':' + name + text.slice(c.kind.length + 1 + c.name.length)
  })
}
