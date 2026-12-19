# Phone IP Gateway

An authenticated reverse WebSocket tunnel for routing your own bot's HTTPS traffic through an Android phone.

## Deploy on Render
- Create a **Web Service** from this repository.
- Build command: `npm install`
- Start command: `npm start`
- Add two different secret environment variables: `PHONE_TOKEN` and `PROXY_TOKEN`. Never commit them.

## Run the phone agent
Install aiohttp, then set the Render URL and the phone token:
```bash
python3 -m pip install --user aiohttp
export GATEWAY_URL="wss://YOUR-SERVICE.onrender.com"
export PHONE_TOKEN="YOUR_PHONE_TOKEN"
python3 phone-agent.py
```
Keep the phone online and the process running.

## Use from your bot
Configure an HTTP CONNECT proxy at `https://YOUR-SERVICE.onrender.com` and send:
```
Proxy-Authorization: Bearer YOUR_PROXY_TOKEN
```
For curl:
```bash
curl --proxy https://YOUR-SERVICE.onrender.com --proxy-header "Proxy-Authorization: Bearer YOUR_PROXY_TOKEN" https://api.ipify.org
```

## Important
- Phone agent blocks destinations resolving to non-public IP addresses.
- HTTPS destinations should see the phone network's public IP.
- Wi-Fi/mobile switching may change the public IP and reconnect the agent.
- Render free services and Android background processes can restart or disconnect; this is not guaranteed 24/7 hosting.
- This first version uses base64 WebSocket frames, so performance is limited. It is an HTTP CONNECT proxy, not SOCKS5.
- Keep both tokens private. Only use it for systems you own or are authorized to test.
