/* مصاريفي — Iraqi-Arabic expense sentence parser.
   parse("صرفت الفين كراج اشتريت جكاير بالف") ->
     [{type:'out', amount:2000, cat:'transport', note:'كراج', ...},
      {type:'out', amount:1000, cat:'smoke',     note:'جكاير', ...}]
   Pure functions only (no DOM) so it can be tested with node. */
(function (root) {
  'use strict';

  // ---------- normalisation ----------
  const AR_DIG = '٠١٢٣٤٥٦٧٨٩', FA_DIG = '۰۱۲۳۴۵۶۷۸۹';

  // Splits text into tokens but keeps the original spelling (for the note).
  function pre(s) {
    s = String(s || '')
      .replace(/[٠-٩]/g, d => AR_DIG.indexOf(d))
      .replace(/[۰-۹]/g, d => FA_DIG.indexOf(d))
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u061C]/g, '')   // invisible marks Safari adds
      .replace(/٫/g, '.')
      .replace(/[ً-ْـ]/g, '');           // harakat + tatweel
    s = s.replace(/(\d)[,٬،](?=\d{3}(?!\d))/g, '$1');   // 300,000 -> 300000
    s = s.replace(/(\d)\.(?!\d)/g, '$1 . ');             // sentence dot after a number
    s = s.replace(/(\d)(?=[^\d\s.])/g, '$1 ').replace(/([^\d\s.])(?=\d)/g, '$1 ');
    s = s.replace(/[،,؛;!?؟\n]|(?:^|\s)\.(?=\s|$)/g, ' | ');
    s = s.replace(/([^\d])\.(?!\d)/g, '$1 | ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function normWord(w) {
    return w
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/ة/g, 'ه').replace(/گ/g, 'ك').replace(/چ/g, 'ج').replace(/پ/g, 'ب')
      .replace(/ڤ/g, 'ف').replace(/ژ/g, 'ز').toLowerCase();
  }
  const nset = arr => new Set(arr.map(normWord));
  const nmap = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [normWord(k), v]));

  // ---------- numbers ----------
  const UNITS = nmap({
    'واحد': 1, 'وحدة': 1, 'اثنين': 2, 'ثنين': 2, 'اثنان': 2, 'تنين': 2,
    'ثلاث': 3, 'ثلاثة': 3, 'تلاث': 3, 'تلاثة': 3, 'اربع': 4, 'اربعة': 4,
    'خمس': 5, 'خمسة': 5, 'ست': 6, 'ستة': 6, 'سبع': 7, 'سبعة': 7,
    'ثمان': 8, 'ثمانية': 8, 'ثمنية': 8, 'تمنية': 8, 'تسع': 9, 'تسعة': 9,
    'عشر': 10, 'عشرة': 10, 'احدعش': 11, 'حداعش': 11, 'احدعشر': 11,
    'اثنعش': 12, 'اثناعش': 12, 'طنعش': 12, 'اثناعشر': 12,
    'ثلطعش': 13, 'تلطعش': 13, 'ثلاثطعش': 13, 'اربعطعش': 14, 'اربعتعش': 14,
    'خمسطعش': 15, 'خمستعش': 15, 'ستطعش': 16, 'سطعش': 16, 'سبعطعش': 17,
    'ثمنطعش': 18, 'تمنطعش': 18, 'تسعطعش': 19,
    'عشرين': 20, 'ثلاثين': 30, 'تلاثين': 30, 'اربعين': 40, 'خمسين': 50,
    'ستين': 60, 'سبعين': 70, 'ثمانين': 80, 'ثمنين': 80, 'تمانين': 80, 'تسعين': 90,
    'مية': 100, 'مئة': 100, 'مائة': 100, 'ميتين': 200, 'مئتين': 200, 'متين': 200, 'مائتين': 200,
    'ثلاثمية': 300, 'ثلثمية': 300, 'تلثمية': 300, 'تلاثمية': 300, 'ثلاثمئة': 300, 'ثلاثمائة': 300,
    'اربعمية': 400, 'اربعمئة': 400, 'اربعمائة': 400, 'خمسمية': 500, 'خمسمئة': 500, 'خمسمائة': 500,
    'ستمية': 600, 'ستمئة': 600, 'ستمائة': 600, 'سبعمية': 700, 'سبعمئة': 700, 'سبعمائة': 700,
    'ثمنمية': 800, 'ثمانمية': 800, 'ثمانمئة': 800, 'ثمانمائة': 800,
    'تسعمية': 900, 'تسعمئة': 900, 'تسعمائة': 900
  });
  // [scale, multiplier]
  const SCALES = nmap({
    'الف': [1000, 1], 'آلاف': [1000, 1], 'الاف': [1000, 1], 'تالاف': [1000, 1], 'تلاف': [1000, 1],
    'الفين': [1000, 2], 'k': [1000, 1], 'مليون': [1e6, 1], 'ملايين': [1e6, 1], 'مليونين': [1e6, 2]
  });
  const FRACS = nmap({ 'نص': 0.5, 'نصف': 0.5, 'ربع': 0.25 });

  function numTok(w) {
    const c = [[w, false, false]];
    if (w.length > 1 && w[0] === 'و') c.push([w.slice(1), false, true]);
    if (w.length > 1 && w[0] === 'ب') c.push([w.slice(1), true, false]);
    if (w.length > 2 && w.startsWith('وب')) c.push([w.slice(2), true, true]);
    for (const [x, b, vav] of c) {
      if (/^\d+(\.\d+)?$/.test(x)) return { kind: 'num', v: parseFloat(x), b, vav };
      if (x in UNITS) return { kind: 'num', v: UNITS[x], b, vav };
      if (x in SCALES) return { kind: 'scale', v: SCALES[x][0], mult: SCALES[x][1], b, vav };
      if (x in FRACS) return { kind: 'frac', v: FRACS[x], b, vav };
    }
    return null;
  }

  function evalPhrase(items, exact) {
    let total = 0, cur = 0, lastScale = 0, hasScale = false, hasNum = false, big = false;
    for (const it of items) {
      if (it.kind === 'num') {
        hasNum = true;
        if (it.v >= 1000) big = true;
        if (it.v === 100 && cur > 0 && cur < 10) cur *= 100;      // ثلاث مية
        else cur += it.v;
      } else if (it.kind === 'scale') {
        hasScale = true;
        total += (cur === 0 ? 1 : cur) * it.mult * it.v;
        lastScale = it.v; cur = 0;
      } else {                                                    // نص / ربع
        if (cur === 0 && lastScale) total += lastScale * it.v;     // الفين ونص
        else cur += it.v;                                          // نص مليون
      }
    }
    total += cur;
    if (!hasNum && !hasScale) return null;                        // "نص" alone is not money
    if (!hasScale && total < 1000 && !exact) total *= 1000;        // Iraqi: "بخمسة" = 5000, but "250 دينار" stays 250
    total = Math.round(total);
    if (!(total > 0)) return null;
    return { value: total, strong: hasScale || big };
  }

  // tokens: normalised words. Returns phrases {start,end,b,value,strong}
  function findPhrases(nt) {
    const out = [];
    let cur = null, pendingB = -9, joined = false;
    const close = () => {
      if (!cur) return;
      const exact = /^(دينار|دنانير)$/.test(nt[cur.end + 1] || '');
      const ev = evalPhrase(cur.items, exact);
      if (ev) out.push({ start: cur.start, end: cur.end, b: cur.b, value: ev.value, strong: ev.strong || cur.b });
      cur = null;
    };
    for (let i = 0; i < nt.length; i++) {
      const t = nt[i];
      if (t === 'ب') { close(); pendingB = i; continue; }
      if (t === 'و' && cur && i + 1 < nt.length && numTok(nt[i + 1])) { joined = true; continue; }
      const n = t === '|' ? null : numTok(t);
      // Two numbers side by side with no "و" are two separate amounts, not a sum:
      // "30 300 الف" (a spoken correction) must not become 330,000.
      // Exceptions: "ثلاث مية" (3 x 100) and anything joined by و ("مية وخمسين").
      if (n && cur && n.kind === 'num') {
        const last = cur.items[cur.items.length - 1];
        const hundreds = n.v === 100 && last.kind === 'num' && last.v < 10;
        if (last.kind === 'num' && !hundreds && !n.vav && !joined) close();
        else if (n.b && !n.vav) close();
      }
      joined = false;
      if (n) {
        if (!cur) {
          const b = n.b || pendingB === i - 1;
          cur = { start: b && pendingB === i - 1 ? pendingB : i, items: [], b };
        }
        cur.items.push(n); cur.end = i;
      } else close();
    }
    close();
    return out;
  }

  // ---------- words ----------
  const EXP_VERBS = nset(['صرفت', 'اشتريت', 'شريت', 'دفعت', 'انطيت', 'نطيت', 'حطيت', 'جبت', 'اكلت',
    'شربت', 'خلصت', 'اخذت', 'خذيت', 'تغديت', 'تعشيت', 'فطرت', 'ركبت', 'عبيت', 'شحنت', 'سحبت', 'طلعت', 'كلفني', 'كلفتني']);
  const INC_VERBS = nset(['استلمت', 'استلم', 'قبضت', 'اجاني', 'اجتني', 'جاني', 'وصلني', 'وصلتني',
    'انطاني', 'انطوني', 'انطتني', 'نطاني', 'حولولي', 'حولي', 'حولتلي', 'ربحت', 'استلمنا', 'نزل']);
  const INC_NOUNS = nset(['راتب', 'راتبي', 'الراتب', 'معاش', 'معاشي', 'خرجية', 'خرجيتي', 'الخرجية']);
  const START_FILLERS = nset(['اكله', 'اكلة', 'اكلك', 'اكلج', 'اكول', 'اكولك', 'اكلها', 'افتحج', 'هلا', 'مرحبا',
    'سجل', 'سجلي', 'اكتب', 'اكتبلي', 'حطلي', 'سجللي']);
  const NOTE_SKIP = nset(['اليوم', 'هسه', 'هسة', 'هسع', 'يعني', 'اني', 'انا', 'امس', 'البارحة', 'البارح', 'اول', 'قبل',
    'على', 'عل', 'علي', 'دينار', 'دنانير', 'عراقي', 'بس', 'حقها', 'حقه', 'سعرها', 'سعره', 'بسعر', 'قيمتها',
    'بيها', 'بيه', 'و', 'ب', 'من', 'لا', 'قصدي', 'اقصد', 'مو', 'هذا', 'هاي', 'هاذا', 'الشهر', 'هالشهر', 'ال', '|', 'شي', 'شغلة', 'الي', 'اللي']);

  function variants(w) {
    const out = [w];
    let t = w;
    if (t.length > 2 && t[0] === 'و') { t = t.slice(1); out.push(t); }
    for (const p of ['بال', 'وال', 'لل', 'ال', 'ب', 'ل', 'ف', 'ك']) {
      if (t.length > p.length + 1 && t.startsWith(p)) {
        const r = t.slice(p.length); out.push(r);
        if (p.length === 1 && r.startsWith('ال') && r.length > 3) out.push(r.slice(2));
      }
    }
    return out;
  }
  const inSet = (w, set) => variants(w).some(v => set.has(v));

  // ---------- categories ----------
  const CATS = [
    { id: 'food', name: 'أكل', icon: '🍽️', kw: ['اكل', 'اكلت', 'غدا', 'غداء', 'تغديت', 'فطور', 'فطرت', 'ريوك', 'عشا', 'عشاء', 'تعشيت', 'مطعم', 'سندويش', 'سندويشة', 'لفة', 'لفات', 'فلافل', 'شاورما', 'كص', 'تكة', 'كباب', 'بركر', 'برغر', 'بيتزا', 'خبز', 'صمون', 'معجنات', 'سمك', 'مسكوف', 'دجاج', 'لحم', 'باجة', 'قيمر', 'كاهي', 'فواكه', 'خضرة', 'رز', 'تمن', 'بيض', 'جبن', 'طعام', 'وجبة', 'دليفري', 'توصيل اكل', 'كرزات', 'ماكولات', 'مطبخ', 'حمص', 'فول', 'كبة', 'دولمة', 'برياني', 'زلاطة', 'سلطة', 'مشويات'] },
    { id: 'drinks', name: 'مشروبات وحلويات', icon: '☕', kw: ['جاي', 'چاي', 'شاي', 'قهوة', 'كوفي', 'نسكافيه', 'كابتشينو', 'لاتيه', 'عصير', 'ببسي', 'بيبسي', 'كولا', 'سفن', 'مشروب', 'مشروبات', 'ريدبول', 'طاقة', 'ايس', 'ايسكريم', 'موطا', 'دوندرمة', 'حلويات', 'حلو', 'كيك', 'كيكة', 'شكولاتة', 'جكليت', 'بسكت', 'ماي', 'مي', 'مياه', 'لبن', 'نستله'] },
    { id: 'transport', name: 'مواصلات', icon: '🚕', kw: ['كراج', 'تكسي', 'تاكسي', 'كيا', 'كوستر', 'باص', 'خط', 'بنزين', 'كاز', 'كريم', 'اوبر', 'توك', 'توكتوك', 'تكتك', 'ستوتة', 'اجرة', 'سيارة', 'موقف', 'باركينك', 'مواصلات', 'نقل', 'سايق', 'ركبت', 'عبيت', 'غسل سيارة', 'تصليح', 'كراج السيارة'] },
    { id: 'smoke', name: 'جكاير وأركيلة', icon: '🚬', kw: ['جكاير', 'جكارة', 'جكارات', 'سكاير', 'سجاير', 'سيكارة', 'دخان', 'معسل', 'اركيلة', 'نركيلة', 'ناركيلة', 'شيشة', 'فيب', 'ڤيب', 'بود', 'نكهة', 'نكهات', 'تتن', 'ولاعة', 'كليك'] },
    { id: 'phone', name: 'رصيد وانترنت', icon: '📱', kw: ['رصيد', 'كارت', 'كارتات', 'انترنت', 'نت', 'اشتراك', 'باقة', 'شحن', 'شحنت', 'اسيا', 'زين', 'كورك', 'وايفاي', 'واي', 'نتفلكس', 'شاهد'] },
    { id: 'study', name: 'دراسة', icon: '📚', kw: ['كتاب', 'كتب', 'ملزمة', 'ملازم', 'طباعة', 'طبع', 'طبعت', 'استنساخ', 'نسخ', 'قرطاسية', 'دفتر', 'قلم', 'اقلام', 'محاضرة', 'محاضرات', 'كورس', 'جامعة', 'كلية', 'قسط', 'اقساط', 'ملخص', 'سلايدات', 'مكتبة', 'ورق', 'تجليد', 'هايلايتر', 'كالكوليتر'] },
    { id: 'health', name: 'صحة', icon: '💊', kw: ['صيدلية', 'دوا', 'دواء', 'ادوية', 'علاج', 'عيادة', 'تحليل', 'تحاليل', 'مستشفى', 'فيتامين', 'فيتامينات', 'حبوب', 'مسكن', 'طبيب', 'سونار', 'اشعة', 'كمامات'] },
    { id: 'clothes', name: 'ملابس', icon: '👕', kw: ['ملابس', 'هدوم', 'قميص', 'تيشيرت', 'تيشرت', 'بنطرون', 'بنطلون', 'جينز', 'حذاء', 'قندرة', 'جزمة', 'نعال', 'جاكيت', 'قاط', 'بدلة', 'جواريب', 'تراكسوت', 'هودي', 'سترة', 'دشداشة', 'عباية', 'حجاب', 'شال'] },
    { id: 'fun', name: 'طلعات وترفيه', icon: '🎮', kw: ['كافيه', 'كافي', 'سينما', 'طلعة', 'طلعات', 'لعب', 'العاب', 'بلي', 'بلايستيشن', 'بلستيشن', 'مول', 'منتزه', 'ملاهي', 'سفرة', 'رحلة', 'جيم', 'نادي', 'مباراة', 'ببجي', 'شدات', 'جواهر', 'كوينز', 'بولنك', 'بلياردو'] },
    { id: 'home', name: 'البيت', icon: '🏠', kw: ['بيت', 'كهرباء', 'مولدة', 'امبير', 'امبيرات', 'غاز', 'قنينة', 'ايجار', 'تنظيف', 'منظفات', 'صابون', 'شامبو', 'معجون', 'مناديل', 'كلينكس', 'سوق', 'مسواك', 'مواد', 'اغراض', 'تصليحات', 'فلتر', 'بطارية'] },
    { id: 'personal', name: 'شخصي', icon: '✂️', kw: ['موبايل', 'تلفون', 'شاحن', 'سماعة', 'سماعات', 'كفر', 'حلاق', 'حلاقة', 'زيان', 'عطر', 'عطور', 'كريمات', 'كريم شعر', 'مكياج', 'ساعة', 'نظارة', 'محفظة', 'جنطة', 'شنطة'] },
    { id: 'gifts', name: 'هدايا ومساعدات', icon: '🎁', kw: ['هدية', 'هدايا', 'عيدية', 'صدقة', 'خيرة', 'تبرع', 'مساعدة', 'دين', 'ديون', 'سلفة', 'قرض', 'زكاة'] },
    { id: 'other', name: 'أخرى', icon: '📦', kw: [] }
  ].map(c => Object.assign(c, { nkw: c.kw.map(normWord) }));
  const INCOME_CAT = { id: 'income', name: 'فلوس استلمتها', icon: '💰' };

  function categorize(nt) {
    // first matching word wins; earlier categories break ties
    for (const w of nt) {
      if (w === '|' || numTok(w) || NOTE_SKIP.has(w)) continue;   // "دينار" must not match "دين"
      const vs = variants(w);
      for (const c of CATS) {
        for (const k of c.nkw) {
          if (k.includes(' ')) continue;
          if (vs.some(v => v === k || (k.length >= 3 && v.startsWith(k) && v.length - k.length <= 3))) return c.id;
        }
      }
    }
    const joined = ' ' + nt.join(' ') + ' ';
    for (const c of CATS) for (const k of c.nkw) if (k.includes(' ') && joined.includes(' ' + k + ' ')) return c.id;
    return 'other';
  }

  // ---------- splitting ----------
  function splitChunk(ot, nt) {
    const ph = findPhrases(nt);
    const strong = ph.filter(p => p.strong);
    if (strong.length < 2) return [{ ot, nt }];
    const cuts = [];
    for (let k = 0; k < strong.length - 1; k++) {
      const a = strong[k], b = strong[k + 1];
      let cut = -1;
      for (let j = a.end + 1; j < b.start && cut < 0; j++) if (inSet(nt[j], EXP_VERBS) || inSet(nt[j], INC_VERBS)) cut = j;
      for (let j = a.end + 1; j < b.start && cut < 0; j++) if (nt[j].length > 2 && nt[j][0] === 'و' && !numTok(nt[j])) cut = j;
      if (cut < 0) cut = a.b ? a.end + 1 : b.start;
      cuts.push(cut);
    }
    const out = []; let s = 0;
    for (const c of cuts.concat(nt.length)) { if (c > s) out.push({ ot: ot.slice(s, c), nt: nt.slice(s, c) }); s = c; }
    return out;
  }

  function dayOffset(nt) {
    const j = ' ' + nt.join(' ') + ' ';
    if (/ (اول|قبل) امس /.test(j)) return -2;
    if (/ (امس|البارحه|البارح|يم امس) /.test(j)) return -1;
    return 0;
  }

  function buildEntry(ot, nt) {
    const ph = findPhrases(nt);
    if (!ph.length) return null;
    const strong = ph.filter(p => p.strong);
    const pick = (strong.length ? strong : ph).reduce((a, b) => (b.value > a.value ? b : a));
    const hasIncNoun = nt.some(w => inSet(w, INC_NOUNS));
    const hasIncVerb = nt.some(w => inSet(w, INC_VERBS));
    const hasExpVerb = nt.some(w => inSet(w, EXP_VERBS));
    const income = hasIncNoun || (hasIncVerb && !hasExpVerb);
    const used = new Set();
    for (const p of ph) for (let i = p.start; i <= p.end; i++) used.add(i);
    const noteWords = [];
    nt.forEach((w, i) => {
      if (used.has(i) || numTok(w) || NOTE_SKIP.has(w)) return;
      if (inSet(w, EXP_VERBS) || inSet(w, INC_VERBS)) return;
      noteWords.push(ot[i].replace(/^ب(?=ال)/, ''));
    });
    const cat = income ? 'income' : categorize(nt.filter((_, i) => !used.has(i)));
    return {
      type: income ? 'in' : 'out',
      amount: pick.value,
      cat,
      note: noteWords.join(' ').trim()
    };
  }

  // "30 الف لا 300 الف" / "الفين قصدي ثلاث تالاف": drop the amount said before the correction word.
  const CORR = nset(['لا', 'لالا', 'اقصد', 'قصدي', 'عفوا', 'اسف', 'سوري', 'غلط']);
  const NOT = nset(['مو', 'مش', 'ليس', 'وليس', 'ومو']);
  function applyCorrections(ot, nt) {
    for (let guard = 0; guard < 10; guard++) {
      const ph = findPhrases(nt);
      let changed = false;
      for (let k = 0; k < nt.length && !changed; k++) {
        if (!CORR.has(nt[k])) continue;
        let j = k - 1;
        while (j >= 0 && (nt[j] === '|' || CORR.has(nt[j]))) j--;
        const p = ph.find(q => q.end === j);
        if (!p || !ph.some(q => q.start > k)) continue;
        let e = k;
        while (e + 1 < nt.length && (CORR.has(nt[e + 1]) || nt[e + 1] === '|')) e++;
        ot.splice(p.start, e - p.start + 1); nt.splice(p.start, e - p.start + 1);
        changed = true;
      }
      // "استلمت 300 مو صرفت 300": drop "مو" and everything up to the amount after it
      for (let k = 0; k < nt.length && !changed; k++) {
        if (!NOT.has(nt[k])) continue;
        const before = ph.some(q => q.end < k), after = ph.find(q => q.start > k);
        if (!before || !after) continue;
        ot.splice(k, after.end - k + 1); nt.splice(k, after.end - k + 1);
        changed = true;
      }
      if (!changed) return;
    }
  }

  function parse(text, now) {
    now = now || new Date();
    const p = pre(text);
    if (!p) return [];
    let ot = p.split(' '), nt = ot.map(normWord);
    // drop "اكله / اكلك ..." spoken at the very start (means "I tell it", not food)
    while (nt.length && (START_FILLERS.has(nt[0]) || nt[0] === 'اليوم' || nt[0] === '|')) { ot.shift(); nt.shift(); }
    applyCorrections(ot, nt);
    const off = dayOffset(nt);
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off,
      off ? 12 : now.getHours(), off ? 0 : now.getMinutes());
    // chunks by punctuation
    const chunks = [];
    let co = [], cn = [];
    nt.forEach((w, i) => {
      if (w === '|') { if (cn.length) chunks.push({ ot: co, nt: cn }); co = []; cn = []; }
      else { co.push(ot[i]); cn.push(w); }
    });
    if (cn.length) chunks.push({ ot: co, nt: cn });
    // also split before verbs when the running piece already has an amount
    const pieces = [];
    for (const ch of chunks) {
      let so = [], sn = [];
      ch.nt.forEach((w, i) => {
        const isVerb = inSet(w, EXP_VERBS) || inSet(w, INC_VERBS);
        if (isVerb && sn.length && findPhrases(sn).length) { pieces.push({ ot: so, nt: sn }); so = []; sn = []; }
        so.push(ch.ot[i]); sn.push(w);
      });
      if (sn.length) pieces.push({ ot: so, nt: sn });
    }
    const out = [];
    for (const pc of pieces) {
      for (const sub of splitChunk(pc.ot, pc.nt)) {
        const e = buildEntry(sub.ot, sub.nt);
        if (e) { e.ts = date.getTime(); out.push(e); }
        else if (out.length) {
          // words without an amount ("... ، كراج") describe the previous item
          const last = out[out.length - 1];
          const extra = sub.ot.filter((w, i) => !NOTE_SKIP.has(sub.nt[i])).join(' ');
          if (extra) last.note = (last.note + ' ' + extra).trim();
          if (last.type === 'out' && last.cat === 'other') last.cat = categorize(sub.nt);
        }
      }
    }
    return out;
  }

  const api = { parse, categorize: w => categorize(pre(w).split(' ').map(normWord)), CATS, INCOME_CAT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MasareefParser = api;
})(this);
