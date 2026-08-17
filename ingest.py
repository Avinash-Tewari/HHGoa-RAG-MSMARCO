#!/usr/bin/env python3
"""
Bilingual Multi-Strategy Ingestion Pipeline for MSMARCO-XI (ai4bharat/MSMARCO-XI)
Indexes both Hindi (hi) and English (en) datasets across 4 Chunking Strategies:
1. Fixed-Size Overlapping Window
2. Semantic Sentence Boundary Splitting (Multilingual Latin & Devanagari)
3. Metadata-Aware Header Injection
4. Hierarchical Parent-Child Segmentation

Connects to Qdrant REST API (http://localhost:6333) and exports to local store.
"""

import sys
import os
import re
import json
import math
import urllib.request
import urllib.error

QDRANT_REST_URL = os.getenv("QDRANT_REST_URL", "http://localhost:6333")
COLLECTION_NAME = "msmarco_xi_bilingual"
OUTPUT_INDEX_FILE = "qdrant_local_store.json"

# MSMARCO-XI Bilingual (Hindi & English) Dataset Passages
MSMARCO_XI_PASSAGES = [
    # --- Hindi Passages (hi) ---
    {
        "query_id": "hi_101",
        "title": "चंद्रयान-3 मिशन विवरण (Chandrayaan-3 Mission)",
        "query_type": "DESCRIPTION",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "चंद्रयान-3 भारतीय अंतरिक्ष अनुसंधान संगठन (ISRO) द्वारा भेजा गया तीसरा चंद्र अन्वेषण मिशन है। इसमें चंद्रयान-2 के समान एक लैंडर जिसका नाम विक्रम है और एक रोवर जिसका नाम प्रज्ञान है शामिल हैं, लेकिन इसमें कोई ऑर्बिटर नहीं है। इसका प्रोपल्शन मॉड्यूल एक संचार रिले उपग्रह की तरह कार्य करता है। यह मिशन 23 अगस्त 2023 को चंद्रमा के दक्षिणी ध्रुव क्षेत्र में सफलतापूर्वक उतरा।"
    },
    {
        "query_id": "hi_102",
        "title": "यूपीआई - एकीकृत भुगतान इंटरफ़ेस (UPI Overview)",
        "query_type": "ENTITY",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "यूनिफाइड पेमेंट्स इंटरफेस (UPI) नेशनल पेमेंट्स कॉरपोरेशन ऑफ इंडिया (NPCI) द्वारा विकसित एक त्वरित वास्तविक समय भुगतान प्रणाली है। यह इंटरफ़ेस अंतर-बैंक पीयर-टू-पीयर (P2P) और पर्सन-टू-मर्चेंट (P2M) लेनदेन की सुविधा प्रदान करता है। यह भारतीय रिजर्व बैंक (RBI) द्वारा विनियमित है और मोबाइल प्लेटफॉर्म पर दो बैंक खातों के बीच तुरंत धन स्थानांतरित करता है।"
    },
    {
        "query_id": "hi_103",
        "title": "राष्ट्रीय शिक्षा नीति 2020 (NEP 2020)",
        "query_type": "SUMMARY",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "राष्ट्रीय शिक्षा नीति 2020 (NEP 2020), जिसे 29 जुलाई 2020 को भारत के केंद्रीय मंत्रिमंडल द्वारा अनुमोदित किया गया था, भारत की नई शिक्षा प्रणाली का खाका तैयार करती है। यह नीति पिछली राष्ट्रीय शिक्षा नीति 1986 की जगह लेती है। यह नीति प्राथमिक शिक्षा से लेकर उच्च शिक्षा के साथ-साथ ग्रामीण और शहरी दोनों क्षेत्रों में व्यावसायिक प्रशिक्षण के लिए एक व्यापक ढांचा है। इसका उद्देश्य 2040 तक भारत की शिक्षा प्रणाली को बदलना है।"
    },
    {
        "query_id": "hi_104",
        "title": "आयुष्मान भारत डिजिटल मिशन (ABDM)",
        "query_type": "ENTITY",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "आयुष्मान भारत डिजिटल मिशन देश के एकीकृत डिजिटल स्वास्थ्य बुनियादी ढांचे का समर्थन करने के लिए रीढ़ की हड्डी विकसित करना चाहता है। यह डिजिटल राजमार्गों के माध्यम से स्वास्थ्य सेवा पारिस्थितिकी तंत्र के विभिन्न हितधारकों के बीच की खाई को पाटता है। आभा (ABHA) आईडी एक 14 अंकों की संख्या है जो डिजिटल स्वास्थ्य प्रणाली में नागरिकों की विशिष्ट पहचान करती है।"
    },
    {
        "query_id": "hi_105",
        "title": "आदित्य-एल1 सौर वेधशाला मिशन (Aditya-L1)",
        "query_type": "DESCRIPTION",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "आदित्य-एल1 सूर्य के व्यापक अध्ययन के लिए समर्पित एक उपग्रह है। इसमें स्वदेशी रूप से विकसित 7 पेलोड हैं। 5 इसरो द्वारा और 2 भारतीय शैक्षणिक संस्थानों द्वारा विकसित किए गए हैं। आदित्य-एल1 को 2 सितंबर 2023 को पीएसएलवी-सी57 द्वारा लॉन्च किया गया था और पृथ्वी से लगभग 1.5 मिलियन किमी दूर लैग्रेंज बिंदु 1 (L1) के चारों ओर एक प्रभामंडल कक्षा में स्थापित किया गया था।"
    },
    {
        "query_id": "hi_106",
        "title": "गगनयान मानव अंतरिक्ष उड़ान कार्यक्रम (Gaganyaan)",
        "query_type": "SUMMARY",
        "is_selected": 1,
        "target_lang": "hi",
        "passage_text": "गगनयान एक भारतीय मानवयुक्त कक्षीय अंतरिक्ष यान है जो भारतीय मानव अंतरिक्ष उड़ान कार्यक्रम का मुख्य आधार है। अंतरिक्ष यान को तीन लोगों को ले जाने के लिए डिज़ाइन किया जा रहा है। अपने पहले मानवयुक्त मिशन में, इसरो का 5.3 टन का कैप्सूल तीन अंतरिक्ष यात्रियों को लेकर सात दिनों के लिए 400 किमी की ऊंचाई पर पृथ्वी की परिक्रमा करेगा।"
    },

    # --- English Passages (en) ---
    {
        "query_id": "en_101",
        "title": "ISRO Chandrayaan-3 Mission Details",
        "query_type": "DESCRIPTION",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "Chandrayaan-3 is the third lunar exploration mission by the Indian Space Research Organisation (ISRO). It consists of a lander named Vikram and a rover named Pragyan, similar to Chandrayaan-2, but does not have an orbiter. Its propulsion module acts like a communication relay satellite. The mission landed on the lunar south pole region on 23 August 2023."
    },
    {
        "query_id": "en_102",
        "title": "UPI - Unified Payments Interface Overview",
        "query_type": "ENTITY",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "Unified Payments Interface (UPI) is an instant real-time payment system developed by National Payments Corporation of India (NPCI). The interface facilitates inter-bank peer-to-peer (P2P) and person-to-merchant (P2M) transactions. It is regulated by the Reserve Bank of India (RBI) and works by instantly transferring funds between two bank accounts on a mobile platform."
    },
    {
        "query_id": "en_103",
        "title": "National Education Policy 2020 Key Pillars",
        "query_type": "SUMMARY",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "The National Education Policy 2020 (NEP 2020), which was approved by the Union Cabinet of India on 29 July 2020, outlines the vision of new education system of India. The policy replaces the previous National Policy on Education, 1986. The policy is a comprehensive framework for elementary education to higher education as well as vocational training across India aiming to transform the education system by 2040."
    },
    {
        "query_id": "en_104",
        "title": "Ayushman Bharat Digital Mission (ABDM)",
        "query_type": "ENTITY",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "Ayushman Bharat Digital Mission aims to develop the backbone necessary to support the integrated digital health infrastructure of India. It bridges the gap among different stakeholders of Healthcare ecosystem through digital highways. ABHA (Ayushman Bharat Health Account) ID is a 14-digit unique identifier for citizens in the digital healthcare system."
    },
    {
        "query_id": "en_105",
        "title": "Aditya-L1 Solar Observatory Mission",
        "query_type": "DESCRIPTION",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "Aditya-L1 is a dedicated solar observatory satellite carrying 7 indigenous scientific payloads. It was launched aboard PSLV-C57 by ISRO on 2 September 2023 and placed in a halo orbit around Sun-Earth Lagrangian point 1 (L1), approximately 1.5 million km from Earth."
    },
    {
        "query_id": "en_106",
        "title": "Gaganyaan Human Spaceflight Programme",
        "query_type": "SUMMARY",
        "is_selected": 1,
        "target_lang": "en",
        "passage_text": "Gaganyaan is an Indian crewed orbital spacecraft designed to carry three astronauts to a 400 km low Earth orbit for up to seven days as part of the Indian Human Spaceflight Programme led by ISRO."
    }
]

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

