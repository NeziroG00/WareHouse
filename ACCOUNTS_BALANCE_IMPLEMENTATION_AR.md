# خطة تنفيذ قسم «الباقي» وربطه بالجلسات

## 0. الغرض والقرار النهائي

هذا الملف مرجع تنفيذي لـ GitHub Copilot. لا تنفذ الانتقال تلقائياً في خطوة واحدة؛ نفّذها بالترتيب وبنفس الدورة: اذكر ما ستغيره والملفات، واسأل عن تنفيذ الخطوة، نفذها، شغّل الفحوصات، لخّصها.

القرارات المحسومة:

- القسم الثالث اسمه **الباقي**.
- لا يتعامل مع موردين ولا بديون الزبائن الخارجية.
- الباقي يعني: المطعم مدين للزبون.
- التسديد داخل الدفتر = تسليم مبلغ الزبون خارج الرصيد؛ إن كان نقدياً يخرج فعلاً من جلسة الصندوق ويخصم المتوقع.
- خياران للتسديد: `inDrawer=true` للتسليم نقداً من الدرج، و`inDrawer=false` للتسليم خارج الدرج ولا يمس الصندوق.
- الزيادة والضبط لا يحركان الدرج.
- الكشف الورقي لا يعرف تسليمات الباقي؛ لذلك خصم التسليمات النقدية مطلوب دائماً ولا يوجد إعداد لتعطيل الحسبة.
- الحركات القديمة بلا `session_id` ولا أثّر على جلسات قديمة أو إغلاقات قديمة.
- جدول الباقي يبقى اسماً وبياناته كما هي حالياً لتفادي ترحيل خطير؛ لا تعد تسمية `cash_customer_balances` ولا `cash_customer_balance_entries` إلا بترحيل صريح لاحق.
- لا حذف مالي إطلاقاً؛ التصحيح هو الطريق الوحيد للتعديل.
- القسم الأخضر استخدام متغيرات قسم جديد فقط؛ لا تغيّر أزرق المخزن ولا برتقالي الصندوق.

القواعد الأساسية للمشروع:

- اقرأ `AGENTS.md` وطبّق قواعده حرفياً.
- لا تعدل ترحيلات موجودة؛ أضف `migration_v7_cash_balance_session.sql` وسجله في `internal/db/db.go` فقط.
- لا تضف جداول حسابات إلى `requiredTables`.
- المبالغ بأصغر وحدة وداخل معاملات SQLite؛ لا float.
- داخل المعاملة لا تستعمل `m.DB()` ولا تشغّل Query قبل إغلاق rows السابقة.
- رسائل الخطأ العربية وتعليقات الكود العربية.
- بعد كل تغيير Go شغّل `wails3 generate bindings` ولا تعدل bindings يدوياً.
- لا تعدل آلية النافذة أو `main.go` إلا لإضافة التبويب والـ module؛ لا تعدل سحب النافذة.

## 1. الحالة الحالية التي يجب حفظها

الحقول والملفات الحالية:

- ترحيل v5 يربط الزبون بالمصروف الاختياري عبر حقول في `cash_expenses`.
- ترحيل v6 ينشئ `cash_customer_balances` و`cash_customer_balance_entries`.
- لا حذف لرصيد الزبون أو حركاته بفضل triggers.
- الخدمة الحالية `CashCustomerBalanceService.Adjust` توجد في `internal/cash/balances.go`.
- واجهة الباقي الحالية في `frontend/src/cash/pages/Balances.tsx`.
- بطاقة الجلسة في `frontend/src/cash/components/SessionCard.tsx`.
- معادلة الإغلاق في `internal/cash/calc/calc.go` وفيها لا يفهم تسليمات الباقي.
- سجل جلسات الصندوق يحمّل المصروفات والإغلاقات والتصحيحات في `internal/cash/store.go`.

لا تعيد تصميم هذه البيانات من الصفر. أضف حقولاً للسجلات الحالية وحوّل الصفحة إلى قسم جديد منفصل.

