/* اختبارات آلية لمنطق حساب بوابة صندوق الاستراحة.
   تستخرج الدوال الحسابية من app.js كما هي (دون نسخ يدوي) وتشغّلها على حالات معروفة النتائج.
   التشغيل: node tests/calc.test.js  — تخرج برمز 1 عند أي فشل. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

/* استخراج نص دالة باسمها مع موازنة الأقواس وتجاوز النصوص والتعليقات */
function extract(name) {
  const start = src.search(new RegExp('(^|\\n)function ' + name + '\\s*\\('));
  if (start < 0) throw new Error('function not found: ' + name);
  let i = src.indexOf('{', start);
  let depth = 0, j = i, mode = null, tplDepth = [];
  for (; j < src.length; j++) {
    const c = src[j], n = src[j + 1];
    if (mode === 'line') { if (c === '\n') mode = null; continue; }
    if (mode === 'block') { if (c === '*' && n === '/') { mode = null; j++; } continue; }
    if (mode === "'" || mode === '"') { if (c === '\\') j++; else if (c === mode) mode = null; continue; }
    if (mode === '`') {
      if (c === '\\') { j++; continue; }
      if (c === '$' && n === '{') { tplDepth.push(depth); mode = null; depth++; j++; continue; }
      if (c === '`') mode = null;
      continue;
    }
    if (c === '/' && n === '/') { mode = 'line'; j++; continue; }
    if (c === '/' && n === '*') { mode = 'block'; j++; continue; }
    if (c === "'" || c === '"' || c === '`') { mode = c; continue; }
    if (c === '{') depth++;
    if (c === '}') {
      depth--;
      if (tplDepth.length && depth === tplDepth[tplDepth.length - 1]) { tplDepth.pop(); mode = '`'; continue; }
      if (depth === 0) return src.slice(start, j + 1).replace(/^\n/, '');
    }
  }
  throw new Error('unbalanced braces in: ' + name);
}
function extractConst(name) {
  const start = src.search(new RegExp('(^|\\n)const ' + name + '\\s*='));
  if (start < 0) throw new Error('const not found: ' + name);
  const end = src.indexOf('\n', start + 1);
  return src.slice(start, end).replace(/^\n/, '').replace(/;\s*$/, '') + ';';
}

const names = ['getMonthDueState', 'analyzeMember', 'carryOf', 'closingOf', 'allocate', 'defaultMonthIdx', 'applyCarry'];
const code = [
  'let refDateStr = "2026-01-01";',
  'let currentPeriod = "2-2026";',
  'let appData = {};',
  'const P = () => appData[currentPeriod];',
  extractConst('monthShort'),
  ...names.map(extract),
  'globalThis.__api = { getMonthDueState, analyzeMember, carryOf, closingOf, allocate, defaultMonthIdx, applyCarry,',
  '  setRef: v => { refDateStr = v; }, setPeriod: v => { currentPeriod = v; }, setData: v => { appData = v; } };'
].join('\n');

const ctx = vm.createContext({});
vm.runInContext(code, ctx, { filename: 'app-extract.js' });
const A = ctx.__api;

/* ---------- أدوات تأكيد ---------- */
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + '\n      متوقع: ' + e + '\n      فعلي:  ' + a); }
}
const M = (over) => Object.assign({ name: 'عضو', target: 1500, pastDue: 0, pastPaid: 0, months: [0, 0, 0, 0, 0, 0] }, over || {});

/* ---------- getMonthDueState: فترة 2-2026 = يوليو..ديسمبر 2026 ---------- */
console.log('حالة استحقاق الشهر:');
A.setRef('2026-08-15');
eq(A.getMonthDueState('2-2026', 0), 'past_due', 'يوليو ماضٍ في منتصف أغسطس');
eq(A.getMonthDueState('2-2026', 1), 'grace', 'أغسطس الحالي قبل يوم 27 = مهلة');
eq(A.getMonthDueState('2-2026', 5), 'future', 'ديسمبر مستقبلي');
A.setRef('2026-08-27');
eq(A.getMonthDueState('2-2026', 1), 'grace', 'يوم 27 نفسه ما زال مهلة');
A.setRef('2026-08-28');
eq(A.getMonthDueState('2-2026', 1), 'past_due', 'يوم 28 = متأخر');
A.setRef('2027-01-05');
eq(A.getMonthDueState('2-2026', 5), 'past_due', 'بعد نهاية الفترة كل الشهور متأخرة');
A.setRef('2026-03-10');
eq(A.getMonthDueState('1-2026', 2), 'grace', 'فترة 1-2026: مارس هو الشهر الثالث (idx 2)');

/* ---------- analyzeMember ---------- */
console.log('تحليل العضو:');
A.setRef('2027-02-01'); // بعد الفترة: كل الشهور مستحقة
let a = A.analyzeMember(M({ months: [250, 250, 250, 250, 250, 250] }), '2-2026');
eq([a.fee, a.currPaid, a.totalRem, a.overdueNow, a.pct, a.overall], [250, 1500, 0, 0, 100, 'ok'], 'مسدد كامل: لا متبقي ولا تأخير');
a = A.analyzeMember(M({}), '2-2026');
eq([a.currPaid, a.totalRem, a.overdueNow, a.overall], [0, 1500, 1500, 'late'], 'لم يدفع شيئاً بعد الفترة: الكل متأخر');
a = A.analyzeMember(M({ pastDue: 500, pastPaid: 200 }), '2-2026');
eq([a.pastRem, a.overdueNow, a.totalRem], [300, 1800, 1800], 'متبقي سابق 300 يضاف للمتأخر والمتبقي');
a = A.analyzeMember(M({ pastDue: 200, pastPaid: 500, months: [250, 250, 250, 250, 250, 250] }), '2-2026');
eq([a.pastRem, a.totalRem, a.pct], [0, 0, 100], 'سداد سابق زائد لا يخلق متبقياً سالباً');
A.setRef('2026-08-15'); // أغسطس = شهر المهلة (idx 1)
a = A.analyzeMember(M({ months: [250, 0, 0, 0, 0, 0] }), '2-2026');
eq([a.overdueNow, a.graceDue, a.overall, a.states[0].state, a.states[1].state], [0, 250, 'wait', 'paid', 'grace'], 'دفع يوليو فقط: أغسطس في المهلة وليس متأخراً');
A.setRef('2026-09-01');
a = A.analyzeMember(M({ months: [250, 100, 0, 0, 0, 0] }), '2-2026');
eq([a.overdueNow, a.states[1].state, a.states[1].sf], [150, 'late', 150], 'دفع جزئي 100 من أغسطس: المتأخر 150');

