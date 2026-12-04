"""
machinelearning.py — Employee Attrition Prediction üçün bütün ML məntiqi.

Bu modul iki cür istifadə olunur:
  1) Ayrıca skript kimi:  `python machinelearning.py [--data fayl.csv] [--out qovluq]`
     → datanı oxuyur, 4 modeli (LR, RF, XGBoost, SVM) öyrədir, müqayisə edir,
       ən yaxşısını seçir və bütün artefaktları `models/` qovluğuna yazır.
  2) Kitabxana kimi: backend `AttritionPredictor`, `train_and_select` və s. import edir.

Çevik sxem (multi-tenant SaaS üçün):
  Hər şirkətin datasında IBM datasetinin bütün 30 sütunu olmaya bilər. Model yalnız
  şirkətin datasında kifayət qədər dolu olan standart xüsusiyyətlər üzərində öyrədilir.
  Boş xanalar pipeline daxilində doldurulur (median / "Naməlum").

Əsas addımlar:
  • Data emalı      — xüsusiyyət seçimi, tip yoxlaması, imputasiya, OneHot + StandardScaler
  • Balanssızlıq    — SMOTE (yalnız öyrətmə zamanı, imblearn Pipeline daxilində)
  • Qiymətləndirmə  — Stratified K-fold CV + ayrıca test dəsti; ROC-AUC, PR-AUC, optimal hədd
  • İzah            — SHAP (fərdi və qlobal), permutation feature importance
  • Seqmentasiya    — KMeans + PCA (risk seqmentləri)
  • Model kartı     — data keyfiyyəti və etibarlılıq xəbərdarlıqları
"""
from __future__ import annotations

import argparse
import json
import math
import time
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Optional

import joblib
import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline
from sklearn.cluster import KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, confusion_matrix,
                             f1_score, precision_recall_curve, precision_score,
                             recall_score, roc_auc_score, roc_curve, silhouette_score)
from sklearn.model_selection import StratifiedKFold, cross_val_predict, cross_validate, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from xgboost import XGBClassifier

warnings.filterwarnings("ignore", category=UserWarning)
warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", category=RuntimeWarning)

# ---------------------------------------------------------------------------
# Sabitlər və standart HR data sxemi
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "WA_Fn-UseC_-HR-Employee-Attrition.csv"
MODELS_DIR = BASE_DIR / "models"

PIPELINE_FILE = "best_model.joblib"
EXPLAINER_FILE = "explainer_background.joblib"
SEGMENTATION_FILE = "segmentation.joblib"
METRICS_FILE = "metrics.json"
ARTIFACT_FILES = (PIPELINE_FILE, EXPLAINER_FILE, SEGMENTATION_FILE, METRICS_FILE)
OOF_FILE = "oof_risk.json"  # tarixi işçilər üçün out-of-fold risklər (məcburi deyil)

RANDOM_STATE = 42
# İnterfeysdə göstərilən Azərbaycan dilində alqoritm adları (açar — daxili ad)
MODEL_LABELS = {"Logistic Regression": "Logistik reqressiya", "Random Forest": "Təsadüfi meşə",
                "XGBoost": "Qradiyent artırma (XGBoost)", "SVM": "Dayaq vektor maşını (SVM)"}
TARGET = "Attrition"
MISSING_CATEGORY = "Naməlum"

CATEGORICAL_FEATURES = [
    "BusinessTravel", "Department", "EducationField", "Gender",
    "JobRole", "MaritalStatus", "OverTime",
]
# Dəyərləri standartlaşdırılmış (sabit siyahılı) kateqoriyalar; qalanları sərbəst mətndir
FIXED_CATEGORIES = {
    "BusinessTravel": ["Non-Travel", "Travel_Rarely", "Travel_Frequently"],
    "Gender": ["Female", "Male"],
    "MaritalStatus": ["Divorced", "Married", "Single"],
    "OverTime": ["No", "Yes"],
}
NUMERIC_FEATURES = [
    "Age", "DailyRate", "DistanceFromHome", "Education", "EnvironmentSatisfaction",
    "HourlyRate", "JobInvolvement", "JobLevel", "JobSatisfaction", "MonthlyIncome",
    "MonthlyRate", "NumCompaniesWorked", "PercentSalaryHike", "PerformanceRating",
    "RelationshipSatisfaction", "StockOptionLevel", "TotalWorkingYears",
    "TrainingTimesLastYear", "WorkLifeBalance", "YearsAtCompany",
    "YearsInCurrentRole", "YearsSinceLastPromotion", "YearsWithCurrManager",
]
FEATURES = NUMERIC_FEATURES + CATEGORICAL_FEATURES

# Etibarlı diapazonlar: kənar dəyərlər səhv sayılır və boş (NaN) kimi emal olunur
FEATURE_RANGES = {
    "Age": (16, 80), "DailyRate": (0, 1e6), "DistanceFromHome": (0, 300), "Education": (1, 5),
    "EnvironmentSatisfaction": (1, 4), "HourlyRate": (0, 1e5), "JobInvolvement": (1, 4),
    "JobLevel": (1, 10), "JobSatisfaction": (1, 4), "MonthlyIncome": (0, 1e7),
    "MonthlyRate": (0, 1e7), "NumCompaniesWorked": (0, 40), "PercentSalaryHike": (0, 200),
    "PerformanceRating": (1, 5), "RelationshipSatisfaction": (1, 4), "StockOptionLevel": (0, 3),
    "TotalWorkingYears": (0, 60), "TrainingTimesLastYear": (0, 50), "WorkLifeBalance": (1, 4),
    "YearsAtCompany": (0, 60), "YearsInCurrentRole": (0, 60), "YearsSinceLastPromotion": (0, 60),
    "YearsWithCurrManager": (0, 60),
}

