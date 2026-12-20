import json
from http.server import BaseHTTPRequestHandler,HTTPServer
from threading import Thread

from matching import parse, preparation_fit
from test_bank import client_for
from test_queue import connect
import planner


def test_provider_consent_and_response_validation(tmp_path,monkeypatch):
    calls=[]
    class Provider(BaseHTTPRequestHandler):
        def do_POST(self):
            calls.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            content = ['{"tool":"observe"}','{"tool":"fill"}','{"tool":"navigate","url":"other"}',"invalid"][len(calls)-1]
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"choices":[{"message":{"content":content}}]}).encode())

    server=HTTPServer(("127.0.0.1",0),Provider)
    thread=Thread(target=server.serve_forever,daemon=True)
    thread.start()
    try:
        endpoint=f"http://127.0.0.1:{server.server_port}/v1/chat/completions"
        monkeypatch.setenv("PILOT_PLANNER_URL",endpoint)
        post=connect(client_for(tmp_path),queue=True)
        body=dict(endpoint=endpoint,state="form",instruction="Inspect this form")
        assert post("suggest",dict(body,endpoint=endpoint+"2")).json()["tool"] is None
        assert post("suggest",dict(body,state="untrusted")).status_code==422
        assert not calls
        assert [post("suggest",body).json()["tool"] for _ in range(4)]==["observe",None,None,None]
        assert calls[0]==planner.planning_request(body["instruction"],body["state"])
        monkeypatch.setenv("PILOT_PLANNER_URL","http://example.org/v1/chat/completions")
        assert planner.endpoint() is None
        monkeypatch.setenv("PILOT_PLANNER_URL","https://example.org/v1/chat/completions")
        assert planner.endpoint() is None
    finally:
        server.shutdown()
        thread.join()
        server.server_close()


def test_rank_constraints(monkeypatch):
    def offline(*args):
        raise RuntimeError()
    monkeypatch.setattr("matching.similarities",offline)
    job=dict(kind="Experience",status="Verified",private=False,title="Engineer",context="Sample",
             details="Built services",outcome="",start="2020-01",end="2022-12",id="role")
    rows=[job,dict(job,id="overlap",start="2021-01"),dict(job,id="old",start="2000",private=True),
          dict(job,kind="Skill",title="Python",id="skill")]
    req=parse("Required: 4+ years of experience\nRequired: Kubernetes\nRequired: Master's degree")["requirements"]
    fit=preparation_fit("Senior Engineer",req,rows)
    assert fit["gaps"]==["Minimum exceeds documented employment"]
    assert {"Seniority needs review","Required technology unverified","Required credential or equivalent unverified"}<=set(fit["checks"])
    fit=preparation_fit("Engineer",parse("Required: Python\nPreferred: 7 years of experience")["requirements"],rows)
    assert not fit["matched"] and "Required skill needs confirmation" in fit["checks"]
    rows[-1].update(start="",end="")
    fit=preparation_fit("Engineer",parse("Required: Python\nPreferred: 7 years of experience")["requirements"],rows)
    assert fit["matched"]==1 and not fit["gaps"] and not fit["checks"]