## 2. ترحيل قاعدة البيانات v7

أنشئ ملفاً جديداً اسمه:

```text
internal/db/migration_v7_cash_balance_session.sql
```

أضف تضمينه في `internal/db/db.go` كما أضيفت v5/v6:

```go
//go:embed migration_v7_cash_balance_session.sql
var schemaV7 string

var migrations = []string{
    schemaV1,
    schemaV2,
    schemaV3,
    schemaV4,
    schemaV5,
    schemaV6,
    schemaV7,
}
```

ترحيل SQL مقترح:

```sql
ALTER TABLE cash_customer_balance_entries
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'set';

ALTER TABLE cash_customer_balance_entries
  ADD COLUMN session_id INTEGER;

ALTER TABLE cash_customer_balance_entries
  ADD COLUMN in_drawer INTEGER NOT NULL DEFAULT 0 CHECK (in_drawer IN (0,1));

ALTER TABLE cash_customer_balance_entries
  ADD COLUMN corrected INTEGER NOT NULL DEFAULT 0;

ALTER TABLE cash_customer_balance_entries
  ADD COLUMN voided INTEGER NOT NULL DEFAULT 0 CHECK (voided IN (0,1));

ALTER TABLE cash_customer_balance_entries
  ADD COLUMN original_delta_minor INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_cash_balance_entries_session_drawer
  ON cash_customer_balance_entries(session_id, in_drawer);
```

ملاحظة: العبارة أعلاه توضيحية ويجب تشغيلها على SQLite مع دعم ALTER ADD COLUMN، وتتعامل مع قواعد SQLite الفعلية قبل الكتابة. لا تستخدم `NOT NOT NULL`؛ الصيغة الصحيحة هي `NOT NULL`.

الحركات القديمة:

- `session_id = NULL`
- `in_drawer = 0`
- لا تعدلها أو تعيد تصنيفها
- لا تغير فرق أي إغلاق قديم

لا تضف الجداول الجديدة إلى `requiredTables`.

## 3. ترحيل معادلة الإغلاق

عدّل فقط `internal/cash/calc/calc.go` وأضف مبلغ تسليمات الباقي النقدية كمعامل صريح:

```go
func Compute(paper, expenses, balancePayouts, counted int64, sheetIncludesExpenses bool) Result {
    expected := paper
    if !sheetIncludesExpenses {
        expected -= expenses
    }
    expected -= balancePayouts

    diff := counted - expected
    // Balanced / Shortage / Surplus كما هو.
}
```

المفهوم: الكشف الورقي لا يعرف تسليمات الباقي ولا المصروفات حسب إعداد الكشف. إن كان إعداد الكشف لا يشمل المصروفات خصمها. خصم تسليمات الباقي دائماً.

أضف للنتيجة:

```go
BalancePayoutsMinor int64
```

وأضف معادلة اختبار في `calc_test.go` أو اختبارات موجودة:

- الكشف 100000، المصروفات 20000، تسليم الباقي 15000، الفعلي 65000؛ النتيجة مطابق.
- نفس الحالة لكن الفعلي 60000؛ عجز 5000.
- إذا `sheetIncludesExpenses=true` لا يُخصم المصروفات للمرة الثانية؛ لكن يُخصم تسليم الباقي.
- تسليم خارج الدرج لا يؤثر في المعادلة.
- التسليم المضبوط بمبلغ صفر لا يخصم.

### دالة تجميع التسليمات

أنشئ دالة داخل `internal/cash` مثلاً:

```go
func sessionBalancePayoutsTotal(q Q, sessionID int64) (int64, error)
```

استعمل الاستعلام:

```sql
SELECT COALESCE(SUM(ABS(delta_minor)), 0)
FROM cash_customer_balance_entries
WHERE session_id = ?
  AND in_drawer = 1
  AND kind = 'decrease'
  AND voided = 0
```

يجب أن يستثني التصحيحات الملغاة، ويُستخدم في:

- Preview
- Close
- CorrectClosing
- اشتقاقات ClosingDTO في store