FEATURE_LABELS = {
    "Age": "Yaş",
    "BusinessTravel": "Ezamiyyət tezliyi",
    "DailyRate": "Gündəlik dərəcə",
    "Department": "Şöbə",
    "DistanceFromHome": "Evdən məsafə",
    "Education": "Təhsil səviyyəsi",
    "EducationField": "Təhsil sahəsi",
    "EnvironmentSatisfaction": "İş mühitindən məmnunluq",
    "Gender": "Cins",
    "HourlyRate": "Saatlıq dərəcə",
    "JobInvolvement": "İşə cəlb olunma",
    "JobLevel": "Vəzifə səviyyəsi",
    "JobRole": "Vəzifə",
    "JobSatisfaction": "İşdən məmnunluq",
    "MaritalStatus": "Ailə vəziyyəti",
    "MonthlyIncome": "Aylıq gəlir",
    "MonthlyRate": "Aylıq dərəcə",
    "NumCompaniesWorked": "Çalışdığı şirkət sayı",
    "OverTime": "Əlavə iş saatları",
    "PercentSalaryHike": "Maaş artımı (%)",
    "PerformanceRating": "Performans reytinqi",
    "RelationshipSatisfaction": "Münasibətlərdən məmnunluq",
    "StockOptionLevel": "Səhm opsionu səviyyəsi",
    "TotalWorkingYears": "Ümumi iş stajı",
    "TrainingTimesLastYear": "Keçən il təlim sayı",
    "WorkLifeBalance": "İş-həyat balansı",
    "YearsAtCompany": "Şirkətdə illər",
    "YearsInCurrentRole": "Hazırkı vəzifədə illər",
    "YearsSinceLastPromotion": "Son yüksəlişdən keçən illər",
    "YearsWithCurrManager": "Hazırkı menecerlə illər",
}

# Risk səviyyəsi həddləri: [0, LOW) aşağı, [LOW, HIGH) orta, [HIGH, 1] yüksək
RISK_LOW_THRESHOLD = 0.35
RISK_HIGH_THRESHOLD = 0.65

# Model öyrətmək üçün minimum tələblər
MIN_ROWS = 100
MIN_POSITIVES = 15
MIN_FEATURES = 4
MIN_COVERAGE = 0.5  # xüsusiyyətin modelə daxil olması üçün dolu xanaların minimum payı

SEGMENT_FEATURES = [
    "Age", "MonthlyIncome", "JobLevel", "TotalWorkingYears", "YearsAtCompany",
    "JobSatisfaction", "EnvironmentSatisfaction", "WorkLifeBalance",
    "StockOptionLevel", "DistanceFromHome",
]
N_SEGMENTS = 4
SEGMENT_NAMES_BY_RANK = ["Stabil qrup", "Mötədil risk", "Diqqət tələb edən", "Kritik risk"]

ProgressCallback = Optional[Callable[[str, int], None]]


def _py(v):
    """numpy/pandas skalyarlarını JSON-a uyğun Python tiplərinə çevirir (NaN → None)."""
    if v is None:
        return None
    if isinstance(v, (np.floating, float)):
        return None if math.isnan(float(v)) else float(v)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, np.bool_):
        return bool(v)
    return v


# ---------------------------------------------------------------------------
# Data emalı
# ---------------------------------------------------------------------------
def load_dataset(path: Path | str = DATA_PATH) -> pd.DataFrame:
    """CSV faylını oxuyur (BOM simvolunu nəzərə alaraq)."""
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Dataset tapılmadı: {path}")
    return pd.read_csv(path, encoding="utf-8-sig")


def validate_features(df: pd.DataFrame, features: Optional[list[str]] = None) -> pd.DataFrame:
    """
    Verilən xüsusiyyətləri standart formaya salır:
      • çatışmayan sütun → boş (NaN) sütun (pipeline imputasiya edəcək)
      • rəqəmsal → float; mətn və diapazondan kənar dəyərlər → NaN
      • kateqoriyalı → təmizlənmiş mətn; boş dəyərlər → NaN
    """
    features = features or FEATURES
    unknown = [f for f in features if f not in FEATURES]
    if unknown:
        raise ValueError(f"Naməlum xüsusiyyət(lər): {', '.join(unknown)}")
    out = pd.DataFrame(index=df.index)
    for col in features:
        if col not in df.columns:
            out[col] = np.nan
            continue
        if col in NUMERIC_FEATURES:
            values = pd.to_numeric(df[col], errors="coerce").astype(float)
            lo, hi = FEATURE_RANGES[col]
            out[col] = values.where((values >= lo) & (values <= hi))
        else:
            values = df[col].astype(object).where(df[col].notna(), None)
            cleaned = values.map(lambda v: None if v is None else str(v).strip())
            cleaned = cleaned.map(lambda v: None if v in (None, "", "nan", "None", "NaN") else v)
            out[col] = cleaned.astype(object).where(cleaned.notna(), np.nan)
    return out


def select_features(X: pd.DataFrame) -> list[str]:
    """Modelə daxil ediləcək xüsusiyyətlər: kifayət qədər dolu və dəyişkən olanlar."""
    selected = []
    for f in FEATURES:
        if f not in X.columns:
            continue
        col = X[f]
        if col.notna().mean() >= MIN_COVERAGE and col.nunique(dropna=True) > 1:
            selected.append(f)
    return selected


def normalize_target(series: pd.Series) -> pd.Series:
    """Attrition sütununu 0/1-ə çevirir; tanınmayan dəyərlər NaN qalır."""
    mapping = {"yes": 1, "no": 0, "1": 1, "0": 0, "1.0": 1, "0.0": 0, "true": 1, "false": 0}
    return series.map(lambda v: mapping.get(str(v).strip().lower()) if pd.notna(v) else np.nan)


def prepare_data(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series, list[str]]:
    """Xam DataFrame-dən X, y (0/1) və seçilmiş xüsusiyyət siyahısını hazırlayır."""
    if TARGET not in df.columns:
        raise ValueError(f"Hədəf sütunu '{TARGET}' (işdən ayrılma statusu) tapılmadı")
    y = normalize_target(df[TARGET])
    mask = y.notna()
    df, y = df[mask].reset_index(drop=True), y[mask].astype(int).reset_index(drop=True)
    X_all = validate_features(df, [f for f in FEATURES if f in df.columns])
    features = select_features(X_all)
    if len(features) < MIN_FEATURES:
        raise ValueError(f"Modelə yararlı xüsusiyyət azdır ({len(features)}). "
                         f"Ən azı {MIN_FEATURES} dolu sütun lazımdır.")
    return X_all[features], y, features


