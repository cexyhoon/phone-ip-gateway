# Phone IP Gateway

Routes HTTP API calls from a Render-hosted gateway through the user's Android phone network using an authenticated outbound WebSocket agent. This version exposes an HTTP API relay, not a generic HTTPS CONNECT/SOCKS proxy.

## Render deployment
- Runtime: Node
- Build: `npm install`
- Start: `npm start`
- Environment variables: `PHONE_TOKEN` and `PROXY_TOKEN` (different random secrets; never commit them).

## Phone agent
Run in Ubuntu/Termux:
```bash
python3 -m pip install --user aiohttp
export GATEWAY_URL="wss://YOUR-SERVICE.onrender.com"
export PHONE_TOKEN="YOUR_PHONE_TOKEN"
python3 phone-agent.py
```
Keep the process running and the phone online.

## API usage
Send a POST request to `/fetch` with a Bearer `PROXY_TOKEN`. The JSON request has:
- `url`: absolute public http/https URL
- `method`: GET, POST, PUT, PATCH, DELETE, HEAD, or OPTIONS
- `headers`: optional object of upstream headers
- `body`: optional base64-encoded request body

Example:
```bash
curl -sS https://YOUR-SERVICE.onrender.com/fetch \
  -H "Authorization: Bearer YOUR_PROXY_TOKEN" \
  -H "Content-Type: application/json" \
  --data '{"url":"https://api.ipify.org","method":"GET"}'
```
The response body is the upstream response body and the HTTP status is the upstream status.

## Limits and safety
- Public destination IPs only; private, loopback, and link-local destinations are blocked by the phone agent.
- Redirects are not followed automatically; submit the returned redirect URL as a separate request after validation.
- Request and response payloads are limited to approximately 8 MiB.
- This is an API relay, not a transparent system-wide proxy or SOCKS5 server.
- Free hosting and Android background execution can disconnect; this is not guaranteed 24/7.
- Keep both tokens private. Rotate any token that has been exposed, and only use the relay with services you own or are authorized to access.

## Reusable clients

The repository includes lightweight clients; no extra runtime dependency is needed.

### Node.js (20+)

Set `PHONE_GATEWAY_URL` and `PROXY_TOKEN`, then use:

```bash
export PHONE_GATEWAY_URL="https://YOUR-SERVICE.onrender.com"
export PROXY_TOKEN="YOUR_PROXY_TOKEN"
```

```js
const { PhoneIPGateway } = require("./clients/node");
const gateway = new PhoneIPGateway();

const response = await gateway.fetch("https://api.ipify.org");
console.log(response.status, await response.text());

const posted = await gateway.fetch("https://httpbin.org/post", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ hello: "phone" })
});
console.log(await posted.text());
```

`fetch()` returns a standard Node.js `Response`. It accepts string, Buffer, Uint8Array, or URLSearchParams request bodies. `getJson()` returns `{ status, ok, headers, data }`.

### Python (3.9+)

Set the same `PHONE_GATEWAY_URL` and `PROXY_TOKEN` environment variables, then run from the repository root:

```python
from clients.python.phone_ip_gateway import PhoneIPGateway

gateway = PhoneIPGateway()
result = gateway.get("https://api.ipify.org")
print(result["status"], result["body"].decode())

posted = gateway.post(
    "https://httpbin.org/post",
    body='{"hello":"phone"}',
    headers={"Content-Type": "application/json"},
)
print(posted["body"].decode())
```

Python uses only the standard library. `request()` returns a dictionary containing `status`, `headers`, and raw `body` bytes; `get_json()` also parses a JSON response.

Both clients call the authenticated `/fetch` endpoint. They do not configure a system proxy, and requests only use the phone network while the phone agent is connected.
