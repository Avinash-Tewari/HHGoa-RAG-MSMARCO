import type { Metadata } from 'next';
import { Literata, Public_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const display = Literata({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600'],
  variable: '--font-display-loaded',
  display: 'swap',
});

const body = Public_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-body-loaded',
  display: 'swap',
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono-loaded',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Voice RAG Model | HH Goa 2026 Task 2',
  description:
    'Voice-Enabled Retrieval-Augmented Generation System built on ai4bharat/MSMARCO-XI with Sarvam AI/ElevenLabs STT, sub-200ms latency vector retrieval, P50/P70/P100 telemetry, model harness, and guardrails.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="bg-paper-100 text-paper-ink min-h-screen antialiased buoy-faceplate"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