def build_preprocessor(numeric: list[str], categorical: list[str]) -> ColumnTransformer:
    """Rəqəmsal: median imputasiya + StandardScaler; kateqoriyalı: 'Naməlum' + OneHotEncoder."""
    transformers = []
    if numeric:
        transformers.append(("num", Pipeline([
            ("impute", SimpleImputer(strategy="median")),
            ("scale", StandardScaler()),
        ]), numeric))
    if categorical:
        transformers.append(("cat", Pipeline([
            ("impute", SimpleImputer(strategy="constant", fill_value=MISSING_CATEGORY)),
            ("onehot", OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=5,
                                     sparse_output=False)),
        ]), categorical))
    return ColumnTransformer(transformers=transformers)


def get_candidate_models(fast: bool = False) -> dict:
    """Müqayisə olunan 4 klassifikator. fast=True — testlər üçün yüngül parametrlər."""
    n_trees = 60 if fast else 300
    return {
        "Logistic Regression": LogisticRegression(C=0.5, max_iter=3000, random_state=RANDOM_STATE),
        "Random Forest": RandomForestClassifier(
            n_estimators=n_trees, min_samples_leaf=2, n_jobs=-1, random_state=RANDOM_STATE),
        "XGBoost": XGBClassifier(
            n_estimators=n_trees, max_depth=4, learning_rate=0.05, subsample=0.8,
            colsample_bytree=0.8, eval_metric="logloss", random_state=RANDOM_STATE, n_jobs=4),
        "SVM": SVC(kernel="rbf", C=1.0, gamma="scale", probability=True, random_state=RANDOM_STATE),
    }


def build_pipeline(model, numeric: list[str], categorical: list[str], k_neighbors: int = 5) -> ImbPipeline:
    """Preprocess → SMOTE → model. SMOTE yalnız fit zamanı tətbiq olunur (data leakage yoxdur)."""
    return ImbPipeline(steps=[
        ("preprocess", build_preprocessor(numeric, categorical)),
        ("smote", SMOTE(random_state=RANDOM_STATE, k_neighbors=k_neighbors)),
        ("model", model),
    ])


def risk_level(probability: float) -> str:
    """Ehtimalı risk səviyyəsinə çevirir: low / medium / high."""
    if probability >= RISK_HIGH_THRESHOLD:
        return "high"
    if probability >= RISK_LOW_THRESHOLD:
        return "medium"
    return "low"


def _split_types(features: list[str]) -> tuple[list[str], list[str]]:
    return ([f for f in features if f in NUMERIC_FEATURES],
            [f for f in features if f in CATEGORICAL_FEATURES])


# ---------------------------------------------------------------------------
# Qiymətləndirmə
# ---------------------------------------------------------------------------
def _downsample_curve(xs, ys, max_points: int = 120) -> list[tuple[float, float]]:
    idx = np.linspace(0, len(xs) - 1, min(len(xs), max_points)).astype(int)
    return [(round(float(xs[i]), 4), round(float(ys[i]), 4)) for i in idx]


def evaluate_model(pipe, X_test: pd.DataFrame, y_test: pd.Series) -> dict:
    """Test dəstində metriklər, confusion matrix, ROC və PR əyriləri, optimal hədd."""
    proba = pipe.predict_proba(X_test)[:, 1]
    pred = (proba >= 0.5).astype(int)
    fpr, tpr, _ = roc_curve(y_test, proba)
    prec, rec, _ = precision_recall_curve(y_test, proba)
    cm = confusion_matrix(y_test, pred, labels=[0, 1])

    # F1-i maksimallaşdıran hədd (balanssız datada 0.5 çox vaxt optimal deyil)
    grid = np.round(np.arange(0.10, 0.91, 0.05), 2)
    f1s = [f1_score(y_test, (proba >= t).astype(int), zero_division=0) for t in grid]
    best = int(np.argmax(f1s))
    return {
        "accuracy": round(float(accuracy_score(y_test, pred)), 4),
        "precision": round(float(precision_score(y_test, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, proba)), 4),
        "pr_auc": round(float(average_precision_score(y_test, proba)), 4),
        "best_threshold": float(grid[best]),
        "best_threshold_f1": round(float(f1s[best]), 4),
        "confusion_matrix": cm.tolist(),  # [[TN, FP], [FN, TP]]
        "roc_curve": [{"fpr": f, "tpr": t} for f, t in _downsample_curve(fpr, tpr)],
        "pr_curve": [{"recall": r, "precision": p} for r, p in _downsample_curve(rec[::-1], prec[::-1])],
    }


def cross_validate_model(pipe, X: pd.DataFrame, y: pd.Series, folds: int = 5) -> dict:
    """Stratified K-fold cross-validation; hər metrik üçün orta və std."""
    cv = StratifiedKFold(n_splits=folds, shuffle=True, random_state=RANDOM_STATE)
    scoring = ["accuracy", "precision", "recall", "f1", "roc_auc", "average_precision"]
    res = cross_validate(pipe, X, y, cv=cv, scoring=scoring, n_jobs=1)
    out = {}
    for m in scoring:
        key = "pr_auc" if m == "average_precision" else m
        out[key] = {"mean": round(float(res[f"test_{m}"].mean()), 4),
                    "std": round(float(res[f"test_{m}"].std()), 4)}
    return out


def feature_importance(pipe, X_test: pd.DataFrame, y_test: pd.Series, features: list[str],
                       top_n: int = 15, repeats: int = 5) -> list:
    """Model-agnostik permutation importance (orijinal xüsusiyyətlər səviyyəsində)."""
    result = permutation_importance(pipe, X_test, y_test, scoring="roc_auc",
                                    n_repeats=repeats, random_state=RANDOM_STATE, n_jobs=1)
    order = np.argsort(result.importances_mean)[::-1][:top_n]
    return [{"feature": features[i], "label": FEATURE_LABELS[features[i]],
             "importance": round(float(result.importances_mean[i]), 5)} for i in order]


# ---------------------------------------------------------------------------
# SHAP izahı
# ---------------------------------------------------------------------------
def _original_feature_index(transformed_names: list[str], features: list[str]) -> list[int]:
    """'cat__OverTime_Yes' kimi sütun adlarını orijinal xüsusiyyətin indeksinə xəritələyir."""
    categorical = [f for f in features if f in CATEGORICAL_FEATURES]
    mapping = []
    for name in transformed_names:
        prefix, raw = name.split("__", 1)
        if prefix == "num":
            mapping.append(features.index(raw))
        else:
            feat = max((c for c in categorical if raw.startswith(c + "_")), key=len)
            mapping.append(features.index(feat))
    return mapping


