const test = require("node:test"), assert = require("node:assert");
const { serverOrigin, sameOrigin } = require("../app/server-url.cjs");

test("accepts https anywhere and http only in a private network", () => {
  assert.equal(serverOrigin("live.example.com"), "https://live.example.com");
  assert.equal(serverOrigin(" https://live.example.com/app?x=1 "), "https://live.example.com");
  assert.equal(serverOrigin("192.168.1.5:8000"), "http://192.168.1.5:8000");
  assert.equal(serverOrigin("localhost:8000"), "http://localhost:8000");
  for (const bad of ["", "http://live.example.com", "http://172.32.0.1", "http://192.168.1.5.evil.com", "file:///etc/passwd", "javascript:alert(1)", "https://user:pw@x.kz"]) assert.equal(serverOrigin(bad), null, bad);
});
test("compares whole origins", () => {
  assert.ok(sameOrigin("https://a.kz/app", "https://a.kz"));
  assert.ok(!sameOrigin("https://a.kz.evil.com/", "https://a.kz"));
  assert.ok(!sameOrigin("about:blank", "https://a.kz"));
});
