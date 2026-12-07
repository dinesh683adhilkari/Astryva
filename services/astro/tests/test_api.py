import importlib

import pytest
from fastapi.testclient import TestClient

KTM = {"latitude": 27.7172, "longitude": 85.324, "timezone": "Asia/Kathmandu"}


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ASTRO_SERVICE_KEY", "k" * 40)
    import astro_engine.api as api
    api = importlib.reload(api)
    return TestClient(api.app)


HDR = {"X-Astro-Service-Key": "k" * 40}


def test_requires_service_key(client):
    r = client.post("/v1/chart", json={**KTM, "date": "1995-08-15", "time": "06:30"})
    assert r.status_code == 401
    r = client.post("/v1/chart", json={**KTM, "date": "1995-08-15", "time": "06:30"}, headers={"X-Astro-Service-Key": "wrong"})
    assert r.status_code == 401


def test_chart_shape_and_consistency(client):
    r = client.post("/v1/chart", json={**KTM, "date": "1995-08-15", "time": "06:30"}, headers=HDR)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["birth_time"]["utc_offset_minutes"] == 345
    assert [p["planet"] for p in c["planets"]] == ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"]
    rahu, ketu = c["planets"][7], c["planets"][8]
    assert abs(((rahu["longitude"] - ketu["longitude"]) % 360) - 180) < 1e-6
    # Whole-sign: house 1 sign is the ascendant sign; every planet sits in exactly one house.
    assert c["houses"][0]["sign"] == c["ascendant"]["sign"]
    assert sum(len(h["occupants"]) for h in c["houses"]) == 9
    # Mid-August: sidereal Sun is in Cancer (Karka) before Simha Sankranti (~17 Aug).
    assert c["sun_sign"] == "Cancer"
    assert c["calculation"]["zodiac"] == "sidereal"
    assert set(c["divisional_charts"]) >= {"D1", "D9", "D10"}


def test_ambiguous_time_returns_options(client):
    body = {"latitude": 40.7, "longitude": -74.0, "timezone": "America/New_York", "date": "2021-11-07", "time": "01:30"}
    r = client.post("/v1/chart", json=body, headers=HDR)
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "ambiguous_local_time"
    assert len(r.json()["detail"]["options"]) == 2
    assert client.post("/v1/chart", json={**body, "fold": 1}, headers=HDR).status_code == 200


def test_out_of_range_and_bad_input(client):
    assert client.post("/v1/chart", json={**KTM, "date": "1700-01-01", "time": "00:00"}, headers=HDR).status_code == 422
    assert client.post("/v1/chart", json={**KTM, "latitude": 95, "date": "2000-01-01", "time": "00:00"}, headers=HDR).status_code == 422
    assert client.post("/v1/chart", json={**KTM, "timezone": "Nope/Zone", "date": "2000-01-01", "time": "00:00"}, headers=HDR).status_code == 422


def test_dasha_endpoint(client):
    r = client.post("/v1/dasha", json={**KTM, "date": "1995-08-15", "time": "06:30", "at": "2026-01-01T00:00:00Z"}, headers=HDR)
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["periods"]) == 9 and len(d["active"]) == 2


def test_panchang_endpoint(client):
    r = client.post("/v1/panchang", json={**KTM, "instant": "2024-04-08T18:21:00Z"}, headers=HDR)
    assert r.status_code == 200, r.text
    p = r.json()
    # New moon at this instant → tithi is either Amavasya (end) or Shukla Pratipada (start).
    assert p["tithi"]["name"] in ("Amavasya", "Pratipada")
    assert p["sunrise"] and p["sunset"]


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"