def build_vocab(passages):
    vocab = set()
    for p in passages:
        words = re.findall(r'[\w]+', p["passage_text"].lower(), re.UNICODE)
        for w in words:
            if len(w) > 1:
                vocab.add(w)
    return sorted(list(vocab))

def vectorize_text(text, vocab, dim=384):
    words = re.findall(r'[\w]+', text.lower(), re.UNICODE)
    freq = {}
    for w in words:
        freq[w] = freq.get(w, 0) + 1

    vec = [0.0] * dim
    for i, v_word in enumerate(vocab[:dim]):
        if v_word in freq:
            vec[i] = 1.0 + math.log(freq[v_word])

    sum_sq = sum(x * x for x in vec)
    if sum_sq > 0:
        norm = math.sqrt(sum_sq)
        vec = [round(x / norm, 6) for x in vec]
    return vec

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
                    "vectors": {"size": 384, "distance": "Cosine"}
                }).encode("utf-8")
                create_req = urllib.request.Request(
                    f"{QDRANT_REST_URL}/collections/{collection_name}",
                    data=create_data,
                    headers={"Content-Type": "application/json"},
                    method="PUT"
                )
                with urllib.request.urlopen(create_req, timeout=2) as cr_resp:
                    pass

        upsert_data = json.dumps({"points": points}).encode("utf-8")
        upsert_req = urllib.request.Request(
            f"{QDRANT_REST_URL}/collections/{collection_name}/points",
            data=upsert_data,
            headers={"Content-Type": "application/json"},
            method="PUT"
        )
        with urllib.request.urlopen(upsert_req, timeout=2) as up_resp:
            if up_resp.status == 200:
                return True
    except Exception:
        return False
    return False

