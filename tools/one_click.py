"""Switch on the one-click "Open the dashboard" button of the live website. Safe to run again: it sets a new password.

After this, ANYBODY with the address of the website can open the dashboard, read the scanned messages and scan.
They cannot see the API key or change the settings. Run supabase/one_click.sql once before.

It makes a random password, gives it to the open account in the database and to Vercel, never prints it, and puts
the website online again. Run it in the folder that holds .env, signed in with `npx vercel login`.

Usage: .venv/Scripts/python <path to>/one_click.py
"""
import secrets
import shutil
import subprocess
from pathlib import Path

import psycopg
from dotenv import dotenv_values

SITE = "sentinel-guard-orcin.vercel.app"
SCOPE = ("--scope", "abdullahmushtaq-1324s-projects")


def main():
    address = dotenv_values(".env").get("DATABASE_URL_API") if Path(".env").exists() else None
    if not address:
        raise SystemExit("There is no .env with DATABASE_URL_API in this folder. Go to the project folder first.")
    npx = shutil.which("npx")
    if not npx:
        raise SystemExit("Node.js is not installed, or this window was opened before it was. Open a new one.")
    vercel = [npx, "--yes", "vercel"]
    if subprocess.run([*vercel, "whoami"], stdin=subprocess.DEVNULL, capture_output=True).returncode:
        raise SystemExit("You are not signed in to Vercel here. Run: npx --yes vercel login")

    password = secrets.token_urlsafe(32)
    try:
        with psycopg.connect(address, connect_timeout=15, prepare_threshold=None) as c:
            done = c.execute("select private.set_one_click_password(%s)", (password,)).fetchone()[0]
    except psycopg.Error as error:  # the message can repeat the address, so only its kind is shown
        raise SystemExit(f"The database refused ({type(error).__name__}). Nothing was changed.") from None
    if not done:
        raise SystemExit("The open account does not exist yet. Run supabase/one_click.sql first.")
    print("The open account has a new random password.")

    sent = subprocess.run([*vercel, "env", "add", "ONE_CLICK_PASSWORD", "--environment", "production", "--sensitive", "--force", "--yes",
                           "--project", "sentinel-guard", *SCOPE], input=password.encode(), capture_output=True)
    if sent.returncode:
        raise SystemExit("Vercel did not accept the password. Run this again.")
    print("Vercel has it. Putting the website online again, about two minutes...")
    if subprocess.run([*vercel, "redeploy", SITE, "--environment", "production", *SCOPE], stdin=subprocess.DEVNULL, capture_output=True).returncode:
        raise SystemExit("The website was not put online again. Press Redeploy on vercel.com.")
    print(f"Done. Open https://{SITE} and press Open the dashboard.")


if __name__ == "__main__":
    main()
