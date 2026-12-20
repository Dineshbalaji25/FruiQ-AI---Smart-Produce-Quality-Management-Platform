from PIL import Image, ImageOps
import numpy as np


class ImageProcessor:
    def __init__(self, target_size=(224, 224)):
        self.target_size = target_size

    def preprocess_image(self, file_stream):
        """
        Reads a file stream, applies EXIF orientation correction, converts to RGB,
        resizes with bilinear interpolation, and returns float32 array in [0, 255]
        with shape (1, H, W, 3).
        """
        file_stream.seek(0)
        image = Image.open(file_stream)
        image = ImageOps.exif_transpose(image)

        if image.mode != "RGB":
            image = image.convert("RGB")

        resampling = getattr(Image, "Resampling", Image).BILINEAR
        image = image.resize(self.target_size, resample=resampling)

        img_array = np.asarray(image, dtype=np.float32)
        return np.expand_dims(img_array, axis=0)

    def validate_image(self, file_stream):
        """
        Checks if the stream contains a valid image without corrupting stream position.
        """
        try:
            file_stream.seek(0)
            image = Image.open(file_stream)
            image.verify()
            file_stream.seek(0)
            return True
        except Exception:
            return False
