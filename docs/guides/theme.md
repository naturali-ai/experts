# Theme

Paper, ink and one accent, with square corners. Set the CSS variables on
`:root` or on any parent of the components:

```css
:root {
  --experts-font: var(--font-inter), sans-serif;
  --experts-font-display: var(--font-instrument), serif;
  --experts-font-mono: var(--font-plex-mono), monospace;
  --experts-color-accent: #d9482b;
  --experts-color-background: #fafaf7;
  --experts-color-text: #111111;
  --experts-radius: 0;
}
```

The theme names Inter, Instrument Serif and IBM Plex Mono and falls back to
system faces. Load the fonts yourself and point the variables at them; in
Next.js, with `next/font`:

```tsx
// app/layout.tsx
import { IBM_Plex_Mono, Instrument_Serif, Inter } from 'next/font/google';
import '@naturali/experts-ui/styles.css';

const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });
const instrument = Instrument_Serif({
  variable: '--font-instrument',
  subsets: ['latin'],
  weight: '400',
});
const plexMono = IBM_Plex_Mono({
  variable: '--font-plex-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${instrument.variable} ${plexMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
```

The colors, fonts and measures are at the top of `styles.css` in the package.

## Shape of the parts

These variables have no value until you set one. Without it, a part keeps the
default below, which follows the colors and the radius of the theme.

```css
:root {
  --experts-button-padding: 0.55rem 1.15rem;
  --experts-button-radius: 999px;
  --experts-link-decoration: underline;
  --experts-option-border: 1px solid #d0d0cb;
  --experts-option-padding: 0.75rem 0.9rem;
}
```

### Buttons

| Variable | Default |
| --- | --- |
| `--experts-button-padding` | `14px 24px`; `10px 18px` on a case's footer and a credit package |
| `--experts-button-radius` | `--experts-radius` |
| `--experts-button-font-size` | The text around it |
| `--experts-button-font-weight` | `500` |
| `--experts-button-border` | None |
| `--experts-button-hover-background` | `--experts-color-inverse` |
| `--experts-button-danger-background` | `--experts-color-error` |
| `--experts-button-danger-text` | `--experts-color-accent-text` |
| `--experts-button-danger-border` | `--experts-button-border` |
| `--experts-button-danger-hover-background` | `--experts-button-danger-background`, a shade towards `--experts-color-text` |

The chat's send button keeps its own size.

### Text links

| Variable | Default |
| --- | --- |
| `--experts-link-color` | `--experts-color-text` |
| `--experts-link-hover-color` | `--experts-link-color` |
| `--experts-link-font-size` | `0.875rem` |
| `--experts-link-decoration` | Underlined on hover only. A value holds at rest and on hover; at rest, an `<a>` keeps your page's own |

### Titles

| Variable | Default |
| --- | --- |
| `--experts-title-font-size` | `2.25rem` |
| `--experts-title-font-weight` | `400` |
| `--experts-title-letter-spacing` | The text around it |
| `--experts-title-line-height` | `1.1` |
| `--experts-heading-font-size` | `1.125rem` |
| `--experts-heading-font-weight` | `600` |

`title` is a page's title, `heading` a section's.

### Fields

| Variable | Default |
| --- | --- |
| `--experts-input-padding` | `12px` |
| `--experts-input-background` | `--experts-color-field` |
| `--experts-input-border-color` | `--experts-color-rule` |
| `--experts-input-radius` | `--experts-radius` |
| `--experts-chat-box-radius` | `--experts-input-radius`, on the box around the chat's message |
| `--experts-input-focus-border-color` | `--experts-color-border` |
| `--experts-input-focus-shadow` | A 3px ring in `--experts-color-focus` |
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
| `--experts-error-border` | A 2px line on the left, in `--experts-color-accent`. A value goes on every side |
| `--experts-error-radius` | `0` |
| `--experts-error-padding` | `0 0 0 12px` |
| `--experts-error-font-size` | `0.875rem` |
