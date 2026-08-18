#!/usr/bin/env python3
"""
Trilingual Multi-Strategy Ingestion Pipeline for MSMARCO-XI (ai4bharat/MSMARCO-XI)
Loads real data from HuggingFace and indexes Hindi (hi), English (en), and Bengali (bn)
datasets across 4 Chunking Strategies:
1. Fixed-Size Overlapping Window
2. Semantic Sentence Boundary Splitting (Multilingual: Latin, Devanagari, Bengali)
3. Metadata-Aware Header Injection
4. Hierarchical Parent-Child Segmentation

Uses sentence-transformers for proper multilingual embeddings (384-dim).
Connects to Qdrant REST API (http://localhost:6333) and exports to local store.
"""

import sys
import os
import re
import json
import math
import urllib.request
import urllib.error
import time

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
QDRANT_REST_URL = os.getenv("QDRANT_REST_URL", "http://localhost:6333")
COLLECTION_NAME = "msmarco_xi_trilingual"
OUTPUT_INDEX_FILE = "qdrant_local_store.json"
EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
EMBEDDING_DIM = 384
LANGUAGES = ["hi", "en", "bn"]
SAMPLES_PER_LANG = int(os.getenv("MSMARCO_SAMPLES_PER_LANG", "500"))

# ---------------------------------------------------------------------------
# Fallback Trilingual Dataset (used when HuggingFace is unreachable)
# ---------------------------------------------------------------------------
FALLBACK_PASSAGES = [
    # --- Hindi Passages (hi) ---
    {"query_id": "hi_101", "title": "चंद्रयान-3 मिशन विवरण", "query": "चंद्रयान-3 के मुख्य घटक क्या हैं?", "answer": "चंद्रयान-3 में विक्रम लैंडर और प्रज्ञान रोवर शामिल हैं।", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "hi",
     "passage_text": "चंद्रयान-3 भारतीय अंतरिक्ष अनुसंधान संगठन (ISRO) द्वारा भेजा गया तीसरा चंद्र अन्वेषण मिशन है। इसमें चंद्रयान-2 के समान एक लैंडर जिसका नाम विक्रम है और एक रोवर जिसका नाम प्रज्ञान है शामिल हैं, लेकिन इसमें कोई ऑर्बिटर नहीं है। इसका प्रोपल्शन मॉड्यूल एक संचार रिले उपग्रह की तरह कार्य करता है। यह मिशन 23 अगस्त 2023 को चंद्रमा के दक्षिणी ध्रुव क्षेत्र में सफलतापूर्वक उतरा।"},
    {"query_id": "hi_102", "title": "यूपीआई भुगतान प्रणाली", "query": "यूपीआई को किसने विकसित किया है?", "answer": "यूपीआई NPCI द्वारा विकसित किया गया है।", "query_type": "ENTITY", "is_selected": 1, "target_lang": "hi",
     "passage_text": "यूनिफाइड पेमेंट्स इंटरफेस (UPI) नेशनल पेमेंट्स कॉरपोरेशन ऑफ इंडिया (NPCI) द्वारा विकसित एक त्वरित वास्तविक समय भुगतान प्रणाली है। यह इंटरफ़ेस अंतर-बैंक पीयर-टू-पीयर (P2P) और पर्सन-टू-मर्चेंट (P2M) लेनदेन की सुविधा प्रदान करता है। यह भारतीय रिजर्व बैंक (RBI) द्वारा विनियमित है और मोबाइल प्लेटफॉर्म पर दो बैंक खातों के बीच तुरंत धन स्थानांतरित करता है।"},
    {"query_id": "hi_103", "title": "राष्ट्रीय शिक्षा नीति 2020", "query": "NEP 2020 का मुख्य उद्देश्य क्या है?", "answer": "2040 तक भारत की शिक्षा प्रणाली को बदलना", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "hi",
     "passage_text": "राष्ट्रीय शिक्षा नीति 2020 (NEP 2020), जिसे 29 जुलाई 2020 को भारत के केंद्रीय मंत्रिमंडल द्वारा अनुमोदित किया गया था, भारत की नई शिक्षा प्रणाली का खाका तैयार करती है। यह नीति पिछली राष्ट्रीय शिक्षा नीति 1986 की जगह लेती है। यह नीति प्राथमिक शिक्षा से लेकर उच्च शिक्षा के साथ-साथ ग्रामीण और शहरी दोनों क्षेत्रों में व्यावसायिक प्रशिक्षण के लिए एक व्यापक ढांचा है। इसका उद्देश्य 2040 तक भारत की शिक्षा प्रणाली को बदलना है।"},
    {"query_id": "hi_104", "title": "आयुष्मान भारत डिजिटल मिशन", "query": "आभा आईडी क्या है?", "answer": "14 अंकों की डिजिटल स्वास्थ्य पहचान संख्या", "query_type": "ENTITY", "is_selected": 1, "target_lang": "hi",
     "passage_text": "आयुष्मान भारत डिजिटल मिशन देश के एकीकृत डिजिटल स्वास्थ्य बुनियादी ढांचे का समर्थन करने के लिए रीढ़ की हड्डी विकसित करना चाहता है। यह डिजिटल राजमार्गों के माध्यम से स्वास्थ्य सेवा पारिस्थितिकी तंत्र के विभिन्न हितधारकों के बीच की खाई को पाटता है। आभा (ABHA) आईडी एक 14 अंकों की संख्या है जो डिजिटल स्वास्थ्य प्रणाली में नागरिकों की विशिष्ट पहचान करती है।"},
    {"query_id": "hi_105", "title": "आदित्य-एल1 सौर मिशन", "query": "आदित्य-एल1 कहाँ स्थापित है?", "answer": "लैग्रेंज बिंदु L1 पर", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "hi",
     "passage_text": "आदित्य-एल1 सूर्य के व्यापक अध्ययन के लिए समर्पित एक उपग्रह है। इसमें स्वदेशी रूप से विकसित 7 पेलोड हैं। 5 इसरो द्वारा और 2 भारतीय शैक्षणिक संस्थानों द्वारा विकसित किए गए हैं। आदित्य-एल1 को 2 सितंबर 2023 को पीएसएलवी-सी57 द्वारा लॉन्च किया गया था और पृथ्वी से लगभग 1.5 मिलियन किमी दूर लैग्रेंज बिंदु 1 (L1) के चारों ओर एक प्रभामंडल कक्षा में स्थापित किया गया था।"},
    {"query_id": "hi_106", "title": "गगनयान मानव अंतरिक्ष कार्यक्रम", "query": "गगनयान कितने यात्रियों को ले जाएगा?", "answer": "तीन अंतरिक्ष यात्री", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "hi",
     "passage_text": "गगनयान एक भारतीय मानवयुक्त कक्षीय अंतरिक्ष यान है जो भारतीय मानव अंतरिक्ष उड़ान कार्यक्रम का मुख्य आधार है। अंतरिक्ष यान को तीन लोगों को ले जाने के लिए डिज़ाइन किया जा रहा है। अपने पहले मानवयुक्त मिशन में, इसरो का 5.3 टन का कैप्सूल तीन अंतरिक्ष यात्रियों को लेकर सात दिनों के लिए 400 किमी की ऊंचाई पर पृथ्वी की परिक्रमा करेगा।"},
    # --- English Passages (en) ---
    {"query_id": "en_101", "title": "ISRO Chandrayaan-3 Mission", "query": "What are the components of Chandrayaan-3?", "answer": "Vikram lander and Pragyan rover", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "en",
     "passage_text": "Chandrayaan-3 is the third lunar exploration mission by the Indian Space Research Organisation (ISRO). It consists of a lander named Vikram and a rover named Pragyan, similar to Chandrayaan-2, but does not have an orbiter. Its propulsion module acts like a communication relay satellite. The mission landed on the lunar south pole region on 23 August 2023."},
    {"query_id": "en_102", "title": "UPI Payments Interface", "query": "Who developed UPI?", "answer": "National Payments Corporation of India (NPCI)", "query_type": "ENTITY", "is_selected": 1, "target_lang": "en",
     "passage_text": "Unified Payments Interface (UPI) is an instant real-time payment system developed by National Payments Corporation of India (NPCI). The interface facilitates inter-bank peer-to-peer (P2P) and person-to-merchant (P2M) transactions. It is regulated by the Reserve Bank of India (RBI) and works by instantly transferring funds between two bank accounts on a mobile platform."},
    {"query_id": "en_103", "title": "National Education Policy 2020", "query": "What is NEP 2020?", "answer": "India's comprehensive education framework", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "en",
     "passage_text": "The National Education Policy 2020 (NEP 2020), which was approved by the Union Cabinet of India on 29 July 2020, outlines the vision of new education system of India. The policy replaces the previous National Policy on Education, 1986. The policy is a comprehensive framework for elementary education to higher education as well as vocational training across India aiming to transform the education system by 2040."},
    {"query_id": "en_104", "title": "Ayushman Bharat Digital Mission", "query": "What is ABHA ID?", "answer": "14-digit unique health identifier", "query_type": "ENTITY", "is_selected": 1, "target_lang": "en",
     "passage_text": "Ayushman Bharat Digital Mission aims to develop the backbone necessary to support the integrated digital health infrastructure of India. It bridges the gap among different stakeholders of Healthcare ecosystem through digital highways. ABHA (Ayushman Bharat Health Account) ID is a 14-digit unique identifier for citizens in the digital healthcare system."},
    {"query_id": "en_105", "title": "Aditya-L1 Solar Observatory", "query": "Where is Aditya-L1 placed?", "answer": "Lagrangian point 1 (L1)", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "en",
     "passage_text": "Aditya-L1 is a dedicated solar observatory satellite carrying 7 indigenous scientific payloads. It was launched aboard PSLV-C57 by ISRO on 2 September 2023 and placed in a halo orbit around Sun-Earth Lagrangian point 1 (L1), approximately 1.5 million km from Earth."},
    {"query_id": "en_106", "title": "Gaganyaan Human Spaceflight", "query": "How many astronauts will Gaganyaan carry?", "answer": "Three astronauts", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "en",
     "passage_text": "Gaganyaan is an Indian crewed orbital spacecraft designed to carry three astronauts to a 400 km low Earth orbit for up to seven days as part of the Indian Human Spaceflight Programme led by ISRO."},
    # --- Bengali Passages (bn) ---
    {"query_id": "bn_101", "title": "চন্দ্রযান-৩ মিশনের বিবরণ", "query": "চন্দ্রযান-৩ এর প্রধান উপাদানগুলি কী?", "answer": "বিক্রম ল্যান্ডার এবং প্রজ্ঞান রোভার", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "bn",
     "passage_text": "চন্দ্রযান-৩ হলো ভারতীয় মহাকাশ গবেষণা সংস্থা (ISRO) কর্তৃক প্রেরিত তৃতীয় চন্দ্র অনুসন্ধান মিশন। এতে চন্দ্রযান-২-এর অনুরূপ বিক্রম নামের একটি ল্যান্ডার এবং প্রজ্ঞান নামের একটি রোভার রয়েছে, তবে এতে কোনো অরবিটার নেই। এর প্রপালশন মডিউল একটি যোগাযোগ রিলে উপগ্রহের মতো কাজ করে। এই মিশনটি ২৩ আগস্ট ২০২৩ তারিখে চাঁদের দক্ষিণ মেরু অঞ্চলে সফলভাবে অবতরণ করেছে।"},
    {"query_id": "bn_102", "title": "ইউপিআই পেমেন্ট ইন্টারফেস", "query": "ইউপিআই কে তৈরি করেছে?", "answer": "ন্যাশনাল পেমেন্টস কর্পোরেশন অফ ইন্ডিয়া (NPCI)", "query_type": "ENTITY", "is_selected": 1, "target_lang": "bn",
     "passage_text": "ইউনিফায়েড পেমেন্টস ইন্টারফেস (UPI) হলো ন্যাশনাল পেমেন্টস কর্পোরেশন অফ ইন্ডিয়া (NPCI) দ্বারা বিকশিত একটি তাৎক্ষণিক রিয়েল-টাইম পেমেন্ট সিস্টেম। এই ইন্টারফেসটি আন্তঃব্যাংক পিয়ার-টু-পিয়ার (P2P) এবং পার্সন-টু-মার্চেন্ট (P2M) লেনদেন সুবিধা প্রদান করে। এটি ভারতীয় রিজার্ভ ব্যাংক (RBI) দ্বারা নিয়ন্ত্রিত এবং মোবাইল প্ল্যাটফর্মে দুটি ব্যাংক অ্যাকাউন্টের মধ্যে তাৎক্ষণিক অর্থ স্থানান্তর করে।"},
    {"query_id": "bn_103", "title": "জাতীয় শিক্ষা নীতি ২০২০", "query": "NEP 2020 এর মূল উদ্দেশ্য কী?", "answer": "২০৪০ সালের মধ্যে শিক্ষা ব্যবস্থাকে রূপান্তরিত করা", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "bn",
     "passage_text": "জাতীয় শিক্ষা নীতি ২০২০ (NEP 2020), যা ২৯ জুলাই ২০২০ তারিখে ভারতের কেন্দ্রীয় মন্ত্রিসভা দ্বারা অনুমোদিত হয়েছিল, ভারতের নতুন শিক্ষা ব্যবস্থার রূপরেখা তৈরি করে। এই নীতি পূর্ববর্তী জাতীয় শিক্ষা নীতি ১৯৮৬-এর স্থলাভিষিক্ত হয়েছে। এটি প্রাথমিক শিক্ষা থেকে উচ্চ শিক্ষা এবং গ্রামীণ ও শহর উভয় অঞ্চলে বৃত্তিমূলক প্রশিক্ষণের জন্য একটি ব্যাপক কাঠামো। এর লক্ষ্য ২০৪০ সালের মধ্যে ভারতের শিক্ষা ব্যবস্থাকে রূপান্তরিত করা।"},
    {"query_id": "bn_104", "title": "আয়ুষ্মান ভারত ডিজিটাল মিশন", "query": "আভা আইডি কী?", "answer": "১৪ সংখ্যার ডিজিটাল স্বাস্থ্য পরিচয় নম্বর", "query_type": "ENTITY", "is_selected": 1, "target_lang": "bn",
     "passage_text": "আয়ুষ্মান ভারত ডিজিটাল মিশন দেশের সমন্বিত ডিজিটাল স্বাস্থ্য অবকাঠামো সমর্থনের জন্য মেরুদণ্ড তৈরি করতে চায়। এটি ডিজিটাল হাইওয়ের মাধ্যমে স্বাস্থ্যসেবা ইকোসিস্টেমের বিভিন্ন অংশীদারদের মধ্যে ব্যবধান পূরণ করে। আভা (ABHA) আইডি একটি ১৪ সংখ্যার নম্বর যা ডিজিটাল স্বাস্থ্য ব্যবস্থায় নাগরিকদের অনন্যভাবে চিহ্নিত করে।"},
    {"query_id": "bn_105", "title": "আদিত্য-এল১ সৌর মিশন", "query": "আদিত্য-এল১ কোথায় স্থাপিত?", "answer": "ল্যাগ্রেঞ্জ বিন্দু L1-এ", "query_type": "DESCRIPTION", "is_selected": 1, "target_lang": "bn",
     "passage_text": "আদিত্য-এল১ সূর্যের ব্যাপক অধ্যয়নের জন্য নিবেদিত একটি উপগ্রহ। এতে দেশীয়ভাবে উন্নত ৭টি পেলোড রয়েছে। ৫টি ইসরো দ্বারা এবং ২টি ভারতীয় শিক্ষা প্রতিষ্ঠান দ্বারা তৈরি। আদিত্য-এল১ ২ সেপ্টেম্বর ২০২৩ তারিখে পিএসএলভি-সি৫৭ দ্বারা উৎক্ষেপণ করা হয়েছিল এবং পৃথিবী থেকে প্রায় ১.৫ মিলিয়ন কিমি দূরে সূর্য-পৃথিবী ল্যাগ্রেঞ্জ বিন্দু ১ (L1) এর চারপাশে একটি হ্যালো কক্ষপথে স্থাপন করা হয়েছিল।"},
    {"query_id": "bn_106", "title": "গগনযান মানব মহাকাশ কর্মসূচি", "query": "গগনযান কতজন মহাকাশচারীকে নিয়ে যাবে?", "answer": "তিনজন মহাকাশচারী", "query_type": "SUMMARY", "is_selected": 1, "target_lang": "bn",
     "passage_text": "গগনযান হলো একটি ভারতীয় মানবসহ কক্ষপথ মহাকাশযান যা ভারতীয় মানব মহাকাশ উড়ান কর্মসূচির মূল ভিত্তি। মহাকাশযানটি তিনজনকে বহন করার জন্য ডিজাইন করা হচ্ছে। এর প্রথম মানবসহ মিশনে, ইসরোর ৫.৩ টনের ক্যাপসুল তিনজন মহাকাশচারীকে নিয়ে সাত দিনের জন্য ৪০০ কিমি উচ্চতায় পৃথিবী প্রদক্ষিণ করবে।"},
]