class ShapExplainer:
    """Model tipinə görə uyğun SHAP explainer seçir və nəticəni orijinal xüsusiyyətlərə toplayır."""

    def __init__(self, pipe, background: np.ndarray, features: list[str]):
        import shap  # ağır kitabxana — yalnız lazım olanda yüklənir

        self.features = features
        self.pre = pipe.named_steps["preprocess"]
        self.model = pipe.named_steps["model"]
        self.mapping = np.array(_original_feature_index(list(self.pre.get_feature_names_out()), features))

        if isinstance(self.model, (RandomForestClassifier, XGBClassifier)):
            self.kind = "tree"
            self.explainer = shap.TreeExplainer(self.model)
        elif isinstance(self.model, LogisticRegression):
            self.kind = "linear"
            self.explainer = shap.LinearExplainer(self.model, background)
        else:  # SVM və digərləri — model-agnostik KernelExplainer (ehtimal fəzasında)
            self.kind = "kernel"
            summary = shap.kmeans(background, min(10, len(background)))
            self.explainer = shap.KernelExplainer(
                lambda data: self.model.predict_proba(data)[:, 1], summary)

        ev = np.asarray(self.explainer.expected_value).ravel()
        self.base_value = float(ev[1] if ev.size > 1 else ev[0])

    def _raw_values(self, Xt: np.ndarray) -> np.ndarray:
        if self.kind == "kernel":
            vals = self.explainer.shap_values(Xt, nsamples=150, silent=True)
        else:
            vals = self.explainer.shap_values(Xt)
        if isinstance(vals, list):
            vals = vals[1] if len(vals) > 1 else vals[0]
        vals = np.asarray(vals)
        if vals.ndim == 3:  # (n, xüsusiyyət, sinif) → pozitiv sinif
            vals = vals[:, :, 1]
        return vals

    def shap_values(self, X: pd.DataFrame) -> np.ndarray:
        """Orijinal xüsusiyyətlər üzrə SHAP dəyərləri, forma: (n, len(features))."""
        raw = self._raw_values(self.pre.transform(X[self.features]))
        agg = np.zeros((raw.shape[0], len(self.features)))
        for j, idx in enumerate(self.mapping):
            agg[:, idx] += raw[:, j]
        return agg


def global_shap_importance(explainer: ShapExplainer, X: pd.DataFrame, max_rows: int = 300) -> list:
    """Qlobal izah: nümunə üzrə orta |SHAP| dəyəri hər xüsusiyyət üçün."""
    if explainer.kind == "kernel":
        max_rows = min(max_rows, 60)  # KernelExplainer yavaşdır
    sample = X.sample(n=min(max_rows, len(X)), random_state=RANDOM_STATE)
    values = explainer.shap_values(sample)
    mean_abs = np.abs(values).mean(axis=0)
    mean_signed = values.mean(axis=0)
    order = np.argsort(mean_abs)[::-1]
    f = explainer.features
    return [{"feature": f[i], "label": FEATURE_LABELS[f[i]],
             "mean_abs_shap": round(float(mean_abs[i]), 5),
             "mean_shap": round(float(mean_signed[i]), 5)} for i in order]


# ---------------------------------------------------------------------------
# Seqmentasiya (KMeans + PCA)
# ---------------------------------------------------------------------------
def _segment_matrix(X: pd.DataFrame, probabilities: np.ndarray, seg_features: list[str],
                    medians: dict) -> np.ndarray:
    """Əsas HR göstəriciləri (+ OverTime) + risk ehtimalı; boşluqlar median ilə doldurulur."""
    cols = {}
    for f in seg_features:
        if f == "OverTime":
            cols[f] = (X[f] == "Yes").astype(float) if f in X else 0.0
        else:
            cols[f] = pd.to_numeric(X[f], errors="coerce").fillna(medians.get(f, 0.0)) if f in X else medians.get(f, 0.0)
    m = pd.DataFrame(cols, index=X.index)
    m["RiskProbability"] = probabilities
    return m.to_numpy(dtype=float)


def fit_segmentation(X: pd.DataFrame, probabilities: np.ndarray, features: list[str], fast: bool = False) -> dict:
    """KMeans (k=N_SEGMENTS) və vizuallaşdırma üçün 2 komponentli PCA öyrədir."""
    seg_features = [f for f in SEGMENT_FEATURES if f in features]
    if "OverTime" in features:
        seg_features.append("OverTime")
    medians = {f: float(pd.to_numeric(X[f], errors="coerce").median()) for f in seg_features if f != "OverTime"}
    raw = _segment_matrix(X, probabilities, seg_features, medians)
    scaler = StandardScaler().fit(raw)
    Z = scaler.transform(raw)
    Z[:, -1] *= 2.0  # risk ehtimalına daha çox çəki — seqmentlər riskə görə ayrılsın

    silhouettes = {}
    for k in (range(2, 7) if not fast else (3, 4)):
        labels = KMeans(n_clusters=k, n_init=5, random_state=RANDOM_STATE).fit_predict(Z)
        silhouettes[k] = round(float(silhouette_score(Z, labels)), 4)

    kmeans = KMeans(n_clusters=N_SEGMENTS, n_init=10 if fast else 20, random_state=RANDOM_STATE).fit(Z)
    pca = PCA(n_components=min(2, Z.shape[1]), random_state=RANDOM_STATE).fit(Z)
    mean_risk = [probabilities[kmeans.labels_ == c].mean() if (kmeans.labels_ == c).any() else 0
                 for c in range(N_SEGMENTS)]
    rank = {int(c): r for r, c in enumerate(np.argsort(mean_risk))}
    return {
        "scaler": scaler, "kmeans": kmeans, "pca": pca, "rank": rank,
        "seg_features": seg_features, "medians": medians,
        "silhouette_scores": silhouettes,
        "explained_variance": [round(float(v), 4) for v in pca.explained_variance_ratio_],
    }


