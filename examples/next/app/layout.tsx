import type { ReactNode } from 'react';
import { IBM_Plex_Mono, Instrument_Serif, Inter } from 'next/font/google';
import '@naturali/experts-ui/styles.css';
import './globals.css';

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

export const metadata = { title: 'Experts example' };

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="en" className={`${inter.variable} ${instrument.variable} ${plexMono.variable}`}>
    <body>{children}</body>
  </html>
);

export default RootLayout;
