import { MSMarcoPassage } from '../types/rag';

export const MSMARCO_XI_SAMPLES: MSMarcoPassage[] = [
  // --- Hindi Passages (hi) ---
  {
    id: 'msmarco_hi_101',
    title: 'चंद्रयान-3 मिशन विवरण (Chandrayaan-3 Mission)',
    passage: 'चंद्रयान-3 भारतीय अंतरिक्ष अनुसंधान संगठन (ISRO) द्वारा भेजा गया तीसरा चंद्र अन्वेषण मिशन है। इसमें चंद्रयान-2 के समान एक लैंडर जिसका नाम विक्रम है और एक रोवर जिसका नाम प्रज्ञान है शामिल हैं, लेकिन इसमें कोई ऑर्बिटर नहीं है। इसका प्रोपल्शन मॉड्यूल एक संचार रिले उपग्रह की तरह कार्य करता है। यह मिशन 23 अगस्त 2023 को चंद्रमा के दक्षिणी ध्रुव क्षेत्र में सफलतापूर्वक उतरा।',
    language: 'hi',
    sampleQuery: 'चंद्रयान-3 के मुख्य घटक क्या हैं और यह चंद्रमा पर कब उतरा था?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_hi_102',
    title: 'यूपीआई - एकीकृत भुगतान इंटरफ़ेस (UPI Overview)',
    passage: 'यूनिफाइड पेमेंट्स इंटरफेस (UPI) नेशनल पेमेंट्स कॉरपोरेशन ऑफ इंडिया (NPCI) द्वारा विकसित एक त्वरित वास्तविक समय भुगतान प्रणाली है। यह इंटरफ़ेस अंतर-बैंक पीयर-टू-पीयर (P2P) और पर्सन-टू-मर्चेंट (P2M) लेनदेन की सुविधा प्रदान करता है। यह भारतीय रिजर्व बैंक (RBI) द्वारा विनियमित है और मोबाइल प्लेटफॉर्म पर दो बैंक खातों के बीच तुरंत धन स्थानांतरित करता है।',
    language: 'hi',
    sampleQuery: 'यूपीआई को किसने विकसित किया है और यह कैसे कार्य करता है?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_hi_103',
    title: 'राष्ट्रीय शिक्षा नीति 2020 (NEP 2020)',
    passage: 'राष्ट्रीय शिक्षा नीति 2020 (NEP 2020), जिसे 29 जुलाई 2020 को भारत के केंद्रीय मंत्रिमंडल द्वारा अनुमोदित किया गया था, भारत की नई शिक्षा प्रणाली का खाका तैयार करती है। यह नीति पिछली राष्ट्रीय शिक्षा नीति 1986 की जगह लेती है। यह नीति प्राथमिक शिक्षा से लेकर उच्च शिक्षा के साथ-साथ ग्रामीण और शहरी दोनों क्षेत्रों में व्यावसायिक प्रशिक्षण के लिए एक व्यापक ढांचा है। इसका उद्देश्य 2040 तक भारत की शिक्षा प्रणाली को बदलना है।',
    language: 'hi',
    sampleQuery: 'एनईपी 2020 का मुख्य उद्देश्य और लक्ष्य वर्ष क्या है?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_hi_104',
    title: 'आयुष्मान भारत डिजिटल मिशन (ABDM)',
    passage: 'आयुष्मान भारत डिजिटल मिशन देश के एकीकृत डिजिटल स्वास्थ्य बुनियादी ढांचे का समर्थन करने के लिए रीढ़ की हड्डी विकसित करना चाहता है। यह डिजिटल राजमार्गों के माध्यम से स्वास्थ्य सेवा पारिस्थितिकी तंत्र के विभिन्न हितधारकों के बीच की खाई को पाटता है। आभा (ABHA) आईडी एक 14 अंकों की संख्या है जो डिजिटल स्वास्थ्य प्रणाली में नागरिकों की विशिष्ट पहचान करती है।',
    language: 'hi',
    sampleQuery: 'आभा आईडी क्या है और आयुष्मान भारत डिजिटल मिशन का उद्देश्य क्या है?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_hi_105',
    title: 'आदित्य-एल1 सौर वेधशाला मिशन (Aditya-L1)',
    passage: 'आदित्य-एल1 सूर्य के व्यापक अध्ययन के लिए समर्पित एक उपग्रह है। इसमें स्वदेशी रूप से विकसित 7 पेलोड हैं। 5 इसरो द्वारा और 2 भारतीय शैक्षणिक संस्थानों द्वारा विकसित किए गए हैं। आदित्य-एल1 को 2 सितंबर 2023 को पीएसएलवी-सी57 द्वारा लॉन्च किया गया था और पृथ्वी से लगभग 1.5 मिलियन किमी दूर लैग्रेंज बिंदु 1 (L1) के चारों ओर एक प्रभामंडल कक्षा में स्थापित किया गया था।',
    language: 'hi',
    sampleQuery: 'आदित्य-एल1 कहाँ स्थापित है और इसमें कितने पेलोड हैं?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_hi_106',
    title: 'गगनयान मानव अंतरिक्ष उड़ान कार्यक्रम (Gaganyaan)',
    passage: 'गगनयान एक भारतीय मानवयुक्त कक्षीय अंतरिक्ष यान है जो भारतीय मानव अंतरिक्ष उड़ान कार्यक्रम का मुख्य आधार है। अंतरिक्ष यान को तीन लोगों को ले जाने के लिए डिज़ाइन किया जा रहा है। अपने पहले मानवयुक्त मिशन में, इसरो का 5.3 टन का कैप्सूल तीन अंतरिक्ष यात्रियों को लेकर सात दिनों के लिए 400 किमी की ऊंचाई पर पृथ्वी की परिक्रमा करेगा।',
    language: 'hi',
    sampleQuery: 'गगनयान कितने अंतरिक्ष यात्रियों को किस ऊंचाई पर ले जाएगा?',
    isQueryMatch: true
  },

  // --- English Passages (en) ---
  {
    id: 'msmarco_en_101',
    title: 'ISRO Chandrayaan-3 Mission Details',
    passage: 'Chandrayaan-3 is the third lunar exploration mission by the Indian Space Research Organisation (ISRO). It consists of a lander named Vikram and a rover named Pragyan, similar to Chandrayaan-2, but does not have an orbiter. Its propulsion module acts like a communication relay satellite. The mission landed on the lunar south pole region on 23 August 2023.',
    language: 'en',
    sampleQuery: 'What are the main components of Chandrayaan-3 and when did it land on the moon?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_en_102',
    title: 'UPI - Unified Payments Interface Overview',
    passage: 'Unified Payments Interface (UPI) is an instant real-time payment system developed by National Payments Corporation of India (NPCI). The interface facilitates inter-bank peer-to-peer (P2P) and person-to-merchant (P2M) transactions. It is regulated by the Reserve Bank of India (RBI) and works by instantly transferring funds between two bank accounts on a mobile platform.',
    language: 'en',
    sampleQuery: 'Who developed UPI and how does Unified Payments Interface work?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_en_103',
    title: 'National Education Policy 2020 Key Pillars',
    passage: 'The National Education Policy 2020 (NEP 2020), which was approved by the Union Cabinet of India on 29 July 2020, outlines the vision of new education system of India. The policy replaces the previous National Policy on Education, 1986. The policy is a comprehensive framework for elementary education to higher education as well as vocational training across India aiming to transform the education system by 2040.',
    language: 'en',
    sampleQuery: 'What is the vision and target timeline for NEP 2020?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_en_104',
    title: 'Ayushman Bharat Digital Mission (ABDM)',
    passage: 'Ayushman Bharat Digital Mission aims to develop the backbone necessary to support the integrated digital health infrastructure of the country. It bridges the gap among different stakeholders of Healthcare ecosystem through digital highways. ABHA (Ayushman Bharat Health Account) ID is a 14-digit number that uniquely identifies citizens in the digital healthcare system.',
    language: 'en',
    sampleQuery: 'What is ABHA ID and what is the purpose of Ayushman Bharat Digital Mission?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_en_105',
    title: 'Aditya-L1 Solar Observatory Mission',
    passage: 'Aditya-L1 is a satellite dedicated to the comprehensive study of the Sun. It has 7 distinct payloads developed indigenously. 5 by ISRO and 2 by Indian academic institutes. Aditya-L1 was launched on 2 September 2023 aboard PSLV-C57 and placed in a halo orbit around the Sun-Earth Lagrangian point 1 (L1), about 1.5 million km from Earth.',
    language: 'en',
    sampleQuery: 'Where is Aditya-L1 placed and how many payloads does it carry?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_en_106',
    title: 'Gaganyaan Human Spaceflight Programme',
    passage: 'Gaganyaan is an Indian crewed orbital spacecraft intended to be the formative capsule of the Indian Human Spaceflight Programme. The spacecraft is being designed to carry three people, and a planned upgraded version will be equipped with rendezvous and docking capability. In its maiden crewed mission, ISRO\'s largely autonomous 5.3-tonne capsule will orbit the Earth at 400 km altitude for up to seven days.',
    language: 'en',
    sampleQuery: 'How many crew members will Gaganyaan carry and at what altitude will it orbit?',
    isQueryMatch: true
  },

  // --- Bengali Passages (bn) ---
  {
    id: 'msmarco_bn_101',
    title: 'চন্দ্রযান-৩ মিশন বিবরণ (Chandrayaan-3 Mission)',
    passage: 'চন্দ্রযান-৩ হল ভারতীয় মহাকাশ গবেষণা সংস্থা (ISRO) দ্বারা পরিচালিত তৃতীয় চন্দ্র অনুসন্ধান অভিযান। এতে বিক্রম নামের একটি ল্যান্ডার এবং প্রজ্ঞান নামের একটি রোভার রয়েছে। এই অভিযানটি ২৩ আগস্ট ২০২৩ তারিখে চাঁদের দক্ষিণ মেরু অঞ্চলে সফলভাবে অবতরণ করে।',
    language: 'bn',
    sampleQuery: 'চন্দ্রযান-৩ এর প্রধান উপাদানগুলি কী কী এবং এটি কবে চাঁদে অবতরণ করেছিল?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_bn_102',
    title: 'ইউনিফায়েড পেমেন্টস ইন্টারফেস (UPI Overview)',
    passage: 'ইউনিফায়েড পেমেন্টস ইন্টারফেস (UPI) হল ন্যাশনাল পেমেন্টস কর্পোরেশন অফ ইন্ডিয়া (NPCI) দ্বারা তৈরি একটি তাত্ক্ষণিক রিয়েল-টাইম পেমেন্ট সিস্টেম। এটি মোবাইল প্ল্যাটফর্মে দুটি ব্যাংক অ্যাকাউন্টের মধ্যে অবিলম্বে অর্থ স্থানান্তর করতে সক্ষম করে এবং ভারতীয় রিজার্ভ ব্যাংক (RBI) দ্বারা নিয়ন্ত্রিত হয়।',
    language: 'bn',
    sampleQuery: 'ইউপিআই (UPI) কে তৈরি করেছে এবং এটি কীভাবে কাজ করে?',
    isQueryMatch: true
  },
  {
    id: 'msmarco_bn_103',
    title: 'জাতীয় শিক্ষানীতি ২০২০ (NEP 2020)',
    passage: 'জাতীয় শিক্ষানীতি ২০২০ (NEP 2020) ভারতের নতুন শিক্ষাব্যবস্থার রূপরেখা তৈরি করে যা ২৯ জুলাই ২০২০ তারিখে কেন্দ্রীয় মন্ত্রিসভা দ্বারা অনুমোদিত হয়েছিল। এই নীতির লক্ষ্য ২০৪০ সালের মধ্যে ভারতের সমগ্র শিক্ষাব্যবস্থাকে আধুনিকীকরণ করা।',
    language: 'bn',
    sampleQuery: 'জাতীয় শিক্ষানীতি ২০২০ (NEP 2020) এর প্রধান লক্ষ্য কী?',
    isQueryMatch: true
  }
];

export function getAllPassages(): MSMarcoPassage[] {
  return MSMARCO_XI_SAMPLES;
}

export function searchPassagesByText(query: string): MSMarcoPassage[] {
  const q = query.toLowerCase();
  return MSMARCO_XI_SAMPLES.filter(p => 
    p.title.toLowerCase().includes(q) || 
    p.passage.toLowerCase().includes(q) ||
    (p.sampleQuery && p.sampleQuery.toLowerCase().includes(q))
  );
}
