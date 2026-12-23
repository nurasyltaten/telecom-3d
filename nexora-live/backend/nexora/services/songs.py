"""Songs ordered by a transfer: the viewer writes a link in the message, and once the
donation is confirmed the track joins the queue."""
import asyncio
import logging

from ..db import Session, commit, emit
from ..errors import Conflict, DomainError
from ..integrations.music.resolver import resolver
from ..models import Channel, Donation, DonationEvent
from . import donations, music
from .channels import settings_of

log = logging.getLogger("nexora.songs")
_tasks: set[asyncio.Task] = set()


def order(d: Donation) -> None:
    """Runs after the money is committed: a slow music service must not delay or undo a donation."""
    if d.music_url:
        t = asyncio.create_task(_run(d.id))
        _tasks.add(t)
        t.add_done_callback(_tasks.discard)


async def _run(donation_id: str) -> None:
    try:
        async with Session() as db:
            d = await db.get(Donation, donation_id)
            ch = await db.get(Channel, d.channel_id)
            cid, name, url, amount, manual = ch.id, d.donor_name, d.music_url, d.amount_minor, d.provider == donations.MANUAL
            await db.commit()  # do not hold a transaction while waiting for the network
            try:
                s = settings_of(ch).music
                if not s.from_donations:
                    return
                if amount < s.min_donation_minor:
                    raise Conflict("too_small", f"Песня от {s.min_donation_minor // 100} ₸")
                await music.check_limits(db, ch, None)
                await db.commit()
                track = await resolver.resolve(url)
                # A hand-confirmed donation is already a review; an automatic payment follows the channel's setting.
                await music.submit(db, ch, track, name, None, approved=manual or s.auto_approve)
                text = track.title
                db.add(DonationEvent(donation_id=donation_id, action="song_added", actor="system", detail=text[:300]))
            except DomainError as e:
                db.info.pop("events", None)
                await db.rollback()
                db.add(DonationEvent(donation_id=donation_id, action="song_refused", actor="system", detail=e.message[:300]))
                emit(db, cid, "song.refused", {"donor_name": name, "text": e.message, "url": url})
            await commit(db)
    except Exception:
        log.exception("Song order failed")