لا تعاد المعادلة في واجهة React.

## 4. ربط التسديد بالجلسة

عدّل `BalanceAdjustInput` في `internal/cash/balances.go` ليضيف:

```json
{
  "inDrawer": true
}
```

سلوك التسديد `kind=decrease`:

1. إذا كان المبلغ أكبر من الرصيد، رفضه عربياً.
2. إن كان `inDrawer=true` اجلب جلسة مفتوحة إن وُجدت؛ إن لم توجد ابدأ جلسة فارغة في نفس المعاملة.
3. اجعل `session_id` مساوياً للجلسة المستعملة.
4. اجعل `in_drawer=1`.
5. اجعل `kind='decrease'` و`delta_minor=-amount`.
6. `in_drawer=false` يضبط `session_id=NULL` و`in_drawer=0`.
7. الزيادة و`set` يضبطان `session_id=NULL` و`in_drawer=0`.

المعاملة واحدة؛ لا تبدأ جلسة وتنهي المعاملة ثم تضيف حركة في معاملة ثانية.

لا تحفظ تسديداً نقدياً كمصروف عادي. هو حركة رصيد مرتبطة بـ session_id؛ لا تضف purpose صُنعي ولا تستخدم cash_expenses.

أضف دالة داخل خدمة الجلسة أو الرصيد للتأكد من جلسة واحدة مفتوحة. لا تستعمل دالة تبدأ جلسة خارج المعاملة.

## 5. تصحيح التسليم وحماية البيانات

الصورة المطلوبة: تصحيح تسديد سابق يحدّث الرصيد والعكس وتأثير الجلسة معاً.

أضف حقول DTO للحركة:

```go
SessionID           int64  `json:"sessionId"`
InDrawer            bool   `json:"inDrawer"`
Kind                string `json:"kind"`
Corrected           bool   `json:"corrected"`
Voided              bool   `json:"voided"`
OriginalDeltaMinor  int64  `json:"originalDeltaMinor"`
History             []CorrectionDTO `json:"history"`
```

عند تصحيح حركة decrease:

- يلزم `reason` واضح.
- احفظ `before` و`after` في `cash_corrections` entity `balance_entry`.
- عكس أثر القديم على الرصيد ثم طبّق الأثر الجديد.
- إن أصبح المبلغ الجديد 0 فضع `voided=1` و`delta_minor=0` ويكون الملغى ظاهراً في الواجهة.
- إن لم يكن التسليم الأول نقدياً ولا يتحول نقدياً فلا يربط بالجلسة.
- إن كان النقدياً وحول إلى خارج الدرج، لا يكون له أثر حالي في الجلسة وينشأ stale للإغلاق إذا كانت جلسته مغلقة.

لا تضف مسار DELETE للحركة ولا تسمح بتعديل الرصيد مباشرة خارج خدمة التصحيح.

أضف Entity للصرف لتصحيحات الباقي:

```go
Entity string // expense | closing | balance_entry
```

فلتر التصحيحات والواجهات والتصدير يجب أن يقبلا النوع الثالث.

## 6. DTO للجلسة وبطاقة الجلسة

وسّع SessionDTO بـ:

```go
BalancePayoutsMinor int64
BalancePayoutCount int
BalancePayouts []CustomerBalanceEntryDTO
```

أو استخدم اسم DTO أصغر خاصاً بالجلسة؛ لا تكرر المعادلة في الواجهة.

`store.loadSessions` يجب أن يحمل تسليمات الباقي بعد المصروفات وقبل الإغلاقات وتضيفها للجلسة مع تصحيحاتها.

SessionCard يعرض بعد المصروفات أو فوق الشريط السفلي:

- عنوان منفصل `تسليمات الباقي`
- اسم الزبون
- المبلغ
- شعار `نقداً من الدرج` أو `خارج الدرج`
- زر تصحيح إذا كان التسليم مصححاً أو ملغياً
- لا تعرض حركة زيادة أو ضبط كحركة جلسة

ClosingDTO يضيف:

```go
BalancePayoutsMinor int64
BalancePayoutCount int
Stale // يكون true إذا صُححت تسليمات بعد إغلاق الجلسة
RecordedBalancePayoutsMinor int64
```

حقل الإغلاق نفسه يجب حفظ مجموع التسليمات النقدية عند الإغلاق، وإلا لا يعرف الفرق المسجل والفرق الحالي للـ stale.

أضف إلى cash_closings في الترحيل v7:

```sql
ALTER TABLE cash_closings
  ADD COLUMN balance_payouts_minor INTEGER NOT NULL DEFAULT 0;

ALTER TABLE cash_closings
  ADD COLUMN recorded_balance_payouts_minor INTEGER NOT NULL DEFAULT 0;
```

عند الإغلاق الحالي سجل مجموع التسليمات في الحقلين. عند التصحيح للإغلاق استخدم المجموع الحالي للتسليمات في الحساب واعثر على stale بدليل الفرق المسجل.

تعديل `SessionCard` يضيف سطر:

```text
تسليمات الباقي للزبائن: 15000
```

داخل الشريط السفلي للإغلاق.

## 7. واجهة قسم الباقي منفصلة

أضف وحدة ثالثة للقسم الأخضر:

```text
frontend/src/accounts/
  api.ts
  pages/
  components/
  balances.ts
```

الحد الأدنى لبدء الفصل:

- انقل/أعد تصدير الصفحة الحالية من `frontend/src/cash/pages/Balances.tsx` إلى `frontend/src/accounts/pages/Balances.tsx`.
- لا تترك رابط «أرصدة الباقي» في شريط الصندوق.
- أضف زر ثالث في شريط التبديل وفي وضع ملء الشاشة.
- أضف صفحات الحسابات إلى `PageKey` و`AppModule` والقوائم.
- الاسم المقترح للواجهة: **الباقي**؛ الوحدة في data-module باسم `balances` أو `accounts` حسب اسم الملف. المستخدم يرى «الباقي» فقط.

الألوان:

- أخضر.
- أضف فقط متغيرات القسم الجديد مثل:

```css
html[data-module="balances"] {
  --module-accent: #15803d;
  --module-accent-soft: #dcfce7;
  --module-accent-border: #86efac;
  --module-workspace: #f7faf8;
}
```

لا يعدل ألوان المخزن والصندوق ولا متغيرات Ring العامة بطريقة ثابتة.

اختصارات:

- أضف `Ctrl+Shift+3` للوحدة؛ لا تضف اختصاراً آخر قبل أن يوافقه المشروع.
- حافظ على `e.code` لا `e.key`.
- لا تكرر اختصارات المخزن والصندوق.

الواجهة المطلوبة للتسديد:

- حقول الاسم والهاتف والمبلغ والسبب كما هي.
- حقل تبديل واضح: «نقداً من الدرج» الافتراضي أم «خارج الدرج».
- تأكيد مستقل قبل الحفظ.
- زر التسديد موجود، ولا يظهر زر زيادة أو ضبط خارج سياق الزبون.

قواعد الواجهة:

- الأرقام وMONEY داخل dir ltr.
- RTL وخصائص logical فقط.
- حالات الفراغ تستخدم Empty وPanel المشتركين.
- لا تعرض فراغاً قبل أول load.
- لا تغير الصنف عند change filter.

## 8. تصدير وتسليمات الجلسة

وسّع export المصروفات ليعرض تسليمات الباقي النقدية منفصلة، مثلاً الأعمدة:

```text
الوقت، نوع الحركة، الزبون، المبلغ، داخل الدرج، الجلسة، التصحيح، السبب
```

لا تدمج تسليمات الباقي في عمود المصروفات العادية. تقرير الصندوق يتضمن:

- مجموع المصروفات العادية
- مجموع تسليمات الباقي النقدية
- المتوقع والفرق بعد خصم الاثنين حسب الإعداد

لا تحتاج كشف الباقي الخارجي إلى قرض ديون الزبائن.

