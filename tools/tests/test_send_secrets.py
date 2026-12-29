from tools.send_secrets import NAMES, problem

GOOD = {name: "x" for name in NAMES} | {"DATABASE_URL_API": "postgresql://u:p@aws-0.pooler.supabase.com:5432/postgres"}


def test_only_complete_values_that_vercel_can_reach_are_sent():
    assert problem(GOOD) is None
    assert "IP_HASH_SECRET" in problem(GOOD | {"IP_HASH_SECRET": ""})
    direct = problem(GOOD | {"DATABASE_URL_API": "postgresql://u:hidden@db.example.supabase.co:5432/postgres"})
    assert "pooler" in direct and "hidden" not in direct
