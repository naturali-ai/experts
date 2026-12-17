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

Every variable is at the top of `styles.css` in the package.