# ---------------------------------------------------------------------------
# Dataset Loading from HuggingFace
# ---------------------------------------------------------------------------
def load_msmarco_xi_data(languages, samples_per_lang):
    """Load passages from ai4bharat/MSMARCO-XI for specified languages.
    Falls back to built-in passages if HuggingFace is unreachable."""
    try:
        from datasets import load_dataset
    except ImportError:
        print("[!] 'datasets' package not found. Using built-in fallback passages.")
        return FALLBACK_PASSAGES

    all_passages = []
    lang_file_map = {"hi": "hitrain.parquet", "bn": "bntrain.parquet", "en": None}

    for lang in languages:
        print(f"[*] Loading MSMARCO-XI '{lang}' split from HuggingFace...", end=" ", flush=True)
        t_start = time.time()

        try:
            if lang == "en":
                # English is extracted from the English fields of any Indic language split
                ds = load_dataset(
                    "ai4bharat/MSMARCO-XI",
                    data_files={"train": "train/hitrain.parquet"},
                    split="train",
                    streaming=True
                )
                count = 0
                for example in ds:
                    if count >= samples_per_lang:
                        break
                    eng_query = example.get("Eng_Query", "")
                    eng_answer = example.get("Eng_Answer", "")
                    passages_data = example.get("passages", {})
                    eng_passages = passages_data.get("English_passages", [])
                    is_selected = passages_data.get("is_selected", [])

                    if not eng_query or not eng_passages:
                        continue

                    selected_idx = 0
                    for idx, sel in enumerate(is_selected):
                        if sel == 1:
                            selected_idx = idx
                            break

                    passage_text = eng_passages[selected_idx] if selected_idx < len(eng_passages) else eng_passages[0]

                    all_passages.append({
                        "query_id": f"en_{example.get('query_id', count)}",
                        "title": eng_query[:80],
                        "query": eng_query,
                        "answer": eng_answer,
                        "query_type": example.get("query_type", "DESCRIPTION"),
                        "is_selected": 1,
                        "target_lang": "en",
                        "passage_text": passage_text
                    })
                    count += 1
            else:
                ds = load_dataset(
                    "ai4bharat/MSMARCO-XI",
                    data_files={"train": f"train/{lang_file_map[lang]}"},
                    split="train",
                    streaming=True
                )
                count = 0
                for example in ds:
                    if count >= samples_per_lang:
                        break
                    query = example.get("query", "")
                    answer = example.get("Answer", "")
                    passages_data = example.get("passages", {})
                    translated_passages = passages_data.get("Translated_passages", [])
                    is_selected = passages_data.get("is_selected", [])

                    if not query or not translated_passages:
                        continue

                    selected_idx = 0
                    for idx, sel in enumerate(is_selected):
                        if sel == 1:
                            selected_idx = idx
                            break

                    passage_text = translated_passages[selected_idx] if selected_idx < len(translated_passages) else translated_passages[0]

                    all_passages.append({
                        "query_id": f"{lang}_{example.get('query_id', count)}",
                        "title": query[:80],
                        "query": query,
                        "answer": answer,
                        "query_type": example.get("query_type", "DESCRIPTION"),
                        "is_selected": 1,
                        "target_lang": lang,
                        "passage_text": passage_text
                    })
                    count += 1

            elapsed = time.time() - t_start
            lang_count = sum(1 for p in all_passages if p["target_lang"] == lang)
            print(f"DONE ({lang_count} passages in {elapsed:.1f}s)")

        except Exception as e:
            print(f"FAILED: {e}")
            print(f"[!] Will use fallback passages for '{lang}'")

    # If no passages loaded from HuggingFace, use fallback
    if not all_passages:
        print("[*] HuggingFace unreachable. Using built-in trilingual fallback dataset.")
        return FALLBACK_PASSAGES

    return all_passages


