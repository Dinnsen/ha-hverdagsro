"""Snow on the ground (0.54): whether snow lies outside, worked out from the weather over time.

The weather says whether it snows now, not whether snow lies. So the snow is counted: every minute it snows at or
below freezing adds a minute of snow (sleet half), and every minute above freezing melts some of it (faster the
warmer it is, twice as fast in rain). Snow lies once an hour of snowfall has been counted, and until it has all
melted. Plain functions, so they can be tested without Home Assistant.
"""

from __future__ import annotations

SNOWING = {"snowy": 1.0, "snowy-rainy": 0.5}
RAINING = {"rainy", "pouring", "lightning-rainy", "snowy-rainy"}
COLD = 1.5  # °C: snow that falls settles at or below this
THAW = 1.0  # °C: above this it melts
MELT = 0.25  # minutes of snow melted per minute and degree above THAW
MAX = 2880.0  # at most two days of snowfall are counted
LIES = 60.0  # an hour of snowfall: snow lies


def step(snow: float, condition: str | None, temp: float | None, minutes: float) -> float:
    """The snow counted (minutes of snowfall) after `minutes` of this weather."""
    minutes = max(0.0, min(float(minutes), 24 * 60.0))
    if temp is None:
        # no temperature: snow falling settles, nothing melts
        temp = 0.0 if condition in SNOWING else THAW
    if condition in SNOWING and temp <= COLD:
        snow += minutes * SNOWING[condition]
    elif temp > THAW:
        snow -= minutes * (temp - THAW) * MELT * (2.0 if condition in RAINING else 1.0)
    return max(0.0, min(MAX, snow))


def lies(snow: float, was: bool) -> bool:
    """Snow lies from an hour of snowfall until all of it has melted."""
    return snow > 0 if was else snow >= LIES
