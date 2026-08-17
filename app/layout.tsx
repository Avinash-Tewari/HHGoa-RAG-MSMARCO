import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Voice RAG Model | HH Goa 2026 Task 2',
  description: 'Voice-Enabled Retrieval-Augmented Generation System built on ai4bharat/MSMARCO-XI with Sarvam AI/ElevenLabs STT, sub-200ms latency vector retrieval, P50/P70/P100 telemetry, model harness, and guardrails.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 min-h-screen antialiased selection:bg-sky-500 selection:text-white">
        {children}
      </body>
    </html>
  );
}