# ---------------------------------------------------------------------------
# Model kartı: data və etibarlılıq xəbərdarlıqları
# ---------------------------------------------------------------------------
def build_model_card(n: int, positives: int, features: list[str], best_test: dict) -> list[dict]:
    warnings_ = []
    if positives < 50:
        warnings_.append({"level": "warning", "text": f"Ayrılan işçilərin sayı azdır ({positives}). "
                          "Nəticələr dəyişkən ola bilər — daha çox tarixi data yükləyin."})
    if n < 300:
        warnings_.append({"level": "warning", "text": f"Öyrətmə datası kiçikdir ({n} sətir). "
                          "Ən azı 300–500 işçi tövsiyə olunur."})
    if len(features) < 10:
        warnings_.append({"level": "info", "text": f"Model yalnız {len(features)} xüsusiyyətdən istifadə edir. "
                          "Məmnunluq, əlavə iş, son yüksəliş kimi sahələr dəqiqliyi artırar."})
    if best_test["roc_auc"] < 0.7:
        warnings_.append({"level": "warning", "text": f"Modelin ayırdetmə qabiliyyəti zəifdir "
                          f"(ROC-AUC {best_test['roc_auc']:.2f}). Datanın keyfiyyətini yoxlayın."})
    missing_key = [FEATURE_LABELS[f] for f in ("OverTime", "JobSatisfaction", "MonthlyIncome",
                                                "YearsSinceLastPromotion") if f not in features]
    if missing_key:
        warnings_.append({"level": "info", "text": "Ən güclü proqnozlaşdırıcılardan bəziləri datada yoxdur: "
                          + ", ".join(missing_key) + "."})
    if not warnings_:
        warnings_.append({"level": "ok", "text": "Data həcmi və model keyfiyyəti istehsal üçün qənaətbəxşdir."})
    return warnings_


def feature_stats(X: pd.DataFrame, features: list[str]) -> tuple[dict, dict]:
    """Rəqəmsal xüsusiyyətlər üçün min/median/max, kateqoriyalılar üçün dəyər siyahısı."""
    stats, categories = {}, {}
    for f in features:
        if f in NUMERIC_FEATURES:
            col = pd.to_numeric(X[f], errors="coerce")
            stats[f] = {"min": _py(col.min()), "median": _py(col.median()), "max": _py(col.max())}
        else:
            vc = X[f].dropna().value_counts()
            categories[f] = sorted(vc.index.astype(str).tolist())
            stats[f] = {"mode": str(vc.index[0]) if len(vc) else None}
    return stats, categories


# ---------------------------------------------------------------------------
# Öyrətmə və model seçimi
# ---------------------------------------------------------------------------
def train_and_select(df: Optional[pd.DataFrame] = None,
                     models_dir: Path | str = MODELS_DIR,
                     progress: ProgressCallback = None,
                     source: str = "csv",
                     fast: bool = False) -> dict:
    """
    Tam öyrətmə prosesi:
      1. Data hazırlığı, xüsusiyyət seçimi və train/test bölgüsü (80/20, stratified)
      2. Hər model üçün CV + test metrikləri + permutation importance
      3. Ən yaxşı modelin CV ROC-AUC-a görə seçilməsi (bərabərlikdə PR-AUC)
      4. Ən yaxşı modelin bütün data üzərində yenidən öyrədilməsi
      5. SHAP (qlobal), seqmentasiya və model kartı
      6. Artefaktların diskə yazılması
    Qaytarır: metrics.json-un məzmunu (dict).
    """
    def report(stage: str, pct: int):
        if progress:
            progress(stage, pct)

    models_dir = Path(models_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    started = time.time()

    report("Data hazırlanır", 2)
    if df is None:
        df = load_dataset()
    X, y, features = prepare_data(df)
    positives = int(y.sum())
    if len(X) < MIN_ROWS:
        raise ValueError(f"Öyrətmə üçün ən azı {MIN_ROWS} etiketli sətir lazımdır (mövcud: {len(X)})")
    if positives < MIN_POSITIVES or (len(y) - positives) < MIN_POSITIVES:
        raise ValueError(f"Hər iki sinifdən (ayrılan / qalan) ən azı {MIN_POSITIVES} nümunə olmalıdır "
                         f"(ayrılan: {positives}, qalan: {len(y) - positives})")
    numeric, categorical = _split_types(features)
    folds = 3 if fast else 5

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE)
    # SMOTE qonşu sayı ən kiçik sinifdəki nümunə sayından az olmalıdır (CV fold daxilində)
    k_neighbors = max(1, min(5, int(y_train.sum() * (folds - 1) / folds) - 1))

    results = {}
    candidates = get_candidate_models(fast)
    for i, (name, model) in enumerate(candidates.items()):
        base_pct = 5 + i * 18
        report(f"{MODEL_LABELS.get(name, name)}: çarpaz yoxlama", base_pct)
        t0 = time.time()
        pipe = build_pipeline(model, numeric, categorical, k_neighbors)
        cv_scores = cross_validate_model(pipe, X_train, y_train, folds)

        report(f"{MODEL_LABELS.get(name, name)}: test qiymətləndirməsi", base_pct + 9)
        pipe.fit(X_train, y_train)
        test_scores = evaluate_model(pipe, X_test, y_test)
        importance = feature_importance(pipe, X_test, y_test, features, repeats=2 if fast else 5)
        results[name] = {"cv": cv_scores, "test": test_scores, "feature_importance": importance,
                         "training_time_sec": round(time.time() - t0, 2)}

    best_name = max(results, key=lambda n: (results[n]["cv"]["roc_auc"]["mean"],
                                            results[n]["cv"]["pr_auc"]["mean"]))
    report("Hər işçi üçün dürüst risk hesablanır (çarpaz proqnoz)", 74)
    oof = out_of_fold_proba(get_candidate_models(fast)[best_name], X, y, numeric, categorical, k_neighbors, folds)
    oof_auc = float(roc_auc_score(y, oof))

    report(f"Ən yaxşı model ({MODEL_LABELS.get(best_name, best_name)}) bütün data üzərində öyrədilir", 78)
    best_pipe = build_pipeline(get_candidate_models(fast)[best_name], numeric, categorical, k_neighbors).fit(X, y)

    report("SHAP izahları hesablanır", 85)
    background = best_pipe.named_steps["preprocess"].transform(
        X.sample(n=min(100, len(X)), random_state=RANDOM_STATE))
    explainer = ShapExplainer(best_pipe, background, features)
    global_shap = global_shap_importance(explainer, X, max_rows=100 if fast else 300)

    report("Risk seqmentləri yaradılır (K-orta klasterləşdirmə)", 93)
    segmentation = fit_segmentation(X, oof, features, fast)
    stats, categories = feature_stats(X, features)

    report("Model faylları saxlanılır", 97)
    summary = {
        "best_model": best_name,
        "selection_metric": "cv_roc_auc",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_duration_sec": round(time.time() - started, 1),
        "data_source": source,
        "n_samples": int(len(X)),
        "n_train": int(len(X_train)),
        "n_test": int(len(X_test)),
        "cv_folds": folds,
        "risk_scoring": "out_of_fold",
        "oof_roc_auc": round(oof_auc, 4),
        "class_distribution": {"stayed": int((y == 0).sum()), "left": positives},
        "risk_thresholds": {"low": RISK_LOW_THRESHOLD, "high": RISK_HIGH_THRESHOLD},
        "features": features,
        "numeric_features": numeric,
        "categorical_features": categorical,
        "feature_stats": stats,
        "category_values": categories,
        "models": results,
        "global_shap": global_shap,
        "shap_explainer": explainer.kind,
        "model_card": build_model_card(len(X), positives, features, results[best_name]["test"]),
        "segmentation": {
            "n_segments": N_SEGMENTS,
            "features": segmentation["seg_features"],
            "silhouette_scores": segmentation["silhouette_scores"],
            "explained_variance": segmentation["explained_variance"],
        },
    }
    joblib.dump(best_pipe, models_dir / PIPELINE_FILE)
    joblib.dump(background, models_dir / EXPLAINER_FILE)
    joblib.dump({k: segmentation[k] for k in ("scaler", "kmeans", "pca", "rank", "seg_features", "medians")},
                models_dir / SEGMENTATION_FILE)
    (models_dir / METRICS_FILE).write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    _save_oof(df, oof, models_dir)
    report("Tamamlandı", 100)
    return summary


