"""The family: its members, missions, points, rewards and the house. Stored in .storage."""

from __future__ import annotations

from collections.abc import Callable
import copy
from datetime import date, datetime, timedelta
import secrets
from typing import TYPE_CHECKING, Any
import uuid

from homeassistant.auth.models import User
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.helpers.event import async_call_later, async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import funplay, planfiles
from .collab import PlanHub
from .const import (
    BOARD_SLOTS,
    DEFAULT_KID_FEATURES,
    DEFAULT_MODULES,
    DOMAIN,
    EVERYONE,
    KEEP_COMPLETIONS_DAYS,
    MAX_LEDGER,
    ROLE_CHILD,
    ROLE_PARENT,
    SAVE_DELAY,
    SECTIONS,
    SIGNAL_UPDATED,
    STORAGE_KEY,
    STORAGE_VERSION,
)
from .validation import PLAN_HORIZON_HOURS, validate_learned, validate_looks, validate_plans, validate_section

if TYPE_CHECKING:
    from .looks import Looks
    from .messages import Notifier
    from .osky import Osky
    from .party import Party
    from .planner import Planner
    from .roomba import RobotQueue, RoombaRooms

type HverdagsroConfigEntry = ConfigEntry[Family]


def default_data() -> dict[str, Any]:
    """An empty family: the panel's guide fills it in."""
    return {
        "setup_done": False,
        "family": [],
        "modules": dict(DEFAULT_MODULES),
        "settings": validate_section("settings", {}),
        "missions": [],
        "rewards": [],
        "house": {"name": "", "rooms": [], "walls": [], "areas": [], "items": []},
        "appliances": [],
        "completions": {},
        "points": {},
        "ledger": [],
        "requests": [],
        "quick": [],
        "routines": {"helpers": [], "pickups": {}, "boards": {}, "cards": []},
        "pins": {},
        "board_done": {},
        "game": {},
        "gamecfg": {"mult": 100, "prices": {}, "locked": []},
        "fun": {},
        # Kør billigst: planned starts of appliances, {appliance id: {start, end, program, label, mode, by, created}}.
        "plans": {},
        # Learned programme lengths: {appliance id: {programme: {min, n}}} (planner.py).
        "appl_learn": {},
        # How the scenes look: {scene: {"L": {lamp: {on, bri, ct | rgb}}, "at": activation}} (looks.py).
        "looks": {},
        # Husbillede (0.34.0): the household's own picture of the house for the room picker; {} = none.
        "husbillede": {},
        # Husfront (0.35.0): the house seen from the front for the home page; {} = none (the sky as before).
        "husfront": {},
        # 3D-hus (0.38.0): which room binaries to draw and how ({} = none); the files are private (model3d.py).
        "model3d": {},
        # The house and 3D house before the last import, so it can be undone: {house, model3d} or {}.
        "model3d_undo": {},
        # Planlæggeren (0.68.0): {"plans": [...], "products": {word: product}} (validation._planner).
        "planner": {"plans": [], "products": {}},
        # Selskab (0.86.0): the party running now (party.py DEFAULT); {} = none.
        "party": {},
        # Beskedcentralen (0.93.0): open, waiting and held messages, the log and what was learned (messages.py).
        "msgs": {},
    }


HOMEWORK_PREFIX = "lektie:"

# Mit værelse: coins for what a child gets done, spent on new things for the room. The experience (xp) is all the
# coins ever earned, and gives the room's level.
COINS_CARD = 3
COINS_ROUTINE = 10
COINS_MISSION = 10
COINS_HOMEWORK = 8
COINS_DAILY = 5
MAX_UNLOCK = 40
MAX_OWNED = 600