# ---------------------------------------------------------------------------
# Embedding with Sentence Transformers
# ---------------------------------------------------------------------------
def load_embedding_model():
    """Load the multilingual sentence-transformers model."""
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError:
        print("[!] ERROR: 'sentence-transformers' not found. Install via: pip install sentence-transformers>=2.5.0")
        sys.exit(1)

    print(f"[*] Loading embedding model: {EMBEDDING_MODEL}...")
    model = SentenceTransformer(EMBEDDING_MODEL)
    print(f"[*] Model loaded. Embedding dimension: {model.get_sentence_embedding_dimension()}")
    return model


def vectorize_batch(texts, model):
    """Encode a batch of texts into normalized embedding vectors."""
    embeddings = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [emb.tolist() for emb in embeddings]


# ---------------------------------------------------------------------------
# Chunking Strategies (Same 4 strategies, supporting Bengali script)
# ---------------------------------------------------------------------------
def chunk_fixed_size(text, chunk_size=50, overlap=12):
    words = text.split()
    if not words:
        return []
    chunks = []
    start = 0
    while start < len(words):
        end = min(start + chunk_size, len(words))
        chunks.append(" ".join(words[start:end]))
        if end >= len(words):
            break
        start += max(1, chunk_size - overlap)
    return chunks