## 9. الاختبارات المطلوبة

لا تسلم حتى تمر هذه الاختبارات:

### قاعدة البيانات

- ترحيل v7 من قاعدة v6 يعمل ويحفظ الحركات القديمة.
- قاعدة v7 ترجع القائمة بالحركات القديمة session_id=NULL.
- لا حذف لحركة رصيد ولا رصيد أو جلسة.

### الحسابات

- تسديد 15000 نقداً ينقص الرصيد وينشئ entry مرتبطاً بالجلسة المفتوحة.
- تسديد خارج الدرج ينقص الرصيد ولا يغير total balance payouts.
- إذا لم توجد جلسة مفتوحة وكان التسديد نقدياً تبدأ جلسة واحدة فقط.
- الزيادة والضبط لا ينشئان session_id ولا يؤثران بالـ Drawer.
- التصحيح إلى مبلغ آخر يعدل الرصيد والفرق ويعتمد نفس الجلسة.
- التصحيح إلى صفر `voided=true` وdelta=0 ولا يمس الفرق الحالي.
- تصحيح تسليم مغلق يظهر stale ويحتفظ RecordedDiff والفرق المسجل.
- المبالغ كلها minor units ولا float.

### معادلة الإغلاق

- `SheetIncludesExpenses=false`: المتوقع = paper - expenses - balance payouts.
- `SheetIncludesExpenses=true`: المتوقع = paper - balance payouts.
- تسليم خارج الدرج لا يدخل الحسبة أبداً.

### التدفق الكامل

- افتح جلسة
- زد رصيد زبون بـ50000 دون أثر الدرج
- سلّم 15000 نقداً
- Preview وClose يجب أن يظهر فرقاً بعد الخصم
- تصحيح التسليم إلى 10000 بعد الإغلاق يحدث الفرق الحالي ويعمل stale
- تصحيح التسليم إلى صفر يلغي أثره ويحدّث الفرق الحالي

## 10. ترتب التنفيذ المقترح لـCopilot

نفّذ خطوة واحدة في الرد الواحد ولا تجمع تغييرات متداخلة:

1. الترحيل v7 وإضافته لـdb.go.
2. تعديل calc واختبارات المعادلة.
3. ربط Adjust بالجلسة وحقول التسليم.
4. دعم DTO/store للعرض في الجلسة.
5. التصحيح وحركة balance_entry في cash_corrections.
6. Preview/Close/CorrectClosing وstale.
7. إنشاء قسم frontend/accounts والـ module الأخضر والتنقل.
8. نقل صفحة الباقي من cash إلى accounts وتغيير API wrappers.
9. عرض تسليمات الباقي في SessionCard والتصدير والتقرير.
10. الاختبارات والبناء والحركة اليدوية.

لكل خطوة استخدم النص:

```text
ما ستغيّره:
الملفات التي ستمسها:
ما لن تمسه:
هل أنفذ الخطوة؟ 1) نفذ 2) نفذ مع تعديل 3) تخطها
```

## 11. ملفات مرجعية ذات صلة

```text
internal/db/migration_v6_cash_customer_balances.sql
internal/db/db.go
internal/cash/balances.go
internal/cash/calc/calc.go
internal/cash/sessions.go
internal/cash/store.go
internal/cash/dto.go
internal/cash/corrections.go
internal/cash/flow_test.go
frontend/src/cash/pages/Balances.tsx
frontend/src/cash/api.ts
frontend/src/cash/components/SessionCard.tsx
frontend/src/App.tsx
frontend/src/app.css
main.go
```

لا تعدل frontend/bindings يدوياً؛ شغّل Wails bindings بعد أي تغيير Go.

## 12. تعليمات التسليم النهائية

لا تغلق المهمة حتى:

- يمر `cd frontend && npm run build`
- تمر `go test ./internal/...`
- تنجح bindings في التوليد بعد الدوال الجديدة
- يلخص Copilot الملفات المعدلة وما لم يُجرّب يدوياً
- يقترح commit messages واضحة لكل خطوة
