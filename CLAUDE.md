# CLAUDE.md – הנחיות קבועות לסוכן

## מה הפרויקט
משחק דפדפן **Up/Down**: גרף נרות סינתטי נקטע, השחקן מנחש UP/DOWN, 10 סבבים × 100 נקודות, לוח מובילים ב-Firestore.
מטלת קורס. כל העבודה בענן (Claude Code on the Web + GitHub + Firebase), בלי התקנות מקומיות אצל המשתמש.

## היררכיית מקורות (מה גובר בסתירה)
1. הוראות המטלה (מחוץ למאגר)
2. `firestore.rules` – חוזה הנתונים והניקוד
3. `PRD.md` – חוקים, מסכים, UX
4. הקובץ הזה
5. `docs/` – הסברים בלבד

## מבנה
| נתיב | תפקיד |
|---|---|
| `public/index.html`, `style.css` | SPA, `dir="rtl"`. הגרף עצמו LTR |
| `public/app.js` | מסכים וזרימה בלבד |
| `public/game.js` | לוגיקה טהורה (בלי DOM/Firebase). הקבועים חייבים להתאים ל-`firestore.rules` |
| `public/charts.js` | טעינת `data/charts.json` |
| `public/chart.js` | עטיפה ל-Lightweight Charts + אנימציית חשיפה |
| `public/sound.js` | Web Audio (oscillator), בלי קובצי אודיו |
| `public/firebase.js` | Auth אנונימי, `runs/{uid}`, `scores/{uid}` |
| `public/firebase-config.js` | הקונפיג של הפרויקט. placeholder `REPLACE_ME` = מצב לא מקוון |
| `public/data/charts.json` | נוצר ע"י `tools/generate_charts.py`. **לא לערוך ידנית** |
| `.github/workflows/deploy.yml` | פריסה ל-Hosting בכל push ל-main |

## כללי עבודה
- **בלי build ובלי bundler.** ES Modules ישירות בדפדפן.
- ספריות מ-CDN **בגרסה נעולה** בלבד: Firebase `13.4.0` (gstatic), Lightweight Charts `5.3.0` (jsDelivr). שדרוג = שינוי מכוון אחד + בדיקה.
- **קרדיט ל-TradingView חובה** (רישיון Apache-2.0 + NOTICE): להשאיר `attributionLogo: true` ואת הקישור בפוטר. לא להשתמש בשם/לוגו TradingView כמיתוג המשחק.
- **אין מידע אישי**: רק כינוי + uid אנונימי. לא להוסיף email, שם, מיקום, analytics.
- שינוי בניקוד/סבבים/זמנים = לשנות יחד את `game.js`, `firestore.rules`, `tests/` ו-`PRD.md`.
- טקסט ממשתמש (כינוי) מוצג רק דרך `textContent`, אף פעם לא `innerHTML`.
- טקסטים בממשק בעברית. הערות בקוד באנגלית.
- כשל רשת/Firebase לא שובר את המשחק: הוא ממשיך לעבוד, רק בלי שמירה.
- `firebase-config.js` אינו סוד (ההגנה ב-Rules). **מפתח Service Account כן סוד**: רק ב-GitHub Secrets, לעולם לא ב-commit.

## בדיקות
- כללים: `npm install` ואז `npm run test:rules` (אמולטור Firestore, דורש Java). חייב לעבור 23/23 לפני כל שינוי ב-`firestore.rules`.
- הרצה מקומית מול אמולטורים: `npm run serve`, ואז `http://localhost:5000/?emulator`.
- ידני: 375px ו-1280px, השתקה, `prefers-reduced-motion`, משחק מלא עד שמירה בלוח.

## מגבלה ידועה (לא "לתקן" בלי Cloud Functions)
התשובות נמצאות ב-JSON בלקוח, ולכן ה-Rules בודקים רק שהציון **סביר**, לא שהוא **אמיתי**. פתרון מלא דורש ניקוד בשרת (תוכנית Blaze), מחוץ להיקף.

## Git
- commits קטנים עם הודעה שמתארת את השינוי.
- לא לבצע commit ל-`node_modules/` או למפתחות (ראו `.gitignore`).
