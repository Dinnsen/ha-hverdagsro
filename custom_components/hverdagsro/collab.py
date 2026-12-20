"""Planlæggeren together (0.69.0): several people edit a plan at once and see each other edit it live.

A plan is the family's (no owner: everybody sees it, grown-ups edit it, everybody ticks), or a member's own: only the
owner and the members it is shared with see and edit it. The panel never gets plans its user may not see.

Edits come as small ops (a line's text, a new line, a moved block …) from the panel, which also applies them at once
itself. The hub applies them to the stored plan, checks it, saves it and sends the plan as it is now to every open
panel that may see it (its own included, which then has the stored version). Who is in which plan, and in which line,
is sent the same way, so the panel can show them.

A shared plan's people get a message when it is shared with them, and when somebody else changes it: the changes are
collected for a little while, so a burst of typing is one message ("Katrine tilføjede fløde og rødkål …"). Members who
have the plan open get none. Logging never names plans, lines or people.
"""

from __future__ import annotations

from collections.abc import Callable
import copy
from dataclasses import dataclass, field
import functools
import logging
import secrets
from typing import TYPE_CHECKING, Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.event import async_call_later
from homeassistant.util import dt as dt_util

from .const import DOMAIN, MAX_PLAN_OPS, MAX_PLANNER_BYTES, PLAN_NOTIFY_WAIT
from .validation import validate_plan

if TYPE_CHECKING:
    from homeassistant.auth.models import User

    from .family import Family

_LOGGER = logging.getLogger(__name__)

BLOCK_NAMES = {
    "todo": "Opgaver",
    "shop": "Indkøb",
    "bring": "Hvem tager hvad",
    "time": "Tidsplan",
    "pack": "Pakkeliste",
    "budget": "Budget",
    "drive": "Kørsel",
    "num": "listen",
    "list": "tjeklisten",
    "bullet": "listen",
    "counts": "Antal",
}
NOTIFY_MAX_WAIT = 600  # a message is sent at the latest this long after the first change


def _not_allowed() -> HomeAssistantError:
    return HomeAssistantError(translation_domain=DOMAIN, translation_key="not_allowed")


def _unknown_item() -> ServiceValidationError:
    return ServiceValidationError(translation_domain=DOMAIN, translation_key="unknown_item")


# ---------------------------------------------------------------------------------------------------- the ops
def _place(items: list[dict[str, Any]], obj: dict[str, Any], after: Any) -> None:
    """Put obj in the list: after the one with that id, first when after is "", last when it is None or unknown."""
    if after == "":
        items.insert(0, obj)
        return
    if after:
        for i, other in enumerate(items):
            if other.get("id") == after:
                items.insert(i + 1, obj)
                return
    items.append(obj)


def _merge_line(old: dict[str, Any], new: dict[str, Any]) -> dict[str, Any]:
    """A line or block with new fields. New words without their formatting (0.73.0) drop the old formatting: its
    ranges would not fit the new words."""
    out = {**old, **new}
    if ("text" in new and "fmt" not in new) or not out.get("fmt"):
        out.pop("fmt", None)
    if not out.get("lv"):
        out.pop("lv", None)
    return out


def _find(items: list[dict[str, Any]], key: Any) -> int:
    for i, obj in enumerate(items):
        if obj.get("id") == key:
            return i
    return -1


