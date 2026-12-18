import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'GymOS — Fitness business, in control', description: 'Gym operations workspace' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
