// 严格 CSP 安全的递归下降四则运算求值器（零 eval / 零 new Function）

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(raw: string): Token[] | null {
  const input = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!input || input.length > 96) return null;
  // 必须至少包含一个二元运算符，避免把纯数字或端口号误判为算式
  if (!/[+\-*/%^]/.test(input)) return null;
  // 仅允许数字、小数点、运算符、括号
  if (!/^[0-9.+\-*/%^()]+$/.test(input)) return null;

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dots = 0;
      while (
        i < input.length &&
        ((input[i] >= '0' && input[i] <= '9') || input[i] === '.')
      ) {
        if (input[i] === '.') dots++;
        if (dots > 1) return null;
        numStr += input[i];
        i++;
      }
      if (numStr === '.') return null;
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'num', value: val });
    } else if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%' ||
      ch === '^'
    ) {
      tokens.push({ type: 'op', value: ch });
      i++;
    } else if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
    } else if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
    } else {
      return null;
    }
  }

  return tokens;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n) < 1e-12) return '0';
  const rounded = Number(n.toPrecision(12));
  if (Math.abs(rounded) >= 1e12 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-6)) {
    return rounded.toString();
  }
  return String(rounded);
}

export function evaluateMath(expr: string): string | null {
  const trimmed = expr.trim();
  // 排除类似日期 2027-02-04 的误命中
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) return null;

  const tokensRaw = tokenize(trimmed);
  if (!tokensRaw || tokensRaw.length < 3) return null;
  const tokens: Token[] = tokensRaw;

  let pos = 0;
  let usedBinaryOp = false;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length) {
      const tok = peek();
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        usedBinaryOp = true;
        const right = parseTerm();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (pos < tokens.length) {
      const tok = peek();
      if (
        tok.type === 'op' &&
        (tok.value === '*' || tok.value === '/' || tok.value === '%')
      ) {
        consume();
        usedBinaryOp = true;
        const right = parsePower();
        if (tok.value === '*') left = left * right;
        else if (tok.value === '/') {
          if (right === 0) return NaN;
          left = left / right;
        } else {
          if (right === 0) return NaN;
          left = left % right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (pos < tokens.length) {
      const tok = peek();
      if (tok.type === 'op' && tok.value === '^') {
        consume();
        usedBinaryOp = true;
        const exp = parsePower();
        return Math.pow(base, exp);
      }
    }
    return base;
  }

  function parseUnary(): number {
    if (pos < tokens.length) {
      const tok = peek();
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const val = parseUnary();
        return tok.value === '-' ? -val : val;
      }
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (pos >= tokens.length) return NaN;
    const tok = consume();
    if (tok.type === 'num') return tok.value;
    if (tok.type === 'lparen') {
      const val = parseExpression();
      if (pos >= tokens.length || consume().type !== 'rparen') return NaN;
      return val;
    }
    return NaN;
  }

  const result = parseExpression();
  if (pos !== tokens.length || !usedBinaryOp || !Number.isFinite(result)) {
    return null;
  }
  return formatNumber(result);
}