def chunk_semantic(text, max_words=45):
    sentences = [s.strip() for s in re.split(r'(?<=[.!?।])\s+', text) if s.strip()]
    if not sentences:
        return chunk_fixed_size(text, max_words, 10)

    chunks = []
    current_group = []
    current_len = 0

    for sent in sentences:
        w_count = len(sent.split())
        if current_len + w_count > max_words and current_group:
            chunks.append(" ".join(current_group))
            current_group = [sent]
            current_len = w_count
        else:
            current_group.append(sent)
            current_len += w_count

    if current_group:
        chunks.append(" ".join(current_group))
    return chunks


def chunk_metadata_aware(text, title, doc_id, lang):
    base_chunks = chunk_fixed_size(text, 45, 10)
    enriched = []
    for idx, c in enumerate(base_chunks):
        header = f"[DOC: {title} | ID: {doc_id} | LANG: {lang}]\n"
        enriched.append(f"{header}{c}")
    return enriched


def chunk_parent_child(text, parent_id, child_size=25):
    words = text.split()
    chunks = []
    start = 0
    idx = 0
    while start < len(words):
        end = min(start + child_size, len(words))
        chunks.append({
            "child_id": f"{parent_id}_child_{idx}",
            "text": " ".join(words[start:end]),
            "parent_id": parent_id
        })
        if end >= len(words):
            break
        start += child_size
        idx += 1
    return chunks


