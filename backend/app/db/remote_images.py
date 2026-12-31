"""Fetching an image from a user-supplied URL, guarded against SSRF: only
public addresses, a bounded number of redirects, a size cap enforced while
streaming, and a connection pinned to the address that was checked."""

import asyncio
import ipaddress
import socket
from urllib.parse import urljoin

import httpx

from app.domain.errors import DomainError
from app.domain.images import MAX_INPUT_BYTES

MAX_REDIRECTS = 3
# For each step: to connect, and for each piece of the answer.
TIMEOUT_SECONDS = 10
# For the whole download, redirects included: each step may be in time and the
# download still never end.
TOTAL_TIMEOUT_SECONDS = 30.0

IPAddress = ipaddress.IPv4Address | ipaddress.IPv6Address


class RemoteImageError(DomainError):
    """The URL can't be fetched safely, or didn't return an image within the
    limits. The key is safe to translate and show to the user."""


async def _resolve_public_address(url: httpx.URL) -> IPAddress:
    """SSRF guard: the backend fetches user-supplied URLs, so refuse
    anything that isn't plain http(s) to a publicly routable address
    (no localhost, private LAN, link-local/cloud-metadata, ...). Checked
    again on every redirect hop.

    Returns the address the request must then connect to. The caller pins
    the connection to it instead of letting httpx resolve the host a
    second time, which a short-TTL DNS record could answer differently
    (DNS rebinding)."""
    if url.scheme not in ("http", "https") or not url.raw_host:
        raise RemoteImageError("errors.image.remoteUnsupportedScheme")

    try:
        infos = await asyncio.get_running_loop().getaddrinfo(
            url.raw_host.decode("ascii"), url.port, type=socket.SOCK_STREAM
        )
    except socket.gaierror as exc:
        raise RemoteImageError("errors.image.remoteHostUnresolved") from exc

    addresses: list[IPAddress] = []
    for info in infos:
        # Strip an IPv6 zone id ("fe80::1%eth0"), which ip_address rejects.
        address = ipaddress.ip_address(str(info[4][0]).split("%", 1)[0])
        if not address.is_global:
            raise RemoteImageError("errors.image.remoteNonPublic")
        addresses.append(address)
    if not addresses:
        raise RemoteImageError("errors.image.remoteHostUnresolved")
    return addresses[0]


def _pinned_request(
    client: httpx.AsyncClient, url: httpx.URL, address: IPAddress, headers: dict[str, str]
) -> httpx.Request:
    """A GET to `address` that still presents itself as `url`'s host: the
    Host header carries the original name, and for HTTPS so does SNI -
    httpcore verifies the certificate against the SNI name, so TLS checks
    are unchanged."""
    hostname = url.raw_host.decode("ascii")
    host_header = hostname if url.port is None else f"{hostname}:{url.port}"
    extensions = {"sni_hostname": hostname} if url.scheme == "https" else {}
    return client.build_request(
        "GET",
        url.copy_with(host=str(address)),
        headers={**headers, "Host": host_header},
        extensions=extensions,
    )


async def fetch_image_bytes(url: str, transport: httpx.AsyncBaseTransport | None = None) -> bytes:
    """Downloads the image at `url`, following at most `MAX_REDIRECTS`
    redirects and validating each hop again, in at most
    `TOTAL_TIMEOUT_SECONDS`. The bytes are not yet checked to be an image -
    that's `normalize_image`'s job. Call it without holding a database
    connection or a lock. `transport` is for tests."""
    try:
        async with asyncio.timeout(TOTAL_TIMEOUT_SECONDS):
            return await _fetch(url, transport)
    except TimeoutError as exc:
        raise RemoteImageError("errors.image.remoteDownloadFailed") from exc


async def _fetch(url: str, transport: httpx.AsyncBaseTransport | None) -> bytes:
    """`fetch_image_bytes` without its limit on the whole time."""
    headers = {
        "User-Agent": "ExLibris/1.0 (+https://exlibris.world; image import)",
        "Accept": "image/*",
        "Accept-Encoding": "identity",
    }
    async with httpx.AsyncClient(
        timeout=TIMEOUT_SECONDS, follow_redirects=False, transport=transport
    ) as client:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            try:
                parsed = httpx.URL(current)
            except httpx.InvalidURL as exc:
                raise RemoteImageError("errors.image.remoteUnsupportedScheme") from exc
            address = await _resolve_public_address(parsed)
            request = _pinned_request(client, parsed, address, headers)
            try:
                response = await client.send(request, stream=True)
                try:
                    if response.is_redirect:
                        location = response.headers.get("location")
                        if not location:
                            raise RemoteImageError("errors.image.remoteRedirectNoLocation")
                        # Resolved against the original URL, not the pinned
                        # IP one, so the next hop is validated by name again.
                        current = urljoin(current, location)
                        continue
                    if response.is_error:
                        raise RemoteImageError(
                            "errors.image.remoteHttpStatus", status=response.status_code
                        )

                    # Images are compressed already. Decoding would count the
                    # bytes against the cap only once they are in memory.
                    if response.headers.get("content-encoding", "identity") != "identity":
                        raise RemoteImageError("errors.image.remoteDownloadFailed")

                    chunks: list[bytes] = []
                    received = 0
                    async for chunk in response.aiter_raw():
                        received += len(chunk)
                        if received > MAX_INPUT_BYTES:
                            raise RemoteImageError("errors.image.remoteTooLarge")
                        chunks.append(chunk)
                    return b"".join(chunks)
                finally:
                    await response.aclose()
            except httpx.HTTPError as exc:
                raise RemoteImageError("errors.image.remoteDownloadFailed") from exc
    raise RemoteImageError("errors.image.remoteTooManyRedirects")
