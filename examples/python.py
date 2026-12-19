import json
from clients.python.phone_ip_gateway import PhoneIPGateway

gateway = PhoneIPGateway()

ip = gateway.get("https://api.ipify.org")
print("HTTP:", ip["status"])
print("Phone IP:", ip["body"].decode())

posted = gateway.post(
    "https://httpbin.org/post",
    body=json.dumps({"source": "python-client"}),
    headers={"Content-Type": "application/json"},
)
print("POST:", posted["body"].decode())
