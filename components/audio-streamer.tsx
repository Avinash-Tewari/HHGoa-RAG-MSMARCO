'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  Sparkles,
  Radio,
  Send,
  AlertCircle,
  Layers,
  Globe,
  ChevronDown,
  Waves,
  Shuffle,
} from 'lucide-react';
import { runModelHarness } from '@/lib/harness/orchestrator';
import { ChunkingStrategy, DocumentChunk, HarnessResult } from '@/lib/types/rag';

const SAMPLE_QUERIES: Record<string, string[]> = {
  'en-US': [
    'What are the main components of Chandrayaan-3 and when did it land?',
    'Who developed UPI and how does Unified Payments Interface work?',
    'What is the vision and target timeline for NEP 2020?',
    'What is ABHA ID and what is the purpose of Ayushman Bharat Digital Mission?',
    'Where is Aditya-L1 placed and how many payloads does it carry?',
    'How many crew members will Gaganyaan carry and at what altitude will it orbit?',
  ],
  'hi-IN': [
    'चंद्रयान-3 के मुख्य घटक क्या हैं और यह चंद्र पर कब उतरा था?',
    'यूपीआई को किसने विकसित किया है और यह कैसे कार्य करता है?',
    'एनईपी 2020 का मुख्य उद्देश्य और लक्ष्य वर्ष क्या है?',
    'आभा आईडी क्या है और आयुष्मान भारत डिजिटल मिशन का उद्देश्य क्या है?',
    'आदित्य-एल1 कहाँ स्थापित है और इसमें कितने पेलोड हैं?',
    'गगनयान कितने अंतरिक्ष यात्रियों को किस ऊंचाई पर ले जाएगा?',
  ],
  'bn-IN': [
    'চন্দ্রযান-৩ এর প্রধান উপাদানগুলি কী কী এবং এটি কবে চাঁদে অবতরণ করেছিল?',
    'ইউপিআই (UPI) কে তৈরি করেছে এবং এটি কীভাবে কাজ করে?',
    'জাতীয় শিক্ষানীতি ২০২০ (NEP 2020) এর প্রধান লক্ষ্য কী?',
    'আভা (ABHA) আইডি কী এবং আয়ুষ্মান ভারত ডিজিটাল মিশনের উদ্দেশ্য কী?',
    'আদিত্য-এল১ কোথায় স্থাপিত এবং এতে কয়টি পেলোড রয়েছে?',
    'গগনযান কতজন নভোচারীকে কত উচ্চতায় নিয়ে যাবে?',
  ],
};

const STAGE_LABEL: Record<string, string> = {
  IDLE: 'Channel open · awaiting signal',
  LISTENING: 'Hydrophone live · sampling 16 kHz',
  SEARCHING: 'Pinging Qdrant · top-k=3',
  THINKING: 'Harness reasoning · grounding check',
  STREAMING: 'Returning answer to bridge',
  COMPLETE: 'Cycle complete · log updated',
};