class Family:
    """Runtime data of the Hverdagsro config entry."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, STORAGE_KEY.format(entry_id=entry.entry_id), private=True
        )
        self.data: dict[str, Any] = default_data()
        self._unsubs: list[CALLBACK_TYPE] = []
        self._pin_tries: dict[str, list[datetime]] = {}
        self.osky: Osky
        self.notifier: Notifier
        self.planner: Planner
        self.party: Party
        self.looks: Looks
        self.roomba: RoombaRooms
        self.robot_queue: RobotQueue
        self.listeners: list[Callable[[str, dict[str, Any]], None]] = []
        self.hub = PlanHub(hass, self)
        self._img_timer: CALLBACK_TYPE | None = None

    # ------------------------------------------------------------------ lifecycle

    async def async_initialize(self) -> None:
        stored = await self._store.async_load()
        if stored:
            data = default_data()
            data.update({key: value for key, value in stored.items() if key in data})
            data["modules"] = {**DEFAULT_MODULES, **data.get("modules", {})}
            data["plans"] = validate_plans(data.get("plans"))
            data["appl_learn"] = validate_learned(data.get("appl_learn"))
            data["looks"] = validate_looks(data.get("looks"))
            self.data = data
        self._unsubs.append(async_track_time_change(self.hass, self._async_new_day, hour=0, minute=0, second=5))

    async def async_shutdown(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        self.hub.async_stop()
        if self._img_timer is not None:
            self._img_timer()
            self._img_timer = None
        await self._store.async_save(self.data)

    async def async_remove(self) -> None:
        await self._store.async_remove()

    @callback
    def _async_new_day(self, _now: datetime) -> None:
        """A new day: yesterday's missions are history; prune old days."""
        oldest = (dt_util.now().date() - timedelta(days=KEEP_COMPLETIONS_DAYS)).isoformat()
        self.data["completions"] = {day: done for day, done in self.data["completions"].items() if day >= oldest}
        today = dt_util.now().date().isoformat()
        self.data["board_done"] = {day: done for day, done in self.data["board_done"].items() if day >= today}
        self.data["pins"] = {
            key: pin for key, pin in self.data["pins"].items() if not pin.get("until") or pin["until"] >= today
        }
        # An Opgave done a week ago is history.
        week = (dt_util.now().date() - timedelta(days=7)).isoformat()
        self.data["missions"] = [
            m for m in self.data["missions"] if not (m.get("once") and m.get("done_on") and m["done_on"] < week)
        ]
        self._changed()

    @property
    def signal(self) -> str:
        return SIGNAL_UPDATED.format(entry_id=self.entry.entry_id)

    @callback
    def _emit(self, kind: str, data: dict[str, Any]) -> None:
        """Something happened that a family member may want a message about."""
        for listener in list(self.listeners):
            listener(kind, data)

    @callback
    def async_changed(self) -> None:
        """Something outside the stored data changed (the wish lists): tell the panel."""
        async_dispatcher_send(self.hass, self.signal)

    @callback
    def _changed(self) -> None:
        self._store.async_delay_save(lambda: self.data, SAVE_DELAY)
        async_dispatcher_send(self.hass, self.signal)

    @callback
    def save_quietly(self) -> None:
        """Save without redrawing every panel: the plans are sent to the open panels by the hub (collab.py)."""
        self._store.async_delay_save(lambda: self.data, SAVE_DELAY)

    @callback
    def planner_images_changed(self) -> None:
        """A plan's pictures may have changed: the unused ones are removed a little later."""
        if self._img_timer is not None:
            return

        @callback
        def run(_now: Any) -> None:
            self._img_timer = None
            keep = planfiles.used_images(self.data["planner"]["plans"], self.data["settings"].get("party"))
            self.hass.async_add_executor_job(planfiles.cleanup, self.hass, keep)

        self._img_timer = async_call_later(self.hass, 60, run)

    @staticmethod
    def validate_products(products: dict[str, Any]) -> dict[str, Any]:
        clean: dict[str, Any] = validate_section("planner", {"plans": [], "products": products})["products"]
        return clean

    # ------------------------------------------------------------------ members

    @property
    def members(self) -> list[dict[str, Any]]:
        family: list[dict[str, Any]] = self.data["family"]
        return family

    @property
    def children(self) -> list[dict[str, Any]]:
        return [member for member in self.members if member["role"] == ROLE_CHILD]

    def member(self, key: str) -> dict[str, Any] | None:
        """A member by id, name or person entity (case-insensitive)."""
        wanted = str(key).strip().lower()
        for member in self.members:
            if wanted in (member["id"], member["name"].lower(), str(member.get("person") or "").lower()):
                return member
        return None

    def require_member(self, key: str) -> dict[str, Any]:
        member = self.member(key)
        if member is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="member_not_found", translation_placeholders={"member": key}
            )
        return member

    def member_for_user(self, user: User | None) -> dict[str, Any] | None:
        """The member whose person entity belongs to the Home Assistant user."""
        if user is None:
            return None
        for member in self.members:
            person = member.get("person")
            if not person:
                continue
            state = self.hass.states.get(person)
            if state is not None and state.attributes.get("user_id") == user.id:
                return member
        return None

    def can_manage(self, user: User | None) -> bool:
        """Parents and Home Assistant administrators may change everything."""
        if user is None:
            return False
        member = self.member_for_user(user)
        if member is not None:
            return bool(member["role"] == ROLE_PARENT)
        return bool(user.is_admin)

    def check_member_access(self, user: User | None, member_id: str) -> None:
        """Raise unless the user may act for the member (themselves, or a parent for anyone)."""
        self._check_member_access(user, member_id)

    def _check_member_access(self, user: User | None, member_id: str) -> None:
        """A child may only act for itself.

        A user without a member (a shared family tablet) may act for the children, but not for the parents.
        """
        if user is None or self.can_manage(user):
            return
        me = self.member_for_user(user)
        target = self.member(member_id)
        if target is not None:
            if me is None and target["role"] == ROLE_CHILD:
                return
            if me is not None and me["id"] == target["id"]:
                return
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")

    # ------------------------------------------------------------------ sections

    async def async_save_section(self, section: str, value: Any) -> Any:
        if section not in SECTIONS:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="unknown_section")
        if section == "family" and isinstance(value, list):
            # The panel never sees the PINs: a member sent without one keeps the one it has.
            old = {member["id"]: member.get("pin") for member in self.members}
            value = [
                {**item, "pin": old.get(item.get("id"))} if isinstance(item, dict) and "pin" not in item else item
                for item in value
            ]
            # has_pin is what the panel gets instead of the PIN; it is not stored.
            value = [
                {k: v for k, v in item.items() if k != "has_pin"} if isinstance(item, dict) else item for item in value
            ]
        clean = validate_section(section, value)
        if section == "modules":
            clean = {**self.data["modules"], **clean}
        before = self.data.get(section)
        self.data[section] = clean
        if section == "pins":
            for key, pin in clean.items():
                if (before or {}).get(key) != pin:
                    self._emit("pin", {"member": key, "text": pin["text"]})
        if section == "family":
            known = {member["id"] for member in clean}
            self.data["points"] = {key: points for key, points in self.data["points"].items() if key in known}
        self._changed()
        return clean

    async def async_commit_model3d(self, house: Any, model: Any) -> dict[str, Any]:
        """A new 3D house (import or new file): the house and the 3D house together; the one before can be undone."""
        clean_house = validate_section("house", house)
        clean_model = validate_section("model3d", model)
        # the library's own models stay, whatever the import sends (0.42)
        if self.data["model3d"].get("mine") and "mine" not in clean_model:
            clean_model["mine"] = self.data["model3d"]["mine"]
        self.data["model3d_undo"] = {"house": self.data["house"], "model3d": self.data["model3d"]}
        self.data["house"] = clean_house
        self.data["model3d"] = clean_model
        self._changed()
        return {"house": clean_house, "model3d": clean_model}

    async def async_undo_model3d(self) -> bool:
        undo = self.data.get("model3d_undo") or {}
        if not undo:
            return False
        self.data["house"] = undo.get("house") or self.data["house"]
        mine = (self.data.get("model3d") or {}).get("mine")
        self.data["model3d"] = dict(undo.get("model3d") or {})
        if mine:
            # the library's own models are not part of an import (0.42)
            self.data["model3d"]["mine"] = mine
        self.data["model3d_undo"] = {}
        self._changed()
        return True

    def model3d_revs(self) -> set[str]:
        """Every room binary a stored version refers to (now, and the one that can be undone)."""
        revs = set()
        for model in (self.data.get("model3d") or {}, (self.data.get("model3d_undo") or {}).get("model3d") or {}):
            revs |= {room.get("rev", "") for room in (model.get("rooms") or {}).values()}
        return revs

    @callback
    def async_finish_setup(self) -> None:
        self.data["setup_done"] = True
        self._changed()

    async def async_set_theme(self, user: User | None, member_id: str, skin: str, mode: str) -> None:
        self._check_member_access(user, member_id)
        member = self.require_member(member_id)
        family = copy.deepcopy(self.members)
        for item in family:
            if item["id"] == member["id"]:
                item["skin"], item["mode"] = skin, mode
        await self.async_save_section("family", family)

    def feature(self, member: dict[str, Any], feature: str) -> bool:
        """A child's module (Moduler pr. barn): on for the child and for the family."""
        family_key = {"room": "rooms"}.get(feature, feature)
        if not self.data["modules"].get(family_key, True):
            return False
        if feature == "shop" and not self.feature(member, "points"):
            return False
        if feature == "skema" and member.get("institution") != "skole":
            return False
        return bool({**DEFAULT_KID_FEATURES, **member.get("features", {})}.get(feature, True))

    async def async_set_prefs(self, user: User | None, member_id: str, prefs: dict[str, Any]) -> None:
        """A member's own settings: the + menu, messages, picture, theme and own room. Children may not change messages."""
        self._check_member_access(user, member_id)
        member = self.require_member(member_id)
        if {"msg_off", "msg_rules", "quiet"} & set(prefs) and user is not None and not self.can_manage(user):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
        allowed = {
            "quick_order",
            "quick_hide",
            "msg_off",
            "msg_rules",
            "quiet",
            "photo",
            "skin",
            "mode",
            "look",
            "top",
            "goal",
            "playroom",
            "room_prefs",
            "nav",
        }
        family = copy.deepcopy(self.members)
        for item in family:
            if item["id"] == member["id"]:
                item.update({key: value for key, value in prefs.items() if key in allowed})
        await self.async_save_section("family", family)

    def check_pin(self, member_id: str, pin: str) -> bool:
        """A child's PIN on a shared tablet. Members without a PIN need none."""
        member = self.require_member(member_id)
        expected = member.get("pin")
        if not expected:
            return True
        now = dt_util.utcnow()
        tries = [t for t in self._pin_tries.get(member["id"], []) if now - t < timedelta(minutes=5)]
        if len(tries) >= 5:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="too_many_tries")
        if str(pin) == expected:
            self._pin_tries.pop(member["id"], None)
            return True
        self._pin_tries[member["id"]] = [*tries, now]
        return False

    async def async_set_board(
        self, member_id: str, slot: str, index: int, done: bool, user: User | None = None
    ) -> list[str]:
        """Tick a card on the child's routine board. A whole part of the day done gives 5 points."""
        self._check_member_access(user, member_id)
        member = self.require_member(member_id)
        if slot not in BOARD_SLOTS:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="unknown_section")
        today = dt_util.now().date().isoformat()
        day = self.data["board_done"].setdefault(today, {})
        mine: list[str] = day.setdefault(member["id"], [])
        key = f"{slot}:{int(index)}"
        if done and key not in mine:
            mine.append(key)
            self._add_coins(member["id"], COINS_CARD)
            funplay.brick(self, member["id"], 1)
        elif not done and key in mine:
            mine.remove(key)
            self._add_coins(member["id"], -COINS_CARD)
            funplay.brick(self, member["id"], -1)
        cards = self.data["routines"].get("boards", {}).get(member["id"], {}).get(slot, [])
        bonus = f"{slot}:bonus"
        if cards and bonus not in mine and all(f"{slot}:{i}" in mine for i in range(len(cards))):
            mine.append(bonus)
            self._add_coins(member["id"], COINS_ROUTINE)
            if self.feature(member, "points"):
                self._add_points(member["id"], 5, "Rutinetavle", None)
        self._changed()
        return mine

    # ------------------------------------------------------------------ missions

    def missions_for(self, member_id: str, day: date | None = None) -> list[dict[str, Any]]:
        """The member's missions on a day, in the order they were made. A child with two homes only gets the
        missions for the home they are in that day. A Pligt in turns is the member's on their turn; an Opgave (once)
        shows from the day it was made until the day it is done."""
        day = day or dt_util.now().date()
        member = self.member(member_id)
        # Missions for everyone are the children's.
        kid = member is not None and member["role"] == ROLE_CHILD
        here = at_home(member, day) if member is not None else True
        return [
            mission
            for mission in self.data["missions"]
            if whose_turn(mission, day) in ((member_id, EVERYONE) if kid else (member_id,))
            and mission_on_day(mission, day)
            and (mission.get("where", "here") == "always" or (mission.get("where", "here") == "away") != here)
        ]

    def is_done(self, mission_id: str, member_id: str, day: date | None = None) -> bool:
        day = day or dt_util.now().date()
        return f"{mission_id}:{member_id}" in self.data["completions"].get(day.isoformat(), {})

    def mission(self, key: str) -> dict[str, Any]:
        wanted = str(key).strip().lower()
        for mission in self.data["missions"]:
            if wanted in (mission["id"], mission["title"].lower()):
                result: dict[str, Any] = mission
                return result
        raise ServiceValidationError(
            translation_domain=DOMAIN, translation_key="mission_not_found", translation_placeholders={"mission": key}
        )

    async def async_set_mission_done(
        self, mission_id: str, member_id: str, done: bool, user: User | None = None, day: date | None = None
    ) -> bool:
        """Mark a mission done or not; gives or takes back its points."""
        self._check_member_access(user, member_id)
        # Homework from the school (Aula) shows as a mission without points: "lektie:<id>".
        virtual = mission_id.startswith(HOMEWORK_PREFIX) and 0 < len(mission_id) <= 120
        mission: dict[str, Any] = {"id": mission_id, "title": "", "points": 0} if virtual else self.mission(mission_id)
        member = self.require_member(member_id)
        day = day or dt_util.now().date()
        key = f"{mission['id']}:{member['id']}"
        today = self.data["completions"].setdefault(day.isoformat(), {})
        if done == (key in today):
            return done
        by = self.member_for_user(user)
        coins = COINS_HOMEWORK if virtual else COINS_MISSION
        if not virtual and mission.get("once"):
            mission["done_on"] = day.isoformat() if done else None
        if done:
            today[key] = {"at": dt_util.now().isoformat(), "by": by["id"] if by else None}
            self._add_coins(member["id"], coins)
            funplay.brick(self, member["id"], 1)
            if not virtual:
                self._emit("mission", {"member": member["id"], "mission": mission})
        else:
            today.pop(key, None)
            self._add_coins(member["id"], -coins)
            funplay.brick(self, member["id"], -1)
        if self.data["modules"].get("points", True) and mission["points"]:
            delta = mission["points"] if done else -mission["points"]
            self._add_points(member["id"], delta, mission["title"], by["id"] if by else None)
        self._changed()
        return done

    # ------------------------------------------------------------------ points and shop

    def points(self, member_id: str) -> int:
        return int(self.data["points"].get(member_id, 0))

    def _add_points(self, member_id: str, delta: int, reason: str, by: str | None) -> None:
        before = self.points(member_id)
        goal = self.goal(member_id)
        self.data["points"][member_id] = max(0, before + int(delta))
        self._emit(
            "points", {"member": member_id, "delta": int(delta), "reason": reason, "points": self.points(member_id)}
        )
        if goal is not None and before < goal["cost"] <= self.points(member_id):
            self._emit("goal", {"member": member_id, "reward": goal})
        self.data["ledger"].append(
            {"at": dt_util.now().isoformat(), "member": member_id, "delta": int(delta), "reason": reason[:80], "by": by}
        )
        del self.data["ledger"][:-MAX_LEDGER]

    async def async_add_points(self, member_id: str, delta: int, reason: str, user: User | None = None) -> int:
        if user is not None and not self.can_manage(user):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
        member = self.require_member(member_id)
        by = self.member_for_user(user)
        self._add_points(member["id"], delta, reason or "", by["id"] if by else None)
        self._changed()
        return self.points(member["id"])

    def reward(self, reward_id: str) -> dict[str, Any]:
        for reward in self.data["rewards"]:
            if reward["id"] == reward_id:
                result: dict[str, Any] = reward
                return result
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="reward_not_found")

    async def async_request_reward(self, member_id: str, reward_id: str, user: User | None = None) -> dict[str, Any]:
        """A child wants a reward; a parent approves it before the points are taken."""
        self._check_member_access(user, member_id)
        member = self.require_member(member_id)
        reward = self.reward(reward_id)
        if reward["member"] not in (EVERYONE, member["id"]):
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="reward_not_found")
        if self.points(member["id"]) < reward["cost"]:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_enough_points")
        if any(
            r["member"] == member["id"] and r["reward"] == reward_id and r["status"] == "pending" for r in self.requests
        ):
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="already_requested")
        request = {
            "id": uuid.uuid4().hex[:10],
            "member": member["id"],
            "reward": reward_id,
            "at": dt_util.now().isoformat(),
            "status": "pending",
        }
        self.data["requests"].append(request)
        del self.data["requests"][:-100]
        if self.can_manage(user):
            await self.async_decide(request["id"], True, user)
        else:
            self._emit("shop", {"member": member["id"], "reward": reward})
            self._changed()
        return request

    @property
    def requests(self) -> list[dict[str, Any]]:
        requests: list[dict[str, Any]] = self.data["requests"]
        return requests

    async def async_decide(self, request_id: str, approve: bool, user: User | None = None) -> None:
        if user is not None and not self.can_manage(user):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
        request = next((r for r in self.requests if r["id"] == request_id and r["status"] == "pending"), None)
        if request is None:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="request_not_found")
        reward = next((r for r in self.data["rewards"] if r["id"] == request["reward"]), None)
        if approve and reward is not None:
            if self.points(request["member"]) < reward["cost"]:
                raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_enough_points")
            by = self.member_for_user(user)
            self._add_points(request["member"], -reward["cost"], reward["title"], by["id"] if by else None)
        request["status"] = "approved" if approve and reward is not None else "declined"
        self._changed()

    def goal(self, member_id: str) -> dict[str, Any] | None:
        """The child's chosen goal (Gør til mål), else the cheapest reward the child cannot afford yet."""
        member = self.member(member_id)
        chosen = member.get("goal") if member else None
        for reward in self.data["rewards"]:
            if chosen and reward["id"] == chosen and reward["member"] in (EVERYONE, member_id):
                result: dict[str, Any] = reward
                return result
        points = self.points(member_id)
        options = [r for r in self.data["rewards"] if r["member"] in (EVERYONE, member_id) and r["cost"] > points]
        return min(options, key=lambda r: r["cost"], default=None)

    # ------------------------------------------------------------------ Mit værelse: coins and things

    def game(self, member_id: str) -> dict[str, Any]:
        """A member's coins, experience and the things they have unlocked for their room."""
        state: dict[str, Any] = self.data["game"].setdefault(member_id, {"coins": 0, "xp": 0, "owned": []})
        state.setdefault("coins", 0)
        state.setdefault("xp", 0)
        state.setdefault("owned", [])
        return state

    def add_coins(self, member_id: str, delta: int) -> None:
        """Coins from Familieleg (funplay)."""
        self._add_coins(member_id, delta)

    @callback
    def changed(self) -> None:
        """Save and tell the panel (for funplay)."""
        self._changed()

    def _add_coins(self, member_id: str, delta: int) -> None:
        """Earned (or taken back, when something is ticked off again): the experience follows, never below zero."""
        state = self.game(member_id)
        state["coins"] = max(0, int(state["coins"]) + int(delta))
        state["xp"] = max(0, int(state["xp"]) + int(delta))

    def gamecfg(self) -> dict[str, Any]:
        """What the parents have set for the room game: a price in per cent, prices of single things, and what is locked."""
        cfg: dict[str, Any] = self.data.setdefault("gamecfg", {})
        cfg.setdefault("mult", 100)
        cfg.setdefault("prices", {})
        cfg.setdefault("locked", [])
        return cfg

    async def async_game_admin(
        self,
        action: str,
        member_id: str,
        items: list[str],
        amount: int,
        cfg: dict[str, Any] | None,
        user: User | None,
    ) -> dict[str, Any]:
        """A grown-up looks after the room game: unlock or lock things for a child, give or take coins and experience,
        set the prices and lock things (a child cannot buy what is locked, until a grown-up unlocks it)."""
        if not self.can_manage(user):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")
        if action == "config":
            clean = cfg or {}
            self.data["gamecfg"] = {
                "mult": int(clean.get("mult", 100)),
                "prices": dict(clean.get("prices", {})),
                "locked": list(dict.fromkeys(clean.get("locked", []))),
            }
            self._changed()
            return self.gamecfg()
        member = self.require_member(member_id)
        state = self.game(member["id"])
        if action == "grant":
            state["owned"] = [*state["owned"], *[i for i in dict.fromkeys(items) if i not in state["owned"]]][
                -MAX_OWNED:
            ]
        elif action == "revoke":
            state["owned"] = [i for i in state["owned"] if i not in items]
        elif action == "coins":
            state["coins"] = max(0, int(state["coins"]) + int(amount))
        elif action == "xp":
            state["xp"] = max(0, int(state["xp"]) + int(amount))
        self._changed()
        return state

    async def async_game(
        self, member_id: str, action: str, items: list[str], cost: int, user: User | None = None, pack: str = ""
    ) -> dict[str, Any]:
        """The room game: the coin of the day for looking in, or unlocking things (one, or a whole pack) for coins."""
        self._check_member_access(user, member_id)
        member = self.require_member(member_id)
        state = self.game(member["id"])
        if action == "daily":
            today = dt_util.now().date().isoformat()
            if state.get("daily") != today:
                state["daily"] = today
                self._add_coins(member["id"], COINS_DAILY)
                self._changed()
            return state
        new = [item for item in dict.fromkeys(items) if item not in state["owned"]]
        if not new:
            return state
        # what the parents have locked is for a grown-up to unlock
        locked = self.gamecfg()["locked"]
        if not self.can_manage(user) and (any(item in locked for item in new) or (pack and f"pack:{pack}" in locked)):
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="locked_item")
        if int(cost) > int(state["coins"]):
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="not_enough_coins")
        state["coins"] = int(state["coins"]) - int(cost)
        state["owned"] = [*state["owned"], *new][-MAX_OWNED:]
        self._changed()
        return state

    # ------------------------------------------------------------------ planned starts (Kør billigst)

    @property
    def plans(self) -> dict[str, dict[str, Any]]:
        plans: dict[str, dict[str, Any]] = self.data.setdefault("plans", {})
        return plans

    def check_planner(self, user: User | None) -> None:
        """Parents (and administrators) and a shared tablet without a member may plan a start; children may not."""
        if user is None or self.can_manage(user) or self.member_for_user(user) is None:
            return
        raise HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")

    def appliance(self, appliance_id: str) -> dict[str, Any]:
        for item in self.data["appliances"]:
            if item["id"] == appliance_id:
                result: dict[str, Any] = item
                return result
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="appliance_not_found")

    async def async_plan(
        self,
        user: User | None,
        appliance_id: str,
        start: datetime,
        end: datetime,
        program: str = "",
        label: str = "",
        mode: str = "hc",
    ) -> dict[str, Any]:
        """Remember a planned start; the planner (planner.py) switches the plug on or sends the message at start."""
        self.check_planner(user)
        appliance = self.appliance(appliance_id)
        now = dt_util.utcnow()
        horizon = now + timedelta(hours=PLAN_HORIZON_HOURS)
        if not start < end or start < now - timedelta(minutes=10) or end > horizon:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="invalid_plan")
        by = self.member_for_user(user)
        plan = {
            "start": dt_util.as_utc(start).isoformat(),
            "end": dt_util.as_utc(end).isoformat(),
            "program": str(program or "")[:120],
            "label": str(label or "")[:80],
            "mode": mode,
            "by": by["id"] if by else None,
            "created": now.isoformat(),
            "done": False,
            "seen": False,
        }
        self.plans[appliance["id"]] = plan
        self._changed()
        return plan

    async def async_plan_cancel(self, user: User | None, appliance_id: str) -> None:
        self.check_planner(user)
        if self.plans.pop(str(appliance_id), None) is not None:
            self._changed()

    @callback
    def plans_changed(self) -> None:
        """The planner changed or dropped plans: save and tell the panel."""
        self._changed()

    # ------------------------------------------------------------------ the panel

    def panel_state(self, user: User | None) -> dict[str, Any]:
        """Everything the panel needs, seen from the user."""
        me = self.member_for_user(user)
        today = dt_util.now().date().isoformat()
        family = [{**{k: v for k, v in m.items() if k != "pin"}, "has_pin": bool(m.get("pin"))} for m in self.members]
        return {
            **{key: self.data[key] for key in ("setup_done", "modules", "settings", "missions", "rewards")},
            "family": family,
            "quick": self.data["quick"],
            "routines": self.data["routines"],
            "pins": self.data["pins"],
            "board_done": self.data["board_done"].get(today, {}),
            "osky": self.osky.state() if hasattr(self, "osky") else {"accounts": {}, "lists": []},
            "house": self.data["house"],
            "appliances": self.data["appliances"],
            "plans": self.data["plans"],
            "appl_learn": self.data["appl_learn"],
            "looks": self.data["looks"],
            "husbillede": self.data["husbillede"],
            "husfront": self.data["husfront"],
            "model3d": self.data["model3d"],
            "model3d_undo": bool(self.data["model3d_undo"]),
            "planner": self.hub.visible(user),
            "party": self.party.state() if hasattr(self, "party") else {"active": False},
            "msgs": self.notifier.state(self.can_manage(user))
            if hasattr(self, "notifier")
            else {"house": [], "log": []},
            "points": self.data["points"],
            "game": self.data["game"],
            "gamecfg": self.gamecfg(),
            "fun": funplay.fun(self),
            "requests": [r for r in self.requests if r["status"] == "pending" or r["at"][:10] == today],
            "ledger": self.data["ledger"][-40:],
            "done_today": self.data["completions"].get(today, {}),
            "done_week": {day: done for day, done in self.data["completions"].items() if day >= _week_start()},
            "me": me["id"] if me else None,
            "can_manage": self.can_manage(user),
            "is_admin": bool(user and user.is_admin),
            "today": today,
        }

    async def async_add_plan(self, plan: dict[str, Any]) -> str:
        """Add a plan (the add_plan action); returns its id."""
        planner = dict(self.data["planner"])
        known = {p["id"] for p in planner["plans"]}
        plan = {**plan, "id": str(plan.get("id") or "")}
        if not plan["id"] or plan["id"] in known:
            plan["id"] = f"p{secrets.token_hex(5)}"
        clean = validate_section("planner", {"plans": [*planner["plans"], plan], "products": planner["products"]})
        self.data["planner"] = clean
        self._changed()
        self.hub.add_from_action(next(p for p in clean["plans"] if p["id"] == plan["id"]))
        return str(plan["id"])

    async def async_planner_check(
        self, user: User | None, plan_id: str, item_id: str, done: bool, client: str = ""
    ) -> None:
        """Tick an item of a plan (a to-do, a thing to buy or pack): everybody who may see the plan."""
        await self.hub.async_check(user, plan_id, item_id, done, client)

    def subscribe(self, listener: Callable[[], None]) -> CALLBACK_TYPE:
        return async_dispatcher_connect(self.hass, self.signal, listener)


