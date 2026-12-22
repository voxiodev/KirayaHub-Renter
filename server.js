import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

const BLOCKED_ROOT_FILES = new Set([
  "/server.js",
  "/server.test.mjs",
  "/package.json",
  "/package-lock.json",
  "/metadata.json",
]);

const BLOCKED_SEGMENTS = new Set(["node_modules"]);

function isBlockedPath(normalizedPath) {
  if (BLOCKED_ROOT_FILES.has(normalizedPath)) return true;
  const segments = normalizedPath.split("/").filter(Boolean);
  return segments.some(
    (segment) => segment.startsWith(".") || BLOCKED_SEGMENTS.has(segment)
  );
}

async function sendFile(res, filePath, isHead) {
  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath).toLowerCase();
  const contentType =
    baseName === "manifest.json"
      ? "application/manifest+json; charset=utf-8"
      : MIME_TYPES[ext] || "application/octet-stream";
  const data = await fs.readFile(filePath);
  const headers = {
    "Content-Type": contentType,
    "Content-Length": data.length,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (baseName === "service-worker.js") {
    headers["Service-Worker-Allowed"] = "/";
  }
  res.writeHead(200, headers);
  if (isHead) {
    res.end();
  } else {
    res.end(data);
  }
}

export function createServer(rootDir = __dirname) {
  const resolvedRoot = path.resolve(rootDir);
  const rootPrefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : `${resolvedRoot}${path.sep}`;

  return http.createServer(async (req, res) => {
    try {
      const method = req.method || "GET";
      if (method !== "GET" && method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed");
        return;
      }

      const rawUrl = new URL(req.url || "/", "http://localhost");
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(rawUrl.pathname);
      } catch {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad Request");
        return;
      }

      const normalizedPath = path.posix.normalize(decodedPath);
      if (normalizedPath.startsWith("..") || isBlockedPath(normalizedPath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const relPath = normalizedPath === "/" ? "index.html" : normalizedPath.replace(/^\/+/, "");
      let targetPath = path.resolve(resolvedRoot, relPath);

      if (targetPath !== resolvedRoot && !targetPath.startsWith(rootPrefix)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }

      let stat = null;
      try {
        stat = await fs.stat(targetPath);
      } catch {
        stat = null;
      }

      if (stat && stat.isDirectory()) {
        const indexPath = path.join(targetPath, "index.html");
        try {
          const indexStat = await fs.stat(indexPath);
          if (indexStat.isFile()) {
            targetPath = indexPath;
            stat = indexStat;
          } else {
            stat = null;
          }
        } catch {
          stat = null;
        }
      }

      if (stat && stat.isFile()) {
        await sendFile(res, targetPath, method === "HEAD");
        return;
      }

      // SPA fallback for client routes without a file extension
      if (!path.posix.extname(normalizedPath)) {
        const fallbackIndex = path.join(resolvedRoot, "index.html");
        await sendFile(res, fallbackIndex, method === "HEAD");
        return;
      }

      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
    } catch (err) {
      console.error("Server error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      }
      res.end("Internal Server Error");
    }
  });
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = "0.0.0.0";
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`KirayaHub Renter Portal listening on http://${HOST}:${PORT}`);
  });
}
