"""Keys, hashes, rate limits and the security log (SPEC 5.3)."""
import hashlib
import hmac
import ipaddress
import json
import logging
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

from cryptography.fernet import Fernet, InvalidToken

security_log = logging.getLogger("sentinel.security")


def new_api_key():
    return "sg_" + secrets.token_urlsafe(32)


def hash_key(key):
    # A plain hash is enough: keys are 256 random bits, so they cannot be guessed from it.
    return hashlib.sha256(key.encode("utf-8", "replace")).hexdigest()


def encrypt_key(key, secret):
    return Fernet(secret).encrypt(key.encode()).decode()


def decrypt_key(token, secret):
    try:
        return Fernet(secret).decrypt(token.encode()).decode()
    except InvalidToken:
        return None


def hash_ip(ip, secret):
    """Keyed, because a plain hash of an IPv4 address can be reversed by trying them all (BR-11)."""
    return hmac.new(secret.encode(), ip.encode(), hashlib.sha256).hexdigest()


def client_address(request, header):
    """Who is asking, for the limits and the log. Behind a proxy every socket shows the proxy, so the host's
    own header is used if one is named. Anything but exactly one plain address in it is ignored."""
    try:
        [value] = request.headers.getlist(header)
        address = ipaddress.ip_address(value.strip())
    except ValueError:
        return request.client.host if request.client else "unknown"
    if address.version == 4:
        return str(address)
    # One caller owns a whole /64 of IPv6 and could use a new address for every try, so it counts as one.
    return str(address.ipv4_mapped or ipaddress.IPv6Address(address.packed[:8] + bytes(8)))


class SlidingWindow:
    """Counts events per key over the last 60 seconds.

    shortcut: single worker only, move to a shared store when scaling.
    """

    def __init__(self, limit, seconds=60, clock=time.monotonic):
        self.limit, self.seconds, self.clock = limit, seconds, clock
        self.events = defaultdict(deque)
        self.next_sweep = 0.0

    def _recent(self, key):
        now = self.clock()
        if now >= self.next_sweep:  # forget idle keys so random callers cannot fill the memory
            self.next_sweep = now + self.seconds
            for k in [k for k, q in self.events.items() if not q or q[-1] <= now - self.seconds]:
                del self.events[k]
        queue = self.events.get(key)
        while queue and queue[0] <= now - self.seconds:
            queue.popleft()
        return queue, now

    def wait(self, key):
        """Seconds until there is room again, or 0 if there is room now."""
        queue, now = self._recent(key)
        if not queue or len(queue) < self.limit:
            return 0
        return max(1, int(queue[-self.limit] + self.seconds - now) + 1)

    def add(self, key):
        self._recent(key)
        self.events[key].append(self.clock())


def log_event(reason, status, endpoint, ip_hash):
    """One JSON line. Never message text, links or keys."""
    security_log.warning(json.dumps({"time": datetime.now(timezone.utc).isoformat(timespec="seconds"), "status": status,
                                     "reason": reason, "endpoint": endpoint, "ip": ip_hash}))
