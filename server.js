const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = process.env.PORT || 3000;
const HOST = "0.0.0.0";
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "POST" && req.url === "/api/query-batteries") {
    await handleBatteryQuery(req, res);
    return;
  }

  if (req.method === "GET") {
    serveStaticFile(req, res);
    return;
  }

  sendJson(res, 404, { message: "接口不存在" });
});

server.listen(PORT, HOST, () => {
  console.log(`电芯分选网页已启动: http://localhost:${PORT}`);
});

async function handleBatteryQuery(req, res) {
  try {
    const body = await readRequestBody(req);
    const parsed = JSON.parse(body || "{}");
    const { endpointUrl, systemCode, locationCode, batteryData } = parsed;

    if (!endpointUrl || !systemCode || !locationCode || !Array.isArray(batteryData) || batteryData.length === 0) {
      sendJson(res, 400, { message: "请求参数不完整" });
      return;
    }

    if (!isValidHttpUrl(endpointUrl)) {
      sendJson(res, 400, { message: "接口地址格式不正确" });
      return;
    }

    const upstreamResponse = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemCode,
        locationCode,
        batteryData,
      }),
    });

    const rawText = await upstreamResponse.text();
    let data = rawText;

    try {
      data = JSON.parse(rawText);
    } catch (error) {
      // 如果上游不是 JSON，就原样透传，便于排查问题。
    }

    if (!upstreamResponse.ok) {
      sendJson(res, upstreamResponse.status, {
        message: "上游接口调用失败",
        details: data,
      });
      return;
    }

    if (typeof data === "string") {
      sendJson(res, 502, {
        message: "上游接口未返回 JSON 数据",
        details: data,
      });
      return;
    }

    sendJson(res, 200, data);
  } catch (error) {
    sendJson(res, 500, {
      message: "代理调用失败",
      details: error.message,
    });
  }
}

function serveStaticFile(req, res) {
  const requestPath = req.url === "/" ? "/index.html" : req.url;
  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(ROOT_DIR, safePath);

  if (!filePath.startsWith(ROOT_DIR)) {
    sendJson(res, 403, { message: "禁止访问" });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (requestPath !== "/index.html") {
        fs.readFile(path.join(ROOT_DIR, "index.html"), (fallbackError, fallbackContent) => {
          if (fallbackError) {
            sendJson(res, 404, { message: "文件不存在" });
            return;
          }

          res.writeHead(200, { "Content-Type": MIME_TYPES[".html"] });
          res.end(fallbackContent);
        });
        return;
      }

      sendJson(res, 404, { message: "文件不存在" });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(data));
}
