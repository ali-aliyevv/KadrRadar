"""
Şirkət datasının idxalı: istənilən formatdakı HR faylını standart sxemə çevirir.

Addımlar:
  1. read_upload        — CSV (istənilən ayırıcı və kodlaşdırma) və ya Excel faylını oxuyur
  2. suggest_mapping    — sütun adlarını standart sahələrlə avtomatik uyğunlaşdırır
                          (Azərbaycan/ingilis sinonimləri, transliterasiya, qeyri-dəqiq oxşarlıq)
  3. apply_mapping      — dəyərləri normallaşdırır (Kişi→Male, Bəli→Yes, "1 200,50 ₼"→1200.5),
                          tarixlərdən staj/yaş/statusu hesablayır, 1–5 və 1–10 şkalalarını 1–4-ə çevirir
  4. quality_report     — örtük, səhvlər, sinif balansı, model üçün yararlı sahələr, keyfiyyət balı
"""
import difflib
import io
import math
import re
from datetime import date, datetime, timedelta

import numpy as np
import pandas as pd

from .ml_service import ml

# ---------------------------------------------------------------------------
# Standart sxem: model xüsusiyyətləri + identifikatorlar + hədəf + tarix sahələri
# ---------------------------------------------------------------------------
EXTRA_FIELDS = {
    "full_name": {"label": "Ad, soyad", "type": "text", "group": "İdentifikasiya"},
    "employee_number": {"label": "İşçi (tabel) nömrəsi", "type": "id", "group": "İdentifikasiya"},
    "Attrition": {"label": "İşdən ayrılma statusu", "type": "target", "group": "Hədəf"},
    "HireDate": {"label": "İşə qəbul tarixi", "type": "date", "group": "Tarixlər"},
    "TerminationDate": {"label": "İşdən çıxma tarixi", "type": "date", "group": "Tarixlər"},
    "BirthDate": {"label": "Doğum tarixi", "type": "date", "group": "Tarixlər"},
}
FEATURE_GROUPS = {
    "Demoqrafik": ["Age", "Gender", "MaritalStatus", "Education", "EducationField", "DistanceFromHome"],
    "İş": ["Department", "JobRole", "JobLevel", "BusinessTravel", "OverTime", "JobInvolvement",
           "PerformanceRating", "TrainingTimesLastYear"],
    "Maliyyə": ["MonthlyIncome", "PercentSalaryHike", "StockOptionLevel", "DailyRate", "HourlyRate", "MonthlyRate"],
    "Məmnunluq": ["JobSatisfaction", "EnvironmentSatisfaction", "RelationshipSatisfaction", "WorkLifeBalance"],
    "Staj": ["TotalWorkingYears", "NumCompaniesWorked", "YearsAtCompany", "YearsInCurrentRole",
             "YearsSinceLastPromotion", "YearsWithCurrManager"],
}
GROUP_OF = {f: g for g, fs in FEATURE_GROUPS.items() for f in fs}
ALL_FIELDS = list(EXTRA_FIELDS) + ml.FEATURES

# Model üçün ən dəyərli sahələr (keyfiyyət hesabatında tövsiyə olunur)
KEY_FIELDS = ["OverTime", "MonthlyIncome", "JobSatisfaction", "YearsAtCompany", "Age", "JobRole",
              "Department", "MaritalStatus", "YearsSinceLastPromotion", "WorkLifeBalance",
              "EnvironmentSatisfaction", "StockOptionLevel", "JobLevel", "TotalWorkingYears"]

# 1–4 şkalalı sahələr (şirkətlər çox vaxt 1–5 və ya 1–10 istifadə edir → avtomatik çevrilir)
SCALE_1_4 = ["JobSatisfaction", "EnvironmentSatisfaction", "RelationshipSatisfaction",
             "WorkLifeBalance", "JobInvolvement"]

