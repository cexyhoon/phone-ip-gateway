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
