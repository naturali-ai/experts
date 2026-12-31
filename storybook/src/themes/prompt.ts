import themeGuide from '../../../docs/guides/theme.md?raw';
import packageStyles from '../../../packages/experts-ui/styles.css?raw';

/** The guide's tables of variables: a new one reaches the prompt by being documented. */
const VARIABLES = themeGuide.slice(themeGuide.indexOf('## Colors'));

const DEFAULT_CSS = packageStyles.slice(
  packageStyles.indexOf(':root {'),
  packageStyles.indexOf('\n}') + 2,
);

/** Fonts this Storybook loads, so a theme that names one shows in it. */
const FONTS = ['Instrument Sans', 'Figtree', 'Space Grotesk', 'Source Serif 4', 'JetBrains Mono'];

const TOOL = 'https://naturali.ai/experts/storybook/?path=/story/your-theme--paste-or-upload';

/** What a person gives their AI assistant to get the CSS of a theme. */
export const themePrompt = (brand: string): string => `\
Write a theme for @naturali/experts-ui, the chat UI of naturali Experts. A theme is one CSS block that sets variables on :root.

# My brand

${
  brand.trim() ||
  'Ask me first, in one message: the link to my site, or my colors and fonts; a light or a dark theme; and how it should feel. If I give a link and you can open it, take the colors and fonts from there.'
}

# Rules

- Answer with one css code block holding a single \`:root { … }\`, then one sentence on the choices you made. Write that sentence, and any question, in the language I write in.
- Use only the variables below. No other selector, no @import, no comments inside the block.
- Always set --experts-font, --experts-font-display, --experts-radius and every --experts-color-* listed, except --experts-color-backdrop. Set --experts-color-scheme to light or dark to match the background.
- Write text colors as #rrggbb, with a contrast of at least 4.5:1: text, muted, signal and error on background, surface and field; accent-text on accent; user-bubble-text on user-bubble; inverse-text on inverse.
- Set --experts-button-hover-background to a shade of accent that accent-text still reads on: its default is inverse, not accent.
- Keep surface and field close to background, and border visible on both.
- signal marks what is alive or waits on a person, and links in an answer: one color, used little. error must not be mistaken for accent or signal: with a red or orange brand, move it to a deeper red.
- Set any other shape variable only where the brand asks for it; the values in the guide's examples are not defaults. Leave --experts-space, the widths and the heights as they are.
- Name fonts with a fallback. The preview loads ${FONTS.join(', ')}; any other shows only where it is installed, and my app has to load it.

I will paste the block in ${TOOL} to see it. If I come back with a warning from there, send the whole block again, fixed.

# The default theme

\`\`\`css
${DEFAULT_CSS}
\`\`\`

# The variables

${VARIABLES.trim()}
`;
