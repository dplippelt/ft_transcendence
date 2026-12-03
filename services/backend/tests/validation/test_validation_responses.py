import pytest
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient

from app.core.validation import validation_error_handler
from app.schemas.identifiers import ResourceId
from app.schemas.user import UserRegister

app = FastAPI()
app.add_exception_handler(RequestValidationError, validation_error_handler)


@app.get("/resource/{resource_id}")
def get_resource(resource_id: ResourceId):
    return {"id": resource_id}


@app.post("/register")
def register(data: UserRegister):
    return {"username": data.username}


@pytest.mark.parametrize("value", ["0", "-1", "not-a-number"])
def test_reject_invalid_resource_id(value):
    with TestClient(app) as client:
        result = client.get(f"/resource/{value}")
    assert result.status_code == 422
    assert result.json()["detail"][0]["loc"] == ["path", "resource_id"]


@pytest.mark.parametrize("value", [1, 42, 1000])
def test_accept_valid_resource_id(value):
    with TestClient(app) as client:
        result = client.get(f"/resource/{value}")
    assert result.status_code == 200
    assert result.json()["id"] == value


def test_password_not_echoed_in_validation_error():
    invalid_password = "secret"
    with TestClient(app) as client:
        result = client.post("/register", json={
            "email": "test@example.com", "username": "tester", "password": invalid_password,
        })
    assert result.status_code == 422
    detail = result.json()["detail"]
    assert detail[0]["loc"] == ["body", "password"]
    assert set(detail[0]) == {"loc", "msg", "type"}
    assert invalid_password not in result.text