/* ---------- carryOf ---------- */
console.log('المتبقي المرحّل:');
eq(A.carryOf(M({ months: [250, 250, 250, 250, 0, 0] })), 500, 'دفع 1000 من 1500: المرحّل 500');
eq(A.carryOf(M({ months: [250, 250, 250, 250, 0, 0], pastDue: 500, pastPaid: 200 })), 800, 'مع متبقي سابق صافٍ 300: المرحّل 800');
eq(A.carryOf(M({ months: [300, 300, 300, 300, 300, 300] })), 0, 'دفع زائد: المرحّل صفر لا سالب');

/* ---------- applyCarry (ترحيل بالترتيب، لا بالاسم) ---------- */
{
  const curr = { prevBalance: 1000, extPaid: 0, supportPaid: 0, expenses: [{ amount: 200 }],
    members: [
      { name: 'محمد سعد', target: 1500, months: [250,250,250,250,250,250], pastDue: 0, pastPaid: 0 },
      { name: 'عبدالله فهد', target: 1500, months: [250,250,0,0,0,0], pastDue: 250, pastPaid: 250 },
      { name: 'ناصر سعد', target: 600, months: [100,100,100,100,100,100], pastDue: 39, pastPaid: 39 } ] };
  // الفترة التالية بأسماء مختلفة (ألقاب) وبأرصدة افتتاحية قديمة خاطئة — نفس ترتيب الأعضاء
  const nx = { prevBalance: 1, expenses: [], extPaid: 0, supportPaid: 0,
    members: [
      { name: 'بو سعد', target: 1500, months: [0,0,0,0,0,0], pastDue: 500, pastPaid: 0 },
      { name: 'الزعيم', target: 1500, months: [0,0,0,0,0,0], pastDue: 999, pastPaid: 0 },
      { name: 'ناصر سعد', target: 600, months: [0,0,0,0,0,0], pastDue: 639, pastPaid: 0 } ] };
  A.applyCarry(curr, nx);
  eq(nx.prevBalance, A.closingOf(curr), 'applyCarry: prevBalance = closingOf(curr)');
  eq(nx.members[0].pastDue, 0, 'applyCarry: مسدد بالكامل رغم اختلاف الاسم -> 0');
  eq(nx.members[1].pastDue, 1000, 'applyCarry: متبقي الأشهر + المنقول الصافي');
  eq(nx.members[2].pastDue, 0, 'applyCarry: هدف مخفض مسدد -> 0');
  eq(nx.members[1].months.join(','), '0,0,0,0,0,0', 'applyCarry: لا يمس دفعات الفترة التالية');
}

/* ---------- closingOf ---------- */
console.log('رصيد الإقفال:');
eq(A.closingOf({ prevBalance: 100, extPaid: 50, supportPaid: 50, expenses: [{ amount: 300 }],
  members: [{ months: [250, 250, 250, 250, 0, 0], pastPaid: 200 }, { months: [0, 0, 0, 0, 0, 0], pastPaid: 0 }] }),
  1100, '100 افتتاحي + 1000 أشهر + 200 سابق + 50 خارجي + 50 دعم − 300 مصروفات = 1100');

/* ---------- allocate ---------- */
console.log('توزيع الدفعات:');
A.setData({ '2-2026': { monthNames: ['يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] } });
A.setPeriod('2-2026');
let r = A.allocate(M({ pastDue: 300 }), 1000);
eq([r.pastPaid, r.months, r.extra], [300, [250, 250, 200, 0, 0, 0], 0], '1000: تسدد السابق 300 ثم الشهور بالترتيب');
r = A.allocate(M({ pastDue: 300 }), 2000);
eq([r.pastPaid, r.months, r.extra], [300, [250, 250, 250, 250, 250, 450], 200], '2000: الزيادة 200 دفعة مقدمة في آخر شهر');
r = A.allocate(M({ pastDue: 300 }), 100);
eq([r.pastPaid, r.months], [100, [0, 0, 0, 0, 0, 0]], '100 أقل من المتبقي السابق: كله للسابق');
r = A.allocate(M({ months: [250, 250, 0, 0, 0, 0] }), 250);
eq(r.months, [250, 250, 250, 0, 0, 0], 'دفعة تكمل أول شهر ناقص فقط');

/* ---------- defaultMonthIdx ---------- */
console.log('شهر التحصيل الافتراضي:');
A.setPeriod('2-2026');
A.setRef('2026-10-20'); eq(A.defaultMonthIdx(), 3, 'أكتوبر في فترة يوليو..ديسمبر = idx 3');
A.setRef('2026-03-01'); eq(A.defaultMonthIdx(), 0, 'قبل بدء الفترة = أول شهر');
A.setRef('2027-02-01'); eq(A.defaultMonthIdx(), 5, 'بعد نهاية الفترة = آخر شهر');

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