def apply_ops(plan: dict[str, Any], ops: list[dict[str, Any]], *, can_share: bool) -> dict[str, Any]:
    """The plan after the ops (a new dict; the plan given is not changed). Raises ValueError for an op that can't be.

    plan: set title, colour, kind, archived (and owner and shared, if can_share) · day / day_del · block / block_del /
    block_move · item / item_del / item_move. An upsert merges the fields given into the one with the id, or adds it.
    """
    new = copy.deepcopy(plan)
    new.setdefault("days", [])
    new.setdefault("blocks", [])
    for op in ops:
        kind = op.get("op")
        if kind == "plan":
            fields = dict(op.get("set") or {})
            for key in ("title", "color", "kind", "archived"):
                if key in fields:
                    new[key] = fields[key]
            if "owner" in fields or "shared" in fields:
                if not can_share:
                    raise PermissionError("share")
                if "owner" in fields:
                    new["owner"] = fields["owner"] or None
                if "shared" in fields:
                    new["shared"] = [str(m) for m in fields["shared"] or []]
        elif kind == "day":
            day = dict(op.get("day") or {})
            i = _find(new["days"], day.get("id"))
            if i >= 0:
                new["days"][i] = {**new["days"][i], **day}
            else:
                new["days"].append(day)
        elif kind == "day_del":
            new["days"] = [d for d in new["days"] if d.get("id") != op.get("id")]
            new["blocks"] = [b for b in new["blocks"] if b.get("day") != op.get("id")]
        elif kind == "block":
            block = dict(op.get("block") or {})
            i = _find(new["blocks"], block.get("id"))
            if i >= 0:
                block.pop("items", None)
                new["blocks"][i] = _merge_line(new["blocks"][i], block)
            else:
                block.setdefault("items", [])
                _place(new["blocks"], block, op.get("after"))
        elif kind == "block_del":
            new["blocks"] = [b for b in new["blocks"] if b.get("id") != op.get("id")]
        elif kind == "block_move":
            i = _find(new["blocks"], op.get("id"))
            if i < 0:
                continue
            block = new["blocks"].pop(i)
            if "day" in op:
                block["day"] = op["day"] or None
            _place(new["blocks"], block, op.get("after"))
        elif kind in ("item", "item_del", "item_move"):
            bi = _find(new["blocks"], op.get("block"))
            if bi < 0:
                if kind == "item_del":
                    continue
                raise ValueError("no such block")
            items = new["blocks"][bi].setdefault("items", [])
            if kind == "item":
                item = dict(op.get("item") or {})
                i = _find(items, item.get("id"))
                if i >= 0:
                    items[i] = _merge_line(items[i], item)
                else:
                    _place(items, item, op.get("after"))
            elif kind == "item_del":
                new["blocks"][bi]["items"] = [x for x in items if x.get("id") != op.get("id")]
            else:
                i = _find(items, op.get("id"))
                if i < 0:
                    continue
                item = items.pop(i)
                ti = _find(new["blocks"], op.get("to") or op.get("block"))
                if ti < 0:
                    raise ValueError("no such block")
                _place(new["blocks"][ti].setdefault("items", []), item, op.get("after"))
        else:
            raise ValueError(f"unknown op {kind}")
    return new


# ---------------------------------------------------------------------------------------------------- what changed
def describe(old: dict[str, Any] | None, new: dict[str, Any]) -> dict[str, dict[str, str]]:
    """What changed between two versions of a plan, for the messages: added, removed, ticked, unticked, edited lines
    (by id → text) and other changes (by a key → a Danish phrase)."""
    out: dict[str, dict[str, str]] = {
        "added": {},
        "removed": {},
        "ticked": {},
        "unticked": {},
        "edited": {},
        "other": {},
    }
    old = old or {}

    def lines(plan: dict[str, Any]) -> dict[str, tuple[dict[str, Any], dict[str, Any]]]:
        return {i["id"]: (b, i) for b in plan.get("blocks", []) for i in b.get("items", []) if i.get("id")}

    before, after = lines(old), lines(new)
    for key, (_block, item) in after.items():
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        if key not in before:
            out["added"][key] = text
            continue
        was = before[key][1]
        if bool(item.get("done")) != bool(was.get("done")):
            out["ticked" if item.get("done") else "unticked"][key] = text
        elif text != str(was.get("text") or "").strip() or item.get("who") != was.get("who"):
            out["edited"][key] = text
    for key, (_block, item) in before.items():
        if key not in after and str(item.get("text") or "").strip():
            out["removed"][key] = str(item["text"]).strip()
    old_blocks = {b["id"]: b for b in old.get("blocks", []) if b.get("id")}
    for block in new.get("blocks", []):
        prev = old_blocks.get(block.get("id"))
        name = BLOCK_NAMES.get(block.get("type", ""))
        if prev is None and name and block.get("type") not in ("num", "list", "bullet"):
            out["other"][f"b{block['id']}"] = f"tilføjede {name}"
        elif prev is not None and block.get("type") in ("p", "h1", "h2", "t") and prev.get("text") != block.get("text"):
            out["other"][f"t{block['id']}"] = "rettede teksten"
        elif (
            prev is not None
            and block.get("type") == "drive"
            and (prev.get("drive") or {}).get("to") != (block.get("drive") or {}).get("to")
        ):
            out["other"][f"d{block['id']}"] = "ændrede kørslen"
    old_days = {d["id"]: d for d in old.get("days", []) if d.get("id")}
    for day in new.get("days", []):
        prev = old_days.get(day.get("id"))
        if prev is None:
            out["other"][f"n{day['id']}"] = f"tilføjede dagen {day.get('name') or ''}".strip()
        elif (prev.get("date"), prev.get("from"), prev.get("name")) != (
            day.get("date"),
            day.get("from"),
            day.get("name"),
        ):
            out["other"][f"n{day['id']}"] = f"ændrede {day.get('name') or 'en dag'}"
    if old and old.get("title") != new.get("title"):
        out["other"]["title"] = f"omdøbte planen til »{new.get('title')}«"
    return out


