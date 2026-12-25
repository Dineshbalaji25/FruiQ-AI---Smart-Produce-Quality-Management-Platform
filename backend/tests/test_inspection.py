"""Exercise the same response builder used for single and batch predictions."""
import pytest

from app.services.prediction_service import PredictionService


@pytest.fixture
def inspect(monkeypatch, tmp_path):
    # Use fixed model outputs so the test needs no trained weights or photos.
    monkeypatch.chdir(tmp_path)
    service = PredictionService(enable_object_gate=False)

    def build(probabilities, reg_score=0.95):
        return service._build_response(
            probabilities, [reg_score], None, include_shelf_life=True,
        )

    return build


def test_fresh_image_does_not_certify_food_safety(inspect):
    result = inspect([0.98, 0.01, 0.01])
    assert result["prediction"]["grade"] == "A"
    assert result["safety"]["safe_for_consumption"] is None
    assert result["shelf_life"]["estimated_days"] > 0


@pytest.mark.parametrize("probabilities", [
    [0.01, 0.98, 0.01],  # rotten, with no chemical flag
    [0.01, 0.01, 0.98],  # formalin is the top class
    [0.80, 0.01, 0.19],  # formalin exceeds the threshold despite a fresh top class
])
def test_warning_prevents_consumption_advice(inspect, probabilities):
    result = inspect(probabilities)
    assert result["safety"]["safe_for_consumption"] is False
    assert result["prediction"]["grade"] == "Reject"
    assert result["shelf_life"]["estimated_days"] == 0
    assert result["shelf_life"]["optimal_consumption_date"] is None
    assert "do not consume" in result["shelf_life"]["storage_recommendation"].lower()


def test_uncertain_image_gets_no_grade_or_consumption_window(inspect):
    result = inspect([0.51, 0.44, 0.05])
    assert result["prediction"]["is_uncertain"]
    assert result["prediction"]["grade"] == "Review"
    assert result["safety"]["safe_for_consumption"] is None
    assert result["shelf_life"]["estimated_days"] is None
    assert result["shelf_life"]["optimal_consumption_date"] is None
    assert "retake" in result["shelf_life"]["storage_recommendation"].lower()
