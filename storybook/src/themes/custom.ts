import packageStyles from '../../../packages/experts-ui/styles.css?raw';

/** The theme a person pastes or uploads, kept in their browser alone. */
export const CUSTOM_THEME = 'custom';

const STORED = 'experts-storybook-theme';

const KNOWN = new Set(packageStyles.match(/--experts-[a-z-]+/g));
/** The colors a theme of its own sets, by the theme guide. */
const COLORS = [
  ...packageStyles.slice(0, packageStyles.indexOf('\n}')).matchAll(/(--experts-color-[a-z-]+):/g),
].map((match) => match[1]!);

export type ParsedTheme = {
  /** Every variable, the page's own included: a color may be `var(--brand)`. */
  variables: Record<string, string>;
  /** How many of them the package reads. */
  used: number;
  /** `--experts-` names the package does not have. */
  unknown: string[];
  /** Colors left out, which keep the default's. */
  missing: string[];
};

const isRoot = (selector: string) => {
  try {
    return document.documentElement.matches(selector);
  } catch {
    return false;
  }
};

const styleRules = (rules: CSSRuleList): CSSStyleRule[] =>
  [...rules].flatMap((rule) => {
    if (rule instanceof CSSStyleRule) return [rule];
    if (rule instanceof CSSMediaRule && !window.matchMedia(rule.conditionText).matches) return [];
    return rule instanceof CSSGroupingRule ? styleRules(rule.cssRules) : [];
  });

/** An assistant's answer may come whole: its code block, or the text as it is. */
const cssOf = (pasted: string) => /```[a-z]*\n([\s\S]*?)(?:```|$)/.exec(pasted)?.[1] ?? pasted;

/** Reads the variables of a stylesheet, or of bare declarations. Nothing else in it is used. */
export const parseTheme = (pasted: string): ParsedTheme => {
  const css = cssOf(pasted);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css.includes('{') ? css : `:root { ${css} }`);
  const rules = styleRules(sheet.cssRules);
  // A file with a dark variant beside `:root` is read as the page would.
  const root = rules.filter((rule) => isRoot(rule.selectorText));
  const variables: Record<string, string> = {};
  for (const { style } of root.length ? root : rules) {
    for (const name of style) {
      if (name.startsWith('--')) variables[name] = style.getPropertyValue(name).trim();
    }
  }
  const own = Object.keys(variables).filter((name) => name.startsWith('--experts-'));
  return {
    variables,
    used: own.filter((name) => KNOWN.has(name)).length,
    unknown: own.filter((name) => !KNOWN.has(name)),
    missing: COLORS.filter((name) => !(name in variables)),
  };
};

const sheet = new CSSStyleSheet();
document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

export const applyCustomTheme = ({ variables }: ParsedTheme) => {
  sheet.replaceSync(`[data-theme='${CUSTOM_THEME}'] {}`);
  const { style } = sheet.cssRules[0] as CSSStyleRule;
  for (const [name, value] of Object.entries(variables)) style.setProperty(name, value);
};

export const readCustomTheme = (): string => {
  try {
    return window.localStorage.getItem(STORED) ?? '';
  } catch {
    return '';
  }
};

export const keepCustomTheme = (css: string) => {
  try {
    window.localStorage.setItem(STORED, css);
  } catch {
    // Without storage, the theme lasts until the page is loaded again.
  }
};

applyCustomTheme(parseTheme(readCustomTheme()));