def _join(words: list[str]) -> str:
    words = [w for w in words if w]
    if len(words) <= 1:
        return "".join(words)
    return ", ".join(words[:-1]) + " og " + words[-1]


def news_text(actor: str, changes: dict[str, dict[str, str]], most: int = 5) -> str:
    """One sentence about the changes: "Katrine tilføjede fløde og rødkål, satte kryds ved Gøre rent"."""
    parts: list[str] = []

    def few(verb: str, texts: list[str]) -> None:
        if not texts:
            return
        shown = [t.lower() if len(t) > 1 and t[1:].islower() else t for t in texts[:3]]
        more = f" og {len(texts) - 3} til" if len(texts) > 3 else ""
        parts.append(f"{verb} {_join(shown)}{more}")

    few("tilføjede", list(changes["added"].values()))
    few("satte kryds ved", list(changes["ticked"].values()))
    few("fjernede kryds ved", list(changes["unticked"].values()))
    few("rettede", [t for k, t in changes["edited"].items() if k not in changes["added"]])
    few("slettede", list(changes["removed"].values()))
    parts.extend(changes["other"].values())
    if not parts:
        return ""
    shown, rest = parts[:most], len(parts) - most
    text = f"{actor} " + _join(shown)
    if rest > 0:
        text += f" og ændrede {rest} ting mere"
    return text


def _merge(into: dict[str, dict[str, str]], more: dict[str, dict[str, str]]) -> None:
    for key, values in more.items():
        bucket = into.setdefault(key, {})
        for k, v in values.items():
            if key in ("ticked", "unticked"):
                # ticked and then unticked again: nothing to tell
                other = "unticked" if key == "ticked" else "ticked"
                if k in into.get(other, {}):
                    into[other].pop(k)
                    continue
            if key == "removed" and k in into.get("added", {}):
                into["added"].pop(k)
                continue
            bucket[k] = v


# ---------------------------------------------------------------------------------------------------- the hub
@dataclass
class _Sub:
    send: Callable[[dict[str, Any]], None]
    user: User | None
    client: str


@dataclass
class _News:
    """Changes to one shared plan by one member, waiting to be told."""

    actor: str
    changes: dict[str, dict[str, str]] = field(default_factory=dict)
    first: float = 0.0
    timer: CALLBACK_TYPE | None = None


