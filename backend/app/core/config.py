from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    secret_key: str
    access_token_minutes: int = 30
    refresh_token_days: int = 30
    reset_token_minutes: int = 60

    # Where the web app lives. Reset links point here.
    app_url: str = "http://localhost:5173"
    # Web addresses allowed to call this API, separated by commas
    cors_origins: str = "http://localhost:5173,http://localhost:4173"

    # Email through Resend's HTTP API. While the key is empty, emails are printed in the
    # server terminal instead of sent (development only).
    resend_api_key: str = ""
    mail_from: str = "Shop Manager <no-reply@example.com>"

    # How many proxies sit in front of the server (0 on your laptop, 1 behind Render's proxy)
    trusted_proxy_count: int = 0

    model_config = SettingsConfigDict(env_file=".env")

    @field_validator("database_url")
    @classmethod
    def use_asyncpg(cls, v: str) -> str:
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+asyncpg://" + v[len(prefix):]
        return v


settings = Settings()
