// Short spoken replies, written in each language's own script so the
// browser's voice for that language reads them naturally.

const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

const REPLIES = {
  hi: {
    credit: (n, a, b) => `${n}, ${rs(a)} उधार लिखा। अब कुल ${rs(b)} बाकी है।`,
    payment: (n, a, b) => `${n} से ${rs(a)} मिले। अब ${rs(b)} बाकी है।`,
    balance: (n, b) => (b > 0 ? `${n} का ${rs(b)} बाकी है।` : `${n} का कोई बकाया नहीं है।`),
    dues: (list) => (list ? `सबसे ज़्यादा बाकी: ${list}।` : 'किसी का बकाया नहीं है।'),
    remind: (n) => `${n} को याद दिलाने का संदेश तैयार है।`,
    summary: (c, p, t) => `आज ${rs(c)} उधार दिया, ${rs(p)} वसूले। कुल बाकी ${rs(t)}।`,
    undo: () => 'आखिरी एंट्री हटा दी।',
    undoNone: () => 'हटाने के लिए कुछ नहीं है।',
    unknown: () => 'समझ नहीं आया। क्या आप दोबारा बोल सकते हैं?',
    noName: () => 'ग्राहक का नाम समझ नहीं आया। दोबारा बोलिए।',
    notFound: (n) => `${n} नाम का कोई ग्राहक नहीं मिला।`,
    choose: (first, opts) => `कौन से ${first}? ${opts.join(' या ')}?`,
    confirm: (n, a) => `${rs(a)} बड़ी रकम है। ${n} के लिए पक्का करें? हाँ या ना बोलिए।`,
    overLimit: (n, b, l) => `${n} की सीमा ${rs(l)} है, अब ${rs(b)} हो जाएगा। फिर भी लिखूँ? हाँ या ना।`,
    limitSet: (n, l) => `${n} की उधार सीमा ${rs(l)} कर दी।`,
    newCustomer: (n) => `${n} नया ग्राहक है। जोड़ दूँ? हाँ या ना।`,
    cancelled: () => 'ठीक है, रद्द कर दिया।',
    yesOrNo: () => 'कृपया हाँ या ना बोलिए।',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `नमस्ते ${n} जी, आपके खाते में ${rs(a)} उधार लिखा गया। कुल बाकी ${rs(b)}। — ${shop}`
      : `नमस्ते ${n} जी, आपसे ${rs(a)} मिले, धन्यवाद! बाकी ${rs(b)}। — ${shop}`),
    message: (n, b, shop) => `नमस्ते ${n} जी, आपका ${rs(b)} बाकी है। सुविधा हो तो चुका दीजिए। धन्यवाद! — ${shop}`,
  },
  te: {
    credit: (n, a, b) => `${n}, ${rs(a)} అప్పు రాశాను. మొత్తం బాకీ ${rs(b)}.`,
    payment: (n, a, b) => `${n} నుండి ${rs(a)} వచ్చింది. ఇంకా బాకీ ${rs(b)}.`,
    balance: (n, b) => (b > 0 ? `${n} బాకీ ${rs(b)}.` : `${n} కి బాకీ ఏమీ లేదు.`),
    dues: (list) => (list ? `ఎక్కువ బాకీ ఉన్నవారు: ${list}.` : 'ఎవరికీ బాకీ లేదు.'),
    remind: (n) => `${n} కి గుర్తు సందేశం సిద్ధంగా ఉంది.`,
    summary: (c, p, t) => `ఈరోజు ${rs(c)} అప్పు ఇచ్చారు, ${rs(p)} వసూలు అయ్యింది. మొత్తం బాకీ ${rs(t)}.`,
    undo: () => 'చివరి ఎంట్రీ తీసేశాను.',
    undoNone: () => 'తీసేయడానికి ఏమీ లేదు.',
    unknown: () => 'అర్థం కాలేదు. మళ్ళీ చెప్పగలరా?',
    noName: () => 'కస్టమర్ పేరు అర్థం కాలేదు. మళ్ళీ చెప్పండి.',
    notFound: (n) => `${n} అనే కస్టమర్ లేరు.`,
    choose: (first, opts) => `ఏ ${first}? ${opts.join(' లేదా ')}?`,
    confirm: (n, a) => `${rs(a)} పెద్ద మొత్తం. ${n} కోసం ఖాయం చేయాలా? అవును లేదా వద్దు చెప్పండి.`,
    overLimit: (n, b, l) => `${n} పరిమితి ${rs(l)}, ఇప్పుడు ${rs(b)} అవుతుంది. అయినా రాయాలా? అవును లేదా వద్దు.`,
    limitSet: (n, l) => `${n} అప్పు పరిమితి ${rs(l)} పెట్టాను.`,
    newCustomer: (n) => `${n} కొత్త కస్టమర్. చేర్చాలా? అవును లేదా వద్దు.`,
    cancelled: () => 'సరే, రద్దు చేశాను.',
    yesOrNo: () => 'దయచేసి అవును లేదా వద్దు చెప్పండి.',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `నమస్తే ${n} గారు, మీ ఖాతాలో ${rs(a)} అప్పు రాశాము. మొత్తం బాకీ ${rs(b)}. — ${shop}`
      : `నమస్తే ${n} గారు, మీ నుండి ${rs(a)} అందింది, ధన్యవాదాలు! ఇంకా బాకీ ${rs(b)}. — ${shop}`),
    message: (n, b, shop) => `నమస్తే ${n} గారు, మీ బాకీ ${rs(b)} ఉంది. వీలైనప్పుడు చెల్లించండి. ధన్యవాదాలు! — ${shop}`,
  },
  mr: {
    credit: (n, a, b) => `${n}, ${rs(a)} उधार लिहिले. आता एकूण ${rs(b)} बाकी.`,
    payment: (n, a, b) => `${n} कडून ${rs(a)} मिळाले. आता ${rs(b)} बाकी.`,
    balance: (n, b) => (b > 0 ? `${n} चे ${rs(b)} बाकी आहेत.` : `${n} चे काही बाकी नाही.`),
    dues: (list) => (list ? `सर्वात जास्त बाकी: ${list}.` : 'कोणाचेही बाकी नाही.'),
    remind: (n) => `${n} साठी आठवण संदेश तयार आहे.`,
    summary: (c, p, t) => `आज ${rs(c)} उधार दिले, ${rs(p)} वसूल झाले. एकूण बाकी ${rs(t)}.`,
    undo: () => 'शेवटची नोंद काढली.',
    undoNone: () => 'काढण्यासारखे काही नाही.',
    unknown: () => 'समजले नाही. पुन्हा सांगाल का?',
    noName: () => 'ग्राहकाचे नाव समजले नाही. पुन्हा सांगा.',
    notFound: (n) => `${n} नावाचा ग्राहक सापडला नाही.`,
    choose: (first, opts) => `कोणते ${first}? ${opts.join(' की ')}?`,
    confirm: (n, a) => `${rs(a)} मोठी रक्कम आहे. ${n} साठी नक्की करू? हो किंवा नाही सांगा.`,
    overLimit: (n, b, l) => `${n} ची मर्यादा ${rs(l)} आहे, आता ${rs(b)} होईल. तरीही लिहू? हो किंवा नाही.`,
    limitSet: (n, l) => `${n} ची उधार मर्यादा ${rs(l)} केली.`,
    newCustomer: (n) => `${n} नवीन ग्राहक आहे. जोडू का? हो किंवा नाही.`,
    cancelled: () => 'ठीक आहे, रद्द केले.',
    yesOrNo: () => 'कृपया हो किंवा नाही सांगा.',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `नमस्कार ${n}, तुमच्या खात्यात ${rs(a)} उधार लिहिले. एकूण बाकी ${rs(b)}. — ${shop}`
      : `नमस्कार ${n}, तुमच्याकडून ${rs(a)} मिळाले, धन्यवाद! बाकी ${rs(b)}. — ${shop}`),
    message: (n, b, shop) => `नमस्कार ${n}, तुमचे ${rs(b)} बाकी आहेत. सोयीने भरा. धन्यवाद! — ${shop}`,
  },
  ta: {
    credit: (n, a, b) => `${n}, ${rs(a)} கடன் எழுதினேன். மொத்த பாக்கி ${rs(b)}.`,
    payment: (n, a, b) => `${n} இடமிருந்து ${rs(a)} வந்தது. மீதி பாக்கி ${rs(b)}.`,
    balance: (n, b) => (b > 0 ? `${n} பாக்கி ${rs(b)}.` : `${n} க்கு பாக்கி இல்லை.`),
    dues: (list) => (list ? `அதிக பாக்கி: ${list}.` : 'யாருக்கும் பாக்கி இல்லை.'),
    remind: (n) => `${n} க்கு நினைவூட்டல் செய்தி தயார்.`,
    summary: (c, p, t) => `இன்று ${rs(c)} கடன் கொடுத்தீர்கள், ${rs(p)} வசூல் ஆனது. மொத்த பாக்கி ${rs(t)}.`,
    undo: () => 'கடைசி பதிவை நீக்கினேன்.',
    undoNone: () => 'நீக்க எதுவும் இல்லை.',
    unknown: () => 'புரியவில்லை. மீண்டும் சொல்ல முடியுமா?',
    noName: () => 'வாடிக்கையாளர் பெயர் புரியவில்லை. மீண்டும் சொல்லுங்கள்.',
    notFound: (n) => `${n} என்ற வாடிக்கையாளர் இல்லை.`,
    choose: (first, opts) => `எந்த ${first}? ${opts.join(' அல்லது ')}?`,
    confirm: (n, a) => `${rs(a)} பெரிய தொகை. ${n} க்கு உறுதி செய்யவா? ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.`,
    overLimit: (n, b, l) => `${n} வரம்பு ${rs(l)}, இப்போது ${rs(b)} ஆகும். இருந்தாலும் எழுதவா? ஆம் அல்லது வேண்டாம்.`,
    limitSet: (n, l) => `${n} கடன் வரம்பு ${rs(l)} ஆக்கப்பட்டது.`,
    newCustomer: (n) => `${n} புதிய வாடிக்கையாளர். சேர்க்கவா? ஆம் அல்லது வேண்டாம்.`,
    cancelled: () => 'சரி, ரத்து செய்தேன்.',
    yesOrNo: () => 'தயவுசெய்து ஆம் அல்லது வேண்டாம் சொல்லுங்கள்.',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `வணக்கம் ${n}, உங்கள் கணக்கில் ${rs(a)} கடன் எழுதப்பட்டது. மொத்த பாக்கி ${rs(b)}. — ${shop}`
      : `வணக்கம் ${n}, உங்களிடமிருந்து ${rs(a)} வந்தது, நன்றி! மீதி பாக்கி ${rs(b)}. — ${shop}`),
    message: (n, b, shop) => `வணக்கம் ${n}, உங்கள் பாக்கி ${rs(b)}. வசதியாக செலுத்துங்கள். நன்றி! — ${shop}`,
  },
  bn: {
    credit: (n, a, b) => `${n}, ${rs(a)} ধার লিখলাম। এখন মোট বাকি ${rs(b)}।`,
    payment: (n, a, b) => `${n} থেকে ${rs(a)} পেলাম। এখন বাকি ${rs(b)}।`,
    balance: (n, b) => (b > 0 ? `${n} এর বাকি ${rs(b)}।` : `${n} এর কোনো বাকি নেই।`),
    dues: (list) => (list ? `সবচেয়ে বেশি বাকি: ${list}।` : 'কারো বাকি নেই।'),
    remind: (n) => `${n} এর জন্য মনে করানোর বার্তা তৈরি।`,
    summary: (c, p, t) => `আজ ${rs(c)} ধার দিয়েছেন, ${rs(p)} আদায় হয়েছে। মোট বাকি ${rs(t)}।`,
    undo: () => 'শেষ এন্ট্রি মুছে দিলাম।',
    undoNone: () => 'মোছার কিছু নেই।',
    unknown: () => 'বুঝতে পারিনি। আবার বলবেন?',
    noName: () => 'গ্রাহকের নাম বুঝিনি। আবার বলুন।',
    notFound: (n) => `${n} নামে কোনো গ্রাহক নেই।`,
    choose: (first, opts) => `কোন ${first}? ${opts.join(' না ')}?`,
    confirm: (n, a) => `${rs(a)} বড় অঙ্ক। ${n} এর জন্য নিশ্চিত করব? হ্যাঁ বা না বলুন।`,
    overLimit: (n, b, l) => `${n} এর সীমা ${rs(l)}, এখন ${rs(b)} হবে। তবুও লিখব? হ্যাঁ বা না।`,
    limitSet: (n, l) => `${n} এর ধারের সীমা ${rs(l)} করা হল।`,
    newCustomer: (n) => `${n} নতুন গ্রাহক। যোগ করব? হ্যাঁ বা না।`,
    cancelled: () => 'ঠিক আছে, বাতিল করলাম।',
    yesOrNo: () => 'হ্যাঁ বা না বলুন।',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `নমস্কার ${n}, আপনার খাতায় ${rs(a)} ধার লেখা হল। মোট বাকি ${rs(b)}। — ${shop}`
      : `নমস্কার ${n}, আপনার থেকে ${rs(a)} পেলাম, ধন্যবাদ! বাকি ${rs(b)}। — ${shop}`),
    message: (n, b, shop) => `নমস্কার ${n}, আপনার ${rs(b)} বাকি আছে। সুবিধামতো দিয়ে দিন। ধন্যবাদ! — ${shop}`,
  },
  en: {
    credit: (n, a, b) => `${n}, ${rs(a)} added on credit. Total due is now ${rs(b)}.`,
    payment: (n, a, b) => `Got ${rs(a)} from ${n}. ${rs(b)} still due.`,
    balance: (n, b) => (b > 0 ? `${n} owes ${rs(b)}.` : `${n} owes nothing.`),
    dues: (list) => (list ? `Highest dues: ${list}.` : 'Nobody owes anything.'),
    remind: (n) => `Reminder for ${n} is ready to send.`,
    summary: (c, p, t) => `Today you gave ${rs(c)} on credit and collected ${rs(p)}. Total due ${rs(t)}.`,
    undo: () => 'Removed the last entry.',
    undoNone: () => 'Nothing to undo.',
    unknown: () => "Sorry, I didn't catch that. Could you say it again?",
    noName: () => "I didn't catch the customer's name. Please say it again.",
    notFound: (n) => `No customer called ${n}.`,
    choose: (first, opts) => `Which ${first}? ${opts.join(' or ')}?`,
    confirm: (n, a) => `${rs(a)} is a large amount. Confirm for ${n}? Say yes or no.`,
    overLimit: (n, b, l) => `${n}'s limit is ${rs(l)}; this makes it ${rs(b)}. Add it anyway? Say yes or no.`,
    limitSet: (n, l) => `${n}'s credit limit is now ${rs(l)}.`,
    newCustomer: (n) => `${n} is a new customer. Add them? Yes or no.`,
    cancelled: () => 'Okay, cancelled.',
    yesOrNo: () => 'Please say yes or no.',
    receipt: (n, kind, a, b, shop) => (kind === 'credit'
      ? `Hello ${n}, ${rs(a)} has been added to your credit. Total due: ${rs(b)}. — ${shop}`
      : `Hello ${n}, received ${rs(a)}, thank you! Still due: ${rs(b)}. — ${shop}`),
    message: (n, b, shop) => `Hello ${n}, ${rs(b)} is pending at our shop. Please pay when convenient. Thank you! — ${shop}`,
  },
};

function replies(lang) {
  return REPLIES[lang] || REPLIES.hi;
}

module.exports = { replies, LANGS: Object.keys(REPLIES), rs };
