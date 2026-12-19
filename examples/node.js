const { PhoneIPGateway } = require("../clients/node");

async function main() {
  const gateway = new PhoneIPGateway();
  const response = await gateway.fetch("https://api.ipify.org");
  console.log("HTTP:", response.status);
  console.log("Phone IP:", await response.text());

  const posted = await gateway.fetch("https://httpbin.org/post", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source: "node-client" })
  });
  console.log("POST:", await posted.text());
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
