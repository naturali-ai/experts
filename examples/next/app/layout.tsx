import type { ReactNode } from 'react';
import '@naturali/experts-ui/styles.css';
import './globals.css';

export const metadata = { title: 'Experts example' };

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="en">
    <body>{children}</body>
  </html>
);

export default RootLayout;
