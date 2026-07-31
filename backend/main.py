from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers import triage


app = FastAPI(
    title="O-Resolve API",
    description="AI-assisted troubleshooting and escalation generation for O-Resolve",
    version="0.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8000",
        "http://localhost:8020",
        "http://localhost:8021",
        "http://127.0.0.1:8000",
        "http://127.0.0.1:8020",
        "http://127.0.0.1:8021",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "message": "O-Resolve API is running",
        "docs": "/docs",
    }


app.include_router(triage.router)