SYNONYMS = {
    "full_name": ["ad soyad", "soyad ad", "adi soyadi", "ad soyad ata adi", "saa", "s a a", "ad", "name",
                  "full name", "employee name", "isci", "iscinin adi", "emekdas", "fio"],
    "employee_number": ["tabel", "tabel nomresi", "tabel no", "isci nomresi", "isci id", "id", "employee id",
                        "employee number", "emp id", "kod", "isci kodu", "personal nomre"],
    "Attrition": ["attrition", "status", "isci statusu", "ayrilib", "ayrilma", "isden cixib", "isden ayrilib",
                  "left", "churn", "terminated", "aktiv", "aktivlik", "veziyyet", "is statusu"],
    "HireDate": ["ise qebul tarixi", "qebul tarixi", "ise baslama tarixi", "baslama tarixi", "hire date",
                 "start date", "date of joining", "doj", "ise qebul"],
    "TerminationDate": ["isden cixma tarixi", "cixis tarixi", "azad olunma tarixi", "xitam tarixi",
                        "termination date", "end date", "exit date", "leaving date", "isden azad olunma"],
    "BirthDate": ["dogum tarixi", "birth date", "date of birth", "dob", "dogum"],
    "Age": ["yas", "age", "yasi", "iscinin yasi"],
    "Gender": ["cins", "cinsi", "gender", "sex", "cinsiyyet"],
    "MaritalStatus": ["aile veziyyeti", "aile", "aile statusu", "marital status", "marital", "evlilik"],
    "Education": ["tehsil", "tehsil seviyyesi", "tehsil derecesi", "education", "education level"],
    "EducationField": ["tehsil sahesi", "ixtisas", "education field", "major", "field of study"],
    "DistanceFromHome": ["evden mesafe", "mesafe", "mesafe km", "distance", "distance from home", "commute"],
    "Department": ["sobe", "department", "dept", "departament", "bolme", "struktur bolme", "sobesi"],
    "JobRole": ["vezife", "vezifesi", "job role", "position", "role", "title", "job title", "vezife adi"],
    "JobLevel": ["vezife seviyyesi", "vezife derecesi", "grade", "level", "job level", "derece", "kateqoriya"],
    "BusinessTravel": ["ezamiyyet", "ezamiyyet tezliyi", "ezamiyyetler", "business travel", "travel"],
    "OverTime": ["elave is", "elave is saati", "elave is saatlari", "elave saat", "overtime", "over time",
                 "artiq is saati", "iş saatindan artiq"],
    "JobInvolvement": ["ise celb olunma", "ise celb", "involvement", "job involvement", "engagement", "celb olunma"],
    "PerformanceRating": ["performans", "performans reytinqi", "performans qiymeti", "performance",
                          "performance rating", "qiymetlendirme", "kpi"],
    "TrainingTimesLastYear": ["telim sayi", "telimler", "kecen il telim sayi", "training", "trainings",
                              "training times"],
    "MonthlyIncome": ["maas", "ayliq maas", "ayliq gelir", "emek haqqi", "ayliq emek haqqi", "salary",
                      "monthly income", "monthly salary", "income", "gelir", "maas azn", "ayliq maas azn"],
    "DailyRate": ["gundelik derece", "daily rate"],
    "HourlyRate": ["saatliq derece", "hourly rate", "saatliq maas"],
    "MonthlyRate": ["ayliq derece", "monthly rate"],
    "PercentSalaryHike": ["maas artimi", "maas artimi faiz", "salary hike", "raise", "percent salary hike"],
    "StockOptionLevel": ["sehm opsionu", "sehm", "stock option", "stock option level", "opsion"],
    "EnvironmentSatisfaction": ["muhitden memnunluq", "is muhitinden memnunluq", "environment satisfaction",
                                "muhit memnunlugu"],
    "JobSatisfaction": ["isden memnunluq", "memnunluq", "is memnunlugu", "job satisfaction", "satisfaction"],
    "RelationshipSatisfaction": ["munasibetlerden memnunluq", "komanda memnunlugu", "relationship satisfaction",
                                 "munasibetler"],
    "WorkLifeBalance": ["is heyat balansi", "is ve heyat balansi", "work life balance", "wlb", "balans"],
    "NumCompaniesWorked": ["evvelki sirket sayi", "isledigi sirket sayi", "calisdigi sirket sayi",
                           "companies worked", "num companies worked", "sirket sayi"],
    "TotalWorkingYears": ["umumi staj", "umumi is staji", "is staji", "staj", "total experience",
                          "experience", "total working years"],
    "YearsAtCompany": ["sirketde staj", "sirketde iller", "sirketde il", "tenure", "years at company",
                       "sirketdeki staj"],
    "YearsInCurrentRole": ["vezifede il", "hazirki vezifede il", "vezifede staj", "years in role",
                           "years in current role"],
    "YearsSinceLastPromotion": ["son yukselis", "son yukselisden kecen il", "son yukselisden kecen iller",
                                "years since promotion", "years since last promotion", "son terfi"],
    "YearsWithCurrManager": ["menecerle il", "hazirki menecerle il", "rehberle il", "years with manager",
                             "years with curr manager"],
}

