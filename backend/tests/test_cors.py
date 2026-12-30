from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import add_cors

PRODUCTION = "https://exlibris.world"


def client_for(cors_origins: list[str]) -> TestClient:
    """A throwaway app with the production CORS wiring (`add_cors`)."""
    app = FastAPI()
    config = Settings(
        _env_file=None,  # type: ignore[call-arg]
        cors_origins=cors_origins,
    )
    add_cors(app, config)

    @app.get("/account")
    def account() -> dict[str, str]:
        return {}

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret value")

    @app.get("/broken-stream")
    def broken_stream() -> StreamingResponse:
        def parts() -> Iterator[bytes]:
            yield b"first"
            raise RuntimeError("secret value")

        return StreamingResponse(parts())

    return TestClient(app, raise_server_exceptions=False)


def preflight(client: TestClient, origin: str) -> str | None:
    """The Access-Control-Allow-Origin a browser's preflight gets back."""
    response = client.options(
        "/account",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )
    allowed: str | None = response.headers.get("access-control-allow-origin")
    return allowed


@pytest.fixture
def client() -> TestClient:
    return client_for(cors_origins=[PRODUCTION])


def test_a_listed_origin_is_allowed(client: TestClient) -> None:
    assert preflight(client, PRODUCTION) == PRODUCTION


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.exlibris.world",
        "https://exlibris.world.evil.com",
        "http://exlibris.world",
        # Vercel Previews were allowed by a pattern until ticket 73 step 6.
        "https://ttrpg-campaign-notes-jspixip1f-rum11.vercel.app",
    ],
)
def test_any_other_origin_is_rejected(client: TestClient, origin: str) -> None:
    assert preflight(client, origin) is None


# Ticket #535: without the header the browser hides the answer from the app,
# which then takes a server error for a lost connection.
def test_an_unhandled_error_is_readable_by_a_listed_origin(client: TestClient) -> None:
    response = client.get("/boom", headers={"Origin": PRODUCTION})

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == PRODUCTION
    assert response.headers["access-control-allow-credentials"] == "true"
    assert response.text == "Internal Server Error"


@pytest.mark.parametrize("headers", [{"Origin": "https://evil.exlibris.world"}, {}])
def test_an_unhandled_error_is_not_readable_by_others(
    client: TestClient, headers: dict[str, str]
) -> None:
    response = client.get("/boom", headers=headers)

    assert response.status_code == 500
    assert "access-control-allow-origin" not in response.headers
    assert response.text == "Internal Server Error"


def test_an_error_halfway_through_an_answer_sends_no_second_one(client: TestClient) -> None:
    response = client.get("/broken-stream", headers={"Origin": PRODUCTION})

    assert response.status_code == 200
    assert response.text == "first"


def test_cors_origins_of_the_wrong_type_is_rejected() -> None:
    # Passed straight through by the validator (it only special-cases str
    # and list), then rejected by pydantic's own type check against `list[str]`.
    with pytest.raises(ValueError, match="cors_origins"):
        Settings(_env_file=None, cors_origins=None)  # type: ignore[call-arg,arg-type]


def test_startup_and_shutdown_pass_through() -> None:
    with client_for(cors_origins=[PRODUCTION]) as started:
        assert started.get("/account").status_code == 200
