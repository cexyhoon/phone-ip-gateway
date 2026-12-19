"use strict";

/**
 * Minimal Node.js client for Phone IP Gateway.
 * Requires Node.js 20+ (uses the built-in fetch and Response APIs).
 */
class PhoneIPGateway {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || process.env.PHONE_GATEWAY_URL || "").replace(/\/+$/, "");
    this.token = options.token || process.env.PROXY_TOKEN || "";
    this.timeoutMs = options.timeoutMs ?? 65000;
    if (!this.baseUrl) throw new Error("Set PHONE_GATEWAY_URL or pass baseUrl");
    if (!this.token) throw new Error("Set PROXY_TOKEN or pass token");
  }

  async fetch(url, options = {}) {
    const { timeoutMs = this.timeoutMs, signal, ...requestOptions } = options;
    const method = String(requestOptions.method || "GET").toUpperCase();
    const headers = Object.fromEntries(new Headers(requestOptions.headers || {}).entries());
    let body = "";
    if (requestOptions.body !== undefined && requestOptions.body !== null) {
      let bytes;
      if (typeof requestOptions.body === "string") bytes = Buffer.from(requestOptions.body);
      else if (Buffer.isBuffer(requestOptions.body) || requestOptions.body instanceof Uint8Array) {
        bytes = Buffer.from(requestOptions.body);
      } else if (requestOptions.body instanceof URLSearchParams) {
        bytes = Buffer.from(requestOptions.body.toString());
        if (!headers["content-type"]) headers["content-type"] = "application/x-www-form-urlencoded;charset=UTF-8";
      } else {
        throw new TypeError("body must be a string, Buffer, Uint8Array, or URLSearchParams");
      }
      body = bytes.toString("base64");
    }

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const relayResponse = await globalThis.fetch(this.baseUrl + "/fetch", {
      method: "POST",
      headers: {
        "authorization": "Bearer " + this.token,
        "content-type": "application/json"
      },
      body: JSON.stringify({ url, method, headers, body }),
      signal: combinedSignal
    });

    const responseBody = await relayResponse.arrayBuffer();
    const responseHeaders = new Headers();
    const contentType = relayResponse.headers.get("content-type");
    if (contentType) responseHeaders.set("content-type", contentType);
    return new Response(responseBody, {
      status: relayResponse.status,
      headers: responseHeaders
    });
  }

  async getJson(url, options = {}) {
    const response = await this.fetch(url, options);
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : null; }
    catch { data = text; }
    return { status: response.status, ok: response.ok, headers: response.headers, data };
  }
}

module.exports = { PhoneIPGateway };