# Kateqoriya dəyərlərinin normallaşdırılması (açarlar normallaşdırılmış mətndir)
VALUE_MAPS = {
    "Gender": {"male": "Male", "m": "Male", "kisi": "Male", "k": "Male", "erkek": "Male", "man": "Male",
               "female": "Female", "f": "Female", "qadin": "Female", "q": "Female", "kadin": "Female",
               "woman": "Female"},
    "OverTime": {"yes": "Yes", "y": "Yes", "beli": "Yes", "he": "Yes", "var": "Yes", "1": "Yes",
                 "true": "Yes", "evet": "Yes", "no": "No", "n": "No", "xeyr": "No", "yox": "No",
                 "yoxdur": "No", "0": "No", "false": "No", "hayir": "No"},
    "MaritalStatus": {"single": "Single", "subay": "Single", "evli deyil": "Single", "bekar": "Single",
                      "married": "Married", "evli": "Married", "divorced": "Divorced",
                      "bosanmis": "Divorced", "dul": "Divorced", "widowed": "Divorced", "separated": "Divorced"},
    "BusinessTravel": {"non travel": "Non-Travel", "nontravel": "Non-Travel", "yox": "Non-Travel",
                       "yoxdur": "Non-Travel", "ezamiyyetsiz": "Non-Travel", "hec vaxt": "Non-Travel",
                       "no": "Non-Travel", "travel rarely": "Travel_Rarely", "rarely": "Travel_Rarely",
                       "nadir": "Travel_Rarely", "nadir hallarda": "Travel_Rarely", "bezen": "Travel_Rarely",
                       "travel frequently": "Travel_Frequently", "frequently": "Travel_Frequently",
                       "tez tez": "Travel_Frequently", "tezliqle": "Travel_Frequently", "daimi": "Travel_Frequently"},
    "Attrition": {"yes": "Yes", "1": "Yes", "true": "Yes", "beli": "Yes", "ayrilib": "Yes", "ayrildi": "Yes",
                  "cixib": "Yes", "isden cixib": "Yes", "getdi": "Yes", "gedib": "Yes", "left": "Yes",
                  "terminated": "Yes", "azad olunub": "Yes", "xitam": "Yes", "kecmis": "Yes", "inactive": "Yes",
                  "passiv": "Yes", "no": "No", "0": "No", "false": "No", "xeyr": "No", "aktiv": "No",
                  "active": "No", "feal": "No", "qalib": "No", "isleyir": "No", "calisir": "No",
                  "employed": "No", "stayed": "No", "movcud": "No"},
}

TRANSLIT = str.maketrans({"ə": "e", "ı": "i", "ö": "o", "ü": "u", "ş": "s", "ç": "c", "ğ": "g",
                          "Ə": "e", "I": "i", "İ": "i", "Ö": "o", "Ü": "u", "Ş": "s", "Ç": "c", "Ğ": "g"})


def norm(text) -> str:
    """Müqayisə üçün mətni normallaşdırır: kiçik hərf, transliterasiya, yalnız hərf/rəqəm."""
    s = str(text).translate(TRANSLIT).lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


_SYN_INDEX = {f: {norm(f)} | {norm(s) for s in syns} for f, syns in SYNONYMS.items()}
for _f in ALL_FIELDS:
    _SYN_INDEX.setdefault(_f, {norm(_f)})
    _SYN_INDEX[_f].add(norm(re.sub(r"(?<!^)(?=[A-Z])", " ", _f)))  # "MonthlyIncome" → "monthly income"
    label = EXTRA_FIELDS.get(_f, {}).get("label") or ml.FEATURE_LABELS.get(_f)
    if label:
        _SYN_INDEX[_f].add(norm(label))