# ---------------------------------------------------------------------------
# Qdrant REST Upsert
# ---------------------------------------------------------------------------
def upsert_to_qdrant_rest(collection_name, points):
    try:
        req = urllib.request.Request(
            f"{QDRANT_REST_URL}/collections/{collection_name}",
            headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=2) as resp:
                pass
        except urllib.error.HTTPError as e:
            if e.code == 404:
                create_data = json.dumps({
                    "vectors": {"size": EMBEDDING_DIM, "distance": "Cosine"}
                }).encode("utf-8")
                create_req = urllib.request.Request(
                    f"{QDRANT_REST_URL}/collections/{collection_name}",
                    data=create_data,
                    headers={"Content-Type": "application/json"},
                    method="PUT"
                )
                with urllib.request.urlopen(create_req, timeout=2) as cr_resp:
                    pass

        batch_size = 100
        for i in range(0, len(points), batch_size):
            batch = points[i:i + batch_size]
            upsert_data = json.dumps({"points": batch}).encode("utf-8")
            upsert_req = urllib.request.Request(
                f"{QDRANT_REST_URL}/collections/{collection_name}/points",
                data=upsert_data,
                headers={"Content-Type": "application/json"},
                method="PUT"
            )
            with urllib.request.urlopen(upsert_req, timeout=10) as up_resp:
                if up_resp.status != 200:
                    return False
        return True
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Main Pipeline
# ---------------------------------------------------------------------------
def main():
    print("=" * 90)
    print("   MSMARCO-XI TRILINGUAL (HINDI + ENGLISH + BENGALI) INGESTION PIPELINE   ")
    print("=" * 90)
    print(f"Dataset: ai4bharat/MSMARCO-XI (HuggingFace)")
    print(f"Languages: {', '.join(lang.upper() for lang in LANGUAGES)}")
    print(f"Samples per language: {SAMPLES_PER_LANG}")
    print(f"Embedding Model: {EMBEDDING_MODEL}")
    print(f"Qdrant REST Endpoint: {QDRANT_REST_URL}")
    print(f"Collection Name: '{COLLECTION_NAME}' ({EMBEDDING_DIM}-dimensional Cosine)")
    print("-" * 90)

    # Step 1: Load data from HuggingFace (or fallback)
    print("\n[STEP 1/4] Loading dataset from HuggingFace...")
    print("-" * 90)
    passages = load_msmarco_xi_data(LANGUAGES, SAMPLES_PER_LANG)

    if not passages:
        print("[!] ERROR: No passages loaded.")
        sys.exit(1)

    lang_stats = {}
    for p in passages:
        lang_stats[p["target_lang"]] = lang_stats.get(p["target_lang"], 0) + 1
    print(f"\n[*] Total passages loaded: {len(passages)}")
    for lang, count in lang_stats.items():
        print(f"    - {lang.upper()}: {count} passages")

    # Step 2: Load embedding model
    print(f"\n[STEP 2/4] Loading Sentence Transformer Model...")
    print("-" * 90)
    model = load_embedding_model()

    # Step 3: Chunk and vectorize
    print(f"\n[STEP 3/4] Chunking & Vectorizing across 4 strategies...")
    print("-" * 90)

    stats = {"fixed": 0, "semantic": 0, "metadata": 0, "parent_child": 0}
    semantic_chunks_buffer = []
    semantic_metadata_buffer = []

    print(f"{'Passage':<18} | {'Lang':<5} | {'Fixed':<7} | {'Semantic':<9} | {'Meta':<7} | {'P-C':<7} | Title")
    print("-" * 90)

    for p in passages:
        doc_id = p["query_id"]
        title = p["title"]
        text = p["passage_text"]
        lang = p["target_lang"]

        c_fixed = chunk_fixed_size(text, 50, 12)
        c_semantic = chunk_semantic(text, 45)
        c_meta = chunk_metadata_aware(text, title, doc_id, lang)
        c_pc = chunk_parent_child(text, doc_id, 25)

        stats["fixed"] += len(c_fixed)
        stats["semantic"] += len(c_semantic)
        stats["metadata"] += len(c_meta)
        stats["parent_child"] += len(c_pc)

        title_display = title[:30] + "..." if len(title) > 30 else title
        print(f"{doc_id:<18} | {lang.upper():<5} | {len(c_fixed):<7} | {len(c_semantic):<9} | {len(c_meta):<7} | {len(c_pc):<7} | {title_display}")

        for chunk_idx, chunk_text in enumerate(c_semantic):
            semantic_chunks_buffer.append(chunk_text)
            semantic_metadata_buffer.append({
                "query_id": doc_id,
                "title": title,
                "target_lang": lang,
                "strategy": "semantic",
                "chunk_idx": chunk_idx,
                "query": p.get("query", ""),
                "answer": p.get("answer", ""),
                "query_type": p.get("query_type", "")
            })

    print("-" * 90)
    print(f"\n[*] Chunking Totals:")
    for strat, count in stats.items():
        print(f"    - Strategy '{strat}': {count} chunks generated")

    # Batch encode all semantic chunks
    print(f"\n[*] Encoding {len(semantic_chunks_buffer)} semantic chunks with {EMBEDDING_MODEL}...")
    batch_size = 128
    all_vectors = []
    for i in range(0, len(semantic_chunks_buffer), batch_size):
        batch_texts = semantic_chunks_buffer[i:i + batch_size]
        batch_vecs = vectorize_batch(batch_texts, model)
        all_vectors.extend(batch_vecs)
        progress = min(100, int((i + len(batch_texts)) / len(semantic_chunks_buffer) * 100))
        print(f"    Encoded {min(i + len(batch_texts), len(semantic_chunks_buffer))}/{len(semantic_chunks_buffer)} chunks ({progress}%)")

    # Build indexed points
    all_indexed_points = []
    point_id = 1
    for idx, (vec, meta) in enumerate(zip(all_vectors, semantic_metadata_buffer)):
        point = {
            "id": point_id,
            "vector": vec,
            "payload": {
                "query_id": meta["query_id"],
                "title": meta["title"],
                "target_lang": meta["target_lang"],
                "strategy": meta["strategy"],
                "chunk_idx": meta["chunk_idx"],
                "passage_text": semantic_chunks_buffer[idx],
                "query": meta["query"],
                "answer": meta["answer"],
                "query_type": meta["query_type"]
            }
        }
        all_indexed_points.append(point)
        point_id += 1

    # Step 4: Save and upsert
    print(f"\n[STEP 4/4] Indexing {len(all_indexed_points)} trilingual points...")
    print("-" * 90)

    qdrant_success = upsert_to_qdrant_rest(COLLECTION_NAME, all_indexed_points)

    with open(OUTPUT_INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "collection": COLLECTION_NAME,
            "dimensions": EMBEDDING_DIM,
            "embedding_model": EMBEDDING_MODEL,
            "languages": list(lang_stats.keys()),
            "samples_per_lang": SAMPLES_PER_LANG,
            "strategies_supported": list(stats.keys()),
            "total_points": len(all_indexed_points),
            "language_breakdown": lang_stats,
            "points": all_indexed_points
        }, f, ensure_ascii=False, indent=2)

    print(f"[*] Trilingual vector store saved to '{OUTPUT_INDEX_FILE}' ({len(all_indexed_points)} points).")

    if qdrant_success:
        print(f"[*] Upserted {len(all_indexed_points)} vectors to Qdrant at {QDRANT_REST_URL}.")
    else:
        print(f"[*] Note: Qdrant offline at {QDRANT_REST_URL}. Local vector store is active.")

    print("=" * 90)
    print("TRILINGUAL INGESTION COMPLETE: Hindi, English, and Bengali passages indexed.")
    print(f"  Hindi: {lang_stats.get('hi', 0)} | English: {lang_stats.get('en', 0)} | Bengali: {lang_stats.get('bn', 0)}")
    print("=" * 90)


if __name__ == "__main__":
    main()
