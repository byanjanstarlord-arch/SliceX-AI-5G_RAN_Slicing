"""Allocator registry and exports."""

from slicex.algorithms.base import AllocationContext, BaseAllocator, compute_effective_bounds
from slicex.algorithms.dynamic_allocator import DynamicAllocator
from slicex.algorithms.slicex_ai_allocator import SliceXAIAllocator
from slicex.algorithms.static_allocator import StaticAllocator
from slicex.models.entities import AllocatorName


def create_allocator(name: AllocatorName) -> BaseAllocator:
    if name == "static":
        return StaticAllocator()
    if name == "dynamic":
        return DynamicAllocator()
    if name == "slicex_ai":
        return SliceXAIAllocator()
    raise ValueError(f"Unknown allocator: {name}")


__all__ = [
    "AllocationContext",
    "BaseAllocator",
    "DynamicAllocator",
    "SliceXAIAllocator",
    "StaticAllocator",
    "compute_effective_bounds",
    "create_allocator",
]
