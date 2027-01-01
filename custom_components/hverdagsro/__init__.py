"""Hverdagsro: the family's everyday life in Home Assistant."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv, device_registry as dr
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from . import maptiles, msgicon, planfiles
from .const import DOMAIN, PLATFORMS, STORAGE_KEY, STORAGE_VERSION
from .family import Family, HverdagsroConfigEntry
from .looks import Looks
from .messages import Notifier
from .model3d import async_register_views, remove_all
from .osky import Osky
from .panel import async_register_panel, async_unregister_panel
from .party import Party
from .planner import Planner
from .roomba import STORE_KEY as ROOMBA_STORE, RobotQueue, RoombaRooms
from .services import async_setup_services
from .websocket import async_register_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the actions and the panel's websocket commands."""
    async_setup_services(hass)
    async_register_websocket(hass)
    async_register_views(hass)
    planfiles.async_register_views(hass)
    maptiles.async_register_views(hass)
    msgicon.async_register_views(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: HverdagsroConfigEntry) -> bool:
    family = Family(hass, entry)
    await family.async_initialize()
    family.osky = Osky(hass, entry.entry_id, family.async_changed)
    await family.osky.async_initialize()
    family.notifier = Notifier(hass, family)
    family.notifier.async_start()
    family.planner = Planner(hass, family, family.notifier)
    family.planner.async_start()
    family.notifier.retrack()
    family.party = Party(hass, family)
    family.party.async_start()
    family.looks = Looks(hass, family)
    family.looks.async_start()
    family.roomba = RoombaRooms(hass, entry.entry_id)
    await family.roomba.async_load()
    family.robot_queue = RobotQueue(hass, entry.entry_id)
    await family.robot_queue.async_load()
    entry.runtime_data = family
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    await async_register_panel(hass, entry)
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """New options (panel title, icon, access) re-register the panel."""
    await async_register_panel(hass, entry)


async def async_unload_entry(hass: HomeAssistant, entry: HverdagsroConfigEntry) -> bool:
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        family = entry.runtime_data
        family.notifier.async_stop()
        family.planner.async_stop()
        family.party.async_stop()
        family.looks.async_stop()
        family.osky.async_stop()
        family.roomba.async_unload()
        family.robot_queue.async_unload()
        await family.async_shutdown()
        if not [other for other in hass.config_entries.async_loaded_entries(DOMAIN) if other is not entry]:
            async_unregister_panel(hass)
    return unload_ok


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Remove the family's stored data with the integration."""
    await Store[dict[str, object]](hass, STORAGE_VERSION, STORAGE_KEY.format(entry_id=entry.entry_id)).async_remove()
    await Store[dict[str, object]](hass, 1, f"{DOMAIN}.osky.{entry.entry_id}").async_remove()
    await Store[dict[str, object]](hass, 1, f"{ROOMBA_STORE}.{entry.entry_id}").async_remove()
    await Store[dict[str, object]](hass, 1, f"{ROOMBA_STORE}.queue.{entry.entry_id}").async_remove()
    # the 3D house's private files (the original and its rooms), when no other Hverdagsro is left
    if not [other for other in hass.config_entries.async_entries(DOMAIN) if other.entry_id != entry.entry_id]:
        await hass.async_add_executor_job(remove_all, hass)
        await hass.async_add_executor_job(planfiles.remove_all, hass)
        await hass.async_add_executor_job(maptiles.remove_all, hass)


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: HverdagsroConfigEntry, device: dr.DeviceEntry
) -> bool:
    """A child's device can be removed once the child is no longer in the family."""
    known = {f"{entry.entry_id}_{member['id']}" for member in entry.runtime_data.children}
    return not any(identifier[1] in known for identifier in device.identifiers if identifier[0] == DOMAIN)
