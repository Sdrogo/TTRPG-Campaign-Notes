"""Answers an unhandled error with a 500 that the browser lets the app read
(ticket #535).

Starlette's own answer is sent by its outermost error handler, outside
`CORSMiddleware`, so it has no CORS headers: the browser hides it and the app
can't tell a server error from a lost connection. This middleware sits inside
CORS and sends the same generic 500 from there, then raises the error on, so it
is still logged and counted (`RequestMetricsMiddleware`)."""

from starlette.responses import PlainTextResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class ServerErrorResponseMiddleware:
    """See the module docstring. Plain ASGI, so live streams pass untouched."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Wraps one HTTP request; anything else passes straight through."""
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def watched_send(message: Message) -> None:
            nonlocal started
            started = True
            await send(message)

        try:
            await self.app(scope, receive, watched_send)
        except Exception:
            # An answer already on its way (a stream) can't become a 500.
            if not started:
                await PlainTextResponse("Internal Server Error", 500)(scope, receive, send)
            raise