class PlanHub:
    """The open panels' live connection to the plans."""

    def __init__(self, hass: HomeAssistant, family: Family) -> None:
        self.hass = hass
        self.family = family
        self._subs: dict[str, _Sub] = {}
        # client id → {"member", "plan", "line"}
        self.presence: dict[str, dict[str, Any]] = {}
        self._news: dict[tuple[str, str], _News] = {}

    # ------------------------------------------------------------------ who may do what
    def _me(self, user: User | None) -> str | None:
        member = self.family.member_for_user(user)
        return str(member["id"]) if member else None

    def _owner(self, plan: dict[str, Any]) -> str | None:
        """A plan's owner, if that member is still in the family (else the plan is the family's)."""
        owner = plan.get("owner")
        if owner and self.family.member(str(owner)) is not None:
            return str(owner)
        return None

    def can_see(self, user: User | None, plan: dict[str, Any]) -> bool:
        owner = self._owner(plan)
        if owner is None:
            return True
        me = self._me(user)
        return me is not None and (me == owner or me in (plan.get("shared") or []))

    def can_edit(self, user: User | None, plan: dict[str, Any]) -> bool:
        if self._owner(plan) is None:
            return bool(self.family.can_manage(user))
        return self.can_see(user, plan)

    def can_share(self, user: User | None, plan: dict[str, Any]) -> bool:
        """The owner shares (and a grown-up for the family's plans)."""
        owner = self._owner(plan)
        if owner is None:
            return bool(self.family.can_manage(user))
        return self._me(user) == owner

    def visible(self, user: User | None) -> dict[str, Any]:
        """The planner section as the user may see it."""
        planner = self.family.data["planner"]
        return {
            "plans": [p for p in planner["plans"] if self.can_see(user, p)],
            "products": planner["products"],
        }

    def merge_saved(self, user: User | None, value: Any) -> dict[str, Any]:
        """A whole planner section saved from a panel: the plans it can't see are kept as they are."""
        value = value if isinstance(value, dict) else {}
        hidden = [p for p in self.family.data["planner"]["plans"] if not self.can_see(user, p)]
        seen = {p.get("id") for p in hidden}
        plans = [p for p in value.get("plans") or [] if isinstance(p, dict) and p.get("id") not in seen]
        return {"plans": [*plans, *hidden], "products": value.get("products") or {}}

    def _plan(self, plan_id: str) -> tuple[int, dict[str, Any]]:
        for i, plan in enumerate(self.family.data["planner"]["plans"]):
            if plan["id"] == plan_id:
                return i, plan
        raise _unknown_item()

    # ------------------------------------------------------------------ edits
    def _store(self, plans: list[dict[str, Any]], products: dict[str, Any] | None = None) -> None:
        planner = self.family.data["planner"]
        new = {"plans": plans, "products": planner["products"] if products is None else products}
        if len(str(new)) > MAX_PLANNER_BYTES * 1.2:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="too_large")
        self.family.data["planner"] = new
        self.family.save_quietly()

    def _stamp(self, user: User | None, plan: dict[str, Any]) -> None:
        plan["edited"] = {"by": self._me(user) or "", "at": dt_util.now().isoformat(timespec="minutes")}

    async def async_ops(
        self, user: User | None, plan_id: str, ops: list[dict[str, Any]], client: str
    ) -> dict[str, Any]:
        """Apply a panel's ops to a plan and send the plan to everybody who has it open."""
        if not isinstance(ops, list) or len(ops) > MAX_PLAN_OPS:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="too_large")
        index, plan = self._plan(plan_id)
        if not self.can_edit(user, plan):
            raise _not_allowed()
        try:
            new = apply_ops(plan, ops, can_share=self.can_share(user, plan))
            new["id"] = plan["id"]
            self._stamp(user, new)
            new = validate_plan(new)
        except PermissionError as err:
            raise _not_allowed() from err
        except Exception as err:
            _LOGGER.debug("A plan edit was refused: %s", err)
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="bad_plan", translation_placeholders={"error": str(err)}
            ) from err
        plans = list(self.family.data["planner"]["plans"])
        plans[index] = new
        self._store(plans)
        self._after(user, plan, new, client)
        return {"plan": new}

    async def async_check(self, user: User | None, plan_id: str, item_id: str, done: bool, client: str = "") -> None:
        """Tick a line: everybody who sees the plan may (the family's plans too)."""
        index, plan = self._plan(plan_id)
        if self.family.member_for_user(user) is None and not (user and user.is_admin):
            raise _not_allowed()
        if not self.can_see(user, plan):
            raise _not_allowed()
        for block in plan.get("blocks", []):
            for item in block.get("items", []):
                if item.get("id") == item_id:
                    new = apply_ops(
                        plan,
                        [{"op": "item", "block": block["id"], "item": {"id": item_id, "done": bool(done)}}],
                        can_share=False,
                    )
                    self._stamp(user, new)
                    plans = list(self.family.data["planner"]["plans"])
                    plans[index] = new
                    self._store(plans)
                    self._after(user, plan, new, client)
                    return
        raise _unknown_item()

    async def async_create(self, user: User | None, plan: dict[str, Any], client: str = "") -> dict[str, Any]:
        """A new plan: the family's (grown-ups) or the member's own (anybody with a member)."""
        me = self._me(user)
        owner = plan.get("owner") or None
        if owner is None and not self.family.can_manage(user):
            raise _not_allowed()
        if owner is not None and owner != me:
            raise _not_allowed()
        plans = list(self.family.data["planner"]["plans"])
        known = {p["id"] for p in plans}
        plan = {**plan}
        if not plan.get("id") or plan["id"] in known:
            plan["id"] = f"p{secrets.token_hex(5)}"
        self._stamp(user, plan)
        try:
            new = validate_plan(plan)
        except Exception as err:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="bad_plan", translation_placeholders={"error": str(err)}
            ) from err
        plans.append(new)
        self._store(plans)
        self._after(user, None, new, client)
        return {"plan": new}

    async def async_delete(self, user: User | None, plan_id: str) -> None:
        index, plan = self._plan(plan_id)
        if not self.can_share(user, plan):
            raise _not_allowed()
        plans = list(self.family.data["planner"]["plans"])
        plans.pop(index)
        self._store(plans)
        self._send_all(lambda sub: {"t": "gone", "plan": plan_id} if self.can_see(sub.user, plan) else None)
        self.family.planner_images_changed()

    async def async_product(self, user: User | None, word: str, product: dict[str, Any] | None) -> None:
        """The product the family chose for a word ("appelsiner" → that bag), or none."""
        if self._me(user) is None and not self.family.can_manage(user):
            raise _not_allowed()
        products = dict(self.family.data["planner"]["products"])
        key = str(word).strip().lower()[:80]
        if not key:
            return
        if product:
            products[key] = product
        else:
            products.pop(key, None)
        clean = self.family.validate_products(products)
        self._store(list(self.family.data["planner"]["plans"]), clean)
        self._send_all(lambda sub: {"t": "products", "products": clean})

    def add_from_action(self, plan: dict[str, Any]) -> None:
        """A plan added with the add_plan action: sent to the open panels."""
        self._after(None, None, plan, "")

    # ------------------------------------------------------------------ telling the panels
    def _send_all(self, make: Callable[[_Sub], dict[str, Any] | None]) -> None:
        for sub in list(self._subs.values()):
            payload = make(sub)
            if payload is not None:
                try:
                    sub.send(payload)
                except Exception:
                    _LOGGER.debug("A planner message could not be sent", exc_info=True)

    @callback
    def _after(self, user: User | None, old: dict[str, Any] | None, new: dict[str, Any], client: str) -> None:
        by = self._me(user) or ""

        def make(sub: _Sub) -> dict[str, Any] | None:
            if self.can_see(sub.user, new):
                return {"t": "plan", "plan": new, "by": by, "client": client}
            if old is not None and self.can_see(sub.user, old):
                return {"t": "gone", "plan": new["id"]}
            return None

        self._send_all(make)
        if old is None or (old.get("blocks") != new.get("blocks")):
            self.family.planner_images_changed()
        self._news_for(user, old, new)

    # ------------------------------------------------------------------ subscriptions and presence
    @callback
    def subscribe(self, user: User | None, client: str, send: Callable[[dict[str, Any]], None]) -> CALLBACK_TYPE:
        key = client or secrets.token_hex(6)
        self._subs[key] = _Sub(send=send, user=user, client=key)
        send({"t": "hello", "client": key, "planner": self.visible(user), "presence": self._presence_all(user)})

        @callback
        def unsub() -> None:
            self._subs.pop(key, None)
            was = self.presence.pop(key, None)
            if was and was.get("plan"):
                self._send_presence(str(was["plan"]))

        return unsub

    def _presence_all(self, user: User | None) -> dict[str, list[dict[str, Any]]]:
        out: dict[str, list[dict[str, Any]]] = {}
        for client, where in self.presence.items():
            plan_id = where.get("plan")
            if not plan_id:
                continue
            try:
                _i, plan = self._plan(str(plan_id))
            except ServiceValidationError:
                continue
            if self.can_see(user, plan):
                out.setdefault(str(plan_id), []).append({**where, "client": client})
        return out

    @callback
    def set_presence(self, user: User | None, client: str, plan_id: str | None, line: str | None) -> None:
        if client not in self._subs:
            return
        was = self.presence.get(client, {}).get("plan")
        if plan_id:
            try:
                _i, plan = self._plan(plan_id)
            except ServiceValidationError:
                return
            if not self.can_see(user, plan):
                return
            self.presence[client] = {"member": self._me(user) or "", "plan": plan_id, "line": line or ""}
        else:
            self.presence.pop(client, None)
        for pid in {was, plan_id}:
            if pid:
                self._send_presence(str(pid))

    def _send_presence(self, plan_id: str) -> None:
        try:
            _i, plan = self._plan(plan_id)
        except ServiceValidationError:
            return
        people = [{**w, "client": c} for c, w in self.presence.items() if w.get("plan") == plan_id]
        self._send_all(
            lambda sub: {"t": "presence", "plan": plan_id, "people": people} if self.can_see(sub.user, plan) else None
        )

    def present(self, plan_id: str) -> set[str]:
        """The members who have the plan open now."""
        return {str(w.get("member")) for w in self.presence.values() if w.get("plan") == plan_id and w.get("member")}

    # ------------------------------------------------------------------ messages
    def _people(self, plan: dict[str, Any]) -> set[str]:
        owner = self._owner(plan)
        if owner is None:
            return set()
        return {owner, *[str(m) for m in plan.get("shared") or [] if self.family.member(str(m))]}

    def _news_for(self, user: User | None, old: dict[str, Any] | None, new: dict[str, Any]) -> None:
        notifier = getattr(self.family, "notifier", None)
        if notifier is None:
            return
        me = self._me(user)
        actor = self.family.member(me) if me else None
        who = actor["name"].split(" ")[0] if actor else "Nogen"
        title = str(new.get("title") or "Planen")
        # newly shared with someone
        before = self._people(old) if old else set()
        after = self._people(new)
        for member_id in after - before - ({me} if me else set()):
            if old is None and member_id == self._owner(new):
                continue
            member = self.family.member(member_id)
            if member is not None and notifier.wants(member, "plan"):
                notifier.send(member, f"»{title}«", f"{who} delte planen med dig", "plan")
        if old is None or not after:
            return
        changes = describe(old, new)
        if not any(changes.values()):
            return
        for member_id in after - {me or ""} - before.symmetric_difference(after):
            key = (str(new["id"]), member_id)
            news = self._news.get(key)
            if news is None or news.actor != who:
                if news is not None:
                    self._flush(key)
                news = self._news[key] = _News(actor=who, first=dt_util.utcnow().timestamp())
            _merge(news.changes, changes)
            if news.timer:
                news.timer()
            wait = min(PLAN_NOTIFY_WAIT, max(1, NOTIFY_MAX_WAIT - (dt_util.utcnow().timestamp() - news.first)))
            news.timer = async_call_later(self.hass, wait, functools.partial(self._flush_later, key))

    @callback
    def _flush_later(self, key: tuple[str, str], _now: Any) -> None:
        self._flush(key)

    @callback
    def _flush(self, key: tuple[str, str]) -> None:
        news = self._news.pop(key, None)
        if news is None:
            return
        if news.timer:
            news.timer()
            news.timer = None
        plan_id, member_id = key
        try:
            _i, plan = self._plan(plan_id)
        except ServiceValidationError:
            return
        member = self.family.member(member_id)
        notifier = getattr(self.family, "notifier", None)
        if member is None or notifier is None or member_id in self.present(plan_id):
            return
        if member_id not in self._people(plan) or not notifier.wants(member, "plan"):
            return
        text = news_text(news.actor, news.changes)
        if text:
            notifier.send(member, f"»{plan.get('title') or 'Planen'}«", text, "plan")

    @callback
    def async_stop(self) -> None:
        for key in list(self._news):
            news = self._news.pop(key)
            if news.timer:
                news.timer()
        self._subs.clear()
        self.presence.clear()