def _save_oof(df: pd.DataFrame, oof: np.ndarray, models_dir: Path) -> None:
    """Out-of-fold riskləri işçi açarı ilə saxlayır: bazadan gələn datada `id`, CSV-də `EmployeeNumber`."""
    key_col = "id" if "id" in df.columns else "EmployeeNumber" if "EmployeeNumber" in df.columns else None
    if key_col is None:
        return
    keys = df.loc[normalize_target(df[TARGET]).notna().to_numpy(), key_col].to_numpy()
    values = {str(int(k)): round(float(p), 4) for k, p in zip(keys, oof) if pd.notna(k)}
    (models_dir / OOF_FILE).write_text(json.dumps({
        "key": "employee_id" if key_col == "id" else "employee_number", "values": values}), encoding="utf-8")


def out_of_fold_proba(model, X: pd.DataFrame, y: pd.Series, numeric: list[str], categorical: list[str],
                      k_neighbors: int, folds: int) -> np.ndarray:
    """
    Hər sətrin ayrılma ehtimalı həmin sətri öyrətmədə GÖRMƏYƏN modeldən alınır (cross_val_predict).
    Öyrətmə datasındakı işçilərə in-sample ehtimal vermək riski süni aşağı salır (model onları "əzbərləyir");
    out-of-fold ehtimal isə yeni işçiyə veriləcək proqnozla eyni dərəcədə dürüstdür.
    """
    pipe = build_pipeline(model, numeric, categorical, k_neighbors)
    skf = StratifiedKFold(n_splits=folds, shuffle=True, random_state=RANDOM_STATE)
    return cross_val_predict(pipe, X, y, cv=skf, method="predict_proba")[:, 1]


