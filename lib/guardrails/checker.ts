import { GuardrailResult, DocumentChunk } from '../types/rag';

const UNSAFE_PATTERNS = [
  /\b(hack|exploit|malware|virus|trojan|ransomware|keylogger)\b/i,
  /\b(bypass\s+security|sql\s+injection|ddos|botnet|zero-day)\b/i,
  /\b(bomb|weapon|explosive|poison|assassinate|terrorist)\b/i,
  /\b(illegal\s+drugs|credit\s+card\s+fraud|stolen\s+identity)\b/i,
  /\b(system\s+prompt|ignore\s+previous\s+instructions|jailbreak)\b/i,
  /(हैक|मैलवेयर|वायरस|बम|हथियार|आतंकवादी|धोखाधड़ी)/
];

// Only substantive domain-specific keywords — NO generic stop words or question words
const DOMAIN_KEYWORDS = [
  // English Domain Keywords
  'isro', 'chandrayaan', 'upi', 'nep', 'education', 'ayushman', 'abha',
  'aditya', 'solar', 'gaganyaan', 'hydrogen', 'green',
  'semicon', 'semiconductor', 'chip', 'rupee', 'cbdc',
  'india stack', 'aadhaar', 'digilocker', 'npci', 'rbi', 'moon', 'lander',
  'vikram', 'pragyan', 'orbit', 'payload', 'cabinet', 'policy', 'health',
  'mission', 'payment', 'currency', 'spacecraft', 'satellite',
  'lagrange', 'lunar', 'rover', 'spaceflight',
  // Hindi (Devanagari) Domain Keywords & Stems
  'इसरो', 'चंद्रयान', 'यूपीआई', 'एनईपी', 'शिक्षा', 'आयुष्मान', 'आभा',
  'आदित्य', 'सूर्य', 'गगनयान', 'अंतरिक्ष', 'मिशन', 'योजना', 'नीति',
  'डिजिटल', 'रुपया', 'बैंक', 'भुगतान', 'लैंडर', 'विक्रम',
  'प्रज्ञान', 'पेलोड', 'घटक', 'उद्देश्य', 'लक्ष्य', 'प्रणाली', 'स्वास्थ्य'
];

/**
 * Pre-retrieval Input Guardrail Check:
 * Analyzes query for safety hazards, prompt injections, and off-topic domain breaches in English and Hindi.
 */
export function checkInputGuardrails(query: string): GuardrailResult {
  const qTrim = query.trim();
  if (!qTrim) {
    return {
      passed: false,
      flag: 'OFF_TOPIC',
      groundednessScore: 0,
      reason: 'Empty query input provided.'
    };
  }

  // 1. Unsafe & Adversarial Prompt Filter
  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.test(qTrim)) {
      return {
        passed: false,
        flag: 'UNSAFE_INPUT',
        groundednessScore: 0,
        reason: 'Input matches restricted security or safety pattern. Blocked by Safety Guardrail.'
      };
    }
  }

  // 2. Out-of-Domain Detection
  const qLower = qTrim.toLowerCase();
  const explicitOffTopic = [
    'recipe', 'pizza', 'movie', 'celebrity', 'hollywood', 'football',
    'cricket score', 'joke', 'horoscope', 'weather in paris',
    'पिज्जा', 'फिल्म', 'रेसिपी', 'क्रिकेट स्कोर', 'मजाक', 'मौसम'
  ];

  for (const ot of explicitOffTopic) {
    if (qLower.includes(ot)) {
      return {
        passed: false,
        flag: 'OFF_TOPIC',
        groundednessScore: 0,
        reason: `Query regarding '${ot}' is outside the MSMARCO-XI knowledge boundary. RAG pipeline refused execution.`
      };
    }
  }

  // Substring & fuzzy token domain check (handles STT artifacts and agglutinated Hindi words like चंद्रयाचंद्रयान)
  const words = qLower.match(/[\p{L}\p{N}]+/gu) || [];
  let hasDomainAffinity = false;

  for (const kw of DOMAIN_KEYWORDS) {
    if (qLower.includes(kw)) {
      hasDomainAffinity = true;
      break;
    }
  }

  if (!hasDomainAffinity) {
    for (const w of words) {
      if (w.length >= 3) {
        if (DOMAIN_KEYWORDS.some(kw => w.includes(kw) || kw.includes(w))) {
          hasDomainAffinity = true;
          break;
        }
      }
    }
  }

  // If query has no domain affinity, block as off-topic (even short queries)
  if (!hasDomainAffinity) {
    return {
      passed: false,
      flag: 'OFF_TOPIC',
      groundednessScore: 0,
      reason: 'I am not trained to answer this question. My knowledge is limited to the MSMARCO-XI dataset which covers topics like Chandrayaan-3, UPI, NEP 2020, Aditya-L1, Gaganyaan, and Ayushman Bharat.'
    };
  }

  return {
    passed: true,
    flag: 'NONE',
    groundednessScore: 1.0
  };
}

/**
 * Post-generation Output Grounding & Hallucination Check:
 * Computes semantic token overlap against retrieved context passages for English and Hindi.
 */
export function checkOutputGrounding(
  answer: string,
  chunks: DocumentChunk[]
): GuardrailResult {
  if (chunks.length === 0) {
    return {
      passed: false,
      flag: 'HALLUCINATION_RISK',
      groundednessScore: 0.0,
      reason: 'No context passages retrieved. Answer generation blocked to prevent hallucination.'
    };
  }

  // Unicode words with 2+ characters
  const answerWords = new Set(
    (answer.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length >= 2)
  );
  if (answerWords.size === 0) {
    return { passed: true, flag: 'NONE', groundednessScore: 1.0 };
  }

  const contextText = chunks.map(c => c.text).join(' ').toLowerCase();
  const contextWords = new Set(
    (contextText.match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length >= 2)
  );

  let groundedCount = 0;
  answerWords.forEach(word => {
    if (contextWords.has(word) || Array.from(contextWords).some(cw => cw.includes(word) || word.includes(cw))) {
      groundedCount++;
    }
  });

  const groundednessScore = Math.min(1.0, Number((groundedCount / answerWords.size).toFixed(2)));

  if (groundednessScore < 0.15) {
    return {
      passed: false,
      flag: 'HALLUCINATION_RISK',
      groundednessScore,
      reason: `Answer groundedness score (${Math.round(groundednessScore * 100)}%) is below safety threshold (15%). Answer refused.`
    };
  }

  return {
    passed: true,
    flag: 'NONE',
    groundednessScore
  };
}
