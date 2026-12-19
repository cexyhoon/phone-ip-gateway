#!/usr/bin/env python3
import asyncio
import base64
import ipaddress
import json
import os
import socket
import aiohttp
from yarl import URL as YarlURL

GATEWAY_URL = os.environ.get("GATEWAY_URL", "").rstrip("/")
PHONE_TOKEN = os.environ.get("PHONE_TOKEN", "")
MAX_BODY = 8 * 1024 * 1024
ALLOWED_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
BLOCKED_REQUEST_HEADERS = {"host", "content-length", "connection", "transfer-encoding", "proxy-authorization"}

async def validate_public_url(raw_url):
    url = YarlURL(raw_url)
    if url.scheme not in ("http", "https") or not url.host:
        raise ValueError("Only http/https URLs are allowed")
    host = url.host
    try:
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            raise ValueError("Private or non-public destination blocked")
        return str(url)
    except ValueError as exc:
        if "blocked" in str(exc):
            raise
    loop = asyncio.get_running_loop()
    infos = await loop.getaddrinfo(host, url.port or (443 if url.scheme == "https" else 80), type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError("Host did not resolve")
    for info in infos:
        if not ipaddress.ip_address(info[4][0]).is_global:
            raise ValueError("Private or non-public destination blocked")
    return str(url)

async def do_fetch(session, msg):
    status, headers, body = 502, {}, b""
    try:
        url = await validate_public_url(msg["url"])
        method = str(msg.get("method", "GET")).upper()
        if method not in ALLOWED_METHODS:
            raise ValueError("Unsupported method")
        supplied = msg.get("headers") or {}
        if not isinstance(supplied, dict):
            raise ValueError("headers must be an object")
        headers = {str(k): str(v) for k, v in supplied.items()
                   if str(k).lower() not in BLOCKED_REQUEST_HEADERS}
        raw_body = base64.b64decode(msg.get("body", ""), validate=True)
        if len(raw_body) > MAX_BODY:
            raise ValueError("Request body too large")
        async with session.request(method, url, headers=headers,
                                   data=raw_body if raw_body else None,
                                   allow_redirects=False) as response:
            body = await response.content.read(MAX_BODY + 1)
            if len(body) > MAX_BODY:
                raise ValueError("Upstream response too large")
            status = response.status
            content_type = response.headers.get("Content-Type")
            out_headers = {"content-type": content_type} if content_type else {}
            return status, out_headers, body
    except Exception as exc:
        print("Fetch failed:", str(exc))
        return 502, {"content-type": "application/json"}, json.dumps(
            {"error": str(exc)[:300]}).encode()

async def session():
    timeout = aiohttp.ClientTimeout(total=60, sock_connect=25)
    connector = aiohttp.TCPConnector(limit=30, ttl_dns_cache=0)
    async with aiohttp.ClientSession(timeout=timeout, connector=connector,
                                     auto_decompress=True) as client:
        async with client.ws_connect(
            GATEWAY_URL + "/agent",
            headers={"Authorization": "Bearer " + PHONE_TOKEN},
            heartbeat=20, max_msg_size=12 * 1024 * 1024
        ) as ws:
            print("Phone connected to gateway; waiting for fetch requests")
            async for frame in ws:
                if frame.type != aiohttp.WSMsgType.TEXT:
                    continue
                try:
                    msg = json.loads(frame.data)
                except ValueError:
                    continue
                if msg.get("type") != "FETCH":
                    continue
                status, headers, body = await do_fetch(client, msg)
                await ws.send_json({
                    "type": "FETCH_RESULT",
                    "id": msg.get("id", ""),
                    "status": status,
                    "headers": headers,
                    "body": base64.b64encode(body).decode("ascii")
                })

async def main():
    if not GATEWAY_URL.startswith("wss://"):
        raise SystemExit("GATEWAY_URL must use wss://")
    if not PHONE_TOKEN:
        raise SystemExit("Set PHONE_TOKEN")
    while True:
        try:
            await session()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print("Disconnected:", str(exc), "; retrying in 5 seconds")
        await asyncio.sleep(5)

if __name__ == "__main__":
    asyncio.run(main())