TURN_EPOCH = date(2024, 1, 1)  # a Monday: the count of a Pligt's days in turns starts here


def whose_turn(mission: dict[str, Any], day: date) -> str:
    """Who a mission is for on a day: its member, or (for a Pligt in turns) the one whose turn it is. The turn moves
    one on at each of the Pligt's days (every day, or on its weekdays)."""
    turns = [m for m in mission.get("turns") or [] if isinstance(m, str)]
    if len(turns) < 2:
        return str(mission["member"])
    days = sorted(set(mission.get("days") or []))
    wd = day.weekday()
    if wd not in days:
        return str(mission["member"])
    weeks = (day - TURN_EPOCH).days // 7
    return turns[(weeks * len(days) + days.index(wd)) % len(turns)]


def mission_on_day(mission: dict[str, Any], day: date) -> bool:
    """Whether a mission is on a day: a Pligt on its weekdays, an Opgave from the day it was made until it is done."""
    if not mission.get("once"):
        return day.weekday() in (mission.get("days") or [])
    iso = day.isoformat()
    made, done_on = mission.get("made"), mission.get("done_on")
    if made and iso < made:
        return False
    return not (done_on and iso > done_on)


def at_home(member: dict[str, Any] | None, day: date) -> bool:
    """Whether a child is with this family on a day (sleeps here). Children with one home always are.

    The custody plan repeats a cycle of days from its start (1 = here, 0 = at the other home); single dates can be
    set the other way (holidays, swapped weekends)."""
    plan = (member or {}).get("custody") or {}
    if not plan.get("enabled") or not plan.get("start"):
        return True
    iso = day.isoformat()
    exceptions = plan.get("except") or {}
    if iso in exceptions:
        return bool(exceptions[iso])
    cycle = plan.get("cycle") or [1]
    try:
        start = date.fromisoformat(str(plan["start"]))
    except ValueError:
        return True
    return bool(cycle[(day - start).days % len(cycle)])


def _week_start() -> str:
    today = dt_util.now().date()
    return (today - timedelta(days=today.weekday())).isoformat()
