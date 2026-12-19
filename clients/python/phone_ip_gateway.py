"""Small standard-library client for the Phone IP Gateway."""

import base64
import json
import os
import urllib.error
import urllib.request


class PhoneIPGateway:
    def __init__(self, base_url=None, token=None, timeout=65):
        self.base_url = (base_url or os.getenv("PHONE_GATEWAY_URL", "")).rstrip("/")
        self.token = token or os.getenv("PROXY_TOKEN", "")
        self.timeout = timeout
        if not self.base_url:
            raise ValueError("Set PHONE_GATEWAY_URL or pass base_url")
        if not self.token:
            raise ValueError("Set PROXY_TOKEN or pass token")

    def request(self, url, method="GET", headers=None, body=None, timeout=None):
        raw_body = body
        if isinstance(raw_body, str):
            raw_body = raw_body.encode()
        if raw_body is not None and not isinstance(raw_body, (bytes, bytearray)):
            raise TypeError("body must be str, bytes, bytearray, or None")

        payload = {
            "url": url,
            "method": method.upper(),
            "headers": headers or {},
            "body": base64.b64encode(raw_body or b"").decode("ascii"),
        }
        request = urllib.request.Request(
            self.base_url + "/fetch",
            data=json.dumps(payload).encode(),
            headers={
                "Authorization": "Bearer " + self.token,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            response = urllib.request.urlopen(request, timeout=timeout or self.timeout)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return {
                "status": response.status,
                "headers": dict(response.headers.items()),
                "body": response.read(),
            }

    def get(self, url, **kwargs):
        return self.request(url, method="GET", **kwargs)

    def post(self, url, body=None, **kwargs):
        return self.request(url, method="POST", body=body, **kwargs)

    def get_json(self, url, **kwargs):
        result = self.get(url, **kwargs)
        result["json"] = json.loads(result["body"]) if result["body"] else None
        return result