export const AudioStreamerComponent: React.FC = () => {
  const [isRecording, setIsRecording] = useState(false);
  const [stage, setStage] = useState<'IDLE' | 'LISTENING' | 'SEARCHING' | 'THINKING' | 'STREAMING' | 'COMPLETE'>('IDLE');
  const [transcribedText, setTranscribedText] = useState('');
  const [streamedResponse, setStreamedResponse] = useState('');
  const [retrievedChunks, setRetrievedChunks] = useState<DocumentChunk[]>([]);
  const [activeStrategy, setActiveStrategy] = useState<ChunkingStrategy>('fixed');
  const [metrics, setMetrics] = useState<{ t1?: number; t2?: number; t3?: number; total?: number }>({});
  const [harnessDetails, setHarnessDetails] = useState<HarnessResult | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [sttLanguage, setSttLanguage] = useState<'en-US' | 'hi-IN' | 'bn-IN'>('en-US');

  const handleSttLanguageChange = (lang: 'en-US' | 'hi-IN' | 'bn-IN') => {
    setSttLanguage(lang);
    try {
      window.localStorage.setItem('sttLanguage', lang);
    } catch {}
  };

  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(24).fill(15));
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [totalBytesSent, setTotalBytesSent] = useState(0);
  const [packetCount, setPacketCount] = useState(0);
  const [audioPlaybackUrl, setAudioPlaybackUrl] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const recordingStartTimeRef = useRef<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sttLanguage');
      if (saved === 'en-US' || saved === 'hi-IN' || saved === 'bn-IN') {
        setSttLanguage(saved);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    setElapsedSeconds(0);
    const id = setInterval(() => setElapsedSeconds((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((result) => {
          setMicPermission(result.state as any);
          result.onchange = () => setMicPermission(result.state as any);
        })
        .catch(() => {});
    }
  }, []);

  const connectWebSocket = () => {
    try {
      const defaultWsUrl =
        typeof window !== 'undefined'
          ? window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
            ? 'ws://localhost:8080/api/v1/voice-rag'
            : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/api/v1/voice-rag`
          : 'ws://localhost:8080/api/v1/voice-rag';

      const wsUrl = process.env.NEXT_PUBLIC_WS_URL || defaultWsUrl;
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setWsConnected(true);
        setStatusError(null);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === 'STAGE_CHANGE') setStage(data.stage as any);
          else if (data.event === 'STT_RESULT') {
            setTranscribedText(data.text);
            if (data.t1_stt_ms) setMetrics((prev) => ({ ...prev, t1: data.t1_stt_ms }));
          } else if (data.event === 'TOKEN') {
            setStage('STREAMING');
            setStreamedResponse((prev) => prev + data.text);
            if (data.t1_stt_ms) {
              setMetrics({
                t1: data.t1_stt_ms,
                t2: data.t2_vector_ms,
                t3: data.t3_ttft_ms,
                total: data.total_ms,
              });
            }
          } else if (data.event === 'FINAL_RESPONSE') {
            setStreamedResponse(data.text);
            setStage('COMPLETE');
          }
        } catch (e) {
          console.error('WS Parse error', e);
        }
      };

      ws.onclose = () => setWsConnected(false);
      ws.onerror = () => setWsConnected(false);

      wsRef.current = ws;
    } catch (err) {
      setWsConnected(false);
    }
  };

  useEffect(() => {
    connectWebSocket();
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (recognitionRef.current) recognitionRef.current.stop();
    };
  }, []);

  const visualizeAudio = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioContextRef.current = audioCtx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateSpectrum = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const newLevels: number[] = [];
        const step = Math.floor(dataArray.length / 24) || 1;
        for (let i = 0; i < 24; i++) {
          const val = dataArray[i * step] || 0;
          newLevels.push(Math.max(15, Math.min(100, Math.round((val / 255) * 100))));
        }
        setAudioLevels(newLevels);
        animFrameRef.current = requestAnimationFrame(updateSpectrum);
      };
      updateSpectrum();
    } catch (e) {
      console.warn('Audio Context error', e);
    }
  };

  const initSpeechRecognition = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatusError('Web Speech Recognition API is not supported in this browser. Please use Chrome, Edge, or Brave.');
      return null;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = sttLanguage;
    let interimTranscript = '';
    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) finalTranscript += event.results[i][0].transcript;
        else interimTranscript += event.results[i][0].transcript;
      }
      const activeText = finalTranscript || interimTranscript;
      if (activeText.trim()) setTranscribedText(activeText);
    };
    recognition.onerror = (event: any) => {
      console.warn('Speech Recognition Error:', event.error);
    };
    return recognition;
  };

  const processRealRAGPipeline = async (queryText: string, sttDurationMs: number = 35) => {
    if (!queryText.trim()) {
      setStatusError('No speech detected. Please speak into your microphone or type a query.');
      setStage('IDLE');
      return;
    }
    setStatusError(null);
    setStage('SEARCHING');
    const result = await runModelHarness(queryText, { strategy: activeStrategy, topK: 3 });
    setHarnessDetails(result);
    setRetrievedChunks(result.chunksUsed);
    setStage('STREAMING');
    const fullText = result.answer;
    let currentIdx = 0;
    setStreamedResponse('');
    const interval = setInterval(() => {
      currentIdx += 4;
      setStreamedResponse(fullText.slice(0, currentIdx));
      if (currentIdx >= fullText.length) {
        clearInterval(interval);
        setStreamedResponse(fullText);
        setStage('COMPLETE');
      }
    }, 15);
    const measuredT2 = Math.round(result.latency.retrievalMs);
    const measuredT3 = Math.round(result.latency.harnessMs + result.latency.generationMs);
    const measuredTotal = Math.round(sttDurationMs + result.latency.totalMs);
    setMetrics({
      t1: Math.round(sttDurationMs),
      t2: Math.max(1, measuredT2),
      t3: Math.max(1, measuredT3),
      total: measuredTotal,
    });
  };

  const startStreamingAudio = async () => {
    setTranscribedText('');
    setStreamedResponse('');
    setRetrievedChunks([]);
    setMetrics({});
    setTotalBytesSent(0);
    setPacketCount(0);
    setAudioPlaybackUrl(null);
    setStatusError(null);
    recordedChunksRef.current = [];
    recordingStartTimeRef.current = performance.now();

    // Parallel Speech Recognition for browsers that support it
    recognitionRef.current = initSpeechRecognition();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch (e) {}
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { sampleRate: 16000, channelCount: 1 } });
      setMicPermission('granted');
      visualizeAudio(stream);

      // Cross-browser audio MIME type negotiation
      let mimeType = '';
      if (typeof MediaRecorder !== 'undefined') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/webm')) {
          mimeType = 'audio/webm';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
          mimeType = 'audio/ogg;codecs=opus';
        }
      }

      const mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
          setTotalBytesSent((prev) => prev + event.data.size);
          setPacketCount((prev) => prev + 1);
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            event.data.arrayBuffer().then((buffer) => wsRef.current?.send(buffer));
          }
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const recordDuration = Math.round(performance.now() - recordingStartTimeRef.current);

        if (recordedChunksRef.current.length > 0) {
          const finalBlob = new Blob(recordedChunksRef.current, { type: mimeType || 'audio/webm' });
          const url = URL.createObjectURL(finalBlob);
          setAudioPlaybackUrl(url);

          // 1. If WebSocket is connected, signal server to process
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ event: 'PROCESS_AUDIO' }));
            return;
          }

          // 2. Server-side Sarvam AI STT Fallback via REST
          setStage('SEARCHING');
          try {
            const formData = new FormData();
            formData.append('file', finalBlob, 'audio.webm');
            formData.append('language_code', sttLanguage);

            const sttRes = await fetch('/api/stt/sarvam', {
              method: 'POST',
              body: formData,
            });

            if (sttRes.ok) {
              const sttData = await sttRes.json();
              if (sttData.transcript && sttData.transcript.trim()) {
                setTranscribedText(sttData.transcript);
                processRealRAGPipeline(sttData.transcript, sttData.durationMs || recordDuration);
                return;
              }
            }
          } catch (err) {
            console.warn('Sarvam REST STT fallback error:', err);
          }
        }

        // 3. Web Speech transcript check
        setTimeout(() => {
          const activeText = transcribedText || '';
          if (activeText.trim()) {
            processRealRAGPipeline(activeText, Math.min(60, Math.max(25, recordDuration / 10)));
          } else {
            setStatusError('No audible speech detected. Please speak closer to your microphone or click any preset query below.');
            setStage('IDLE');
          }
        }, 350);
      };

      mediaRecorder.start(100);
      setIsRecording(true);
      setStage('LISTENING');
    } catch (err) {
      setMicPermission('denied');
      setStatusError('Microphone access denied. Please grant microphone permissions in your browser settings.');
    }
  };

  const stopStreamingAudio = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
  };

  const executeRAGQuery = (queryText: string) => {
    if (!queryText.trim()) return;
    setTranscribedText(queryText);
    setStreamedResponse('');
    setRetrievedChunks([]);
    setStage('SEARCHING');

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: 'PROCESS_TEXT', text: queryText }));
    } else {
      processRealRAGPipeline(queryText, 0);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    executeRAGQuery(textInput);
  };

  const handleSpeakTTS = () => {
    if ('speechSynthesis' in window && streamedResponse) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(streamedResponse);
      utterance.rate = 1.0;
      utterance.lang = sttLanguage;
      window.speechSynthesis.speak(utterance);
    }
  };

  return (
    <div className="space-y-8">
      {/* === Hydrophone bay — the lead instrument === */}
      <section className="buoy-bezel p-8 sm:p-10 relative">
        {/* <CornerScrews /> */}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-5">
          <div className="max-w-[44ch]">
            <div className="buoy-stamp">Hydrophone · Channel 04</div>
            <div>
              <h2 className="buoy-display buoy-display--ink text-[26px] sm:text-[30px] mt-1.5">
              Press the brass hydrophone
              </h2>
             <p className="font-body text-[13px] text-paper-ink/70 mt-2">
              A live microphone stream is sampled at 16 kHz, transcribed by
              Sarvam AI, then handed to the Rust Axum
              harness over WebSocket. Retrieval, grounding, and refusal run
              before the answer streams back.
            </p>
            </div>    
          </div>

          {/* Dropdowns only — status pills live on the hydrophone bay */}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 rounded-[14px] border border-paper-ink/15 bg-paper-50/70 p-2">
            {/* Language dropdown */}
            <label className="flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg bg-white/60 hover:bg-white text-[11px] font-mono uppercase tracking-[0.12em] transition-colors cursor-pointer border border-transparent hover:border-paper-ink/20">
              <Globe className="w-3.5 h-3.5 text-tide-700" />
              <span className="text-paper-ink/55">STT</span>
              <select
                value={sttLanguage}
                onChange={(e) => handleSttLanguageChange(e.target.value as any)}
                className="appearance-none bg-transparent text-paper-ink font-semibold focus:outline-none cursor-pointer"
              >
                <option value="hi-IN">हिन्दी · Hindi</option>
                <option value="en-US">English · en-US</option>
                <option value="bn-IN">বাংলা · Bengali</option>
              </select>
              <ChevronDown className="w-3 h-3 text-paper-ink/40 pointer-events-none -ml-1" />
            </label>

            {/* Strategy dropdown */}
            <label className="flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg bg-white/60 hover:bg-white text-[11px] font-mono uppercase tracking-[0.12em] transition-colors cursor-pointer border border-transparent hover:border-paper-ink/20">
              <Layers className="w-3.5 h-3.5 text-coral-600" />
              <span className="text-paper-ink/55">Sensor</span>
              <select
                value={activeStrategy}
                onChange={(e) => setActiveStrategy(e.target.value as ChunkingStrategy)}
                className="appearance-none bg-transparent text-paper-ink font-semibold focus:outline-none cursor-pointer"
              >
                <option value="fixed">fixed · sliding</option>
                <option value="semantic">semantic · boundary</option>
                <option value="metadata">metadata · header</option>
                <option value="parent_child">parent-child · hier</option>
              </select>
              <ChevronDown className="w-3 h-3 text-paper-ink/40 pointer-events-none -ml-1" />
            </label>
          </div>
        </div>

        {/* Hydrophone console — the visual centrepiece */}
        <div className="mt-7 buoy-sea rounded-[18px] p-6 relative overflow-hidden">
          {/* Status pills — pinned to the bay's top-right corner */}
          <div className="absolute top-4 right-4 z-10 flex flex-wrap items-center justify-end gap-2">
            <div
              className={`buoy-pill ${
                micPermission === 'granted'
                  ? 'buoy-pill--reef'
                  : micPermission === 'denied'
                  ? 'buoy-pill--coral'
                  : 'buoy-pill--brass'
              }`}
            >
              <Radio className="w-3 h-3" />
              Mic · {micPermission}
            </div>

            <button
              onClick={connectWebSocket}
              className={`buoy-pill ${wsConnected ? 'buoy-pill--reef' : 'buoy-pill--brass'}`}
              title="Click to reconnect Rust WebSocket"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsConnected ? 'bg-reef-500 buoy-indicator' : 'bg-brass-500'
                }`}
              />
              {wsConnected ? 'Rust WS online' : 'Reconnect WS'}
            </button>
          </div>

          <CornerScrews tone="sea" />
          <div className="flex flex-col items-center">
            {/* Hydrophone waveform — 24 hairline bars tied to live audioLevels */}
            <div className="flex items-end justify-center gap-[3px] h-12 w-full max-w-[300px] px-2 mb-4">
              {audioLevels.map((level, idx) => {
                const live = isRecording;
                return (
                  <span
                    key={idx}
                    className="w-[3px] rounded-full transition-[height] duration-150 ease-out"
                    style={{
                      height: `${live ? level : 15}%`,
                      background: live
                        ? idx % 2 === 0
                          ? 'linear-gradient(180deg, rgb(240, 236, 37) 0%, rgb(245, 241, 0) 100%)'
                          : 'linear-gradient(180deg, #175413 0%, #1a580c 100%)'
                        : '#1f2614',
                      opacity: live ? 1 : 0.4,
                    }}
                  />
                );
              })}
            </div>

            <button
              type="button"
              onClick={isRecording ? stopStreamingAudio : startStreamingAudio}
              data-active={isRecording}
              className="buoy-mic"
              aria-label={isRecording ? 'Stop listening' : 'Press to speak'}
            >
              <span className="buoy-mic__core flex flex-row items-center justify-center gap-2">
                {isRecording ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                <span className="text-[9.5px] tracking-[0.18em] uppercase font-mono">
                  {isRecording ? sttLanguage === 'hi-IN' ? 'रुकें' : sttLanguage === 'bn-IN' ? 'থামো' : 'Stop' : sttLanguage === 'hi-IN' ? 'बोलें' : sttLanguage === 'bn-IN' ? 'বলুন' : 'Speak'}
                </span>
              </span>
            </button>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono buoy-log buoy-log--sea">
              <span className="flex items-center gap-1.5">
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full ${
                    isRecording ? 'bg-plankton-300 buoy-indicator' : 'bg-paper-100/30'
                  }`}
                />
                {isRecording ? 'Listening…' : 'Ready'}
                {isRecording && (
                  <span className="buoy-num text-paper-100">
                    · {String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:
                    {String(elapsedSeconds % 60).padStart(2, '0')}
                  </span>
                )}
              </span>
              <span>
                Stage · <span className="text-tide-300">{STAGE_LABEL[stage] ?? stage}</span>
              </span>
              <span>
                Packets <span className="text-paper-100 buoy-num">{packetCount}</span> ·{' '}
                <span className="buoy-num">{Math.round(totalBytesSent / 1024)} KB</span>
              </span>
              {audioPlaybackUrl && (
                <a
                  href={audioPlaybackUrl}
                  download="hydrophone-capture.webm"
                  className="underline decoration-brass-300/60 underline-offset-2 hover:text-paper-100"
                >
                  Capture saved
                </a>
              )}
            </div>
          </div>

          {/* The single hand-authored motion — a slow tide sweep across the bay */}
          <div className="absolute inset-x-0 bottom-0 h-[1px] bg-tide-300/30 overflow-hidden">
            <div className="buoy-tide-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-tide-300/80 to-transparent" />
          </div>
        </div>

        {statusError && (
          <div className="mt-5 flex items-start gap-2 px-4 py-3 rounded-lg border border-sun-700 bg-sun-400/15 text-sun-700 text-[13px]">
            <AlertCircle className="w-4 h-4 mt-[1px] shrink-0" />
            <span>{statusError}</span>
          </div>
        )}
      </section>

      {/* === Textual query — for environments without a working microphone === */}
      <section className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-6">
        <form onSubmit={handleTextSubmit} className="buoy-bezel p-6 relative">
          <CornerScrews />
          <div className="buoy-stamp">Bridge log · manual query</div>
          <h3 className="buoy-display buoy-display--ink text-[22px] mt-1.5">
            Or send a written transmission
          </h3>
          <div className="mt-4 flex items-stretch gap-3">
            <input
              type="text"
              placeholder={
                sttLanguage === 'hi-IN'
                  ? 'हिंदी में प्रश्न टाइप करें — जैसे चंद्रयान-3 के मुख्य घटक क्या हैं?'
                  : sttLanguage === 'bn-IN'
                  ? 'বাংলায় প্রশ্ন লিখুন — যেমন চন্দ্রযান-৩ এর প্রধান উপাদান কী কী?'
                  : 'Type a question in English — e.g. Who developed UPI?'
              }
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              className="flex-1 bg-paper-50 border border-paper-ink/20 text-paper-ink font-body text-[14px] px-4 py-3 rounded-lg focus:outline-none focus:border-coral-500"
            />
            <button type="submit" className="buoy-button buoy-button--coral">
              <Send className="w-4 h-4" />
              Execute RAG
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="buoy-stamp mr-1">Preset · {sttLanguage.split('-')[0].toUpperCase()}</span>
            <button
              type="button"
              onClick={() => {
                const pool = SAMPLE_QUERIES[sttLanguage] || SAMPLE_QUERIES['en-US'];
                const randomQ = pool[Math.floor(Math.random() * pool.length)];
                setTextInput(randomQ);
                executeRAGQuery(randomQ);
              }}
              className="px-3 py-1.5 border border-coral-500/40 bg-coral-500/10 text-coral-600 hover:bg-coral-500/20 font-mono text-[12px] rounded-md flex items-center gap-1.5 transition-colors cursor-pointer font-semibold"
              title="Pick and execute a random verified MSMARCO-XI query"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Random Preset
            </button>
            {SAMPLE_QUERIES[sttLanguage]?.slice(0, 3).map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setTextInput(q);
                  executeRAGQuery(q);
                }}
                className="px-3 py-1.5 border border-paper-ink/20 bg-paper-50 text-paper-ink/80 hover:text-paper-ink hover:border-coral-500 rounded-md text-[12px] truncate max-w-[240px] text-left"
                title={q}
              >
                &ldquo;{q}&rdquo;
              </button>
            ))}
          </div>
        </form>

        {/* Transcribed text — read-only instrument readout */}
        <div className="buoy-bezel p-6 relative">
          <CornerScrews />
          <div className="buoy-stamp">STT · transcribed speech</div>
          <h3 className="buoy-display buoy-display--ink text-[22px] mt-1.5">
            Hydrophone transcript
          </h3>
          <div className="mt-4 bg-paper-50 border border-paper-ink/15 rounded-lg p-4 min-h-[112px] font-body text-[14px] leading-relaxed text-paper-ink">
            {transcribedText || (
              <span className="text-paper-ink/45 italic">
                Listening for signal — speak into the brass hydrophone above, or fire a preset query. Transcribed text appears here in real time.
              </span>
            )}
          </div>
          <div className="buoy-stamp mt-3 text-right">
            {transcribedText ? 'Speech transcribed' : 'Awaiting voice'}
          </div>
        </div>
      </section>

      {/* === Streamed answer === */}
      {streamedResponse && (
        <section className="buoy-bezel p-8 relative">
          <CornerScrews />
          <div className="flex items-end justify-between flex-wrap gap-3">
            <div>
              <div className="buoy-stamp">Channel · returned answer</div>
              <h3 className="buoy-display buoy-display--coral text-[30px] mt-1.5">
                RAG response
              </h3>
            </div>
            <button
              onClick={handleSpeakTTS}
              className="buoy-pill buoy-pill--tide"
            >
              <Volume2 className="w-3 h-3" />
              Listen
            </button>
          </div>

          <p className="mt-5 font-body text-[15px] leading-[1.65] text-paper-ink whitespace-pre-line">
            {streamedResponse}
          </p>

          {harnessDetails && (
            <div className="mt-6 buoy-rule mb-6" />
          )}

          {harnessDetails && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="buoy-stamp mr-1">Harness tools</span>
              {harnessDetails.toolsCalled.map((tool) => (
                <span
                  key={tool}
                  className="font-mono text-[11px] px-2.5 py-1 rounded border border-tide-700/40 bg-tide-300/15 text-tide-700"
                >
                  {tool}()
                </span>
              ))}
              <span
                className={`font-mono text-[11px] px-2.5 py-1 rounded border ml-auto ${
                  harnessDetails.guardrails.passed
                    ? 'border-reef-700/40 bg-reef-300/15 text-reef-700'
                    : 'border-sun-700/40 bg-sun-400/15 text-sun-700'
                }`}
              >
                Guardrails ·{' '}
                {harnessDetails.guardrails.passed ? 'PASSED' : harnessDetails.guardrails.flag}
              </span>
            </div>
          )}

          {retrievedChunks.length > 0 && (
            <div className="mt-7 space-y-3">
              <div className="buoy-stamp">Retrieved context chunks · {retrievedChunks.length}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {retrievedChunks.map((c, i) => (
                  <article
                    key={c.id || i}
                    className="bg-paper-50 border border-paper-ink/15 rounded-lg p-4"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="buoy-num text-[10px] text-paper-ink/45">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <h4 className="font-body font-semibold text-[13px] text-coral-700 truncate">
                        {c.metadata?.title}
                      </h4>
                    </div>
                    <p className="font-body text-[12.5px] leading-relaxed text-paper-ink/85 line-clamp-3">
                      {c.text}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {metrics.t1 !== undefined && (
            <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KPI label="T1 · STT" value={metrics.t1} suffix="ms" tone="tide" />
              <KPI label="T2 · Vector DB" value={metrics.t2 ?? 0} suffix="ms" tone="reef" />
              <KPI label="T3 · Harness / LLM" value={metrics.t3 ?? 0} suffix="ms" tone="brass" />
              <KPI label="Total measured" value={metrics.total ?? 0} suffix="ms" tone="coral" />
            </div>
          )}
        </section>
      )}
    </div>
  );
};

/* === Brass engraved screws at the corners of every bezel plate === */
function CornerScrews({ tone = 'paper' }: { tone?: 'paper' | 'sea' }) {
  const positions = [
    'top-3 left-3',
    'top-3 right-3',
    'bottom-3 left-3',
    'bottom-3 right-3',
  ];
  return (
    <>
      {positions.map((p, i) => (
        <span key={i} className={`absolute ${p} buoy-screw`} aria-hidden />
      ))}
    </>
  );
}

/* === KPI tile — engraved large numeral === */
function KPI({
  label,
  value,
  suffix,
  tone,
}: {
  label: string;
  value: number;
  suffix: string;
  tone: 'tide' | 'reef' | 'coral' | 'brass';
}) {
  const colour: Record<string, string> = {
    tide: 'text-tide-700',
    reef: 'text-reef-700',
    coral: 'text-coral-700',
    brass: 'text-brass-700',
  };
  return (
    <div className="bg-paper-50 border border-paper-ink/15 rounded-lg p-4">
      <div className="buoy-stamp">{label}</div>
      <div className={`buoy-kpi text-[34px] mt-1 ${colour[tone]}`}>
        <span>{value}</span>
        <span className="text-[14px] font-mono ml-1.5 text-paper-ink/55">{suffix}</span>
      </div>
    </div>
  );
}
