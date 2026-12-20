import pytest

tf = pytest.importorskip("tensorflow")

from app.models.efficientnet_model import build_efficientnet_model, unfreeze_model_for_finetuning


def test_model_builder_outputs():
    model = build_efficientnet_model(input_shape=(224, 224, 3), num_classes=3, weights=None)
    assert model is not None
    assert len(model.outputs) == 2
    assert tuple(model.outputs[0].shape) == (None, 3)
    assert tuple(model.outputs[1].shape) == (None, 1)


def test_unfreeze_for_finetuning_keeps_bn_frozen():
    model = build_efficientnet_model(input_shape=(224, 224, 3), num_classes=3, weights=None, backbone_trainable=False)
    unfreeze_model_for_finetuning(model, unfreeze_fraction=0.4, freeze_bn=True)
    trainable_bns = [
        l for l in model.layers
        if isinstance(l, tf.keras.layers.BatchNormalization) and l.name != "head_bn" and l.trainable
    ]
    assert len(trainable_bns) == 0
    assert any(l.trainable for l in model.layers if l.name == "classification_head")