def models_exist(models_dir: Path | str = MODELS_DIR) -> bool:
    """Bütün lazımi artefakt faylları mövcuddurmu (və yeni formatdadırmı)?"""
    d = Path(models_dir)
    if not all((d / f).exists() for f in ARTIFACT_FILES):
        return False
    try:
        return "features" in json.loads((d / METRICS_FILE).read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return False


# ---------------------------------------------------------------------------
# HR tövsiyələri (qayda əsaslı, SHAP faktorlarına əsaslanır)
# ---------------------------------------------------------------------------
def generate_recommendations(employee: dict, factors: list[dict], stats: Optional[dict] = None) -> list[dict]:
    """
    Riski artıran (müsbət SHAP) faktorlara görə konkret HR tövsiyələri qaytarır.
    Maaş müqayisəsi şirkətin öz median maaşına nisbətən aparılır (valyutadan asılı deyil).
    """
    stats = stats or {}
    risky = {f["feature"] for f in factors if f["shap_value"] > 0}

    def g(key):
        v = employee.get(key)
        return None if v is None or (isinstance(v, float) and math.isnan(v)) else v

    def lt(key, limit):
        v = g(key)
        return v is not None and v < limit

    def ge(key, limit):
        v = g(key)
        return v is not None and v >= limit

    median_income = (stats.get("MonthlyIncome") or {}).get("median") or 5000
    rules = [
        ("OverTime", g("OverTime") == "Yes", "high", "Əlavə iş yükünü azaldın",
         "İşçi müntəzəm əlavə saatlarda çalışır. İş bölgüsünü yenidən nəzərdən keçirin və ya əlavə iş üçün kompensasiya/istirahət günləri təklif edin."),
        ("MonthlyIncome", lt("MonthlyIncome", 0.85 * median_income), "high", "Maaş baxışı keçirin",
         "Aylıq gəlir şirkət üzrə median səviyyədən xeyli aşağıdır. Vəzifə səviyyəsinə uyğun maaş korreksiyası və ya bonus planlaşdırın."),
        ("StockOptionLevel", g("StockOptionLevel") == 0, "medium", "Uzunmüddətli motivasiya paketi",
         "İşçinin səhm opsionu yoxdur. Uzunmüddətli bağlılıq üçün opsion və ya loyallıq bonusu təklif edin."),
        ("JobSatisfaction", lt("JobSatisfaction", 3), "high", "Fərdi görüş (1:1) təşkil edin",
         "İşdən məmnunluq aşağıdır. Rəhbərlə fərdi söhbət, maraqlı layihələrə cəlb və karyera məqsədlərinin müzakirəsi tövsiyə olunur."),
        ("EnvironmentSatisfaction", lt("EnvironmentSatisfaction", 3), "medium", "İş mühitini yaxşılaşdırın",
         "İş mühitindən narazılıq var. Komanda daxilində sorğu keçirin, iş şəraitini və komanda dinamikasını yaxşılaşdırın."),
        ("WorkLifeBalance", lt("WorkLifeBalance", 3), "medium", "Çevik iş qrafiki",
         "İş-həyat balansı zəifdir. Hibrid/uzaqdan iş və ya çevik saatlar təklif edin."),
        ("YearsSinceLastPromotion", ge("YearsSinceLastPromotion", 4), "medium", "Karyera inkişaf planı",
         "Uzun müddətdir vəzifə yüksəlişi olmayıb. Şəffaf yüksəliş yol xəritəsi və ya yeni məsuliyyətlər təklif edin."),
        ("DistanceFromHome", ge("DistanceFromHome", 15), "low", "Nəqliyyat / uzaqdan iş dəstəyi",
         "İşçi işdən uzaqda yaşayır. Nəqliyyat kompensasiyası və ya həftədə bir neçə gün uzaqdan iş imkanı yaradın."),
        ("BusinessTravel", g("BusinessTravel") == "Travel_Frequently", "low", "Ezamiyyətləri optimallaşdırın",
         "Tez-tez ezamiyyətə gedir. Ezamiyyətlərin bir hissəsini onlayn görüşlərlə əvəz edin."),
        ("TrainingTimesLastYear", lt("TrainingTimesLastYear", 2), "low", "Təlim imkanları",
         "Keçən il demək olar ki, təlim keçməyib. Peşəkar inkişaf proqramlarına cəlb edin."),
        ("RelationshipSatisfaction", lt("RelationshipSatisfaction", 2), "low", "Komanda münasibətləri",
         "Həmkarlarla münasibətlərdən narazılıq var. Mentorluq və komanda tədbirləri faydalı ola bilər."),
        ("JobInvolvement", lt("JobInvolvement", 2), "medium", "İşə cəlbi artırın",
         "İşə cəlb olunma aşağıdır. Qərar qəbuletmə proseslərində iştirakını və tanınmasını artırın."),
        ("YearsWithCurrManager", lt("YearsWithCurrManager", 1), "low", "Menecerlə adaptasiya",
         "Menecerlə iş təcrübəsi qısadır. Mütəmadi əks-əlaqə görüşləri və onboarding dəstəyi tövsiyə olunur."),
    ]
    recs = []
    for feature, condition, priority, title, text in rules:
        if condition and feature in risky:
            recs.append({"feature": feature, "label": FEATURE_LABELS[feature],
                         "priority": priority, "title": title, "text": text})
    order = {"high": 0, "medium": 1, "low": 2}
    recs.sort(key=lambda r: order[r["priority"]])
    if not recs:
        recs.append({"feature": None, "label": None, "priority": "low",
                     "title": "Mövcud vəziyyəti qoruyun",
                     "text": "Kritik risk faktoru aşkarlanmadı. Müntəzəm əks-əlaqə görüşləri və tanınma ilə bağlılığı qoruyun."})
    return recs


# ---------------------------------------------------------------------------
# Proqnoz servisi (backend tərəfindən istifadə olunur)
# ---------------------------------------------------------------------------
class AttritionPredictor:
    """Saxlanılmış artefaktları yükləyir və proqnoz/izah/seqment funksiyalarını təqdim edir."""

    def __init__(self, models_dir: Path | str = MODELS_DIR):
        d = Path(models_dir)
        if not models_exist(d):
            raise FileNotFoundError(f"Model artefaktları tapılmadı: {d}")
        self.pipeline = joblib.load(d / PIPELINE_FILE)
        background = joblib.load(d / EXPLAINER_FILE)
        self.segmentation = joblib.load(d / SEGMENTATION_FILE)
        self.metrics = json.loads((d / METRICS_FILE).read_text(encoding="utf-8"))
        self.model_name = self.metrics["best_model"]
        self.features: list[str] = self.metrics["features"]
        self.stats: dict = self.metrics.get("feature_stats", {})
        self.explainer = ShapExplainer(self.pipeline, background, self.features)

    # --- Proqnoz -----------------------------------------------------------
    def prepare(self, df: pd.DataFrame) -> pd.DataFrame:
        return validate_features(df, self.features)

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        return self.pipeline.predict_proba(self.prepare(df))[:, 1]

    def predict_one(self, employee: dict) -> dict:
        prob = float(self.predict_proba(pd.DataFrame([employee]))[0])
        return {"probability": round(prob, 4), "risk_level": risk_level(prob),
                "prediction": "Yes" if prob >= 0.5 else "No", "model": self.model_name}

    # --- İzah --------------------------------------------------------------
    def explain(self, employee: dict, top_n: int = 12) -> dict:
        """Fərdi SHAP izahı: hər xüsusiyyətin riskə təsiri (müsbət → riski artırır)."""
        X = self.prepare(pd.DataFrame([employee]))
        values = self.explainer.shap_values(X)[0]
        order = np.argsort(np.abs(values))[::-1][:top_n]
        factors = []
        for i in order:
            feat = self.features[i]
            factors.append({
                "feature": feat, "label": FEATURE_LABELS[feat],
                "value": _py(X.iloc[0][feat]),
                "shap_value": round(float(values[i]), 5),
                "impact": "increase" if values[i] > 0 else "decrease",
            })
        return {"base_value": round(self.explainer.base_value, 5), "explainer": self.explainer.kind,
                "space": "probability" if self.explainer.kind == "kernel" else "log-odds",
                "factors": factors}

    def predict_and_explain(self, employee: dict) -> dict:
        result = self.predict_one(employee)
        explanation = self.explain(employee)
        result["explanation"] = explanation
        result["recommendations"] = generate_recommendations(employee, explanation["factors"], self.stats)
        return result

    # --- What-if -----------------------------------------------------------
    def what_if(self, base: dict, changes: dict) -> dict:
        modified = {**base, **changes}
        before = self.predict_one(base)
        after = self.predict_and_explain(modified)
        return {"original": before, "modified": after,
                "delta": round(after["probability"] - before["probability"], 4),
                "changed_features": [k for k in changes if base.get(k) != changes[k]]}

    # --- Seqmentasiya ------------------------------------------------------
    def assign_segments(self, df: pd.DataFrame, probabilities: Optional[np.ndarray] = None) -> dict:
        X = self.prepare(df)
        if probabilities is None:
            probabilities = self.pipeline.predict_proba(X)[:, 1]
        seg = self.segmentation
        Z = seg["scaler"].transform(_segment_matrix(X, probabilities, seg["seg_features"], seg["medians"]))
        Z[:, -1] *= 2.0
        clusters = seg["kmeans"].predict(Z)
        ranks = np.array([seg["rank"][int(c)] for c in clusters])
        coords = seg["pca"].transform(Z)
        if coords.shape[1] == 1:
            coords = np.hstack([coords, np.zeros_like(coords)])
        return {"segment": ranks, "pca": coords, "probability": probabilities}

    def segment_profiles(self, df: pd.DataFrame, assigned: dict,
                         actual: Optional[pd.Series] = None) -> list[dict]:
        """Hər seqmentin profili: ölçü, orta risk, əsas göstəricilər və fərqləndirici xüsusiyyətlər."""
        X = validate_features(df.reset_index(drop=True), FEATURES)
        X["_seg"] = assigned["segment"]
        X["_prob"] = assigned["probability"]
        X["_ot"] = np.where(X["OverTime"].isna(), np.nan, (X["OverTime"] == "Yes").astype(float))
        key_cols = {"Age": "Yaş", "MonthlyIncome": "Aylıq gəlir", "YearsAtCompany": "Şirkətdə illər",
                    "JobLevel": "Vəzifə səviyyəsi", "JobSatisfaction": "İşdən məmnunluq",
                    "WorkLifeBalance": "İş-həyat balansı", "StockOptionLevel": "Səhm opsionu",
                    "_ot": "Əlavə iş payı"}
        key_cols = {c: l for c, l in key_cols.items() if X[c].notna().mean() >= 0.3}

        def mean(g, col):
            return _py(g[col].mean()) if col in g and g[col].notna().any() else None

        profiles = []
        for s in range(N_SEGMENTS):
            g = X[X["_seg"] == s]
            if g.empty:
                continue
            diffs = []
            for col, lbl in key_cols.items():
                std = X[col].std() or 1.0
                seg_mean, all_mean = g[col].mean(), X[col].mean()
                if pd.isna(seg_mean):
                    continue
                z = (seg_mean - all_mean) / std
                diffs.append((abs(z), col, lbl, seg_mean, all_mean, z))
            diffs.sort(reverse=True)
            traits = []
            for _, col, lbl, seg_mean, all_mean, z in diffs[:3]:
                direction = "yüksək" if z > 0 else "aşağı"
                if col == "_ot":
                    traits.append(f"{lbl} {direction}: {seg_mean:.0%} (ümumi {all_mean:.0%})")
                elif col == "MonthlyIncome":
                    traits.append(f"{lbl} {direction}: {seg_mean:,.0f} (ümumi {all_mean:,.0f})")
                else:
                    traits.append(f"{lbl} {direction}: {seg_mean:.1f} (ümumi {all_mean:.1f})")
            mode = lambda col: (g[col].mode().iat[0] if g[col].notna().any() else None)  # noqa: E731
            profile = {
                "segment": s,
                "name": SEGMENT_NAMES_BY_RANK[s],
                "size": int(len(g)),
                "share": round(len(g) / len(X), 4),
                "avg_risk": round(float(g["_prob"].mean()), 4),
                "high_risk_count": int((g["_prob"] >= RISK_HIGH_THRESHOLD).sum()),
                "avg_age": None if mean(g, "Age") is None else round(mean(g, "Age"), 1),
                "avg_income": None if mean(g, "MonthlyIncome") is None else round(mean(g, "MonthlyIncome")),
                "avg_years_at_company": None if mean(g, "YearsAtCompany") is None else round(mean(g, "YearsAtCompany"), 1),
                "avg_job_satisfaction": None if mean(g, "JobSatisfaction") is None else round(mean(g, "JobSatisfaction"), 2),
                "overtime_rate": None if mean(g, "_ot") is None else round(mean(g, "_ot"), 4),
                "top_department": mode("Department"),
                "top_job_role": mode("JobRole"),
                "traits": traits,
            }
            if actual is not None:
                act = actual.reset_index(drop=True)[g.index]
                act = act[act.notna()]
                profile["actual_attrition_rate"] = round(float((act == "Yes").mean()), 4) if len(act) else None
            profiles.append(profile)
        return profiles


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def _print_summary(summary: dict, out: Path) -> None:
    print("\n" + "=" * 86)
    print(f"{'Model':<22}{'CV ROC-AUC':>12}{'Accuracy':>10}{'Precision':>11}"
          f"{'Recall':>9}{'F1':>8}{'ROC-AUC':>9}{'PR-AUC':>9}")
    print("-" * 86)
    for name, r in summary["models"].items():
        t = r["test"]
        mark = " *" if name == summary["best_model"] else ""
        print(f"{name + mark:<22}{r['cv']['roc_auc']['mean']:>12.4f}{t['accuracy']:>10.4f}"
              f"{t['precision']:>11.4f}{t['recall']:>9.4f}{t['f1']:>8.4f}{t['roc_auc']:>9.4f}{t['pr_auc']:>9.4f}")
    print("=" * 86)
    print(f"Ən yaxşı model: {summary['best_model']}  (* — seçim meyarı: CV ROC-AUC)")
    print(f"İstifadə olunan xüsusiyyətlər: {len(summary['features'])}")
    print("Qlobal SHAP — ən təsirli 5 xüsusiyyət:")
    for f in summary["global_shap"][:5]:
        print(f"   • {f['label']:<32} {f['mean_abs_shap']:.4f}")
    print("Model kartı:")
    for w in summary["model_card"]:
        print(f"   [{w['level']}] {w['text']}")
    print(f"Müddət: {summary['training_duration_sec']} san. Artefaktlar: {out}")


def main() -> None:
    import sys
    if hasattr(sys.stdout, "reconfigure"):  # Windows konsolunda Azərbaycan hərfləri üçün
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Employee Attrition modellərini öyrət və saxla")
    parser.add_argument("--data", default=str(DATA_PATH), help="CSV faylının yolu")
    parser.add_argument("--out", default=str(MODELS_DIR), help="Artefaktların qovluğu")
    parser.add_argument("--fast", action="store_true", help="Sürətli (yüngül) rejim")
    args = parser.parse_args()

    summary = train_and_select(load_dataset(args.data), args.out, fast=args.fast,
                               progress=lambda s, p: print(f"[{p:3d}%] {s}"))
    _print_summary(summary, Path(args.out))


if __name__ == "__main__":
    main()
