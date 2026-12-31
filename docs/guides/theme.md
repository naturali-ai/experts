# Theme

The default theme is [naturali's brand](https://naturali.ai/brand/): dark on
every screen, pill buttons, 4px corners. Set the CSS variables on `:root` or on
any parent of the components. The [Storybook](https://naturali.ai/experts/storybook/) shows it on
every component, and [four more themes](https://naturali.ai/experts/storybook/?path=/docs/themes--docs) to copy. To make
yours, [copy the prompt for your assistant and paste the CSS it writes](https://naturali.ai/experts/storybook/?path=/story/your-theme--paste-or-upload),
or set the variables by hand:

```css
:root {
  --experts-font: var(--font-instrument), sans-serif;
  --experts-font-display: var(--font-instrument), sans-serif;
  --experts-font-mono: var(--font-jetbrains-mono), monospace;
}
```

The theme names Instrument Sans and JetBrains Mono and falls back to system
faces. Load the fonts yourself and point the variables at them; in Next.js, with
`next/font`:

```tsx
// app/layout.tsx
import { Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import '@naturali/experts-ui/styles.css';
import './globals.css';

const instrument = Instrument_Sans({
  variable: '--font-instrument',
  subsets: ['latin'],
});
const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${instrument.variable} ${jetbrainsMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
```

The components paint their own screens, not your page. Give the page the same
ground, so nothing light shows around them:

```css
/* app/globals.css */
:root {
  color-scheme: dark;
}

body {
  margin: 0;
  background: var(--experts-color-background);
}
```

## Colors

| Variable | Default | What it paints |
| --- | --- | --- |
| `--experts-color-scheme` | `dark` | The browser's own controls: selects, scrollbars, checkboxes, autofill |
| `--experts-color-background` | `#000101` | Pages |
| `--experts-color-surface` | `#020204` | Dialogs, menus, the chat on its own |
| `--experts-color-field` | `#020204` | Inputs and cards |
| `--experts-color-text` | `#ecebe7` | Text |
| `--experts-color-muted` | `#a7a49e` | Secondary text |
| `--experts-color-border` | `#24262a` | Borders that must be seen, fields' included |
| `--experts-color-rule` | `#101215` | Hairlines between rows, a dialog's border |
| `--experts-color-hover` | Text at 4% | A row under the pointer, or selected |
| `--experts-color-accent` | `#ecebe7` | Buttons and what is selected |
| `--experts-color-accent-text` | `#000101` | Text on a button |
| `--experts-color-accent-strong` | `#eca8d6` | Nothing in the package; yours to use |
| `--experts-color-signal` | `#eca8d6` | What is alive or waits on a person, and links in an answer |
| `--experts-color-error` | `#f07a6a` | What failed or destroys something |
| `--experts-color-success` | `#ecebe7` | A `success` status's dot |
| `--experts-color-warning` | `#eca8d6` | A `warning` status's dot |
| `--experts-color-focus` | Text at 45% | The keyboard focus outline |
| `--experts-color-user-bubble` | `#24262a` | The person's messages |
| `--experts-color-user-bubble-text` | `#ecebe7` | Their text |
| `--experts-color-inverse` | `#ecebe7` | Toasts and avatars |
| `--experts-color-inverse-text` | `#000101` | Text on them |
| `--experts-color-backdrop` | `--experts-color-background` at 80% | Behind a dialog or a drawer. No value until you set one |

A theme of your own sets every color, and `--experts-color-scheme: light` if it
is a light one: a variable you leave out keeps the dark default.

The fonts and measures are at the top of `styles.css` in the package, beside the
colors.

## Shape of the parts

These variables have no value until you set one. Without it, a part keeps the
default below, which follows the colors and the radius of the theme.

```css
:root {
  --experts-button-padding: 14px 24px;
  --experts-button-radius: 0;
  --experts-link-decoration: underline;
  --experts-option-border: 1px solid #d0d0cb;
  --experts-option-padding: 0.75rem 0.9rem;
}
```

### Buttons

| Variable | Default |
| --- | --- |
| `--experts-button-padding` | `8px 20px`; `5px 16px` on a case's footer and a credit package |
| `--experts-button-radius` | `999px` |
| `--experts-button-font-size` | The text around it |
| `--experts-button-font-weight` | `500` |
| `--experts-button-border` | `1px solid transparent` |
| `--experts-button-hover-background` | `--experts-color-inverse` at 85% over the background |
| `--experts-button-danger-background` | None: an outline |
| `--experts-button-danger-text` | `--experts-color-error` |
| `--experts-button-danger-border` | `1px solid --experts-color-error` |
| `--experts-button-danger-hover-background` | A 12% wash of `--experts-button-danger-text` over the background |

The chat's send button keeps its own size.

### Text links

| Variable | Default |
| --- | --- |
| `--experts-link-color` | `--experts-color-text`; `--experts-color-signal` in an answer's text |
| `--experts-link-hover-color` | `--experts-link-color` |
| `--experts-link-font-size` | `0.875rem` |
| `--experts-link-decoration` | Underlined on hover only. A value holds at rest and on hover; at rest, an `<a>` keeps your page's own |

### Titles

| Variable | Default |
| --- | --- |
| `--experts-title-font-size` | `2.25rem` |
| `--experts-title-font-weight` | `400` |
| `--experts-title-letter-spacing` | `-0.025em` |
| `--experts-title-line-height` | `0.9` |
| `--experts-heading-font-size` | `1.0625rem` |
| `--experts-heading-font-weight` | `500` |

`title` is a page's title, `heading` a section's.

### Fields

| Variable | Default |
| --- | --- |
| `--experts-input-padding` | `9px 12px` |
| `--experts-input-background` | `--experts-color-field` |
| `--experts-input-border-color` | `--experts-color-border` |
| `--experts-input-radius` | `--experts-radius` |
| `--experts-chat-box-radius` | `--experts-input-radius`, on the box around the chat's message |
| `--experts-input-focus-border-color` | `--experts-color-border` |
| `--experts-input-focus-shadow` | A 2px ring in `--experts-color-focus`, 2px off the field |
| `--experts-field-label-font` | `--experts-font-mono` |
| `--experts-field-label-font-size` | `0.75rem` |
| `--experts-field-label-letter-spacing` | `0.08em` |
| `--experts-field-label-transform` | `uppercase` |

### Approval options

The choices of how the Expert asks before it changes something.

| Variable | Default |
| --- | --- |
| `--experts-option-gap` | `4px` between options |
| `--experts-option-padding` | `10px 0` |
| `--experts-option-border` | None |
| `--experts-option-radius` | `--experts-radius` |
| `--experts-option-selected-border-color` | `--experts-color-accent`, once there is a border |

### Errors

| Variable | Default |
| --- | --- |
| `--experts-error-text` | `--experts-color-error` |
| `--experts-error-background` | None |
| `--experts-error-border` | A 2px line on the left, in `--experts-color-error`. A value goes on every side |
| `--experts-error-radius` | `0` |
| `--experts-error-padding` | `0 0 0 12px` |
| `--experts-error-font-size` | `0.875rem` |