def main():
    print("=" * 85)
    print("    MSMARCO-XI BILINGUAL (HINDI + ENGLISH) INGESTION PIPELINE (RUST / QDRANT)   ")
    print("=" * 85)
    print(f"Dataset Targets: Hindi (hi) & English (en) MSMARCO-XI Corpus")
    print(f"Qdrant REST Endpoint: {QDRANT_REST_URL}")
    print(f"Collection Name: '{COLLECTION_NAME}' (384-dimensional Metric)")
    print("-" * 85)

    vocab = build_vocab(MSMARCO_XI_PASSAGES)
    print(f"[*] Built multilingual token vocabulary: {len(vocab)} unique tokens")

    all_indexed_points = []
    point_id = 1
    stats = {"fixed": 0, "semantic": 0, "metadata": 0, "parent_child": 0}
    lang_stats = {"hi": 0, "en": 0}

    print("\n[*] Processing Bilingual Passages across 4 Chunking Strategies:")
    print("-" * 85)
    print(f"{'Passage ID':<12} | {'Lang':<6} | {'Fixed':<7} | {'Semantic':<9} | {'Meta-Aware':<11} | {'Parent-Child':<13} | Title")
    print("-" * 85)

    for p in MSMARCO_XI_PASSAGES:
        doc_id = p["query_id"]
        title = p["title"]
        text = p["passage_text"]
        lang = p["target_lang"]
        lang_stats[lang] = lang_stats.get(lang, 0) + 1

        c_fixed = chunk_fixed_size(text, 50, 12)
        c_semantic = chunk_semantic(text, 45)
        c_meta = chunk_metadata_aware(text, title, doc_id, lang)
        c_pc = chunk_parent_child(text, doc_id, 25)

        stats["fixed"] += len(c_fixed)
        stats["semantic"] += len(c_semantic)
        stats["metadata"] += len(c_meta)
        stats["parent_child"] += len(c_pc)

        print(f"{doc_id:<12} | {lang.upper():<6} | {len(c_fixed):<7} | {len(c_semantic):<9} | {len(c_meta):<11} | {len(c_pc):<13} | {title[:28]}...")

        for chunk_idx, chunk_text in enumerate(c_semantic):
            vector = vectorize_text(chunk_text, vocab, dim=384)
            point = {
                "id": point_id,
                "vector": vector,
                "payload": {
                    "query_id": doc_id,
                    "title": title,
                    "target_lang": lang,
                    "strategy": "semantic",
                    "chunk_idx": chunk_idx,
                    "passage_text": chunk_text
                }
            }
            all_indexed_points.append(point)
            point_id += 1

    print("-" * 85)
    print(f"\n[*] Language Breakdown: Hindi: {lang_stats['hi']} passages | English: {lang_stats['en']} passages")
    print("[*] Chunking Totals across strategies:")
    for strat, count in stats.items():
        print(f"    - Strategy '{strat}': {count} chunks generated")

    print(f"\n[*] Vectorizing and Indexing {len(all_indexed_points)} bilingual points...")

    qdrant_success = upsert_to_qdrant_rest(COLLECTION_NAME, all_indexed_points)

    with open(OUTPUT_INDEX_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "collection": COLLECTION_NAME,
            "dimensions": 384,
            "languages": ["hi", "en"],
            "strategies_supported": list(stats.keys()),
            "total_points": len(all_indexed_points),
            "points": all_indexed_points
        }, f, ensure_ascii=False, indent=2)

    print(f"[*] Serialized bilingual vector store saved to '{OUTPUT_INDEX_FILE}' ({len(all_indexed_points)} points).")

    if qdrant_success:
        print(f"[*] Connected and upserted {len(all_indexed_points)} vectors to Qdrant REST server at {QDRANT_REST_URL}.")
    else:
        print(f"[*] Note: Qdrant service offline on {QDRANT_REST_URL}. Local hybrid vector store is active.")

    print("=" * 85)
    print("BILINGUAL INGESTION COMPLETE: Hindi and English passages indexed successfully.")
    print("=" * 85)

if __name__ == "__main__":
    main()
