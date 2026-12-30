"""Private loopback service managed by the Packhouse Node process."""
import os
import socket
import sys
import threading
import uvicorn
from fastapi.responses import JSONResponse
from app.main import app

secret = os.environ.pop("FRUIT_AI_SECRET")

@app.middleware("http")
async def local_gateway(request, call_next):
    if request.headers.get("x-workspace-key") != secret:
        return JSONResponse({"detail":"Use the Packhouse gateway."},status_code=403)
    return await call_next(request)

if __name__ == "__main__":
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="warning"))
    def monitor():
        sys.stdin.buffer.read()
        server.should_exit = True
    threading.Thread(target=monitor,daemon=True).start()
    print("READY", listener.getsockname()[1], flush=True)
    server.run(sockets=[listener])
