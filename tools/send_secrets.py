"""Copy the three secrets of the scoring service from .env to the Vercel project. Safe to run again.

Run it in the folder that holds .env, signed in with `npx vercel login`. It checks that the database accepts the
address first, sends each value to Vercel's own command through a pipe, and never prints one.

Usage: .venv/Scripts/python <path to>/send_secrets.py
"""
import shutil
import subprocess
from pathlib import Path

import psycopg
from dotenv import dotenv_values

NAMES = ("DATABASE_URL_API", "KEY_ENCRYPTION_SECRET", "IP_HASH_SECRET")
PROJECT = ("--project", "sentinel-guard", "--scope", "abdullahmushtaq-1324s-projects")


def problem(env):
    """What stops the values from working on Vercel, or None."""
    missing = [name for name in NAMES if not env.get(name)]
    if missing:
        return "Missing in .env: " + ", ".join(missing) + ". Run tools/setup_db.py first."
    if "pooler.supabase.com" not in env["DATABASE_URL_API"]:
        return "DATABASE_URL_API must contain pooler.supabase.com. Vercel cannot reach the direct address."
    return None


def main():
    if not Path(".env").exists():
        raise SystemExit("There is no .env in this folder. Go to the project folder first.")
    env = dotenv_values(".env")
    if wrong := problem(env):
        raise SystemExit(wrong)
    try:
        psycopg.connect(env["DATABASE_URL_API"], connect_timeout=15, prepare_threshold=None).close()
    except psycopg.Error as error:  # the message can repeat the address, so only its kind is shown
        raise SystemExit(f"The database refused DATABASE_URL_API ({type(error).__name__}). Nothing was sent.") from None
    print("The database accepts the address.")
    npx = shutil.which("npx")
    if not npx:
        raise SystemExit("Node.js is not installed, or this window was opened before it was. Open a new one.")
    vercel = [npx, "--yes", "vercel"]
    if subprocess.run([*vercel, "whoami"], stdin=subprocess.DEVNULL, capture_output=True).returncode:
        raise SystemExit("You are not signed in to Vercel here. Run: npx --yes vercel login")
    for name in NAMES:
        done = subprocess.run([*vercel, "env", "add", name, "--environment", "production", "--sensitive", "--force", "--yes", *PROJECT],
                              input=env[name].encode(), capture_output=True)
        if done.returncode:
            raise SystemExit(f"Vercel did not accept {name}. Nothing after it was sent. Check that this account can open the project sentinel-guard.")
        print(f"{name} sent.")
    print("All three secrets are on Vercel. They work from the next deployment on.")


if __name__ == "__main__":
    main()
