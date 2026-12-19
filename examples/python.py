import json
import sys
from pathlib import Path

# Allow running this file directly from the repository root.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from clients.python.phone_ip_gateway import PhoneIPGateway


def main():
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


if __name__ == "__main__":
    main()
