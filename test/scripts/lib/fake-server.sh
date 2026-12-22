#!/usr/bin/env bash
# Hermetic fake dev server for the start-servers / stop-servers suites
# (CON-155). Source after lib/tmp-scratch.sh, and call fake_cleanup from the
# EXIT trap.
#
#   node "$FAKE_SERVER" <port> [ok|500|deaf|idle|wrapper]
#     ok       serves the content the file `version` (in its cwd) had at start;
#              fails health once a file `sick` appears in its cwd
#     500      listens, but every health check fails
#     deaf     never listens and ignores SIGTERM
#     idle     never listens; exits on SIGTERM
#     wrapper  runs a `deaf` child in its own process group; exits on SIGTERM
#
# Every fake records its own pid in $FAKE_PIDS; fake_cleanup signals only
# those, and only while the pid still runs this fake's script.

FAKE_DIR="$(mktemp -d)"
FAKE_SERVER="$FAKE_DIR/server.js"
FAKE_PIDS="$FAKE_DIR/pids"
: >"$FAKE_PIDS"

cat >"$FAKE_SERVER" <<EOF
const fs = require("fs");
fs.appendFileSync("$FAKE_PIDS", process.pid + "\n");
const [port, mode] = process.argv.slice(2);
let version = "none";
try { version = fs.readFileSync("version", "utf8").trim(); } catch (e) {}
if (mode === "deaf") {
  process.on("SIGTERM", () => {});
  setInterval(() => {}, 1000);
} else if (mode === "idle") {
  setInterval(() => {}, 1000);
} else if (mode === "wrapper") {
  require("child_process").spawn(process.execPath, [__filename, port, "deaf"], { stdio: "ignore" });
  setInterval(() => {}, 1000);
} else {
  require("http").createServer((_, res) => {
    res.statusCode = mode === "500" || fs.existsSync("sick") ? 500 : 200;
    res.end(version);
  }).listen(port);
}
EOF

# A port the OS reports as unbound right now, so that no test (and no script
# under test) ever meets a listener the test did not start.
free_port() {
  node -e 'const s = require("net").createServer(); s.listen(0, () => { console.log(s.address().port); s.close(); });'
}

fake_is_mine() {
  case "$(tr '\0' ' ' 2>/dev/null <"/proc/$1/cmdline")" in
    *"$FAKE_SERVER"*) return 0 ;;
  esac
  return 1
}

fake_cleanup() {
  local pid
  while read -r pid; do
    fake_is_mine "$pid" && kill -KILL "$pid" 2>/dev/null
  done <"$FAKE_PIDS"
  return 0
}
