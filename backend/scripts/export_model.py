import argparse
import os
import sys
import tensorflow as tf

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.abspath(os.path.join(SCRIPTS_DIR, ".."))
sys.path.insert(0, BACKEND_DIR)


def export_saved_model(model, out_dir):
    saved_model_dir = os.path.join(out_dir, "saved_model")
    model.export(saved_model_dir)
    print(f"Exported SavedModel to: {saved_model_dir}")
    return saved_model_dir


def export_tflite(saved_model_dir, out_dir, float16=True):
    converter = tf.lite.TFLiteConverter.from_saved_model(saved_model_dir)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    if float16:
        converter.target_spec.supported_types = [tf.float16]
    tflite_bytes = converter.convert()
    suffix = "fp16" if float16 else "dynamic"
    tflite_path = os.path.join(out_dir, f"efficientnet_v2_{suffix}.tflite")
    with open(tflite_path, "wb") as f:
        f.write(tflite_bytes)
    print(f"Exported TFLite ({suffix}) to: {tflite_path} ({len(tflite_bytes) / (1024 * 1024):.2f} MB)")
    return tflite_path


def export_onnx(saved_model_dir, out_dir):
    try:
        import tf2onnx  # noqa: F401
        import subprocess
    except ImportError:
        print("Skipping ONNX export: 'tf2onnx' is not installed (pip install tf2onnx onnxruntime).")
        return None

    onnx_path = os.path.join(out_dir, "efficientnet_v2.onnx")
    subprocess.run(
        [
            sys.executable,
            "-m",
            "tf2onnx.convert",
            "--saved-model",
            saved_model_dir,
            "--output",
            onnx_path,
            "--opset",
            "17",
        ],
        check=True,
    )
    print(f"Exported ONNX to: {onnx_path}")
    return onnx_path


def export(args):
    model = tf.keras.models.load_model(args.model, compile=False)
    out_dir = args.output_dir or os.path.dirname(os.path.abspath(args.model))
    os.makedirs(out_dir, exist_ok=True)

    saved_model_dir = export_saved_model(model, out_dir)
    if args.tflite:
        export_tflite(saved_model_dir, out_dir, float16=not args.no_fp16)
    if args.onnx:
        export_onnx(saved_model_dir, out_dir)


def parse_args():
    default_model = os.path.join(BACKEND_DIR, "models", "trained", "efficientnet_v2.keras")
    parser = argparse.ArgumentParser(description="Export FruiQ AI .keras model to SavedModel, TFLite, and ONNX.")
    parser.add_argument("--model", default=default_model, help="Path to .keras model")
    parser.add_argument("--output-dir", default=None, help="Directory for exported artifacts")
    parser.add_argument("--tflite", action="store_true", help="Also export TFLite model")
    parser.add_argument("--no-fp16", action="store_true", help="Use dynamic range quantization instead of float16")
    parser.add_argument("--onnx", action="store_true", help="Also export ONNX model (requires tf2onnx)")
    return parser.parse_args()


if __name__ == "__main__":
    export(parse_args())
