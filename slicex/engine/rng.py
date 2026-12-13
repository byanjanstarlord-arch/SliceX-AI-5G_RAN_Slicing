"""Deterministic seeded RNG stream manager preventing cross-allocator interference."""

from __future__ import annotations

import hashlib

import numpy as np


def stable_seed_hash(*parts: object) -> int:
    """Return a deterministic 32-bit unsigned integer hash across platforms and runs."""
    joined = "|".join(str(p) for p in parts).encode("utf-8")
    digest = hashlib.sha256(joined).digest()
    return int.from_bytes(digest[:4], byteorder="big", signed=False)


class SeededStreamManager:
    """Provides isolated numpy RandomState/Generator streams per subsystem."""

    def __init__(self, base_seed: int) -> None:
        self.base_seed = int(base_seed)
        self._streams: dict[str, np.random.Generator] = {}

    def stream(self, name: str) -> np.random.Generator:
        if name not in self._streams:
            derived = stable_seed_hash(self.base_seed, name)
            self._streams[name] = np.random.default_rng(derived)
        return self._streams[name]