def schema() -> list[dict]:
    """Standart sahələrin siyahısı (UI-də uyğunlaşdırma üçün)."""
    out = [{"name": f, **meta, "required": f == "Attrition"} for f, meta in EXTRA_FIELDS.items()]
    for f in ml.FEATURES:
        out.append({"name": f, "label": ml.FEATURE_LABELS[f], "group": GROUP_OF[f],
                    "type": "category" if f in ml.CATEGORICAL_FEATURES else "number",
                    "required": False, "key": f in KEY_FIELDS})
    return out


# ---------------------------------------------------------------------------
# 1. Faylın oxunması
# ---------------------------------------------------------------------------
def read_upload(content: bytes, filename: str) -> pd.DataFrame:
    """CSV (ayırıcı avtomatik: , ; tab) və ya Excel (.xlsx) faylını mətn sütunları kimi oxuyur."""
    name = (filename or "").lower()
    if name.endswith((".xlsx", ".xlsm")):
        try:
            df = pd.read_excel(io.BytesIO(content), dtype=object)
        except Exception as exc:
            raise ValueError(f"Excel faylı oxuna bilmədi: {exc}") from exc
    elif name.endswith((".csv", ".txt")):
        df = None
        for enc in ("utf-8-sig", "cp1254", "cp1251", "latin-1"):
            try:
                df = pd.read_csv(io.BytesIO(content), sep=None, engine="python", encoding=enc, dtype=str)
                break
            except UnicodeDecodeError:
                continue
            except Exception as exc:
                raise ValueError(f"CSV faylı oxuna bilmədi: {exc}") from exc
        if df is None:
            raise ValueError("Faylın kodlaşdırması tanınmadı (UTF-8 tövsiyə olunur)")
    else:
        raise ValueError("Yalnız .csv və .xlsx faylları qəbul olunur")

    df.columns = [str(c).strip() for c in df.columns]
    df = df.loc[:, [c for c in df.columns if c and not c.lower().startswith("unnamed")]]
    df = df.dropna(how="all")
    if df.empty or len(df.columns) == 0:
        raise ValueError("Faylda data tapılmadı")
    if df.columns.duplicated().any():
        raise ValueError("Faylda eyni adlı sütunlar var — sütun adlarını unikal edin")
    return df.reset_index(drop=True)


# ---------------------------------------------------------------------------
# 2. Avtomatik uyğunlaşdırma
# ---------------------------------------------------------------------------
def _score(column: str, field: str) -> float:
    c = norm(column)
    if not c:
        return 0.0
    best = 0.0
    for syn in _SYN_INDEX[field]:
        if not syn:
            continue
        if c == syn:
            return 1.0
        # "aylıq maaş (AZN)" kimi əlavələri nəzərə al: sinonim sütun adının əvvəlindədirsə
        if len(syn) >= 4 and (c.startswith(syn + " ") or c.endswith(" " + syn)):
            best = max(best, 0.9)
        best = max(best, difflib.SequenceMatcher(None, c, syn).ratio())
    return best


def suggest_mapping(columns: list[str]) -> dict[str, dict]:
    """Hər sütun üçün ən uyğun standart sahə (etibar ≥ 0.8) — hər sahə yalnız bir sütuna."""
    candidates = []
    for col in columns:
        for field in ALL_FIELDS:
            s = _score(col, field)
            if s >= 0.8:
                candidates.append((s, col, field))
    candidates.sort(reverse=True)
    result = {c: {"field": None, "confidence": 0.0} for c in columns}
    used = set()
    for s, col, field in candidates:
        if result[col]["field"] is None and field not in used:
            result[col] = {"field": field, "confidence": round(s, 2)}
            used.add(field)
    return result


