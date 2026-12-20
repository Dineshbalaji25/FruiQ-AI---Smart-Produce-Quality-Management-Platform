import tensorflow as tf


def build_efficientnet_model(
    input_shape=(224, 224, 3),
    num_classes=3,
    dropout_rate=0.3,
    backbone_trainable=False,
    weights="imagenet",
    num_fruits=None,
):
    """
    Builds the EfficientNetV2S multi-head model for FruiQ AI.

    Heads:
      - classification_head: 3-class softmax (Fresh, Rotten, Formalin-mixed)
      - freshness_head: scalar sigmoid in [0, 1] (scaled to 0-100 at inference)
      - fruit_head (optional): N-class softmax when num_fruits is specified
    """
    inputs = tf.keras.Input(shape=input_shape, name="input_image")
    # EfficientNetV2S includes internal Rescaling(1./127.5, offset=-1) expecting [0, 255]
    base_model = tf.keras.applications.EfficientNetV2S(
        include_top=False,
        weights=weights,
        input_tensor=inputs,
    )
    base_model.trainable = backbone_trainable

    x = tf.keras.layers.GlobalAveragePooling2D(name="global_average_pooling2d")(base_model.output)
    x = tf.keras.layers.BatchNormalization(name="head_bn")(x)
    x = tf.keras.layers.Dropout(dropout_rate, name="head_dropout")(x)

    # Hidden projection gives the multi-head classifier capacity beyond a linear probe
    shared_features = tf.keras.layers.Dense(256, activation="swish", name="head_projection")(x)
    shared_features = tf.keras.layers.Dropout(dropout_rate * 0.5, name="head_projection_dropout")(shared_features)

    class_output = tf.keras.layers.Dense(
        num_classes,
        activation="softmax",
        name="classification_head",
    )(shared_features)

    reg_output = tf.keras.layers.Dense(
        1,
        activation="sigmoid",
        name="freshness_head",
    )(shared_features)

    outputs = [class_output, reg_output]
    if num_fruits and num_fruits > 1:
        fruit_output = tf.keras.layers.Dense(
            num_fruits,
            activation="softmax",
            name="fruit_head",
        )(shared_features)
        outputs.append(fruit_output)

    return tf.keras.Model(inputs=inputs, outputs=outputs, name="fruiq_efficientnetv2s")


def unfreeze_model_for_finetuning(model, unfreeze_fraction=0.4, freeze_bn=True):
    """
    Unfreezes the top fraction of backbone layers for Stage-2 fine-tuning
    while keeping BatchNormalization layers frozen to preserve running stats.
    """
    head_layer_names = {
        "global_average_pooling2d",
        "head_bn",
        "head_dropout",
        "head_projection",
        "head_projection_dropout",
        "classification_head",
        "freshness_head",
        "fruit_head",
    }

    backbone_layers = [
        layer for layer in model.layers
        if layer.name not in head_layer_names and not isinstance(layer, tf.keras.layers.InputLayer)
    ]

    split_idx = int(len(backbone_layers) * (1.0 - unfreeze_fraction))

    for idx, layer in enumerate(backbone_layers):
        if idx < split_idx:
            layer.trainable = False
        elif freeze_bn and isinstance(layer, tf.keras.layers.BatchNormalization):
            layer.trainable = False
        else:
            layer.trainable = True

    for layer in model.layers:
        if layer.name in head_layer_names:
            layer.trainable = True

    return model
