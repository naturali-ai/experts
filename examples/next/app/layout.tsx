import type { ReactNode } from 'react';
import { Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import '@naturali/experts-ui/styles.css';
import './globals.css';

const instrument = Instrument_Sans({ variable: '--font-instrument', subsets: ['latin'] });
const jetbrainsMono = JetBrains_Mono({ variable: '--font-jetbrains-mono', subsets: ['latin'] });

export const metadata = { title: 'Experts example' };

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="en" className={`${instrument.variable} ${jetbrainsMono.variable}`}>
    <body>{children}</body>
  </html>
);

export default RootLayout;