# ---------------------------------------------------------------------------
# 3. Dəyərlərin normallaşdırılması
# ---------------------------------------------------------------------------
def parse_number(v):
    """'1 200,50 ₼', '1,200.50', '12%' kimi yazılışları ədədə çevirir."""
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return np.nan
    if isinstance(v, (int, float, np.integer, np.floating)):
        return float(v)
    s = re.sub(r"[^\d,.\-]", "", str(v).replace("\xa0", "").replace(" ", ""))
    if not s or s in "-.,":
        return np.nan
    if "," in s and "." in s:
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", "") if re.fullmatch(r"-?\d{1,3}(,\d{3})+", s) else s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return np.nan


def parse_dates(series: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(series):
        return series
    parsed = pd.to_datetime(series, errors="coerce", dayfirst=True, format="mixed")
    return parsed


def _years_between(start: pd.Series, end: pd.Series) -> pd.Series:
    return ((end - start).dt.days / 365.25).apply(lambda x: math.floor(x) if pd.notna(x) else np.nan)


def apply_mapping(raw: pd.DataFrame, mapping: dict[str, str | None], today: date | None = None
                  ) -> tuple[pd.DataFrame, dict]:
    """Xam datanı standart sxemə çevirir. Qaytarır: (standart DataFrame, sahə üzrə qeydlər)."""
    today = pd.Timestamp(today or date.today())
    mapping = {c: f for c, f in mapping.items() if f}
    unknown_cols = [c for c in mapping if c not in raw.columns]
    if unknown_cols:
        raise ValueError(f"Faylda olmayan sütun(lar): {', '.join(unknown_cols)}")
    unknown_fields = [f for f in mapping.values() if f not in ALL_FIELDS]
    if unknown_fields:
        raise ValueError(f"Naməlum standart sahə(lər): {', '.join(unknown_fields)}")
    targets = list(mapping.values())
    dupes = {f for f in targets if targets.count(f) > 1}
    if dupes:
        raise ValueError(f"Eyni sahəyə bir neçə sütun uyğunlaşdırılıb: {', '.join(dupes)}")

    src = {f: raw[c] for c, f in mapping.items()}
    out = pd.DataFrame(index=raw.index)
    notes: dict[str, dict] = {}

    def note(field, **kw):
        notes.setdefault(field, {"invalid": 0, "derived": False, "note": None}).update(kw)

    for field, series in src.items():
        if field in ml.NUMERIC_FEATURES or field == "employee_number":
            values = series.map(parse_number).astype(float)
            invalid = int((values.isna() & series.notna() & (series.astype(str).str.strip() != "")).sum())
            msg = None
            if field in SCALE_1_4 and values.notna().any():
                lo, hi = values.min(), values.max()
                if hi > 4 and hi <= 10 and lo >= 0:
                    scale_lo, scale_hi = (0 if lo < 1 else 1), (5 if hi <= 5 else 10)
                    values = (1 + (values - scale_lo) * 3 / (scale_hi - scale_lo)).round()
                    msg = f"{scale_lo}–{scale_hi} şkalası avtomatik 1–4 şkalasına çevrildi"
            if field in ml.FEATURE_RANGES:
                rlo, rhi = ml.FEATURE_RANGES[field]
                bad = values.notna() & ((values < rlo) | (values > rhi))
                invalid += int(bad.sum())
                values = values.where(~bad)
            out[field] = values
            note(field, invalid=invalid, note=msg)
        elif field in VALUE_MAPS:
            mapped = series.map(lambda v: VALUE_MAPS[field].get(norm(v)) if pd.notna(v) and str(v).strip() else None)
            invalid = int((mapped.isna() & series.notna() & (series.astype(str).str.strip() != "")).sum())
            out[field] = mapped
            unknown = series[mapped.isna() & series.notna()].astype(str).str.strip()
            examples = [u for u in unknown.unique().tolist() if u][:3]
            note(field, invalid=invalid, note=f"Tanınmayan dəyərlər: {', '.join(examples)}" if examples else None)
        elif field in ("HireDate", "TerminationDate", "BirthDate"):
            parsed = parse_dates(series)
            invalid = int((parsed.isna() & series.notna() & (series.astype(str).str.strip() != "")).sum())
            out[field] = parsed
            note(field, invalid=invalid)
        else:  # sərbəst mətn: Department, JobRole, EducationField, full_name
            out[field] = series.map(lambda v: str(v).strip()[:120] if pd.notna(v) and str(v).strip() else None)
            note(field)

    # --- Tarixlərdən törəmə sahələr ---
    if "TerminationDate" in out and "Attrition" not in out:
        out["Attrition"] = np.where(out["TerminationDate"].notna(), "Yes", "No")
        note("Attrition", derived=True, note="İşdən çıxma tarixindən hesablandı")
    if "HireDate" in out and "YearsAtCompany" not in out:
        end = out["TerminationDate"].fillna(today) if "TerminationDate" in out else pd.Series(today, index=out.index)
        years = _years_between(out["HireDate"], end)
        out["YearsAtCompany"] = years.where((years >= 0) & (years <= 60))
        note("YearsAtCompany", derived=True, note="İşə qəbul tarixindən hesablandı")
    if "BirthDate" in out and "Age" not in out:
        ages = _years_between(out["BirthDate"], pd.Series(today, index=out.index))
        out["Age"] = ages.where((ages >= 16) & (ages <= 80))
        note("Age", derived=True, note="Doğum tarixindən hesablandı")
    for f in ("HireDate", "TerminationDate", "BirthDate"):
        out.pop(f) if f in out else None

    # Tam ədəd sahələr
    for f in ml.NUMERIC_FEATURES + ["employee_number"]:
        if f in out:
            out[f] = out[f].round().astype("Int64")
    return out, notes


# ---------------------------------------------------------------------------
# 4. Keyfiyyət hesabatı
# ---------------------------------------------------------------------------
def quality_report(std: pd.DataFrame, notes: dict, mapping: dict, has_model: bool) -> dict:
    n = len(std)
    labeled = std["Attrition"].notna() if "Attrition" in std else pd.Series(False, index=std.index)
    positives = int((std.get("Attrition") == "Yes").sum()) if "Attrition" in std else 0
    negatives = int(labeled.sum()) - positives
    inverse = {f: c for c, f in mapping.items() if f}

    fields = []
    total_invalid = 0
    for f in ALL_FIELDS:
        if f not in std.columns and f not in notes:
            continue
        info = notes.get(f, {})
        coverage = float(std[f].notna().mean()) if f in std.columns and n else 0.0
        total_invalid += info.get("invalid", 0)
        fields.append({"field": f, "label": EXTRA_FIELDS.get(f, {}).get("label") or ml.FEATURE_LABELS.get(f, f),
                       "source": inverse.get(f), "coverage": round(coverage, 4),
                       "invalid": info.get("invalid", 0), "derived": info.get("derived", False),
                       "note": info.get("note")})

    model_features = ml.select_features(ml.validate_features(std, [f for f in ml.FEATURES if f in std.columns]))
    missing_key = [{"field": f, "label": ml.FEATURE_LABELS[f]} for f in KEY_FIELDS if f not in model_features]

    errors, warnings_ = [], []
    can_train = True
    if "Attrition" not in std.columns:
        can_train = False
        warnings_.append("İşdən ayrılma statusu (və ya çıxış tarixi) yoxdur — model öyrədilə bilməz. "
                         + ("Mövcud modellə yalnız proqnoz veriləcək." if has_model else ""))
    else:
        if int(labeled.sum()) < ml.MIN_ROWS:
            can_train = False
            warnings_.append(f"Statusu məlum işçi sayı azdır ({int(labeled.sum())}); ən azı {ml.MIN_ROWS} lazımdır.")
        if positives < ml.MIN_POSITIVES:
            can_train = False
            warnings_.append(f"Ayrılan işçi sayı azdır ({positives}); ən azı {ml.MIN_POSITIVES} lazımdır.")
        elif positives < 50:
            warnings_.append(f"Ayrılan işçi sayı ({positives}) 50-dən azdır — nəticələr dəyişkən ola bilər.")
    if len(model_features) < ml.MIN_FEATURES:
        can_train = False
        errors.append(f"Modelə yararlı xüsusiyyət azdır ({len(model_features)}); ən azı {ml.MIN_FEATURES} lazımdır.")
    if "full_name" not in std.columns:
        warnings_.append("Ad sütunu uyğunlaşdırılmayıb — işçilər nömrə ilə adlandırılacaq.")
    if "employee_number" in std.columns:
        dup = int(std["employee_number"].dropna().duplicated().sum())
        if dup:
            warnings_.append(f"{dup} təkrarlanan işçi nömrəsi var — sonuncu qeyd saxlanılacaq.")
    if total_invalid:
        warnings_.append(f"Cəmi {total_invalid} səhv/tanınmayan dəyər boş kimi qəbul ediləcək.")

    # Keyfiyyət balı (0–100): həcm, etiketlər, xüsusiyyət örtüyü, dəyərlərin düzgünlüyü
    filled_cells = sum(std[f].notna().sum() for f in model_features) or 1
    validity = 1 - min(1.0, total_invalid / filled_cells)
    score = (25 * min(1.0, int(labeled.sum()) / 500) + 25 * min(1.0, positives / 50)
             + 30 * min(1.0, len(model_features) / 20) + 20 * validity)

    preview_cols = [c for c in ["employee_number", "full_name", "Attrition", "Age", "Department", "JobRole",
                                "MonthlyIncome", "OverTime", "YearsAtCompany", "JobSatisfaction"] if c in std]
    preview = std[preview_cols].head(8).astype(object).where(std[preview_cols].head(8).notna(), None)
    return {
        "total_rows": n,
        "labeled_rows": int(labeled.sum()),
        "positives": positives,
        "negatives": max(0, negatives),
        "attrition_rate": round(positives / int(labeled.sum()), 4) if int(labeled.sum()) else None,
        "fields": fields,
        "model_features": model_features,
        "missing_key_fields": missing_key,
        "quality_score": round(score),
        "can_train": can_train and not errors,
        "can_import": not errors or has_model,
        "errors": errors,
        "warnings": warnings_,
        "preview": {"columns": preview_cols,
                    "rows": [{k: (v.item() if hasattr(v, "item") else v) for k, v in r.items()}
                             for r in preview.to_dict(orient="records")]},
    }


# ---------------------------------------------------------------------------
# Nümunə fayllar (demo və şablon)
# ---------------------------------------------------------------------------
TEMPLATE_COLUMNS = ["Tabel nömrəsi", "Ad Soyad", "Doğum tarixi", "Cins", "Ailə vəziyyəti", "Şöbə", "Vəzifə",
                    "Vəzifə səviyyəsi", "İşə qəbul tarixi", "İşdən çıxma tarixi", "Aylıq maaş", "Əlavə iş",
                    "İşdən məmnunluq", "İş mühitindən məmnunluq", "İş-həyat balansı",
                    "Son yüksəlişdən keçən illər", "Ümumi staj", "Evdən məsafə", "Ezamiyyət", "Təlim sayı"]

AZ_DEPARTMENTS = {"Sales": "Satış", "Research & Development": "Məhsul inkişafı", "Human Resources": "İnsan resursları"}
AZ_ROLES = {"Sales Executive": "Satış meneceri", "Sales Representative": "Satış nümayəndəsi",
            "Research Scientist": "Proqramçı", "Laboratory Technician": "Texniki mütəxəssis",
            "Manufacturing Director": "Əməliyyatlar direktoru", "Healthcare Representative": "Müştəri meneceri",
            "Manager": "Şöbə müdiri", "Research Director": "Texniki direktor", "Human Resources": "HR mütəxəssisi"}


def demo_company_file(n: int = 600) -> bytes:
    """
    IBM datasının bir hissəsini 'tipik Azərbaycan şirkəti' formatına salır: Azərbaycan dilində başlıqlar,
    ';' ayırıcı, AZN maaşlar, tarixlər, 1–5 məmnunluq şkalası. İdxal sihirbazını nümayiş etdirmək üçün.
    """
    import random
    from .seed import make_name
    df = ml.load_dataset().sample(n=n, random_state=7).reset_index(drop=True)
    rng = random.Random(7)
    today = date.today()
    rows = []
    for _, r in df.iterrows():
        left = r["Attrition"] == "Yes"
        exit_date = today - timedelta(days=rng.randint(10, 700)) if left else None
        end = exit_date or today
        hire = end - timedelta(days=int(r["YearsAtCompany"] * 365.25) + rng.randint(0, 200))
        birth = today - timedelta(days=int(r["Age"] * 365.25) + rng.randint(0, 300))
        sat5 = {1: 1, 2: 2, 3: 4, 4: 5}[int(r["JobSatisfaction"])]
        rows.append({
            "Tabel nömrəsi": 1000 + int(r["EmployeeNumber"]),
            "Ad Soyad": make_name(rng, r["Gender"]),
            "Doğum tarixi": birth.strftime("%d.%m.%Y"),
            "Cins": "Kişi" if r["Gender"] == "Male" else "Qadın",
            "Ailə vəziyyəti": {"Single": "Subay", "Married": "Evli", "Divorced": "Boşanmış"}[r["MaritalStatus"]],
            "Şöbə": AZ_DEPARTMENTS[r["Department"]],
            "Vəzifə": AZ_ROLES[r["JobRole"]],
            "Vəzifə səviyyəsi": int(r["JobLevel"]),
            "İşə qəbul tarixi": hire.strftime("%d.%m.%Y"),
            "İşdən çıxma tarixi": exit_date.strftime("%d.%m.%Y") if exit_date else "",
            "Aylıq maaş": f"{round(r['MonthlyIncome'] * 0.35 / 10) * 10:,.0f}".replace(",", " "),
            "Əlavə iş": "Bəli" if r["OverTime"] == "Yes" else "Xeyr",
            "İşdən məmnunluq": sat5,
            "İş mühitindən məmnunluq": int(r["EnvironmentSatisfaction"]),
            "İş-həyat balansı": int(r["WorkLifeBalance"]),
            "Son yüksəlişdən keçən illər": int(r["YearsSinceLastPromotion"]),
            "Ümumi staj": int(r["TotalWorkingYears"]),
            "Evdən məsafə": int(r["DistanceFromHome"]),
            "Ezamiyyət": {"Non-Travel": "Yox", "Travel_Rarely": "Nadir", "Travel_Frequently": "Tez-tez"}[r["BusinessTravel"]],
            "Təlim sayı": int(r["TrainingTimesLastYear"]),
        })
    buf = io.StringIO()
    pd.DataFrame(rows, columns=TEMPLATE_COLUMNS).to_csv(buf, index=False, sep=";")
    return buf.getvalue().encode("utf-8-sig")


def template_file() -> bytes:
    """Boş şablon: tövsiyə olunan Azərbaycan dilində başlıqlar + 2 nümunə sətir."""
    rows = [
        [1001, "Əli Məmmədov", "15.03.1992", "Kişi", "Evli", "Satış", "Satış meneceri", 2, "01.06.2019", "",
         "1 800", "Bəli", 4, 3, 2, 2, 9, 12, "Nadir", 3],
        [1002, "Leyla Həsənova", "02.11.1997", "Qadın", "Subay", "Maliyyə", "Mühasib", 1, "10.01.2022",
         "15.08.2024", "1 100", "Xeyr", 2, 2, 3, 2, 4, 5, "Yox", 1],
    ]
    buf = io.StringIO()
    pd.DataFrame(rows, columns=TEMPLATE_COLUMNS).to_csv(buf, index=False, sep=";")
    return buf.getvalue().encode("utf-8-sig")


def to_records(std: pd.DataFrame) -> list[dict]:
    """Standart DataFrame-i DB-yə yazmaq üçün Python lüğətlərinə çevirir (NaN → None)."""
    cols = [c for c in ["employee_number", "full_name", "Attrition"] + ml.FEATURES if c in std.columns]
    records = []
    for r in std[cols].to_dict(orient="records"):
        rec = {}
        for k, v in r.items():
            if v is None or v is pd.NA or (isinstance(v, float) and math.isnan(v)) or (v is pd.NaT):
                rec[k] = None
            elif hasattr(v, "item"):
                rec[k] = v.item()
            else:
                rec[k] = v
        records.append(rec)
    return records


def utc_stamp() -> str:
    return datetime.utcnow().strftime("%Y%m%d%H%M%S")
