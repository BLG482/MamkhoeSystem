"""Pack the minimal Workout AI V3 runtime (including Retrain anchor) into model_bundle.zip."""
from hashlib import sha256
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

RUNTIME_FILES = (
    "models/v3_feedback/model.txt",
    "models/v3_feedback/metadata.json",
    "config/workout_templates.json",
    "Data/processed/clean_exercises.csv",
    "Data/training/simulated_data.csv",
    "reports/offline_metrics.json",
    "reports/scenario_summary.json",
    "reports/feedback_loop_report.json",
    "reports/drift_report.json",
    "src/candidate_filter.py",
    "src/ranking_features.py",
    "src/recommend.py",
    "src/workout_builder.py",
    "src/workout_display_vi_v3.py",
)


def build_bundle(source_root: Path, output_zip: Path) -> str:
    source_root = source_root.resolve(strict=True)
    output_zip.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output_zip, "w", compression=ZIP_DEFLATED, compresslevel=9) as zf:
        init_file = source_root / "src/__init__.py"
        if init_file.exists():
            zf.write(init_file, "src/__init__.py")
        else:
            zf.writestr("src/__init__.py", "")
        for rel in RUNTIME_FILES:
            src_path = source_root / rel
            if not src_path.is_file():
                raise FileNotFoundError(f"Missing required Workout AI runtime file: {src_path}")
            zf.write(src_path, rel)
    digest = sha256(output_zip.read_bytes()).hexdigest()
    size_mb = output_zip.stat().st_size / (1024 * 1024)
    print(f"Wrote {output_zip} ({size_mb:.2f} MB)")
    print(f"SHA256: {digest}")
    return digest


if __name__ == "__main__":
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("E:/workout-AI")
    out = Path(__file__).with_name("model_bundle.zip")
    build_bundle(root, out)
