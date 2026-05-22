import pytest
from fastapi.testclient import TestClient
from fastapi import Request
from fastapi.responses import JSONResponse

from main import app

# Add a temporary endpoint to test session
@app.get("/test-set-session")
def set_session(request: Request):
    request.session['user'] = {'email': 'test@example.com'}
    request.session['other_key'] = 'sensitive_data'
    return JSONResponse({"status": "ok"})

@app.get("/test-get-session")
def get_session(request: Request):
    return JSONResponse({"session": dict(request.session)})

client = TestClient(app)

def test_logout_clears_entire_session():
    # 1. Set session with multiple keys
    client.get("/test-set-session")

    # 2. Verify keys are set
    res1 = client.get("/test-get-session")
    assert "user" in res1.json()["session"]
    assert "other_key" in res1.json()["session"]

    # 3. Call logout
    client.get("/logout")

    # 4. Verify entire session is cleared
    res2 = client.get("/test-get-session")
    assert "user" not in res2.json()["session"]
    assert "other_key" not in res2.json()["session"], "Session fixation risk: 'other_key' was not cleared during logout!"
