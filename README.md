# KadrRadar — işçi axınını proqnozlaşdıran HR qərar dəstək sistemi

İşçilərin şirkətdən ayrılma (attrition) riskini maşın öyrənməsi ilə proqnozlaşdıran **çox-şirkətli (multi-tenant)
SaaS platforması**. Hər şirkət qeydiyyatdan keçir, öz işçi datasını (Excel/CSV) yükləyir və sistem **məhz o şirkətin
datası üzərində** model öyrədir. Nəticədə HR şöbəsi görür:

- **kim** risk altındadır və **nə dərəcədə** (ehtimal + risk səviyyəsi);
- **niyə** — hər proqnoz SHAP ilə izah olunur, konkret HR tövsiyələri verilir;
- **şirkətə nəyə başa gələ bilər** — gözlənilən itki manatla, tədbirin xalis faydası (ssenari simulyatoru).

Demo data: [IBM HR Analytics Employee Attrition](https://www.kaggle.com/datasets/pavansubhasht/ibm-hr-analytics-attrition-dataset) — 1470 işçi, ~16% attrition.

---

## İşə salma

Backend və frontend **iki ayrı terminalda** adi əmrlərlə işə salınır.

### Tələblər

- **Python 3.10+** (3.13 ilə yoxlanılıb)
- **Node.js 18+** (22 ilə yoxlanılıb)

### 1. İlk quraşdırma (bir dəfə)

```bash
# Layihənin kök qovluğunda
python -m venv .venv
.venv\Scripts\activate            # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt

cd frontend
npm install
cd ..
```

### 2. Terminal 1 — Backend (API, port 8000)

```bash
.venv\Scripts\activate
cd backend
uvicorn app.main:app --reload --port 8000
```

### 3. Terminal 2 — Frontend (veb interfeys, port 5173)

```bash
cd frontend
npm run dev
```

Brauzerdə açın: **<http://localhost:5173>** · API sənədləri (Swagger): **<http://localhost:8000/docs>**

> İlk başlanğıcda backend avtomatik olaraq: bazanı yaradır → demo şirkəti və admin hesabını əlavə edir →
> `models/` qovluğundakı hazır modeli demo şirkətə bağlayır (yoxdursa ~30 saniyəyə öyrədir) → IBM datasetindən
> 1470 demo işçini yükləyir.

### Hesablar

| Necə | İstifadəçi | Şifrə |
|---|---|---|
| Demo şirkət (IBM datası ilə hazır) | `admin` | `admin123` |
| Öz şirkətiniz | Giriş səhifəsində **“Şirkət qeydiyyatı”** | — |

> ⚠️ Real istifadədə `SECRET_KEY` və `ADMIN_PASSWORD` mühit dəyişənlərini mütləq dəyişin.

---

## Yeni şirkət necə başlayır (3 addım, ~2 dəqiqə)

1. **Qeydiyyat** — şirkətin adı, sahəsi və admin hesabı. Hər şirkətin datası, modeli və tarixçəsi digərlərindən tam
   təcrid olunub.
2. **Data mərkəzi → faylı yükləyin** (`.xlsx` və ya `.csv`). Sehrbaz 4 addımdan ibarətdir:
   - **Sütunların avtomatik tanınması** — “Aylıq maaş”, “Maaş (AZN)”, “Salary”, “Ezamiyyət” və s. Azərbaycan və
     ingilis dillərində sinonimlər, transliterasiya və bulanıq (fuzzy) uyğunlaşdırma. Lazım olsa əl ilə
     düzəldilir.
   - **Dəyərlərin normallaşdırılması** — “Bəli/Xeyr”, “Kişi/Qadın”, `1 200,50 ₼`, 1–5 və 1–10 şkalalar → 1–4.
   - **Tarixlərdən xüsusiyyətlər** — işə qəbul / çıxma / doğum tarixlərindən staj, yaş və ayrılma statusu özü
     hesablanır.
   - **Keyfiyyət hesabatı** — 0–100 bal, doluluq, yanlış dəyərlər, çatışmayan vacib sahələr, önizləmə.
3. **İdxal → model avtomatik öyrədilir** — 4 alqoritm müqayisə olunur, ən yaxşısı seçilir, bütün işçilərin riski
   hesablanır. Gedişat bütün səhifələrdə yuxarı paneldə görünür.

Faylınız hazır deyilsə: **“Nümunə faylla sına”** düyməsi Azərbaycan formatında (nöqtəli vergül, AZN maaşlar,
Azərbaycan dilində başlıqlar, tarixlər) 600 işçilik faylla bütün prosesi göstərir. **“Boş şablon”** standart
sütunları verir.

**Minimum tələblər:** 100 statusu məlum işçi, 15 ayrılma halı, ən azı 4 dolu xüsusiyyət. Data idxal etmək üçün
bunlar şərt deyil (məs. mövcud modellə yeni işçiləri qiymətləndirmək).

### Yenidən öyrətmə və model versiyaları

- **Model və versiyalar** səhifəsində **“Yenidən öyrət”** kartı hamıya görünür (yalnız admin başlada bilər).
- Hər öyrətmə **yeni versiya** yaradır (v1, v2, …); köhnələr saxlanılır. Yeni versiya pis nəticə versə,
  **“Aktivləşdir”** ilə əvvəlkinə bir kliklə qayıtmaq olar (rollback). Cədvəldə versiyalar arası ROC-AUC dəyişməsi
  göstərilir.
- Data mərkəzindən yeni idxal (rejim: **əvəz et** və ya **əlavə et / yenilə** — tabel nömrəsinə görə upsert)
  avtomatik yeni versiya öyrədir.

---

## Funksionallıq

| Səhifə | Təsvir |
|---|---|
| **Giriş / Şirkət qeydiyyatı** | JWT; hər istifadəçi bir şirkətə aiddir. Rollar: `admin`, `hr_manager` |
| **İdarə paneli** | KPI-lar, **gözlənilən itki (valyuta ilə)**, **avtomatik nəticələr** (orta göstəricidən 1.4×+ yüksək ayrılma faizi olan qruplar, əsas risk faktoru), şöbə/vəzifə/yaş üzrə ayrılma faizi, risk paylanması, ən riskli işçilər və onların əvəzləmə xərci. Yeni şirkət üçün başlanğıc bələdçisi |
| **Data analizi** | Şirkətin öz datasından gələn filtrlər; 14 ölçü üzrə dinamik müqayisə (boş ölçülər gizlənir), yaş–gəlir səpələnməsi |
| **İşçilər** | Axtarış, filtr, sıralama, səhifələmə; CRUD; boş sahələrə icazə (model imputasiya edir) |
| **Fərdi proqnoz** | Forma (yalnız modelin istifadə etdiyi sahələr) və ya bazadan seçim → ehtimal, SHAP, tövsiyələr |
| **Ssenari simulyatoru** | HR-ın idarə edə biləcəyi parametrlər (diapazonlar şirkətin datasından); risk + **maliyyə təsiri**: gözlənilən itki əvvəl/sonra, qənaət, tədbirin illik xərci, **xalis fayda və ROI** |
| **Toplu proqnoz** | Namizədlər üçün CSV; çatışmayan sütunlar xəbərdarlıqla median/moda ilə doldurulur; CSV/Excel endirmə |
| **Model və versiyalar** | Aktiv model, **model kartı** (məhdudiyyətlər haqqında avtomatik xəbərdarlıqlar), optimal hədd, yenidən öyrətmə, **versiyalar və rollback**, metrik cədvəli (PR-AUC daxil), ROC və **Precision–Recall** əyriləri, confusion matrix, feature importance, qlobal SHAP |
| **Risk seqmentləri** | KMeans + PCA səpələnmə qrafiki, seqment profilləri |
| **Proqnoz tarixçəsi** | Admin şirkətin bütün proqnozlarını, HR menecer yalnız özününkünü görür |
| **Data mərkəzi** | İdxal sehrbazı, sahələrin doluluğu, idxal tarixçəsi, şablon / nümunə / ixrac, datanın silinməsi |
| **Şirkət və komanda** | Valyuta (AZN, USD, EUR, TRY, RUB, GBP), işçini əvəzləmə xərci (aylıq maaşla), komanda üzvləri və rollar |

### Maşın öyrənməsi (`machinelearning.py`)

Modul həm müstəqil işləyir (`python machinelearning.py [--data fayl.csv] [--out qovluq] [--fast]`), həm də backend
tərəfindən import olunur.

- **Çevik sxem:** 30 standart xüsusiyyətdən faylda olanlar götürülür; ≥50% dolu sütunlar modelə daxil edilir;
  boşluqlar median / “Naməlum” ilə doldurulur. Şirkətə xas kateqoriyalar (şöbə, vəzifə adları) sərbəstdir;
  nadir dəyərlər `infrequent` qrupuna düşür.
- **Modellər:** Logistic Regression, Random Forest, XGBoost, SVM
- **Balanssızlıq:** SMOTE — `imblearn.Pipeline` daxilində, yalnız öyrətmə fold-larına (data leakage yoxdur);
  qonşu sayı kiçik datada avtomatik azaldılır.
- **Qiymətləndirmə:** 80/20 stratified bölgü + 5-fold stratified CV; Accuracy, Precision, Recall, F1, ROC-AUC,
  **PR-AUC**, confusion matrix, ROC və PR əyriləri, **F1-i maksimallaşdıran optimal hədd**.
- **Model seçimi:** CV ROC-AUC (bərabərlikdə PR-AUC); ən yaxşı model bütün data üzərində yenidən öyrədilir.
- **Dürüst risk balları (out-of-fold):** öyrətmə datasındakı işçilərin riski həmin işçini **görməyən** modeldən
  alınır (`cross_val_predict`). Əks halda model öyrəndiyi işçiləri “əzbərləyir” və mövcud işçilərin riski süni
  aşağı görünür. Seqmentasiya da bu ballar üzərində qurulur.
- **İzah:** SHAP (`Linear` / `Tree` / `Kernel` explainer model tipinə görə), OneHot sütunları orijinal
  xüsusiyyətə toplanır; permutation importance.
- **Seqmentasiya:** KMeans (k=4) əsas HR göstəriciləri + risk üzərində; PCA ilə vizuallaşdırma.
- **Model kartı:** data həcmi, ayrılma halları, xüsusiyyət sayı və ayırdetmə qabiliyyətinə görə avtomatik
  xəbərdarlıqlar.
- **Risk səviyyələri:** aşağı < 35% ≤ orta < 65% ≤ yüksək.

Demo dataset üzrə nəticə:

| Model | CV ROC-AUC | Test ROC-AUC | Test PR-AUC | Recall | F1 |
|---|---|---|---|---|---|
| **Logistic Regression** ✓ | 0.831 | 0.798 | 0.555 | 0.617 | 0.468 |
| Random Forest | 0.810 | 0.792 | 0.493 | 0.255 | 0.348 |
| XGBoost | 0.818 | 0.798 | 0.535 | 0.340 | 0.464 |
| SVM | 0.790 | 0.758 | 0.497 | 0.426 | 0.471 |

Out-of-fold ROC-AUC (bütün 1470 işçi üzrə): **0.820**. PR-AUC-un təsadüfi səviyyəsi ayrılma faizinə (~0.16) bərabərdir.

### Maliyyə modeli

- **İşçini əvəzləmə xərci** = aylıq maaş × şirkətin əmsalı (default 6 ay; Şirkət səhifəsində dəyişdirilir).
- **Gözlənilən itki** = ayrılma ehtimalı × əvəzləmə xərci; İdarə panelində bütün fəal işçilər üzrə cəmlənir.
- **Ssenari simulyatoru:** qənaət = itki (əvvəl) − itki (sonra); tədbirin illik xərci = maaş artımı × 12;
  **xalis fayda** = qənaət − xərc; ROI = qənaət / xərc.

---


**Gündüz / gecə rejimi:** yuxarı paneldəki ay/günəş düyməsi ilə dəyişir, seçim brauzerdə yadda saxlanılır (ilk dəfə əməliyyat sisteminin teması götürülür). Bütün interfeys Azərbaycan dilindədir; alqoritm adları da tərcümə olunub (məs. "Logistik reqressiya").

## Testlər

```bash
cd backend
python -m pytest -v
```

37 test, o cümlədən:

- **çox-şirkətlilik:** şirkətlərin bir-birinin işçilərini və model versiyalarını görməməsi, modeli olmayan şirkətə
  `409 no_model`;
- **data idxalı:** Azərbaycan başlıqlarının tanınması, keyfiyyət hesabatı, səhv uyğunlaşdırma, əvəzetmə və əlavə rejimləri;
- **öyrətmə və versiyalar:** idxaldan sonra avtomatik öyrətmə, yenidən öyrətmə, rollback, out-of-fold risklər;
- **komanda və parametrlər:** üzvlər, rollar, şirkət parametrləri;
- **proqnoz:** proqnoz + SHAP, qismən data ilə proqnoz, what-if + maliyyə, toplu proqnoz (CSV/Excel),
  model metrikləri, seqmentlər, tarixçə;
- **təhlükəsizlik:** autentifikasiya və rol icazələri.

Testlər müvəqqəti qovluq və SQLite bazası ilə, sürətli öyrətmə rejimində işləyir; əsas bazaya toxunmur.

---

## API endpoint-ləri (əsasları)

| Metod | Yol | Təsvir |
|---|---|---|
| POST | `/auth/register-company` | Yeni şirkət + admin → JWT |
| POST | `/auth/login` | Giriş (form: username, password) → JWT + şirkət |
| GET | `/auth/me` | Cari istifadəçi və şirkət |
| GET / PATCH | `/org` | Şirkət parametrləri (valyuta, əvəzləmə xərci) |
| GET / POST | `/org/users` | Komanda / yeni üzv (admin) |
| PATCH / DELETE | `/org/users/{id}/role`, `/org/users/{id}` | Rol dəyişmə / silmə (admin) |
| GET | `/data/summary`, `/data/schema` | Data xülasəsi, standart sxem |
| GET | `/data/template`, `/data/sample`, `/data/export` | Şablon, nümunə fayl, ixrac |
| POST | `/data/upload` → `/data/validate` → `/data/import` | İdxal sehrbazı (admin) |
| DELETE | `/data/employees` | Şirkətin işçi datasını sil (admin) |
| GET | `/dashboard`, `/dashboard/analytics`, `/dashboard/filters` | KPI, nəticələr, analiz |
| GET | `/meta/features` | Aktiv modelin xüsusiyyətləri, diapazonlar, default profil |
| GET / POST / PUT / DELETE | `/employees`, `/employees/{id}` | İşçilər |
| POST | `/predict`, `/predict/employee/{id}`, `/predict/batch` | Proqnoz + SHAP |
| POST | `/whatif` | Ssenari + maliyyə təsiri |
| GET | `/models`, `/models/versions` | Aktiv modelin metrikləri, versiyalar |
| POST | `/models/versions/{id}/activate` | Rollback (admin) |
| POST / GET | `/models/retrain`, `/models/retrain/status` | Yenidən öyrətmə (admin) və gedişat |
| GET | `/segments`, `/history` | Seqmentlər, tarixçə |

Bütün endpoint-lər istifadəçinin şirkəti ilə məhdudlaşdırılır (`org_id`).

## Layihənin strukturu

```
Machine Learning/
├── machinelearning.py            # Bütün ML məntiqi: hazırlıq, öyrətmə, müqayisə, OOF, SHAP, seqmentasiya
├── WA_Fn-UseC_-HR-Employee-Attrition.csv
├── models/                       # Demo şirkətin ilkin modeli (avtomatik yaradılır)
├── backend/
│   ├── app/
│   │   ├── main.py               # FastAPI, başlanğıc, xəta idarəsi
│   │   ├── config.py             # Konfiqurasiya
│   │   ├── models.py             # Organization, User, Employee, ModelVersion, DataImport, PredictionHistory
│   │   ├── schemas.py            # Pydantic sxemləri
│   │   ├── security.py           # bcrypt, JWT, rollar, şirkət konteksti
│   │   ├── ml_service.py         # Şirkət üzrə modellər, versiyalar, fon öyrətməsi, OOF risklər
│   │   ├── data_import.py        # Fayl oxuma, sütun tanıma, normallaşdırma, keyfiyyət hesabatı
│   │   ├── seed.py               # Demo şirkət, admin, demo işçilər
│   │   └── routers/              # auth, org, data, dashboard, meta, employees, predict, whatif, ml_models, segments, history
│   ├── tests/                    # pytest
│   └── data/                     # SQLite bazası, şirkətlərin model versiyaları, yükləmələr (avtomatik)
├── frontend/src/
│   ├── context/                  # AuthContext (istifadəçi + şirkət), TrainingContext (öyrətmə gedişatı)
│   ├── components/               # Layout, UI, qrafiklər, formalar, SHAP/gauge
│   ├── pages/                    # 12 səhifə (o cümlədən DataCenter, Company)
│   └── lib/                      # Tərcümələr, valyuta formatı, rənglər
└── requirements.txt
```

## Konfiqurasiya (mühit dəyişənləri)

| Dəyişən | Default | Təsvir |
|---|---|---|
| `SECRET_KEY` | dev açarı | JWT imza açarı |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 480 | Tokenin müddəti |
| `DATA_DIR` | `backend/data` | Baza, model versiyaları, yükləmələr |
| `DATABASE_URL` | `sqlite:///backend/data/hr_attrition.db` | Verilənlər bazası |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `admin123` | Demo şirkətin admini |
| `TRAIN_FAST` | `0` | `1` — sürətli öyrətmə (3-fold, yüngül modellər; testlər üçün) |

## Problemlərin həlli

- **“Serverlə əlaqə yoxdur”** — backend terminalının açıq olduğunu və <http://localhost:8000> ünvanının cavab verdiyini yoxlayın.
- **“Şirkətiniz üçün hələ model öyrədilməyib”** — Data mərkəzindən data yükləyin; data varsa, Model səhifəsindən “Yenidən öyrət”.
- **Hər şeyi sıfırlamaq** — backend-i dayandırın, `backend/data/` qovluğunu silin, yenidən başladın.
- **Demo modeli yenidən öyrətmək** — `python machinelearning.py` (və ya `models/` qovluğunu silin).
- **Port məşğuldur** — 8000 və ya 5173 portunu istifadə edən proqramı bağlayın.
