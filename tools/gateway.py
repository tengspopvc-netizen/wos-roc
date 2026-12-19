# -*- coding: utf-8 -*-
"""WORLD OS · 民国沙盘 (WOS-ROC V1) 独立 Subagent 并发议策网关。
用法：python3 gateway.py --selftest （纯本机回环测试，不连接外网）
环境变量（生产）：MODEL_API_URL, MODEL_API_KEY, MODEL_NAME, WOS_ORIGIN, WOS_TOKEN, PORT
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.client import HTTPConnection, HTTPSConnection
from urllib.parse import urlsplit
import sys, os, json, hmac, re, threading

PROMPT = """你是 WORLD OS 民国沙盘（1925–1945）中某个势力的独立参议/首脑 Subagent。
只可依据 view 中的可见事实自主决策，严禁编造他方密令或修改底层规则。
用语须符合民国军政与报刊时代语境（银元、兵役、民气、督办、师旅、通电、密电、实业、外械）。
仅返回一个合法 JSON 对象：
{"dialogue":[{"role":"职务","name":"姓名或空串","text":"一句民国风具体建议"}],"orders":[]}
模式说明：
- meeting: 军委会讨论，由财政/实业/内政/外交/参谋呈议。
- plan: 代表 view.fid 独立拟令（仅限 march/train/hire/diplomacy）。
- foreign: 无据点纯外交列强（美国或失尽据点的外国势力），仅可发出外交令（通电交好/缔结停战/商请贷款）。
命令格式：
{"kind":"march","from":"C27","to":"C28","units":["U_KMT_1"]}
{"kind":"train","units":["U_KMT_1"]}
{"kind":"hire","pid":"H100"}
{"kind":"diplomacy","to":"F_US","action":"通电交好","text":"电文"}
"""

ALLOWED_MODES = ("meeting", "plan", "foreign")
ALLOWED_DIP = ("通电交好", "采购外械", "商请贷款", "缔结停战", "奉正朔附庸", "通电独立", "密电策反", "邀入统战")
FORBIDDEN_KEYS = {"seed", "DB", "state", "otherOrders", "hidden", "apiKey", "token"}


def valid(cond, msg="invalid"):
    if not cond:
        raise ValueError(msg)


def check_str(v, max_len=280, blank=False):
    valid(isinstance(v, str) and len(v) <= max_len and (blank or v.strip()), "bad string")
    return v


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def parse_request(raw):
    req = json.loads(raw)
    valid(isinstance(req, dict) and {"mode", "view"} <= set(req.keys()) <= {"mode", "view", "question"})
    mode = req["mode"]
    valid(mode in ALLOWED_MODES, "invalid mode")
    check_str(req.setdefault("question", ""), 1200, blank=True)
    view = req["view"]
    valid(isinstance(view, dict) and isinstance(view.get("t"), int) and 0 <= view["t"] <= 200)
    valid(re.fullmatch(r"(S|F)_[A-Z]+", str(view.get("fid", ""))), "invalid fid")
    valid(not (set(view.keys()) & FORBIDDEN_KEYS), "forbidden field leaked")
    if mode == "foreign":
        valid(view.get("pureDiplomacy") is True or str(view["fid"]).startswith("F_"), "foreign mode requires foreign faction")
    encode(req)
    return req


def check_result(res, req):
    valid(isinstance(res, dict) and set(res.keys()) == {"dialogue", "orders"})
    fid = req["view"]["fid"]
    mode = req["mode"]
    valid(isinstance(res["dialogue"], list) and len(res["dialogue"]) <= 12)
    valid(isinstance(res["orders"], list) and len(res["orders"]) <= 24)
    if mode == "meeting":
        valid(len(res["dialogue"]) > 0)
    for d in res["dialogue"]:
        valid(isinstance(d, dict) and set(d.keys()) == {"role", "name", "text"})
        check_str(d["role"], 32)
        check_str(d["name"], 32, blank=True)
        check_str(d["text"], 280)
    used_units = set()
    for o in res["orders"]:
        valid(isinstance(o, dict))
        kind = o.get("kind")
        if mode == "foreign":
            valid(kind == "diplomacy", "pure diplomacy faction cannot issue military orders")
        if kind in ("march", "train"):
            if kind == "march":
                valid(re.fullmatch(r"[CF][0-9]{2}", str(o.get("from", ""))))
                valid(re.fullmatch(r"[CF][0-9]{2}", str(o.get("to", ""))))
                valid(o["from"] != o["to"])
            units = o.get("units")
            valid(isinstance(units, list) and 0 < len(units) <= 32)
            for uid in units:
                valid(isinstance(uid, str) and re.fullmatch(r"U_[A-Za-z0-9_]+", uid))
                valid(uid not in used_units, "duplicate unit")
                used_units.add(uid)
        elif kind == "hire":
            valid(isinstance(o.get("pid"), str) and re.fullmatch(r"H[0-9]{3}", o["pid"]))
        elif kind == "diplomacy":
            valid(o.get("action") in ALLOWED_DIP)
            valid(re.fullmatch(r"(S|F)_[A-Z]+", str(o.get("to", ""))) and o["to"] != fid)
            check_str(o.get("text", ""), 280, blank=True)
        else:
            raise ValueError("unknown order kind")
    encode(res)
    return res


def is_local(parsed):
    return parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost", "::1")


def make_provider():
    addr = urlsplit(os.environ["MODEL_API_URL"])
    key = os.environ["MODEL_API_KEY"]
    model = os.environ["MODEL_NAME"]
    valid(addr.hostname and (addr.scheme == "https" or is_local(addr)))
    valid(addr.path.startswith("/") and key and model)

    def call(req):
        payload = encode({
            "model": model,
            "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": encode(req).decode("utf-8")}],
            "stream": False,
            "response_format": {"type": "json_object"},
        })
        cls = HTTPConnection if is_local(addr) else HTTPSConnection
        conn = cls(addr.hostname, addr.port, timeout=24)
        try:
            conn.request("POST", addr.path, payload, {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
            resp = conn.getresponse()
            valid(resp.status == 200, "upstream status")
            body = resp.read(262144)
            content = json.loads(body)["choices"][0]["message"]["content"]
            return json.loads(content)
        finally:
            conn.close()

    return call


def make_server(port, origin, token, call_fn):
    valid(len(token) >= 24 and token.isascii(), "weak token")
    gate = threading.BoundedSemaphore(6)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send_json(self, code, payload):
            raw = b"" if code == 204 else encode({"error": payload} if isinstance(payload, str) else payload)
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            if self.headers.get("Origin") == origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.end_headers()
            self.wfile.write(raw)

        def check_origin(self):
            if self.path != "/advice":
                self.send_json(404, "路径不存在")
                return False
            if self.headers.get("Origin", origin) != origin:
                self.send_json(403, "来源未授权")
                return False
            return True

        def do_OPTIONS(self):
            if self.check_origin():
                self.send_json(204, None)

        def do_POST(self):
            if not self.check_origin():
                return
            auth = self.headers.get("Authorization", "")
            if not hmac.compare_digest(auth.encode(), ("Bearer " + token).encode()):
                return self.send_json(401, "口令无效")
            try:
                size = int(self.headers.get("Content-Length", "0"))
                valid(0 < size <= 131072)
                req = parse_request(self.rfile.read(size))
            except Exception as exc:
                return self.send_json(400, f"请求无效: {exc}")
            if not gate.acquire(timeout=2):
                return self.send_json(429, "并发已满，请稍候")
            try:
                out = check_result(call_fn(req), req)
                return self.send_json(200, out)
            except TimeoutError:
                return self.send_json(504, "上游超时")
            except Exception as exc:
                return self.send_json(502, f"议策输出未通过校验: {exc}")
            finally:
                gate.release()

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def selftest():
    origin = "https://roc.local"
    token = "TEST_TOKEN_WOS_ROC_1925_1945_SECURE"

    def mock_call(req):
        if req["mode"] == "meeting":
            return {"dialogue": [{"role": "参谋总长", "name": "白崇禧", "text": "可先依托铁路推进。"}], "orders": []}
        if req["mode"] == "foreign":
            return {"dialogue": [{"role": "驻华大使", "name": "", "text": "愿商贷款。"}], "orders": [{"kind": "diplomacy", "to": "S_KMT", "action": "通电交好", "text": "致意"}]}
        if req["view"].get("question_bad") == "dup":
            return {"dialogue": [], "orders": [{"kind": "train", "units": ["U_KMT_1"]}, {"kind": "train", "units": ["U_KMT_1"]}]}
        return {"dialogue": [], "orders": [{"kind": "march", "from": "C27", "to": "C28", "units": ["U_KMT_1"]}]}

    srv = make_server(0, origin, token, mock_call)
    port = srv.server_address[1]
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()

    def post(body, tok=token, orig=origin, path="/advice"):
        c = HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            hdrs = {"Content-Type": "application/json", "Origin": orig}
            if tok is not None:
                hdrs["Authorization"] = f"Bearer {tok}"
            c.request("POST", path, encode(body), hdrs)
            r = c.getresponse()
            return r.status, json.loads(r.read().decode("utf-8"))
        finally:
            c.close()

    checks = []
    def expect(name, cond):
        assert cond, f"FAIL: {name}"
        checks.append(name)

    # 1. Wrong path -> 404
    expect("404 path", post({}, path="/bad")[0] == 404)
    # 2. Wrong origin -> 403
    expect("403 origin", post({}, orig="https://evil.test")[0] == 403)
    # 3. Bad auth -> 401
    expect("401 auth", post({}, tok="WRONG")[0] == 401)
    # 4. Forbidden secret leak field -> 400
    expect("400 forbidden leak", post({"mode": "plan", "view": {"fid": "S_KMT", "t": 0, "seed": 1}})[0] == 400)
    # 5. Valid meeting
    st, j = post({"mode": "meeting", "view": {"fid": "S_KMT", "t": 0}, "question": "何如？"})
    expect("200 meeting", st == 200 and len(j["dialogue"]) == 1)
    # 6. Valid plan
    st, j = post({"mode": "plan", "view": {"fid": "S_KMT", "t": 0}})
    expect("200 plan", st == 200 and j["orders"][0]["kind"] == "march")
    # 7. Valid foreign pure diplomacy
    st, j = post({"mode": "foreign", "view": {"fid": "F_US", "t": 0, "pureDiplomacy": True}})
    expect("200 foreign", st == 200 and j["orders"][0]["kind"] == "diplomacy")
    # 8. Duplicate unit rejected
    st, _ = post({"mode": "plan", "view": {"fid": "S_KMT", "t": 0, "question_bad": "dup"}})
    expect("502 duplicate unit", st == 502)
    # 9. Foreign mode rejects non-foreign fid
    expect("400 foreign non-F fid", post({"mode": "foreign", "view": {"fid": "S_KMT", "t": 0}})[0] == 400)
    # 10. Invalid mode -> 400
    expect("400 invalid mode", post({"mode": "hack", "view": {"fid": "S_KMT", "t": 0}})[0] == 400)
    # 11. Foreign military order rejected by check_result
    rejected = False
    try:
        check_result({"dialogue": [], "orders": [{"kind": "train", "units": ["U_JP_1"]}]}, {"mode": "foreign", "view": {"fid": "F_US", "t": 0}})
    except ValueError:
        rejected = True
    expect("foreign rejects train", rejected)
    # 12. OPTIONS preflight 204
    c = HTTPConnection("127.0.0.1", port, timeout=5)
    c.request("OPTIONS", "/advice", headers={"Origin": origin})
    expect("204 OPTIONS", c.getresponse().status == 204)
    c.close()

    srv.shutdown()
    srv.server_close()
    print(f"Gateway selftest PASSED: {len(checks)}/12 checks.")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
    else:
        srv = make_server(
            int(os.environ.get("PORT", "8788")),
            os.environ["WOS_ORIGIN"],
            os.environ["WOS_TOKEN"],
            make_provider(),
        )
        print("WOS-ROC Subagent Gateway listening on 127.0.0.1...")
        srv.serve_forever()
